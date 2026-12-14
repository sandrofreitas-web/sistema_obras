import React, { useState, useEffect, useMemo } from 'react';
import { X, Split, Check, AlertCircle, Percent, DollarSign, ListTree, Scale } from 'lucide-react';
import { NfAlocacaoFase, Projeto } from '../types';
import { apiService } from '../services/apiService';

export interface NfSplitTarget {
  compraId: string;
  numeroNotaFiscal?: string;
  fornecedorNome: string;
  dataCompra: string;
  valorTotalNf: number;
  alocacoesAtuais?: NfAlocacaoFase[];
  itens?: Array<{
    id: string;
    descricao: string;
    subtotal: number;
    projetoId?: string | null;
  }>;
}

interface NfSplitModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: NfSplitTarget | null;
  obrasCliente: Projeto[];
  onSplitSaved: (
    compraId: string,
    criterio: NfAlocacaoFase['criterioSplit'],
    alocacoes: NfAlocacaoFase[]
  ) => void;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const NfSplitModal: React.FC<NfSplitModalProps> = ({
  isOpen,
  onClose,
  target,
  obrasCliente,
  onSplitSaved,
}) => {
  const [criterio, setCriterio] = useState<'valor_manual' | 'percentual' | 'por_item'>('valor_manual');
  const [valoresMap, setValoresMap] = useState<Record<string, number>>({});
  const [pctsMap, setPctsMap] = useState<Record<string, number>>({});
  const [itemFaseMap, setItemFaseMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !target) return;
    setErrorMsg(null);

    const total = Number(target.valorTotalNf || 0);
    const vMap: Record<string, number> = {};
    const pMap: Record<string, number> = {};
    obrasCliente.forEach((o) => {
      vMap[o.id] = 0;
      pMap[o.id] = 0;
    });

    if (target.alocacoesAtuais && target.alocacoesAtuais.length > 0) {
      target.alocacoesAtuais.forEach((al) => {
        vMap[al.projetoId] = Number(al.valorAlocado || 0);
        pMap[al.projetoId] = Number(al.percentualAlocado || 0);
      });
      const firstCrit = target.alocacoesAtuais[0]?.criterioSplit;
      if (firstCrit === 'percentual') setCriterio('percentual');
      else if (firstCrit === 'por_item' && target.itens && target.itens.length > 0) setCriterio('por_item');
      else setCriterio('valor_manual');
    } else if (obrasCliente.length > 0) {
      vMap[obrasCliente[0].id] = total;
      pMap[obrasCliente[0].id] = 100;
      setCriterio('valor_manual');
    }

    const iMap: Record<string, string> = {};
    const defaultProjId = target.alocacoesAtuais?.[0]?.projetoId || obrasCliente[0]?.id || '';
    (target.itens || []).forEach((it) => {
      iMap[it.id] = it.projetoId || defaultProjId;
    });

    setValoresMap(vMap);
    setPctsMap(pMap);
    setItemFaseMap(iMap);
  }, [isOpen, target, obrasCliente]);

  const totalNf = Number(target?.valorTotalNf || 0);

  // Prévia calculada do modo Por Item
  const porItemPreview = useMemo(() => {
    const items = target?.itens || [];
    if (items.length === 0) return [];
    const subByPhase: Record<string, number> = {};
    items.forEach((it) => {
      const pid = itemFaseMap[it.id] || obrasCliente[0]?.id;
      if (!pid) return;
      subByPhase[pid] = (subByPhase[pid] || 0) + Number(it.subtotal || 0);
    });
    const somaItens = Object.values(subByPhase).reduce((acc, v) => acc + v, 0);
    const entries = Object.entries(subByPhase).filter(([, v]) => v > 0);
    if (entries.length === 0 || somaItens <= 0) return [];

    let accVal = 0;
    return entries.map(([pid, sub], idx) => {
      const val =
        idx < entries.length - 1
          ? Math.round(totalNf * (sub / somaItens) * 100) / 100
          : Math.round((totalNf - accVal) * 100) / 100;
      accVal += val;
      const pct = totalNf > 0 ? Math.round((val / totalNf) * 1000) / 10 : 0;
      const obra = obrasCliente.find((o) => o.id === pid);
      return {
        projetoId: pid,
        projetoNome: obra?.nome || pid,
        codigoObra: obra?.codigoObra,
        valorAlocado: val,
        percentualAlocado: pct,
      };
    });
  }, [target?.itens, itemFaseMap, obrasCliente, totalNf]);

  if (!isOpen || !target) return null;

  const somaValores = Math.round(
    Object.values(valoresMap).reduce((acc, v) => acc + (Number(v) || 0), 0) * 100
  ) / 100;
  const diffValor = Math.round((totalNf - somaValores) * 100) / 100;

  const somaPcts = Math.round(
    Object.values(pctsMap).reduce((acc, v) => acc + (Number(v) || 0), 0) * 100
  ) / 100;
  const diffPct = Math.round((100 - somaPcts) * 100) / 100;

  const handleDividirIgual = () => {
    if (obrasCliente.length === 0) return;
    const n = obrasCliente.length;
    const vMap: Record<string, number> = {};
    const pMap: Record<string, number> = {};

    const baseVal = Math.floor((totalNf / n) * 100) / 100;
    const basePct = Math.floor((100 / n) * 100) / 100;
    let accVal = 0;
    let accPct = 0;

    obrasCliente.forEach((o, idx) => {
      if (idx < n - 1) {
        vMap[o.id] = baseVal;
        pMap[o.id] = basePct;
        accVal += baseVal;
        accPct += basePct;
      } else {
        vMap[o.id] = Math.round((totalNf - accVal) * 100) / 100;
        pMap[o.id] = Math.round((100 - accPct) * 100) / 100;
      }
    });

    setValoresMap(vMap);
    setPctsMap(pMap);
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    let finalAllocations: NfAlocacaoFase[] = [];

    if (criterio === 'valor_manual') {
      if (Math.abs(diffValor) > 0.02) {
        setErrorMsg(`A soma dos valores precisa fechar com R$ ${formatBRL(totalNf)} (diferença atual: R$ ${formatBRL(diffValor)}).`);
        return;
      }
      const ativos = obrasCliente.filter((o) => (Number(valoresMap[o.id]) || 0) > 0);
      if (ativos.length === 0) {
        setErrorMsg('Selecione pelo menos uma fase com valor maior que zero.');
        return;
      }
      finalAllocations = ativos.map((o) => {
        const val = Math.round(Number(valoresMap[o.id]) * 100) / 100;
        return {
          projetoId: o.id,
          projetoNome: o.nome,
          codigoObra: o.codigoObra,
          criterioSplit: ativos.length === 1 ? 'unico' : 'valor_manual',
          valorAlocado: val,
          percentualAlocado: totalNf > 0 ? Math.round((val / totalNf) * 1000) / 10 : 0,
        };
      });
    } else if (criterio === 'percentual') {
      if (Math.abs(diffPct) > 0.1) {
        setErrorMsg(`A soma dos percentuais precisa totalizar 100% (atual: ${somaPcts.toFixed(1)}%).`);
        return;
      }
      const ativos = obrasCliente.filter((o) => (Number(pctsMap[o.id]) || 0) > 0);
      if (ativos.length === 0) {
        setErrorMsg('Selecione pelo menos uma fase com percentual maior que zero.');
        return;
      }
      let accVal = 0;
      finalAllocations = ativos.map((o, idx) => {
        const pct = Number(pctsMap[o.id]);
        const val =
          idx < ativos.length - 1
            ? Math.round(totalNf * (pct / 100) * 100) / 100
            : Math.round((totalNf - accVal) * 100) / 100;
        accVal += val;
        return {
          projetoId: o.id,
          projetoNome: o.nome,
          codigoObra: o.codigoObra,
          criterioSplit: ativos.length === 1 ? 'unico' : 'percentual',
          valorAlocado: val,
          percentualAlocado: Math.round(pct * 100) / 100,
        };
      });
    } else {
      if (porItemPreview.length === 0) {
        setErrorMsg('Não foi possível calcular o rateio por itens (soma dos itens zerada).');
        return;
      }
      finalAllocations = porItemPreview.map((p) => ({
        projetoId: p.projetoId,
        projetoNome: p.projetoNome,
        codigoObra: p.codigoObra,
        criterioSplit: porItemPreview.length === 1 ? 'unico' : 'por_item',
        valorAlocado: p.valorAlocado,
        percentualAlocado: p.percentualAlocado,
      }));
    }

    setSaving(true);
    try {
      const apiCriterio = finalAllocations.length === 1 ? 'unico' : criterio;
      const apiRes = await apiService.splitCompraFases(target.compraId, {
        criterioSplit: apiCriterio,
        alocacoes: finalAllocations.map((a) => ({
          projeto_id: a.projetoId,
          valor_alocado: a.valorAlocado,
          percentual_alocado: a.percentualAlocado,
        })),
        itensAlocacoes:
          criterio === 'por_item'
            ? (target.itens || []).map((it) => ({
                item_compra_id: it.id,
                projeto_id: itemFaseMap[it.id] || obrasCliente[0]?.id || '',
              }))
            : [],
      });

      if (apiRes && Array.isArray(apiRes.alocacoes) && apiRes.alocacoes.length > 0) {
        finalAllocations = apiRes.alocacoes.map((a: any) => ({
          id: a.id,
          compraId: a.compra_id,
          projetoId: a.projeto_id,
          projetoNome: a.projeto_nome,
          codigoObra: a.codigo_obra,
          criterioSplit: a.criterio_split,
          percentualAlocado: Number(a.percentual_alocado),
          valorAlocado: Number(a.valor_alocado),
          observacoes: a.observacoes,
        }));
      }

      onSplitSaved(
        target.compraId,
        finalAllocations.length === 1 ? 'unico' : criterio,
        finalAllocations
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.detail || err?.message || 'Não foi possível salvar o rateio no servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#0b101d] border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-900/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center">
              <Split className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                Ratear Nota Fiscal entre Fases do Cliente (Split)
              </h3>
              <p className="text-xs text-slate-400">
                {target.fornecedorNome} · NF {target.numeroNotaFiscal || 'S/N'} ·{' '}
                <strong className="text-amber-400 font-mono">R$ {formatBRL(totalNf)}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Seletor de Critério + Botão Dividir Igual */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="bg-slate-900 p-1 rounded-xl border border-slate-800 inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCriterio('valor_manual')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  criterio === 'valor_manual'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <DollarSign className="w-3.5 h-3.5" />
                Por Valor (R$)
              </button>
              <button
                type="button"
                onClick={() => setCriterio('percentual')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  criterio === 'percentual'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Percent className="w-3.5 h-3.5" />
                Por Percentual (%)
              </button>
              {target.itens && target.itens.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCriterio('por_item')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                    criterio === 'por_item'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                  Por Item ({target.itens.length})
                </button>
              )}
            </div>

            {criterio !== 'por_item' && (
              <button
                type="button"
                onClick={handleDividirIgual}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
              >
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                Dividir Igual ({obrasCliente.length} fases)
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/70 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Modo Valor / Percentual */}
          {criterio !== 'por_item' && (
            <div className="space-y-2.5">
              {obrasCliente.map((obra) => {
                const val = Number(valoresMap[obra.id] || 0);
                const pct = Number(pctsMap[obra.id] || 0);
                const previewPct = totalNf > 0 ? (val / totalNf) * 100 : 0;
                const previewVal = (totalNf * pct) / 100;

                return (
                  <div
                    key={obra.id}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {obra.codigoObra && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-400">
                            {obra.codigoObra}
                          </span>
                        )}
                        <span className="text-xs font-bold text-white truncate">{obra.nome}</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {criterio === 'valor_manual'
                          ? `${previewPct.toFixed(1)}% da NF`
                          : `Equivalente a R$ ${formatBRL(previewVal)}`}
                      </span>
                    </div>

                    {criterio === 'valor_manual' ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-400">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={val}
                          onChange={(e) =>
                            setValoresMap({
                              ...valoresMap,
                              [obra.id]: parseFloat(e.target.value) || 0,
                            })
                          }
                          className="w-32 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right text-xs font-mono font-bold text-amber-300 outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const reset: Record<string, number> = {};
                            obrasCliente.forEach((o) => {
                              reset[o.id] = o.id === obra.id ? totalNf : 0;
                            });
                            setValoresMap(reset);
                          }}
                          className="text-[10px] font-mono px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          100%
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={pct}
                          onChange={(e) =>
                            setPctsMap({
                              ...pctsMap,
                              [obra.id]: parseFloat(e.target.value) || 0,
                            })
                          }
                          className="w-24 accent-amber-400"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={pct}
                          onChange={(e) =>
                            setPctsMap({
                              ...pctsMap,
                              [obra.id]: parseFloat(e.target.value) || 0,
                            })
                          }
                          className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-right text-xs font-mono font-bold text-amber-300 outline-none focus:border-amber-400"
                        />
                        <span className="text-xs font-mono text-slate-400">%</span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Barra de conferência da soma */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between text-xs font-mono">
                {criterio === 'valor_manual' ? (
                  <>
                    <span className="text-slate-400">
                      Alocado: <strong className="text-white">R$ {formatBRL(somaValores)}</strong> / R$ {formatBRL(totalNf)}
                    </span>
                    <span
                      className={`font-bold ${
                        Math.abs(diffValor) <= 0.02 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {Math.abs(diffValor) <= 0.02
                        ? 'Fechado (R$ 0,00)'
                        : `Diferença: R$ ${formatBRL(diffValor)}`}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-slate-400">
                      Soma Percentual: <strong className="text-white">{somaPcts.toFixed(1)}%</strong> / 100.0%
                    </span>
                    <span
                      className={`font-bold ${
                        Math.abs(diffPct) <= 0.1 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {Math.abs(diffPct) <= 0.1 ? 'Fechado (100%)' : `Restante: ${diffPct.toFixed(1)}%`}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Modo Por Item */}
          {criterio === 'por_item' && target.itens && (
            <div className="space-y-3">
              <div className="border border-slate-800 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Item da NF</th>
                      <th className="py-2 px-3 text-right">Subtotal</th>
                      <th className="py-2 px-3">Fase Destino</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {target.itens.map((it) => (
                      <tr key={it.id} className="bg-slate-900/40">
                        <td className="py-2 px-3 text-slate-200">{it.descricao}</td>
                        <td className="py-2 px-3 text-right font-mono text-amber-300 tabular-nums">
                          R$ {formatBRL(it.subtotal)}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={itemFaseMap[it.id] || obrasCliente[0]?.id || ''}
                            onChange={(e) =>
                              setItemFaseMap({ ...itemFaseMap, [it.id]: e.target.value })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white outline-none focus:border-amber-400"
                          >
                            {obrasCliente.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.codigoObra ? `[${o.codigoObra}] ` : ''}{o.nome}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5">
                <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">
                  Prévia do Rateio (com frete/desconto proporcionais)
                </span>
                {porItemPreview.map((p) => (
                  <div key={p.projetoId} className="flex justify-between text-xs font-mono">
                    <span className="text-slate-300">
                      {p.codigoObra ? `[${p.codigoObra}] ` : ''}{p.projetoNome}
                    </span>
                    <span className="text-emerald-400 font-bold tabular-nums">
                      R$ {formatBRL(p.valorAlocado)} ({p.percentualAlocado.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-800 bg-slate-900/50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleConfirm}
            className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{saving ? 'Salvando...' : 'Aplicar Split nas Fases'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
