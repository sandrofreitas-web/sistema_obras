import React, { useEffect, useMemo, useState } from 'react';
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
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Sparkles,
  Check,
  FileDown,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Cliente, Projeto, CompraReal, EtapaObra, ConciliacaoFaseResponse } from '../types';
import { PaymentConditionControl } from './PaymentConditionControl';
import { NfItensExpandPanel } from './NfItensExpandPanel';
import {
  buildCronogramaDesembolso,
  CondicaoPagamento,
  getCompraSignedValue,
  getCompraDesembolsoLiquido,
} from '../utils/paymentSchedule';
import { apiService } from '../services/apiService';
import { useRelatorioExecutivo } from '../hooks/useObraQueries';
import {
  STAGE_TEMPLATES,
  StageTemplateKey,
  buildEtapasFromTemplate,
  calcAvancoFisicoObra,
  createEtapaId,
  deriveEtapaStatusFromProgress,
  deriveProgressFromEtapaStatus,
} from '../utils/etapasUtils';

interface ExecutiveDashboardScreenProps {
  project: Projeto | null;
  activeCliente?: Cliente | null;
  obras?: Projeto[];
  conciliacaoData?: ConciliacaoFaseResponse | null;
  editModeEnabled?: boolean;
  onOpenPrintBudget: () => void;
  onNavigateTab: (tabId: any) => void;
  onProjectUpdated?: (project: Projeto) => void;
  onOpenSplitModal?: (compra: CompraReal) => void;
  onOpenDevolucaoModal?: (compra: CompraReal, itemCompraId?: string) => void;
  onChangeItemFase?: (compra: CompraReal, itemCompraId: string, projetoId: string) => Promise<void> | void;
  onConciliacaoChanged?: () => void;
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
  activeCliente,
  obras = [],
  conciliacaoData = null,
  editModeEnabled = true,
  onNavigateTab,
  onProjectUpdated,
  onOpenSplitModal,
  onOpenDevolucaoModal,
  onChangeItemFase,
  onConciliacaoChanged,
}) => {
  const conciliacao = conciliacaoData;
  const [expandedCompraIds, setExpandedCompraIds] = useState<Record<string, boolean>>({});
  const toggleExpandCompra = (id: string) =>
    setExpandedCompraIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const [isEditingStages, setIsEditingStages] = useState(false);
  const [newStageNome, setNewStageNome] = useState('');
  const [newStageInicio, setNewStageInicio] = useState('');
  const [newStageFim, setNewStageFim] = useState('');

  // Escopo do Relatório Executivo Unificado & Exportação PDF
  const clientObras = useMemo(
    () => (obras && obras.length > 0 ? obras : project ? [project] : []),
    [obras, project]
  );
  const [selectedPhaseIds, setSelectedPhaseIds] = useState<string[]>(() =>
    project?.id ? [project.id] : []
  );
  const [relatorioVisao, setRelatorioVisao] = useState<'executiva' | 'analitica'>('executiva');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (project?.id) {
      setSelectedPhaseIds([project.id]);
    } else {
      setSelectedPhaseIds([]);
    }
    setPdfError(null);
  }, [project?.id]);

  const resolvedClienteId = activeCliente?.id || project?.clienteId || null;
  const relatorioQuery = useRelatorioExecutivo({
    clienteId: resolvedClienteId,
    projetoIds: selectedPhaseIds,
    visao: relatorioVisao,
    enabled: selectedPhaseIds.length > 0,
  });

  const togglePhaseInReport = (pid: string) => {
    setSelectedPhaseIds((prev) => {
      if (prev.includes(pid)) {
        if (prev.length === 1) return prev; // manter ao menos 1 fase selecionada
        return prev.filter((x) => x !== pid);
      }
      return [...prev, pid];
    });
  };

  const handleDownloadPdf = async () => {
    if (selectedPhaseIds.length === 0) return;
    setPdfError(null);
    setDownloadingPdf(true);
    try {
      await apiService.downloadRelatorioExecutivoPdf({
        clienteId: resolvedClienteId,
        projetoIds: selectedPhaseIds,
        visao: relatorioVisao,
      });
    } catch (err: any) {
      setPdfError(err?.detail || err?.message || 'Falha ao gerar o relatório PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };
  // Lista de compras reais isolada por obra ativa
  const comprasReaisCompletas: CompraReal[] = useMemo(() => {
    return project?.compras || [];
  }, [project]);

  // Valores consolidados da obra ativa (prioriza soma rateada real dos serviços da fase quando carregados)
  const servicosDaFase = useMemo(
    () => (project?.servicos || []).filter((s) => s.status !== 'cancelado'),
    [project?.servicos]
  );
  const maoObraContratada =
    servicosDaFase.length > 0
      ? servicosDaFase.reduce((acc, s) => acc + (s.valorContratado || 0), 0)
      : project?.orcamentoMaoObra || 0;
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
  const etapas = useMemo(
    () => [...(project?.etapas || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)),
    [project?.etapas]
  );
  const avancoInfo = useMemo(() => calcAvancoFisicoObra(etapas), [etapas]);
  const avancoFisicoMedio = avancoInfo.percentual;
  const etapasConcluidas = etapas.filter((e) => e.percentualAvanco === 100 || e.status === 'concluida').length;
  const allowStageEdit = project?.permissaoEdicaoEtapas !== false;
  const canEditStages = Boolean(editModeEnabled && allowStageEdit && onProjectUpdated);

  const persistEtapasDashboard = (nextEtapas: EtapaObra[]) => {
    if (!project || !onProjectUpdated) return;
    const normalized = nextEtapas.map((et, idx) => ({ ...et, ordem: idx + 1 }));
    onProjectUpdated({
      ...project,
      etapas: normalized,
      atualizadoEm: new Date().toISOString(),
    });
  };

  const handleTogglePermissaoDashboard = () => {
    if (!project || !onProjectUpdated || !editModeEnabled) return;
    onProjectUpdated({
      ...project,
      permissaoEdicaoEtapas: !allowStageEdit,
      atualizadoEm: new Date().toISOString(),
    });
  };

  const handleUpdateEtapaDashboard = (etapaId: string, patch: Partial<EtapaObra>) => {
    const isMeasurementOnly =
      Object.keys(patch).every((k) => k === 'percentualAvanco' || k === 'status');
    if (isMeasurementOnly && (!editModeEnabled || !onProjectUpdated)) return;
    if (!isMeasurementOnly && !canEditStages) return;

    const next = etapas.map((et) => {
      if (et.id !== etapaId) return et;
      const merged = { ...et, ...patch };
      if (patch.percentualAvanco !== undefined && patch.status === undefined) {
        merged.percentualAvanco = Math.min(100, Math.max(0, Math.round(patch.percentualAvanco || 0)));
        merged.status = deriveEtapaStatusFromProgress(
          merged.percentualAvanco,
          et.status === 'pausada' && merged.percentualAvanco < 100 ? 'pausada' : undefined
        );
      } else if (patch.status !== undefined && patch.percentualAvanco === undefined) {
        merged.percentualAvanco = deriveProgressFromEtapaStatus(
          patch.status,
          et.percentualAvanco
        );
      }
      return merged;
    });
    persistEtapasDashboard(next);
  };

  const handleMoveEtapaDashboard = (index: number, delta: -1 | 1) => {
    if (!canEditStages) return;
    const target = index + delta;
    if (target < 0 || target >= etapas.length) return;
    const copy = [...etapas];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    persistEtapasDashboard(copy);
  };

  const handleDeleteEtapaDashboard = (etapaId: string) => {
    if (!canEditStages) return;
    persistEtapasDashboard(etapas.filter((et) => et.id !== etapaId));
  };

  const handleAddQuickEtapaDashboard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !canEditStages || !newStageNome.trim()) return;
    const nova: EtapaObra = {
      id: createEtapaId(),
      projetoId: project.id,
      nome: newStageNome.trim(),
      ordem: etapas.length + 1,
      percentualAvanco: 0,
      dataInicioEstimada: newStageInicio || undefined,
      dataFimEstimada: newStageFim || undefined,
      responsavel: project.mestreObra || undefined,
      status: 'nao_iniciada',
      fotosDiario: [],
    };
    persistEtapasDashboard([...etapas, nova]);
    setNewStageNome('');
    setNewStageInicio('');
    setNewStageFim('');
    setIsEditingStages(true);
  };

  const handleApplyTemplateDashboard = (templateKey: StageTemplateKey) => {
    if (!project || !canEditStages) return;
    const added = buildEtapasFromTemplate(
      project.id,
      templateKey,
      project.mestreObra,
      etapas.length
    );
    if (added.length === 0) return;
    persistEtapasDashboard([...etapas, ...added]);
    setIsEditingStages(true);
  };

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
            <span>Gerenciar Compras &amp; NFs</span>
          </button>
        </div>
      </div>

      {/* Painel Unificado: Relatório Executivo JSON + Exportação PDF A4 (ReportLab) */}
      <div className="bg-[#0b0f19] border border-amber-400/30 rounded-2xl p-5 sm:p-6 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <FileDown className="w-5 h-5 text-amber-400" />
                <span>Exportar Relatório Executivo (PDF)</span>
              </h2>
              {relatorioQuery.data && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    relatorioQuery.data.cabecalho.status_relatorio === 'FECHAMENTO'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {relatorioQuery.data.cabecalho.status_relatorio}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Consolidação oficial PostgreSQL (Previsto × Realizado, Serviços, NFs e Pendências/Créditos) sem bloqueio para acompanhamento.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternância Executiva / Analítica */}
            <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setRelatorioVisao('executiva')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                  relatorioVisao === 'executiva'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Visão Executiva
              </button>
              <button
                type="button"
                onClick={() => setRelatorioVisao('analitica')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                  relatorioVisao === 'analitica'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Visão Analítica Completa
              </button>
            </div>

            <button
              type="button"
              disabled={downloadingPdf || selectedPhaseIds.length === 0}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              <FileDown className="w-4 h-4 stroke-[2.5]" />
              <span>{downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF A4'}</span>
            </button>
          </div>
        </div>

        {/* Seleção livre de fases */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
          <span className="text-[11px] font-mono text-slate-400 mr-1">Fases no escopo:</span>
          {clientObras.map((ob) => {
            const checked = selectedPhaseIds.includes(ob.id);
            return (
              <label
                key={ob.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-200 font-semibold'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => togglePhaseInReport(ob.id)}
                  className="rounded border-slate-700 bg-slate-900 text-amber-400"
                />
                <span className="font-mono text-[10px]">
                  {ob.codigoObra ? `[${ob.codigoObra}]` : ''}
                </span>
                <span className="truncate max-w-[200px]">{ob.nome}</span>
              </label>
            );
          })}

          {clientObras.length > 1 && (
            <div className="flex items-center gap-1.5 ml-auto">
              {project?.id && (
                <button
                  type="button"
                  onClick={() => setSelectedPhaseIds([project.id])}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300"
                >
                  Somente fase atual
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPhaseIds(clientObras.map((o) => o.id))}
                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300"
              >
                Todas as fases ({clientObras.length})
              </button>
            </div>
          )}
        </div>

        {(relatorioQuery.isError || pdfError) && (
          <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              {pdfError ||
                (relatorioQuery.error as any)?.detail ||
                (relatorioQuery.error as any)?.message ||
                'Erro ao consultar consolidado executivo.'}
            </span>
            <button
              type="button"
              onClick={() => {
                setPdfError(null);
                void relatorioQuery.refetch();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-bold text-[11px]"
            >
              <RefreshCw className="w-3 h-3" />
              Tentar novamente
            </button>
          </div>
        )}

        {relatorioQuery.data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Materiais Realizado
              </span>
              <span className="text-sm font-mono font-black text-amber-400 tabular-nums">
                R$ {formatBRL(relatorioQuery.data.sumario_executivo.materiais_realizado_liquido)}
              </span>
              <span className="text-[10px] text-slate-500 block font-mono">
                Teto: R$ {formatBRL(relatorioQuery.data.sumario_executivo.materiais_orcado_teto)}
              </span>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Serviços Contratado / Pago
              </span>
              <span className="text-sm font-mono font-black text-emerald-400 tabular-nums">
                R$ {formatBRL(relatorioQuery.data.sumario_executivo.servicos_contratado)}
              </span>
              <span className="text-[10px] text-slate-500 block font-mono">
                Pago: R$ {formatBRL(relatorioQuery.data.sumario_executivo.servicos_pago)}
              </span>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Total Comprometido
              </span>
              <span className="text-sm font-mono font-black text-white tabular-nums">
                R$ {formatBRL(relatorioQuery.data.sumario_executivo.total_realizado_comprometido)}
              </span>
              <span className="text-[10px] text-slate-500 block font-mono">
                Orçado: R$ {formatBRL(relatorioQuery.data.sumario_executivo.total_orcado_global)}
              </span>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Pendências / Créditos
              </span>
              <span className="text-xs font-mono font-bold text-sky-300 tabular-nums block">
                {relatorioQuery.data.pendencias_e_ressalvas.itens_avulsos_sem_wbs.count} avulso(s) ·{' '}
                {relatorioQuery.data.notas_fiscais.length} NF(s)
              </span>
              <span className="text-[10px] text-slate-500 block font-mono">
                Créditos loja: R${' '}
                {formatBRL(relatorioQuery.data.pendencias_e_ressalvas.creditos_loja_cliente.saldo_total)}
              </span>
            </div>
          </div>
        )}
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
        <div className="lg:col-span-2 bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Hammer className="w-5 h-5 text-amber-400" />
                <span>Execução Física por Etapa</span>
              </h2>
              <p className="text-xs text-slate-400">
                Progresso real registrado por frente de serviço · {avancoInfo.isPonderado ? 'Média ponderada por peso' : 'Média aritmética'}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onProjectUpdated && (
                <button
                  type="button"
                  onClick={() => setIsEditingStages((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    isEditingStages
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700/80'
                  }`}
                >
                  {isEditingStages ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Concluir Edição</span>
                    </>
                  ) : (
                    <>
                      <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                      <span>Editar Etapas</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('etapas')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
              >
                <span>Cronograma</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono font-bold text-amber-400 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 tabular-nums">
                Média: {avancoFisicoMedio}%
              </span>
            </div>
          </div>

          {isEditingStages && !allowStageEdit && (
            <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-rose-400" />
                Estrutura travada (Baseline). Medições de % continuam liberadas.
              </span>
              {editModeEnabled && (
                <button
                  type="button"
                  onClick={handleTogglePermissaoDashboard}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-[11px] font-bold text-rose-100"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Liberar Edição</span>
                </button>
              )}
            </div>
          )}

          {etapas.length === 0 ? (
            <div className="py-6 px-4 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl space-y-3">
              <Clock className="w-6 h-6 mx-auto text-slate-500 opacity-60" />
              <p>Nenhuma etapa cadastrada para esta obra ainda.</p>
              {canEditStages && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingStages(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Cadastrar Primeira Etapa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyTemplateDashboard('reforma_sanitaria')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs"
                  >
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>+ Reforma Sanitária</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyTemplateDashboard('obra_civil')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs"
                  >
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>+ Obra Civil</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {etapas.map((etapa, idx) => {
                const pct = Math.min(100, Math.max(0, etapa.percentualAvanco || 0));
                const isDone = pct === 100 || etapa.status === 'concluida';
                return (
                  <div
                    key={etapa.id}
                    className={
                      isEditingStages
                        ? 'bg-[#060911] border border-slate-800/90 rounded-xl p-3 space-y-2.5'
                        : 'space-y-1.5'
                    }
                  >
                    {isEditingStages ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <div className="sm:col-span-6 flex items-center gap-2">
                            <span className="text-[11px] font-mono font-bold text-amber-400 w-6 text-center flex-shrink-0 tabular-nums">
                              #{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={etapa.nome}
                              disabled={!canEditStages}
                              onChange={(e) =>
                                handleUpdateEtapaDashboard(etapa.id, { nome: e.target.value })
                              }
                              className="w-full bg-[#0b0f19] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400 disabled:opacity-60"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <select
                              value={etapa.status}
                              disabled={!editModeEnabled || !onProjectUpdated}
                              onChange={(e) =>
                                handleUpdateEtapaDashboard(etapa.id, {
                                  status: e.target.value as EtapaObra['status'],
                                })
                              }
                              className="w-full bg-[#0b0f19] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-amber-400 disabled:opacity-60"
                            >
                              <option value="nao_iniciada">Não Iniciada</option>
                              <option value="em_andamento">Em Andamento</option>
                              <option value="pausada">Pausada</option>
                              <option value="concluida">Concluída</option>
                            </select>
                          </div>

                          <div className="sm:col-span-3 flex items-center justify-end gap-1">
                            {canEditStages && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveEtapaDashboard(idx, -1)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                                  title="Mover para cima"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === etapas.length - 1}
                                  onClick={() => handleMoveEtapaDashboard(idx, 1)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                                  title="Mover para baixo"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEtapaDashboard(etapa.id)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800"
                                  title="Excluir etapa"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-mono">
                            <input
                              type="date"
                              value={etapa.dataInicioEstimada || ''}
                              disabled={!canEditStages}
                              onChange={(e) =>
                                handleUpdateEtapaDashboard(etapa.id, {
                                  dataInicioEstimada: e.target.value || undefined,
                                })
                              }
                              className="bg-[#0b0f19] border border-slate-800 rounded-md px-2 py-1 text-[11px] text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                              title="Início estimado"
                            />
                            <span className="text-slate-600">→</span>
                            <input
                              type="date"
                              value={etapa.dataFimEstimada || ''}
                              disabled={!canEditStages}
                              onChange={(e) =>
                                handleUpdateEtapaDashboard(etapa.id, {
                                  dataFimEstimada: e.target.value || undefined,
                                })
                              }
                              className="bg-[#0b0f19] border border-slate-800 rounded-md px-2 py-1 text-[11px] text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                              title="Término estimado"
                            />
                          </div>

                          <div className="flex items-center gap-1.5">
                            <div className="flex items-center gap-0.5 bg-[#0b0f19] p-0.5 rounded-lg border border-slate-800">
                              {[0, 25, 50, 75, 100].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  disabled={!editModeEnabled || !onProjectUpdated}
                                  onClick={() =>
                                    handleUpdateEtapaDashboard(etapa.id, { percentualAvanco: v })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums transition-colors ${
                                    pct === v
                                      ? 'bg-amber-400 text-slate-950 font-bold'
                                      : 'text-slate-400 hover:text-white'
                                  } disabled:opacity-40`}
                                >
                                  {v}%
                                </button>
                              ))}
                            </div>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={1}
                              value={pct}
                              disabled={!editModeEnabled || !onProjectUpdated}
                              onChange={(e) =>
                                handleUpdateEtapaDashboard(etapa.id, {
                                  percentualAvanco: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className="w-12 bg-[#0b0f19] border border-slate-800 rounded-md px-1.5 py-1 text-[11px] font-mono font-bold text-amber-400 text-right tabular-nums outline-none focus:border-amber-400 disabled:opacity-50"
                            />
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-200 truncate" title={etapa.nome}>
                            {etapa.nome}
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums flex-shrink-0 ${
                              isDone
                                ? 'text-emerald-400'
                                : pct > 0
                                ? 'text-amber-400'
                                : 'text-slate-500'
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
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Barra rápida de inclusão quando em edição */}
          {isEditingStages && canEditStages && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <form
                onSubmit={handleAddQuickEtapaDashboard}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    value={newStageNome}
                    onChange={(e) => setNewStageNome(e.target.value)}
                    placeholder="+ Nova etapa física da obra..."
                    className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-5 grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={newStageInicio}
                    onChange={(e) => setNewStageInicio(e.target.value)}
                    title="Início estimado"
                    className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
                  />
                  <input
                    type="date"
                    value={newStageFim}
                    onChange={(e) => setNewStageFim(e.target.value)}
                    title="Término estimado"
                    className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={!newStageNome.trim()}
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-400" /> Templates:
                </span>
                {(['reforma_sanitaria', 'obra_civil', 'instalacoes_mep'] as StageTemplateKey[]).map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleApplyTemplateDashboard(key)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] text-slate-300"
                    >
                      + {STAGE_TEMPLATES[key].label}
                    </button>
                  )
                )}
              </div>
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

              {conciliacao && (
                <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400 font-sans">
                    Conciliação WBS × NFs:{' '}
                    <strong className="text-sky-300 font-mono">
                      {conciliacao.resumo.cobertura_vinculo_valor_pct.toFixed(0)}%
                    </strong>
                    {conciliacao.resumo.itens_compra_pendentes_count > 0 && (
                      <span className="text-amber-300 font-mono">
                        {' '}({conciliacao.resumo.itens_compra_pendentes_count} pend.)
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('orcamento')}
                    className="text-[11px] font-mono font-bold text-amber-400 hover:underline"
                  >
                    Abrir →
                  </button>
                </div>
              )}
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
                        onChangeItemFase={onChangeItemFase}
                        onConciliacaoChanged={onConciliacaoChanged}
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
      {/* Mão de Obra / Serviços da Fase Ativa (isolado ao escopo do projeto selecionado) */}
      {(() => {
        const localServicos = project
          ? (project.servicos || [])
              .filter((s) => s.status !== 'cancelado')
              .map((s) => ({
                id: `${project.id}::${s.id}`,
                codigo_obra: project.codigoObra || null,
                escopo_etapa: `${s.titulo || s.escopoDetalhado}${s.isSplit && s.percentualAlocado ? ` (${s.percentualAlocado.toFixed(0)}%)` : ''}`,
                valor_contratado: s.valorContratado || 0,
              }))
          : [];
        const localPagamentos = project
          ? (project.pagamentosServicos || [])
              .map((p) => ({
                id: `${project.id}::${p.id}`,
                data_pagamento: p.dataPagamento,
                status: p.status === 'pago' ? 'Pago' : p.status === 'programado' ? 'Programado' : 'Pendente',
                observacoes: p.observacoes || p.descricaoParcela,
                valor_pago: p.valor || 0,
              }))
              .sort((a, b) => a.data_pagamento.localeCompare(b.data_pagamento))
          : [];

        const contratosList = localServicos;
        const pagamentosList = localPagamentos;
        const totalCont = localServicos.reduce((acc, c) => acc + c.valor_contratado, 0);
        const totalPg = localPagamentos
          .filter((p) => p.status === 'Pago')
          .reduce((acc, p) => acc + p.valor_pago, 0);
        const totalProg = localPagamentos
          .filter((p) => p.status !== 'Pago')
          .reduce((acc, p) => acc + p.valor_pago, 0);

        if (contratosList.length === 0 && pagamentosList.length === 0) return null;

        return (
          <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Hammer className="w-5 h-5 text-emerald-400" />
                  <span>Serviços &amp; Mão de Obra (Orçamentos &amp; Pagamentos)</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Consolidado contratual das sub-obras e aditivos do cliente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold">
                  Orçado: R$ {formatBRL(totalCont)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-bold">
                  Pago: R$ {formatBRL(totalPg)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold">
                  Programado: R$ {formatBRL(totalProg)}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('servicos')}
                  className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-sans font-black transition-colors"
                >
                  Gerenciar Serviços →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block">
                  Orçamentos por Sub-obra / Escopo
                </span>
                <div className="divide-y divide-slate-800/70 text-xs">
                  {contratosList.map((c) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        {c.codigo_obra && (
                          <span className="text-[10px] font-mono text-amber-400 mr-1.5">
                            [{c.codigo_obra}]
                          </span>
                        )}
                        <span className="text-slate-200">{c.escopo_etapa}</span>
                      </div>
                      <span className="font-mono font-bold text-white tabular-nums whitespace-nowrap">
                        R$ {formatBRL(c.valor_contratado)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block">
                  Pagamentos Realizados &amp; Programados
                </span>
                <div className="divide-y divide-slate-800/70 text-xs">
                  {pagamentosList.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-slate-300 tabular-nums">
                          {formatDateBR(p.data_pagamento)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                            p.status === 'Pago'
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {p.status}
                        </span>
                        {p.observacoes && (
                          <span className="text-[11px] text-slate-400 truncate">
                            {p.observacoes}
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-bold text-white tabular-nums whitespace-nowrap">
                        R$ {formatBRL(p.valor_pago)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
