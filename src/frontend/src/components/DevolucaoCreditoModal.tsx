import React, { useEffect, useMemo, useState } from 'react';
import { X, RotateCcw, CreditCard, AlertTriangle, CheckCircle2, Search, Package } from 'lucide-react';
import { CompraReal, ItemProjeto } from '../types';
import { apiService } from '../services/apiService';
import { getActiveCompositionItems } from '../utils/budgetComposition';

export interface DevolucaoSubmitResult {
  compraOrigemId: string;
  valorDevolucao: number;
  modalidade: 'credito_loja' | 'estorno';
  numeroDocDevolucao?: string;
  dataDevolucao: string;
  motivo?: string;
  itemProjetoIds: string[];
  itens?: Array<{
    itemCompraId: string;
    qtdDevolvida: number;
    valorDevolucaoOverride?: number;
    atualizarWbs?: boolean;
  }>;
  backendResponse: any | null;
}

interface DevolucaoCreditoModalProps {
  isOpen: boolean;
  onClose: () => void;
  compra: CompraReal | null;
  preselectedItemId?: string | null;
  projectItems?: ItemProjeto[];
  onSuccess: (result: DevolucaoSubmitResult) => void;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DevolucaoCreditoModal: React.FC<DevolucaoCreditoModalProps> = ({
  isOpen,
  onClose,
  compra,
  preselectedItemId,
  projectItems = [],
  onSuccess,
}) => {
  const [modoDevolucao, setModoDevolucao] = useState<'por_item' | 'integral'>('integral');
  const [modalidade, setModalidade] = useState<'credito_loja' | 'estorno'>('credito_loja');
  const [valorDevolucao, setValorDevolucao] = useState<string>('');
  const [numeroDocDevolucao, setNumeroDocDevolucao] = useState<string>('');
  const [dataDevolucao, setDataDevolucao] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [motivo, setMotivo] = useState<string>('');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [itemQtdMap, setItemQtdMap] = useState<Record<string, number>>({});
  const [itemSearch, setItemSearch] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeItems = getActiveCompositionItems(projectItems);
  const itensFaturados = compra?.itensFaturados || [];
  const hasItensFaturadosDisponiveis = itensFaturados.some(
    (it) => it.id && (it.qtdDisponivelDevolucao ?? Math.max(0, it.quantidade - (it.qtdDevolvida || 0))) > 0
  );

  const somaBrutaItensNf = useMemo(
    () =>
      itensFaturados.reduce(
        (acc, it) => acc + Number(it.quantidade || 0) * Number(it.valorUnitario || 0),
        0
      ),
    [itensFaturados]
  );

  const totalCalculadoPorItens = useMemo(() => {
    if (modoDevolucao !== 'por_item') return 0;
    const descGeral = Number(compra?.valorDesconto || 0);
    let total = 0;
    for (const it of itensFaturados) {
      if (!it.id) continue;
      const q = Number(itemQtdMap[it.id] || 0);
      if (q <= 0) continue;
      const bruto = q * Number(it.valorUnitario || 0);
      const peso = somaBrutaItensNf > 0 ? bruto / somaBrutaItensNf : 0;
      const descProp = descGeral * peso;
      total += Math.max(0, bruto - descProp);
    }
    return Math.round(total * 100) / 100;
  }, [modoDevolucao, itemQtdMap, itensFaturados, somaBrutaItensNf, compra?.valorDesconto]);

  useEffect(() => {
    if (isOpen && compra) {
      const itemsList = compra.itensFaturados || [];
      const hasItems = itemsList.some(
        (it) =>
          it.id &&
          (it.qtdDisponivelDevolucao ?? Math.max(0, it.quantidade - (it.qtdDevolvida || 0))) > 0
      );
      const initialQtdMap: Record<string, number> = {};
      if (preselectedItemId) {
        const target = itemsList.find((it) => it.id === preselectedItemId);
        if (target && target.id) {
          const disp =
            target.qtdDisponivelDevolucao ??
            Math.max(0, Number(target.quantidade || 0) - Number(target.qtdDevolvida || 0));
          if (disp > 0) {
            initialQtdMap[target.id] = disp > 1 ? 1 : disp;
          }
        }
      }
      setModoDevolucao(hasItems ? 'por_item' : 'integral');
      const baseVal = Number(compra.valorTotalNf || compra.valorTotal || 0);
      setValorDevolucao(hasItems ? '0.00' : baseVal > 0 ? baseVal.toFixed(2) : '');
      setModalidade('credito_loja');
      setNumeroDocDevolucao('');
      setDataDevolucao(new Date().toISOString().split('T')[0]);
      setMotivo('');
      setSelectedItemIds([]);
      setItemQtdMap(initialQtdMap);
      setItemSearch('');
      setError(null);
    }
  }, [isOpen, compra, preselectedItemId]);

  useEffect(() => {
    if (modoDevolucao === 'por_item') {
      setValorDevolucao(totalCalculadoPorItens.toFixed(2));
    } else if (compra) {
      const baseVal = Number(compra.valorTotalNf || compra.valorTotal || 0);
      setValorDevolucao(baseVal > 0 ? baseVal.toFixed(2) : '');
    }
  }, [modoDevolucao, totalCalculadoPorItens, compra]);

  if (!isOpen || !compra) return null;

  const filteredNfItems = itensFaturados
    .filter((it) =>
      itemSearch.trim()
        ? it.descricao.toLowerCase().includes(itemSearch.trim().toLowerCase())
        : true
    )
    .sort((a, b) => {
      if (preselectedItemId) {
        if (a.id === preselectedItemId) return -1;
        if (b.id === preselectedItemId) return 1;
      }
      return 0;
    });

  const toggleItemSelection = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedValor = parseFloat(valorDevolucao.replace(',', '.'));
    if (isNaN(parsedValor) || parsedValor <= 0) {
      setError(
        modoDevolucao === 'por_item'
          ? 'Selecione a quantidade a devolver de ao menos 1 item da NF.'
          : 'Informe um valor de devolução válido maior que zero.'
      );
      return;
    }

    const itensPayload =
      modoDevolucao === 'por_item'
        ? itensFaturados
            .filter((it) => it.id && Number(itemQtdMap[it.id] || 0) > 0)
            .map((it) => ({
              itemCompraId: it.id!,
              qtdDevolvida: Number(itemQtdMap[it.id!] || 0),
              atualizarWbs: true,
            }))
        : [];

    if (modoDevolucao === 'por_item' && itensPayload.length === 0) {
      setError('Informe a quantidade a devolver em ao menos 1 item da NF.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const backendResponse = await apiService.registrarDevolucaoCompra(compra.id, {
        valorDevolucao: parsedValor,
        modalidade,
        numeroDocDevolucao: numeroDocDevolucao.trim() || undefined,
        dataDevolucao,
        motivo: motivo.trim() || undefined,
        itemProjetoIds: selectedItemIds,
        itens: itensPayload,
      });

      onSuccess({
        compraOrigemId: compra.id,
        valorDevolucao: parsedValor,
        modalidade,
        numeroDocDevolucao: numeroDocDevolucao.trim() || undefined,
        dataDevolucao,
        motivo: motivo.trim() || undefined,
        itemProjetoIds: selectedItemIds,
        itens: itensPayload,
        backendResponse,
      });
      onClose();
    } catch (err: any) {
      setError(err?.detail || err?.message || 'Erro ao registrar devolução.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#0b101d] border border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <RotateCcw className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">
                Registrar Devolução & Crédito Proporcional
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                {compra.fornecedorLoja} • {compra.numeroNotaFiscal || compra.id} • R${' '}
                {formatBRL(compra.valorTotalNf || compra.valorTotal)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Modo: Por Item vs Integral */}
          {hasItensFaturadosDisponiveis && (
            <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setModoDevolucao('por_item')}
                className={`flex-1 py-2 px-3 rounded-lg font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  modoDevolucao === 'por_item'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Devolução Parcial por Item da NF ({itensFaturados.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setModoDevolucao('integral')}
                className={`flex-1 py-2 px-3 rounded-lg font-bold transition-colors ${
                  modoDevolucao === 'integral'
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Devolução por Valor / Integral da NF
              </button>
            </div>
          )}

          {/* Lista de Itens da NF (quando modo = por_item) */}
          {modoDevolucao === 'por_item' && hasItensFaturadosDisponiveis && (
            <div className="border border-slate-800 rounded-xl p-3 bg-slate-950/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-300">
                  Selecione o(s) item(ns) devolvido(s) e a quantidade (crédito proporcional sem frete):
                </span>
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Filtrar item da NF..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1 text-[11px] text-white outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto border border-slate-800 rounded-lg bg-[#090d16]">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase sticky top-0">
                    <tr>
                      <th className="py-2 px-2.5">Item Faturado</th>
                      <th className="py-2 px-2 text-right">Disp.</th>
                      <th className="py-2 px-2 text-right">Unit.</th>
                      <th className="py-2 px-2 text-center w-28">Qtd Devolver</th>
                      <th className="py-2 px-2.5 text-right">Crédito</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredNfItems.map((it) => {
                      if (!it.id) return null;
                      const disp =
                        it.qtdDisponivelDevolucao ??
                        Math.max(0, Number(it.quantidade || 0) - Number(it.qtdDevolvida || 0));
                      const qtdSel = Number(itemQtdMap[it.id] || 0);
                      const descGeral = Number(compra.valorDesconto || 0);
                      const bruto = qtdSel * Number(it.valorUnitario || 0);
                      const peso = somaBrutaItensNf > 0 ? bruto / somaBrutaItensNf : 0;
                      const credItem = Math.max(0, bruto - descGeral * peso);

                      return (
                        <tr
                          key={it.id}
                          className={qtdSel > 0 ? 'bg-amber-500/10' : 'hover:bg-slate-800/30'}
                        >
                          <td className="py-2 px-2.5">
                            <div className="font-semibold text-slate-100">{it.descricao}</div>
                            {(it.qtdDevolvida || 0) > 0 && (
                              <span className="text-[10px] font-mono text-rose-300">
                                Já devolvido: {it.qtdDevolvida} un
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-slate-300">
                            {disp} {it.unidade || 'un'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-slate-300">
                            R$ {formatBRL(it.valorUnitario)}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={disp}
                                step="0.01"
                                disabled={disp <= 0}
                                value={qtdSel || ''}
                                onChange={(e) => {
                                  const raw = parseFloat(e.target.value);
                                  const clamped = isNaN(raw) ? 0 : Math.max(0, Math.min(disp, raw));
                                  setItemQtdMap((m) => ({ ...m, [it.id!]: clamped }));
                                }}
                                placeholder="0"
                                className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-right font-mono text-white outline-none focus:border-amber-400"
                              />
                              <button
                                type="button"
                                disabled={disp <= 0}
                                onClick={() =>
                                  setItemQtdMap((m) => ({
                                    ...m,
                                    [it.id!]: qtdSel > 0 ? 0 : disp,
                                  }))
                                }
                                className="px-1.5 py-1 rounded bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-[10px] font-bold text-slate-300 disabled:opacity-30"
                              >
                                {qtdSel > 0 ? '0' : 'Máx'}
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-400">
                            R$ {formatBRL(credItem)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-1">
                <span>
                  Frete ({compra.valorFrete ? `R$ ${formatBRL(compra.valorFrete)}` : 'R$ 0,00'}) permanece realizado na obra.
                </span>
                <span className="font-mono text-emerald-300 font-bold">
                  Soma proporcional dos itens: R$ {formatBRL(totalCalculadoPorItens)}
                </span>
              </div>
            </div>
          )}

          {/* Modalidade */}
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Modalidade da Devolução
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setModalidade('credito_loja')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  modalidade === 'credito_loja'
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <CreditCard className="w-4 h-4 text-emerald-400" />
                  <span>Crédito em Loja (Mantém Parcelas Originais)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  As parcelas da NF original permanecem intactas; o crédito funciona como pagamento para novos itens.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setModalidade('estorno')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  modalidade === 'estorno'
                    ? 'bg-sky-500/15 border-sky-500/50 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-sky-400" />
                  <span>Estorno / Cancelamento Financeiro</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Abate o custo realizado e cancela parcelas pendentes correspondentes sem gerar crédito em loja.
                </p>
              </button>
            </div>
          </div>

          {/* Valor, Doc e Data */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Valor do Crédito / Devolução (R$) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={valorDevolucao}
                onChange={(e) => setValorDevolucao(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Nº Doc / Controle Dev.
              </label>
              <input
                type="text"
                placeholder="Ex: DEV-053813"
                value={numeroDocDevolucao}
                onChange={(e) => setNumeroDocDevolucao(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Data da Devolução
              </label>
              <input
                type="date"
                value={dataDevolucao}
                onChange={(e) => setDataDevolucao(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-400 outline-none"
              />
            </div>
          </div>

          {/* Motivo */}
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
              Motivo / Observação Técnica
            </label>
            <input
              type="text"
              placeholder="Ex: Devolução de Acabamento C21 para substituição"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-400 outline-none"
            />
          </div>

          {/* Itens da WBS manuais (modo integral ou complemento) */}
          {modoDevolucao === 'integral' && activeItems.length > 0 && (
            <div className="border border-slate-800 rounded-xl p-3 bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Retirar itens da Composição da Obra & Preço (Opcional)
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {selectedItemIds.length} selecionado(s)
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-800/70 border border-slate-800 rounded-lg bg-[#090d16]">
                {activeItems.map((item) => {
                  const checked = selectedItemIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 cursor-pointer hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItemSelection(item.id)}
                          className="rounded border-slate-600 bg-slate-900 text-amber-400 focus:ring-0"
                        />
                        <div className="truncate">
                          <span className="text-slate-200 font-medium">{item.materialNome}</span>
                          <span className="text-[10px] text-slate-500 ml-2 font-mono">
                            {item.classe}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-slate-300 whitespace-nowrap">
                        R$ {formatBRL(item.precoTotal)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black transition-all disabled:opacity-50"
            >
              {submitting ? 'Registrando...' : 'Confirmar Devolução'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
