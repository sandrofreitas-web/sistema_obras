import React, { useMemo, useState } from 'react';
import { Package, RotateCcw, Search, Layers, CheckCircle2, AlertCircle, ChevronDown } from 'lucide-react';
import { CompraReal, Projeto } from '../types';

interface NfItensExpandPanelProps {
  compra: CompraReal;
  obras?: Projeto[];
  colSpan: number;
  onDevolverItem?: (compra: CompraReal, itemCompraId: string) => void;
  onChangeItemFase?: (compra: CompraReal, itemCompraId: string, projetoId: string) => Promise<void> | void;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const NfItensExpandPanel: React.FC<NfItensExpandPanelProps> = ({
  compra,
  obras = [],
  colSpan,
  onDevolverItem,
  onChangeItemFase,
}) => {
  const [search, setSearch] = useState('');
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const itens = compra.itensFaturados || [];
  const isDevolucaoDoc = compra.tipoDocumento === 'devolucao_credito';

  const obraMap = useMemo(() => {
    const m = new Map<string, Projeto>();
    obras.forEach((o) => m.set(o.id, o));
    return m;
  }, [obras]);

  const filteredItens = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return itens;
    return itens.filter((it) => {
      const faseNome = obraMap.get(it.projetoIdDestino || compra.projetoId)?.nome || '';
      return (
        it.descricao.toLowerCase().includes(q) ||
        faseNome.toLowerCase().includes(q)
      );
    });
  }, [itens, search, obraMap, compra.projetoId]);

  const renderFaseBadge = (projetoId?: string) => {
    const pid = projetoId || compra.projetoId;
    const obra = pid ? obraMap.get(pid) : undefined;
    const label = obra
      ? `${obra.codigoObra ? `${obra.codigoObra} · ` : ''}${obra.nome.replace(/^(\d+ª Fase:\s*)/i, '').split('—')[0].trim()}`
      : pid || 'Fase não vinculada';

    const isObra2 = obra?.codigoObra === 'OBRA-02' || pid === 'proj-icenv-masculino';
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border max-w-[200px] truncate ${
          isObra2
            ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
            : 'bg-amber-400/10 text-amber-300 border-amber-400/30'
        }`}
        title={obra?.nome || pid}
      >
        <Layers className="w-2.5 h-2.5 flex-shrink-0" />
        <span className="truncate">{label}</span>
      </span>
    );
  };

  return (
    <tr className="bg-[#060911]/95">
      <td colSpan={colSpan} className="px-4 py-3 border-y border-slate-800/90">
        <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-3 space-y-2.5">
          {/* Header interno */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <Package className="w-4 h-4 text-amber-400" />
              <span className="font-bold text-white">
                Itens da NF {compra.numeroNotaFiscal || compra.id} ({itens.length})
              </span>
              {Number(compra.valorFrete || 0) > 0 && (
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-300">
                  Frete realizado: R$ {formatBRL(Number(compra.valorFrete || 0))}
                </span>
              )}
              {Number(compra.valorDesconto || 0) > 0 && (
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-emerald-300">
                  Desconto geral: - R$ {formatBRL(Number(compra.valorDesconto || 0))}
                </span>
              )}
            </div>

            {itens.length > 5 && (
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar item ou fase..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1 text-[11px] text-white outline-none focus:border-amber-400"
                />
              </div>
            )}
          </div>

          {itens.length === 0 ? (
            <div className="py-4 px-3 rounded-lg bg-slate-950/70 border border-dashed border-slate-800 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>
                Esta NF não possui discriminação por item cadastrada no banco (lançamento consolidado).
              </span>
              {renderFaseBadge(compra.projetoId)}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800/80 rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5">Descrição do Item</th>
                    <th className="py-2 px-2.5">Fase Alocada</th>
                    <th className="py-2 px-2 text-right">Qtd</th>
                    <th className="py-2 px-2 text-right">Unit.</th>
                    <th className="py-2 px-2 text-right">Subtotal</th>
                    <th className="py-2 px-2.5 text-center">Status do Item</th>
                    <th className="py-2 px-2.5 text-center">Devolução / Troca</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 bg-[#090d16]">
                  {filteredItens.map((it, idx) => {
                    const qtdComp = Number(it.quantidade || 0);
                    const qtdDev = Number(it.qtdDevolvida || 0);
                    const qtdDisp =
                      it.qtdDisponivelDevolucao !== undefined
                        ? Number(it.qtdDisponivelDevolucao)
                        : Math.max(0, qtdComp - qtdDev);
                    const statusItem =
                      it.statusItemCompra ||
                      (qtdDev <= 0 ? 'ativo' : qtdDisp <= 0.01 ? 'devolvido' : 'devolvido_parcial');
                    const isTotalDevolvido = statusItem === 'devolvido';
                    const isParcial = statusItem === 'devolvido_parcial';

                    return (
                      <tr
                        key={it.id || idx}
                        className={`transition-colors ${
                          isTotalDevolvido
                            ? 'bg-rose-950/15 text-slate-500'
                            : isParcial
                            ? 'bg-amber-950/10 text-slate-200'
                            : 'hover:bg-slate-800/30 text-slate-200'
                        }`}
                      >
                        <td className="py-2 px-2.5">
                          <div
                            className={`font-medium ${
                              isTotalDevolvido ? 'line-through text-slate-400' : 'text-slate-100'
                            }`}
                          >
                            {it.descricao}
                          </div>
                          {it.itemProjetoIdSugerido && (
                            <span className="text-[9px] font-mono text-sky-400/80">
                              Vinculado à WBS ({it.itemProjetoIdSugerido})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5">
                          {obras.length > 1 && !isDevolucaoDoc && it.id && onChangeItemFase ? (
                            <div className="relative inline-block w-full max-w-[210px]">
                              <select
                                value={it.projetoIdDestino || compra.projetoId || ''}
                                disabled={savingItemId === it.id}
                                onChange={async (e) => {
                                  const nextPid = e.target.value;
                                  if (!nextPid || !it.id) return;
                                  setSavingItemId(it.id);
                                  try {
                                    await onChangeItemFase(compra, it.id, nextPid);
                                  } finally {
                                    setSavingItemId(null);
                                  }
                                }}
                                title="Alterar fase alocada deste item (recalcula rateio da NF)"
                                className={`w-full h-7 appearance-none rounded-md border pl-2 pr-6 text-[10px] font-mono outline-none cursor-pointer truncate transition-colors disabled:opacity-50 ${
                                  (obraMap.get(it.projetoIdDestino || compra.projetoId)?.codigoObra === 'OBRA-02' ||
                                    (it.projetoIdDestino || compra.projetoId) === 'proj-icenv-masculino')
                                    ? 'bg-sky-500/10 text-sky-300 border-sky-500/30 focus:border-sky-400'
                                    : 'bg-amber-400/10 text-amber-300 border-amber-400/30 focus:border-amber-400'
                                }`}
                              >
                                {obras.map((o) => {
                                  const shortNome = o.nome
                                    .replace(/^(\d+ª Fase:\s*)/i, '')
                                    .split('—')[0]
                                    .trim();
                                  return (
                                    <option key={o.id} value={o.id} className="bg-[#0b0f19] text-white">
                                      {o.codigoObra ? `${o.codigoObra} · ` : ''}
                                      {shortNome}
                                    </option>
                                  );
                                })}
                              </select>
                              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                          ) : (
                            renderFaseBadge(it.projetoIdDestino)
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          <div>
                            {qtdComp} {it.unidade || 'un'}
                          </div>
                          {qtdDev > 0 && (
                            <div className="text-[9px] text-rose-300">
                              ({qtdDev} dev · {qtdDisp} disp)
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          R$ {formatBRL(it.valorUnitario)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">
                          <span className={isTotalDevolvido ? 'line-through text-rose-400/70' : 'text-white'}>
                            R$ {formatBRL(it.valorTotal)}
                          </span>
                          {Number(it.valorDevolvido || 0) > 0 && (
                            <div className="text-[9px] text-rose-300 font-normal">
                              - R$ {formatBRL(Number(it.valorDevolvido || 0))} dev.
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {isDevolucaoDoc ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                              Crédito / Dev.
                            </span>
                          ) : isTotalDevolvido ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-mono font-bold text-rose-300">
                              <AlertCircle className="w-3 h-3" />
                              Devolvido / Troca
                            </span>
                          ) : isParcial ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono font-bold text-amber-300">
                              Dev. Parcial
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Ativo na Obra
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {!isDevolucaoDoc && qtdDisp > 0 && it.id && onDevolverItem ? (
                            <button
                              type="button"
                              onClick={() => onDevolverItem(compra, it.id!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-[10px] font-bold transition-colors"
                              title="Devolver este item e gerar crédito proporcional para troca"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Devolver / Trocar</span>
                            </button>
                          ) : isTotalDevolvido ? (
                            <span className="text-[10px] font-mono text-slate-500">Crédito gerado</span>
                          ) : (
                            <span className="text-[10px] font-mono text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
};
