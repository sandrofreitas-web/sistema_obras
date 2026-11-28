import React, { useMemo, useState } from 'react';
import {
  DollarSign,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Hammer,
  Layers,
  Receipt,
  CreditCard,
  Clock,
  Split,
  RotateCcw,
  Package,
} from 'lucide-react';
import { Projeto, CompraReal } from '../types';
import { PaymentConditionControl } from './PaymentConditionControl';
import { NfItensExpandPanel } from './NfItensExpandPanel';
import {
  buildCronogramaDesembolso,
  CondicaoPagamento,
  getCompraSignedValue,
  getCompraDesembolsoLiquido,
} from '../utils/paymentSchedule';
import { apiService } from '../services/apiService';

interface ExecutiveDashboardScreenProps {
  project: Projeto | null;
  obras?: Projeto[];
  onOpenPrintBudget: () => void;
  onNavigateTab: (tabId: any) => void;
  onProjectUpdated?: (project: Projeto) => void;
  onOpenSplitModal?: (compra: CompraReal) => void;
  onOpenDevolucaoModal?: (compra: CompraReal, itemCompraId?: string) => void;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDateBR = (iso?: string) => {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return iso;
};

export const ExecutiveDashboardScreen: React.FC<ExecutiveDashboardScreenProps> = ({
  project,
  obras = [],
  onNavigateTab,
  onProjectUpdated,
  onOpenSplitModal,
  onOpenDevolucaoModal,
}) => {
  const [expandedCompraIds, setExpandedCompraIds] = useState<Record<string, boolean>>({});
  const toggleExpandCompra = (id: string) =>
    setExpandedCompraIds((prev) => ({ ...prev, [id]: !prev[id] }));
  // Lista de compras reais isolada por obra ativa
  const comprasReaisCompletas: CompraReal[] = useMemo(() => {
    return project?.compras || [];
  }, [project]);

  // Valores consolidados da obra ativa
  const maoObraContratada = project?.orcamentoMaoObra || 0;
  const totalRealizado = useMemo(
    () => comprasReaisCompletas.reduce((acc, c) => acc + getCompraSignedValue(c), 0),
    [comprasReaisCompletas]
  );
  // Card Comprometido = valor do realizado
  const valorComprometido = totalRealizado;
  const custoComposto = maoObraContratada + totalRealizado;
  const pctMaoObra = custoComposto > 0 ? (maoObraContratada / custoComposto) * 100 : 0;
  const pctMateriais = custoComposto > 0 ? (totalRealizado / custoComposto) * 100 : 0;

  // Avanço físico calculado a partir das etapas reais da obra
  const etapas = project?.etapas || [];
  const avancoFisicoMedio = useMemo(() => {
    if (etapas.length === 0) return 0;
    return Math.round(
      etapas.reduce((acc, e) => acc + (e.percentualAvanco || 0), 0) / etapas.length
    );
  }, [etapas]);
  const etapasConcluidas = etapas.filter((e) => e.percentualAvanco === 100 || e.status === 'concluida').length;

  // Cronograma de desembolso derivado diretamente da forma/condição de pagamento das compras
  const cronogramaDesembolso = useMemo(
    () => buildCronogramaDesembolso(comprasReaisCompletas),
    [comprasReaisCompletas]
  );

  const handlePaymentUpdate = (
    compraId: string,
    updates: {
      formaPagamento: CompraReal['formaPagamento'];
      condicaoPagamento: CondicaoPagamento;
      quantidadeParcelas: number;
    }
  ) => {
    if (!project || !onProjectUpdated) return;

    const updatedCompras = (project.compras || []).map((c) =>
      c.id === compraId
        ? {
            ...c,
            formaPagamento: updates.formaPagamento,
            condicaoPagamento: updates.condicaoPagamento,
            quantidadeParcelas: updates.quantidadeParcelas,
          }
        : c
    );

    onProjectUpdated({
      ...project,
      compras: updatedCompras,
      atualizadoEm: new Date().toISOString(),
    });

    void apiService.updateCompraPagamento(compraId, updates);
  };

  const statusLabel =
    project?.status === 'em_andamento'
      ? 'Obra em Andamento'
      : project?.status === 'concluido'
      ? 'Obra Concluída'
      : project?.status === 'pausado'
      ? 'Obra Pausada'
      : 'Em Planejamento';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header / Contexto da Obra */}
      <div className="bg-gradient-to-br from-[#0c1222] to-[#070b14] border border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {statusLabel}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              Início: {formatDateBR(project?.dataInicio)} | Previsão: {formatDateBR(project?.dataPrevisao)}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            {project?.nome || 'Selecione uma obra'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Cockpit Executivo Físico-Financeiro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigateTab('etapas')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 text-xs font-bold transition-colors"
          >
            <Hammer className="w-3.5 h-3.5 text-amber-400" />
            <span>Cronograma Físico</span>
          </button>
          <button
            onClick={() => onNavigateTab('execucao')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition-all active:scale-95"
          >
            <Receipt className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Gerenciar Compras & NFs</span>
          </button>
        </div>
      </div>

      {/* Grid de KPIs Executivos Físico-Financeiros (Comprometido = Realizado, Mão de Obra, Avanço Físico) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Comprometido (= Valor do Realizado) */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Comprometido (Realizado)
            </span>
            <DollarSign className="w-5 h-5 text-amber-400" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-black text-amber-400 tracking-tight">
            R$ {formatBRL(valorComprometido)}
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono">
            <span>{comprasReaisCompletas.length} NF(s) / compras realizadas</span>
            <span className="font-bold text-amber-400 tabular-nums">{pctMateriais.toFixed(1)}%</span>
          </div>
        </div>

        {/* Card 2: Mão de Obra */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Mão de Obra{project?.mestreObra ? ` · ${project.mestreObra}` : ''}
            </span>
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-black text-slate-100 tracking-tight">
            R$ {formatBRL(maoObraContratada)}
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono">
            <span>Participação no Custo:</span>
            <span className="font-bold text-emerald-400 tabular-nums">{pctMaoObra.toFixed(1)}%</span>
          </div>
        </div>

        {/* Card 3: Avanço Físico */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Avanço Físico da Obra
            </span>
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-black text-emerald-400 tracking-tight">
            {avancoFisicoMedio}%
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono">
            <span>Etapas Concluídas:</span>
            <span className="font-bold text-slate-200 tabular-nums">
              {etapasConcluidas} / {etapas.length}
            </span>
          </div>
        </div>
      </div>

      {/* Painel Físico-Financeiro: Avanço Físico por Etapa + Mix Físico-Financeiro */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Avanço Físico por Etapa (2 colunas) */}
        <div className="lg:col-span-2 bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Hammer className="w-5 h-5 text-amber-400" />
                <span>Execução Física por Etapa</span>
              </h2>
              <p className="text-xs text-slate-400">
                Progresso real registrado no canteiro por frente de serviço.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-amber-400 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              Média: {avancoFisicoMedio}%
            </span>
          </div>

          {etapas.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
              <Clock className="w-6 h-6 mx-auto mb-2 opacity-40" />
              Nenhuma etapa cadastrada para esta obra ainda.
            </div>
          ) : (
            <div className="space-y-3.5">
              {etapas.map((etapa) => {
                const pct = Math.min(100, Math.max(0, etapa.percentualAvanco || 0));
                const isDone = pct === 100 || etapa.status === 'concluida';
                return (
                  <div key={etapa.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-200 truncate" title={etapa.nome}>
                        {etapa.nome}
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums flex-shrink-0 ${
                          isDone ? 'text-emerald-400' : pct > 0 ? 'text-amber-400' : 'text-slate-500'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-900 border border-slate-800 rounded-full h-2.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isDone
                            ? 'bg-emerald-500'
                            : pct > 0
                            ? 'bg-amber-400'
                            : 'bg-slate-700'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mix Físico-Financeiro (1 coluna) */}
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2 mb-1">
              <Layers className="w-5 h-5 text-amber-400" />
              <span>Composição Físico-Financeira</span>
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Mão de obra contratada vs realizado em compras/NFs.
            </p>

            <div className="space-y-4 font-mono">
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-slate-300 font-sans font-semibold">
                    Mão de Obra ({pctMaoObra.toFixed(1)}%)
                  </span>
                  <span className="text-emerald-400 tabular-nums">R$ {formatBRL(maoObraContratada)}</span>
                </div>
                <div className="w-full bg-slate-900 border border-slate-800 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all"
                    style={{ width: `${Math.min(100, pctMaoObra)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-slate-300 font-sans font-semibold">
                    Materiais / NFs ({pctMateriais.toFixed(1)}%)
                  </span>
                  <span className="text-amber-400 tabular-nums">R$ {formatBRL(totalRealizado)}</span>
                </div>
                <div className="w-full bg-slate-900 border border-slate-800 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-amber-400 h-full rounded-full transition-all"
                    style={{ width: `${Math.min(100, pctMateriais)}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-sans font-semibold">Total Geral (MO + Realizado)</span>
                <span className="font-black text-white tabular-nums">R$ {formatBRL(custoComposto)}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/80">
            <button
              onClick={() => onNavigateTab('plantas')}
              className="w-full flex items-center justify-between text-xs font-bold text-slate-300 hover:text-amber-400 py-1 transition-colors"
            >
              <span>Ver Pranchas de Engenharia</span>
              <ChevronRight className="w-4 h-4 text-amber-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Tabela Executiva de Compras e Notas Fiscais Homologadas */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Receipt className="w-5 h-5 text-amber-400" />
              <span>Compras e Notas Fiscais ({comprasReaisCompletas.length} registros)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Total realizado em compras e NFs:{' '}
              <strong className="text-white font-mono tabular-nums">R$ {formatBRL(totalRealizado)}</strong>.
              Ajuste a forma de pagamento (À vista / Em n vezes) para recalcular o cronograma de desembolso.
            </p>
          </div>
        </div>

        {comprasReaisCompletas.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
            Nenhuma compra ou nota fiscal registrada para esta obra ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Fornecedor</th>
                  <th className="py-2.5 px-3">Documento Fiscal</th>
                  <th className="py-2.5 px-3">Itens Principais</th>
                  <th className="py-2.5 px-3">Forma de Pagamento (À vista / n vezes)</th>
                  <th className="py-2.5 px-3 text-right">Valor Total</th>
                  <th className="py-2.5 px-3 text-center">Status / Split</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {comprasReaisCompletas.map((f, i) => {
                  const isRateada = Boolean(f.isSplit || (f.alocacoes && f.alocacoes.length > 1));
                  const isDevolucaoDoc = f.tipoDocumento === 'devolucao_credito';
                  const signedVal = getCompraSignedValue(f);
                  const credUtilizado = Number(f.creditoUtilizado || 0);
                  const desembolsoLiq = getCompraDesembolsoLiquido(f);
                  const isExpanded = Boolean(expandedCompraIds[f.id]);
                  const itensCount = f.itensFaturados?.length || 0;
                  return (
                    <React.Fragment key={f.id || i}>
                    <tr className={`transition-colors ${isExpanded ? 'bg-slate-800/40' : 'hover:bg-slate-800/30'}`}>
                      <td className="py-3 px-3 font-mono text-slate-400 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpandCompra(f.id)}
                          className="inline-flex items-center gap-1.5 text-slate-300 hover:text-amber-400 transition-colors"
                          title="Abrir / recolher itens desta NF"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>{formatDateBR(f.data)}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-bold text-white">{f.fornecedorLoja}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-amber-400 whitespace-nowrap">
                        {f.numeroNotaFiscal || 'Recibo'}
                      </td>
                      <td
                        className="py-3 px-3 max-w-xs text-slate-300"
                        title={f.descricao || f.observacoes}
                      >
                        <div className={`truncate ${isDevolucaoDoc ? 'text-rose-300' : ''}`}>{f.descricao}</div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <button
                            type="button"
                            onClick={() => toggleExpandCompra(f.id)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                              isExpanded
                                ? 'bg-amber-400 text-slate-950 border-amber-400 font-bold'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-400/50 hover:text-amber-300'
                            }`}
                          >
                            <Package className="w-2.5 h-2.5" />
                            <span>{itensCount > 0 ? `Abrir itens (${itensCount})` : 'Ver detalhes'}</span>
                          </button>
                          {isDevolucaoDoc && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                              DEVOLUÇÃO / CRÉDITO
                            </span>
                          )}
                          {(f.statusFiscal === 'devolvida_credito' || f.statusFiscal === 'estornada') && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                              Devolvida ({f.statusFiscal === 'devolvida_credito' ? 'Crédito' : 'Estorno'})
                            </span>
                          )}
                          {f.statusFiscal === 'devolvida_parcial' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                              Devolvida Parcial
                            </span>
                          )}
                          {credUtilizado > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                              Crédito abatido: R$ {formatBRL(credUtilizado)} • Caixa: R$ {formatBRL(desembolsoLiq)}
                            </span>
                          )}
                          {isRateada && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-[10px] font-mono text-amber-300">
                              Split {(f.percentualAlocado ?? 0).toFixed(0)}% desta fase (de R$ {formatBRL(f.valorTotalNf || f.valorTotal)})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {isDevolucaoDoc ? (
                          <span className="text-[10px] font-mono text-slate-500">Crédito / Abatimento</span>
                        ) : (
                          <PaymentConditionControl
                            compra={f}
                            onChange={(updates) => handlePaymentUpdate(f.id, updates)}
                          />
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-black whitespace-nowrap ${
                          signedVal < 0 ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        {signedVal < 0 ? `- R$ ${formatBRL(Math.abs(signedVal))}` : `R$ ${formatBRL(signedVal)}`}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border font-mono ${
                              isDevolucaoDoc
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            }`}
                          >
                            {isDevolucaoDoc
                              ? 'Crédito'
                              : f.status === 'pago'
                              ? 'Pago'
                              : f.status === 'agendado'
                              ? 'Agendado'
                              : 'Pendente'}
                          </span>
                          {!isDevolucaoDoc && onOpenSplitModal && (
                            <button
                              type="button"
                              onClick={() => onOpenSplitModal(f)}
                              title="Ratear esta NF entre fases do cliente"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 hover:bg-amber-400 hover:text-slate-950 text-amber-400 border border-amber-400/30 transition-colors"
                            >
                              <Split className="w-3 h-3" />
                              Ratear
                            </button>
                          )}
                          {!isDevolucaoDoc &&
                            onOpenDevolucaoModal &&
                            f.statusFiscal !== 'devolvida_credito' &&
                            f.statusFiscal !== 'estornada' && (
                            <button
                              type="button"
                              onClick={() => onOpenDevolucaoModal(f)}
                              title="Registrar devolução e gerar crédito"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 hover:bg-rose-500 hover:text-white text-rose-400 border border-rose-500/30 transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Devolver
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <NfItensExpandPanel
                        compra={f}
                        obras={obras}
                        colSpan={7}
                        onDevolverItem={onOpenDevolucaoModal}
                      />
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cronograma de Desembolso (Resultado da Forma de Pagamento) */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-amber-400" />
              <span>Cronograma de Desembolso</span>
            </h2>
            <p className="text-xs text-slate-400">
              Fluxo mensal calculado automaticamente a partir da forma e condição de pagamento de cada compra/NF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-bold">
              À vista: R$ {formatBRL(cronogramaDesembolso.totalAVista)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold">
              Parcelado: R$ {formatBRL(cronogramaDesembolso.totalParcelado)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-black">
              Total: R$ {formatBRL(cronogramaDesembolso.totalGeral)}
            </span>
          </div>
        </div>

        {cronogramaDesembolso.meses.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
            Sem lançamentos de pagamento para projetar o cronograma de desembolso.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {cronogramaDesembolso.meses.map((mes) => (
              <div
                key={mes.mesChave}
                className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between space-y-2.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold text-slate-300 uppercase tracking-tight">
                      {mes.mesLabel}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {mes.parcelas.length} lanc.
                    </span>
                  </div>
                  <div className="text-lg font-mono tabular-nums font-black text-amber-400 mt-1">
                    R$ {formatBRL(mes.valorTotal)}
                  </div>
                  {(mes.valorAVista > 0 || mes.valorParcelado > 0) && (
                    <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 mt-1">
                      {mes.valorAVista > 0 && (
                        <span className="text-emerald-400">À vista: R$ {formatBRL(mes.valorAVista)}</span>
                      )}
                      {mes.valorParcelado > 0 && (
                        <span className="text-amber-300">Parc.: R$ {formatBRL(mes.valorParcelado)}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-800/80 pt-2 space-y-1 max-h-28 overflow-y-auto">
                  {mes.parcelas.map((p, idx) => (
                    <div
                      key={`${p.compraId}-${p.numeroParcela}-${idx}`}
                      className="flex items-center justify-between gap-2 text-[10px] text-slate-400"
                      title={`${p.fornecedorLoja} (${p.numeroNotaFiscal || 'S/N'}) - ${p.descricao}`}
                    >
                      <span className="truncate">
                        {p.fornecedorLoja}{' '}
                        <span className="text-slate-500 font-mono">
                          {p.condicaoPagamento === 'a_vista'
                            ? '(À vista)'
                            : `(${p.numeroParcela}/${p.totalParcelas})`}
                        </span>
                      </span>
                      <span className="font-mono text-slate-200 tabular-nums flex-shrink-0">
                        R$ {formatBRL(p.valorParcela)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
