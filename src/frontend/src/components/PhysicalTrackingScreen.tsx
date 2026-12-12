import React, { useState } from 'react';
import {
  CheckCircle2,
  Camera,
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Wrench,
  Calendar,
  User,
  X,
  Check,
  Copy,
  LayoutGrid,
  Table2,
  Sparkles,
  Scale,
  Upload,
  Maximize2,
  SlidersHorizontal,
} from 'lucide-react';
import { Projeto, EtapaObra, FotoDiario } from '../types';
import { TabType } from './Navigation';
import {
  STAGE_TEMPLATES,
  StageTemplateKey,
  buildEtapasFromTemplate,
  calcAvancoFisicoObra,
  clearStageWeights,
  compressImageFileToDataUrl,
  createEtapaId,
  deriveEtapaStatusFromProgress,
  deriveProgressFromEtapaStatus,
  distributeEqualStageWeights,
} from '../utils/etapasUtils';

interface PhysicalTrackingScreenProps {
  project: Projeto | null;
  onProjectUpdated: (project: Projeto) => void;
  editModeEnabled?: boolean;
  onNavigateTab?: (tab: TabType) => void;
}

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

interface InlineDraft {
  nome: string;
  dataInicioEstimada: string;
  dataFimEstimada: string;
  responsavel: string;
  orcamentoPrevisto: string;
  pesoPercentual: string;
  status: EtapaObra['status'];
  percentualAvanco: number;
  observacoes: string;
}

export const PhysicalTrackingScreen: React.FC<PhysicalTrackingScreenProps> = ({
  project,
  onProjectUpdated,
  editModeEnabled = true,
  onNavigateTab,
}) => {
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<InlineDraft | null>(null);

  // Quick-add bar state
  const [quickNome, setQuickNome] = useState('');
  const [quickInicio, setQuickInicio] = useState('');
  const [quickFim, setQuickFim] = useState('');
  const [quickPeso, setQuickPeso] = useState('');
  const [quickResp, setQuickResp] = useState('');

  // Foto modal + Lightbox
  const [selectedEtapaForPhoto, setSelectedEtapaForPhoto] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoDate, setPhotoDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<FotoDiario | null>(null);

  // Modal Criar / Editar Etapa (completo)
  const [isEtapaModalOpen, setIsEtapaModalOpen] = useState(false);
  const [editingEtapaId, setEditingEtapaId] = useState<string | null>(null);
  const [etNome, setEtNome] = useState('');
  const [etInicio, setEtInicio] = useState('');
  const [etFim, setEtFim] = useState('');
  const [etResponsavel, setEtResponsavel] = useState('');
  const [etOrcamento, setEtOrcamento] = useState<string>('');
  const [etPeso, setEtPeso] = useState<string>('');
  const [etAvanco, setEtAvanco] = useState<number>(0);
  const [etStatus, setEtStatus] = useState<EtapaObra['status']>('nao_iniciada');
  const [etObs, setEtObs] = useState('');

  if (!project) return null;

  const etapas = [...(project.etapas || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const servicos = project.servicos || [];
  const allowStageEdit = project.permissaoEdicaoEtapas !== false;
  const canEditStages = editModeEnabled && allowStageEdit;

  const avancoInfo = calcAvancoFisicoObra(etapas);
  const overallPhysicalProgress = avancoInfo.percentual;
  const completedCount = etapas.filter(
    (e) => e.percentualAvanco === 100 || e.status === 'concluida'
  ).length;
  const inProgressCount = etapas.filter(
    (e) => e.status === 'em_andamento' || (e.percentualAvanco > 0 && e.percentualAvanco < 100 && e.status !== 'pausada')
  ).length;
  const pausedCount = etapas.filter((e) => e.status === 'pausada').length;
  const totalOrcamentoEtapas = etapas.reduce(
    (acc, e) => acc + Number(e.orcamentoPrevisto || 0),
    0
  );

  const persistEtapas = (nextEtapas: EtapaObra[], nextServicos = project.servicos) => {
    const normalized = nextEtapas.map((et, idx) => ({ ...et, ordem: idx + 1 }));
    onProjectUpdated({
      ...project,
      etapas: normalized,
      servicos: nextServicos,
      atualizadoEm: new Date().toISOString(),
    });
  };

  const handleTogglePermissaoEtapas = () => {
    if (!editModeEnabled) return;
    onProjectUpdated({
      ...project,
      permissaoEdicaoEtapas: !allowStageEdit,
      atualizadoEm: new Date().toISOString(),
    });
  };

  const openNewEtapaModal = () => {
    if (!canEditStages) return;
    setEditingEtapaId(null);
    setEtNome('');
    setEtInicio('');
    setEtFim('');
    setEtResponsavel(project.mestreObra || '');
    setEtOrcamento('');
    setEtPeso('');
    setEtAvanco(0);
    setEtStatus('nao_iniciada');
    setEtObs('');
    setIsEtapaModalOpen(true);
  };

  const openEditEtapaModal = (et: EtapaObra) => {
    if (!canEditStages) return;
    setEditingEtapaId(et.id);
    setEtNome(et.nome);
    setEtInicio(et.dataInicioEstimada || '');
    setEtFim(et.dataFimEstimada || '');
    setEtResponsavel(et.responsavel || '');
    setEtOrcamento(et.orcamentoPrevisto !== undefined ? String(et.orcamentoPrevisto) : '');
    setEtPeso(et.pesoPercentual !== undefined ? String(et.pesoPercentual) : '');
    setEtAvanco(et.percentualAvanco || 0);
    setEtStatus(et.status);
    setEtObs(et.observacoes || '');
    setIsEtapaModalOpen(true);
  };

  const handleSaveEtapaModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!etNome.trim() || !canEditStages) return;

    const computedStatus = deriveEtapaStatusFromProgress(etAvanco, etStatus);
    const parsedPeso =
      etPeso !== '' ? Math.min(100, Math.max(0, Number(etPeso) || 0)) : undefined;
    const parsedOrc = etOrcamento !== '' ? Number(etOrcamento) || 0 : undefined;

    if (editingEtapaId) {
      const next = etapas.map((et) =>
        et.id === editingEtapaId
          ? {
              ...et,
              nome: etNome.trim(),
              dataInicioEstimada: etInicio || undefined,
              dataFimEstimada: etFim || undefined,
              responsavel: etResponsavel.trim() || undefined,
              orcamentoPrevisto: parsedOrc,
              pesoPercentual: parsedPeso,
              percentualAvanco: etAvanco,
              status: computedStatus,
              observacoes: etObs.trim() || undefined,
            }
          : et
      );
      persistEtapas(next);
    } else {
      const nova: EtapaObra = {
        id: createEtapaId(),
        projetoId: project.id,
        nome: etNome.trim(),
        ordem: etapas.length + 1,
        percentualAvanco: etAvanco,
        dataInicioEstimada: etInicio || undefined,
        dataFimEstimada: etFim || undefined,
        responsavel: etResponsavel.trim() || undefined,
        orcamentoPrevisto: parsedOrc,
        pesoPercentual: parsedPeso,
        status: computedStatus,
        observacoes: etObs.trim() || undefined,
        fotosDiario: [],
      };
      persistEtapas([...etapas, nova]);
    }
    setIsEtapaModalOpen(false);
  };

  const startInlineEdit = (et: EtapaObra) => {
    if (!canEditStages) return;
    setInlineEditingId(et.id);
    setInlineDraft({
      nome: et.nome,
      dataInicioEstimada: et.dataInicioEstimada || '',
      dataFimEstimada: et.dataFimEstimada || '',
      responsavel: et.responsavel || '',
      orcamentoPrevisto: et.orcamentoPrevisto !== undefined ? String(et.orcamentoPrevisto) : '',
      pesoPercentual: et.pesoPercentual !== undefined ? String(et.pesoPercentual) : '',
      status: et.status,
      percentualAvanco: et.percentualAvanco || 0,
      observacoes: et.observacoes || '',
    });
  };

  const cancelInlineEdit = () => {
    setInlineEditingId(null);
    setInlineDraft(null);
  };

  const saveInlineEdit = (etapaId: string) => {
    if (!canEditStages || !inlineDraft || !inlineDraft.nome.trim()) return;
    const pct = Math.min(100, Math.max(0, Math.round(inlineDraft.percentualAvanco || 0)));
    const nextStatus = deriveEtapaStatusFromProgress(pct, inlineDraft.status);
    const next = etapas.map((et) =>
      et.id === etapaId
        ? {
            ...et,
            nome: inlineDraft.nome.trim(),
            dataInicioEstimada: inlineDraft.dataInicioEstimada || undefined,
            dataFimEstimada: inlineDraft.dataFimEstimada || undefined,
            responsavel: inlineDraft.responsavel.trim() || undefined,
            orcamentoPrevisto:
              inlineDraft.orcamentoPrevisto !== ''
                ? Number(inlineDraft.orcamentoPrevisto) || 0
                : undefined,
            pesoPercentual:
              inlineDraft.pesoPercentual !== ''
                ? Math.min(100, Math.max(0, Number(inlineDraft.pesoPercentual) || 0))
                : undefined,
            percentualAvanco: pct,
            status: nextStatus,
            observacoes: inlineDraft.observacoes.trim() || undefined,
          }
        : et
    );
    persistEtapas(next);
    cancelInlineEdit();
  };

  const handleInlineFieldUpdate = (etapaId: string, patch: Partial<EtapaObra>) => {
    const isMeasurementOnly =
      Object.keys(patch).every((k) => k === 'percentualAvanco' || k === 'status');
    if (isMeasurementOnly && !editModeEnabled) return;
    if (!isMeasurementOnly && !canEditStages) return;

    const next = etapas.map((et) => {
      if (et.id !== etapaId) return et;
      const merged = { ...et, ...patch };
      if (patch.percentualAvanco !== undefined && patch.status === undefined) {
        merged.percentualAvanco = Math.min(100, Math.max(0, Math.round(patch.percentualAvanco || 0)));
        merged.status = deriveEtapaStatusFromProgress(merged.percentualAvanco, et.status);
      } else if (patch.status !== undefined && patch.percentualAvanco === undefined) {
        merged.percentualAvanco = deriveProgressFromEtapaStatus(
          patch.status,
          et.percentualAvanco
        );
      }
      return merged;
    });
    persistEtapas(next);
  };

  const handleUpdateProgress = (etapaId: string, newPercent: number) => {
    if (!editModeEnabled) return;
    const clamped = Math.min(100, Math.max(0, Math.round(newPercent || 0)));
    const updatedEtapas = etapas.map((e) =>
      e.id === etapaId
        ? {
            ...e,
            percentualAvanco: clamped,
            status: deriveEtapaStatusFromProgress(clamped, e.status === 'pausada' && clamped < 100 ? 'pausada' : undefined),
          }
        : e
    );
    persistEtapas(updatedEtapas);
  };

  const handleUpdateStatusDirect = (etapaId: string, nextStatus: EtapaObra['status']) => {
    if (!editModeEnabled) return;
    const updatedEtapas = etapas.map((e) =>
      e.id === etapaId
        ? {
            ...e,
            status: nextStatus,
            percentualAvanco: deriveProgressFromEtapaStatus(nextStatus, e.percentualAvanco),
          }
        : e
    );
    persistEtapas(updatedEtapas);
  };

  const handleMoveEtapa = (index: number, delta: -1 | 1) => {
    if (!canEditStages) return;
    const target = index + delta;
    if (target < 0 || target >= etapas.length) return;
    const copy = [...etapas];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    persistEtapas(copy);
  };

  const handleDuplicateEtapa = (et: EtapaObra, idx: number) => {
    if (!canEditStages) return;
    const copy: EtapaObra = {
      ...et,
      id: createEtapaId(),
      nome: `${et.nome} (Cópia)`,
      percentualAvanco: 0,
      status: 'nao_iniciada',
      fotosDiario: [],
    };
    const next = [...etapas];
    next.splice(idx + 1, 0, copy);
    persistEtapas(next);
  };

  const handleDeleteEtapa = (etapaId: string) => {
    if (!canEditStages) return;
    const nextEtapas = etapas.filter((e) => e.id !== etapaId);
    const nextServicos = servicos.map((s) =>
      s.etapaId === etapaId ? { ...s, etapaId: undefined } : s
    );
    if (inlineEditingId === etapaId) cancelInlineEdit();
    persistEtapas(nextEtapas, nextServicos);
  };

  const handleApplyTemplate = (templateKey: StageTemplateKey) => {
    if (!canEditStages) return;
    const added = buildEtapasFromTemplate(
      project.id,
      templateKey,
      project.mestreObra,
      etapas.length
    );
    if (added.length === 0) return;
    persistEtapas([...etapas, ...added]);
  };

  const handleEqualizeWeights = () => {
    if (!canEditStages || etapas.length === 0) return;
    persistEtapas(distributeEqualStageWeights(etapas));
  };

  const handleClearWeights = () => {
    if (!canEditStages || etapas.length === 0) return;
    persistEtapas(clearStageWeights(etapas));
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditStages || !quickNome.trim()) return;
    const nova: EtapaObra = {
      id: createEtapaId(),
      projetoId: project.id,
      nome: quickNome.trim(),
      ordem: etapas.length + 1,
      percentualAvanco: 0,
      dataInicioEstimada: quickInicio || undefined,
      dataFimEstimada: quickFim || undefined,
      pesoPercentual:
        quickPeso !== '' ? Math.min(100, Math.max(0, Number(quickPeso) || 0)) : undefined,
      responsavel: quickResp.trim() || project.mestreObra || undefined,
      status: 'nao_iniciada',
      fotosDiario: [],
    };
    persistEtapas([...etapas, nova]);
    setQuickNome('');
    setQuickInicio('');
    setQuickFim('');
    setQuickPeso('');
    setQuickResp('');
  };

  const handleSelectPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoProcessing(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setPhotoUrl(dataUrl);
      if (!photoCaption) {
        setPhotoCaption(file.name.replace(/\.[^/.]+$/, ''));
      }
    } finally {
      setPhotoProcessing(false);
    }
  };

  const handleAddPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEtapaForPhoto || !photoUrl.trim()) return;

    const newPhoto: FotoDiario = {
      id: `foto-${Date.now().toString(36)}`,
      etapaId: selectedEtapaForPhoto,
      data: photoDate || new Date().toISOString().split('T')[0],
      fotoUrl: photoUrl.trim(),
      legenda: photoCaption.trim() || 'Registro fotográfico da etapa',
    };

    const updatedEtapas = etapas.map((et) =>
      et.id === selectedEtapaForPhoto
        ? { ...et, fotosDiario: [...(et.fotosDiario || []), newPhoto] }
        : et
    );

    persistEtapas(updatedEtapas);
    setSelectedEtapaForPhoto(null);
    setPhotoUrl('');
    setPhotoCaption('');
    setPhotoDate(new Date().toISOString().split('T')[0]);
  };

  const handleDeletePhoto = (etapaId: string, fotoId: string) => {
    if (!editModeEnabled) return;
    const updatedEtapas = etapas.map((et) =>
      et.id === etapaId
        ? { ...et, fotosDiario: (et.fotosDiario || []).filter((f) => f.id !== fotoId) }
        : et
    );
    persistEtapas(updatedEtapas);
    if (lightboxPhoto?.id === fotoId) setLightboxPhoto(null);
  };

  return (
    <div className="space-y-4 pb-20 max-w-6xl mx-auto">
      {/* Header Executivo & Governança das Etapas */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/25 uppercase tracking-wider font-mono">
                Planejamento &amp; RDO · {project.codigoObra || 'Sub-obra'}
              </span>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {completedCount}/{etapas.length} concluídas · {inProgressCount} em execução
                {pausedCount > 0 ? ` · ${pausedCount} pausada(s)` : ''}
              </span>
              {totalOrcamentoEtapas > 0 && (
                <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                  · Previsto Etapas: {formatBRL(totalOrcamentoEtapas)}
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">
              Etapas &amp; Cronograma Físico
            </h1>
            <p className="text-xs text-slate-400">
              Edite sequência construtiva, pesos físicos, prazos, status e medições em tempo real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Alternador Cartões vs Grade */}
            <div className="inline-flex bg-[#060911] border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cartões</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Grade em Massa</span>
              </button>
            </div>

            {/* Toggle Permissão de Edição das Etapas */}
            <button
              type="button"
              onClick={handleTogglePermissaoEtapas}
              disabled={!editModeEnabled}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                allowStageEdit
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/15'
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/15'
              } disabled:opacity-40`}
              title="Controla a permissão para criar, editar, reordenar e remover etapas desta sub-obra"
            >
              {allowStageEdit ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{allowStageEdit ? 'Edição Liberada' : 'Baseline Travada'}</span>
            </button>

            <button
              type="button"
              onClick={openNewEtapaModal}
              disabled={!canEditStages}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Nova Etapa</span>
            </button>

            {/* Telemetria Global de Avanço */}
            <div className="bg-[#060911] border border-slate-800 rounded-xl px-3.5 py-2 flex items-center gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
                  {avancoInfo.isPonderado
                    ? `Ponderado · ${avancoInfo.somaPesos}%`
                    : 'Avanço Global'}
                </span>
                <div className="text-lg font-black text-amber-400 font-mono tabular-nums leading-none mt-0.5">
                  {overallPhysicalProgress}%
                </div>
              </div>
              <div className="w-16 bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-amber-400 rounded-full transition-all duration-300"
                  style={{ width: `${overallPhysicalProgress}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Barra de Templates & Ponderação */}
        {canEditStages && (
          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
                <Sparkles className="w-3 h-3 text-amber-400" /> Templates:
              </span>
              {(Object.keys(STAGE_TEMPLATES) as StageTemplateKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleApplyTemplate(key)}
                  className="px-2.5 py-1 rounded-lg bg-[#060911] hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
                >
                  + {STAGE_TEMPLATES[key].label}
                </button>
              ))}
            </div>

            {etapas.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleEqualizeWeights}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-[11px] font-semibold text-sky-300 transition-colors"
                  title="Distribui pesos iguais somando 100% entre todas as etapas"
                >
                  <Scale className="w-3 h-3" />
                  <span>Equalizar Pesos (100%)</span>
                </button>
                {avancoInfo.isPonderado && (
                  <button
                    type="button"
                    onClick={handleClearWeights}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                    title="Volta ao cálculo por média simples aritmética"
                  >
                    Média Simples
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!canEditStages && (
        <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-200">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-rose-400 flex-shrink-0" />
            {!editModeEnabled
              ? 'Modo Somente Leitura ativo no cabeçalho global. Ative "Edição Ativa" para alterar o cronograma.'
              : 'Edição estrutural das etapas travada (Baseline). A medição de % continua disponível, ou libere abaixo para alterar nomes, datas e pesos.'}
          </span>
          {editModeEnabled && (
            <button
              type="button"
              onClick={handleTogglePermissaoEtapas}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-100"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Liberar Edição de Etapas</span>
            </button>
          )}
        </div>
      )}

      {/* Conteúdo Principal: Cartões ou Grade em Massa */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl overflow-hidden divide-y divide-slate-800/80">
        <div className="px-4 py-2.5 bg-[#090d16] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px] tabular-nums">
            Etapas Sequenciais da Sub-obra ({etapas.length})
          </span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {viewMode === 'grid'
              ? 'Edição simultânea em grade · alterações salvas automaticamente'
              : 'Medição em 1 toque, slider ou valor exato · RDO fotográfico'}
          </span>
        </div>

        {etapas.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 space-y-3">
            <p>Nenhuma etapa definida para esta sub-obra ainda.</p>
            {canEditStages && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openNewEtapaModal}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs"
                >
                  + Cadastrar Primeira Etapa
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate('reforma_sanitaria')}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs"
                >
                  + Carregar Reforma Sanitária
                </button>
              </div>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#060911] border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400 whitespace-nowrap">
                  <th className="py-2.5 px-3 w-10">#</th>
                  <th className="py-2.5 px-3 min-w-[250px]">Nome / Escopo</th>
                  <th className="py-2.5 px-2 min-w-[142px]">Status</th>
                  <th className="py-2.5 px-2 min-w-[132px]">Início</th>
                  <th className="py-2.5 px-2 min-w-[132px]">Término</th>
                  <th className="py-2.5 px-2 min-w-[145px]">Responsável</th>
                  <th className="py-2.5 px-2 min-w-[84px] text-right">Peso %</th>
                  <th className="py-2.5 px-2 min-w-[112px] text-right">Orç. (R$)</th>
                  <th className="py-2.5 px-2 min-w-[88px] text-right">Avanço %</th>
                  <th className="py-2.5 px-3 min-w-[120px] text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {etapas.map((etapa, idx) => (
                  <tr key={etapa.id} className="hover:bg-white/[0.02]">
                    <td className="py-2 px-3 font-mono font-bold text-amber-400 tabular-nums">
                      #{etapa.ordem || idx + 1}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={etapa.nome}
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, { nome: e.target.value })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={etapa.status}
                        disabled={!editModeEnabled}
                        onChange={(e) =>
                          handleUpdateStatusDirect(etapa.id, e.target.value as EtapaObra['status'])
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-amber-400 disabled:opacity-60"
                      >
                        <option value="nao_iniciada">Não Iniciada</option>
                        <option value="em_andamento">Em Andamento</option>
                        <option value="pausada">Pausada</option>
                        <option value="concluida">Concluída</option>
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="date"
                        value={etapa.dataInicioEstimada || ''}
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, {
                            dataInicioEstimada: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="date"
                        value={etapa.dataFimEstimada || ''}
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, {
                            dataFimEstimada: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={etapa.responsavel || ''}
                        placeholder="—"
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, {
                            responsavel: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        placeholder="—"
                        value={etapa.pesoPercentual ?? ''}
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, {
                            pesoPercentual:
                              e.target.value === ''
                                ? undefined
                                : Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-sky-300 text-right outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        value={etapa.orcamentoPrevisto ?? ''}
                        disabled={!canEditStages}
                        onChange={(e) =>
                          handleInlineFieldUpdate(etapa.id, {
                            orcamentoPrevisto:
                              e.target.value === '' ? undefined : Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-emerald-300 text-right outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={etapa.percentualAvanco}
                        disabled={!editModeEnabled}
                        onChange={(e) =>
                          handleUpdateProgress(etapa.id, parseInt(e.target.value, 10) || 0)
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono font-bold tabular-nums text-amber-400 text-right outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={!canEditStages || idx === 0}
                          onClick={() => handleMoveEtapa(idx, -1)}
                          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                          title="Mover para cima"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!canEditStages || idx === etapas.length - 1}
                          onClick={() => handleMoveEtapa(idx, 1)}
                          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                          title="Mover para baixo"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!canEditStages}
                          onClick={() => handleDuplicateEtapa(etapa, idx)}
                          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-sky-300 border border-slate-800 disabled:opacity-35"
                          title="Duplicar etapa"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!canEditStages}
                          onClick={() => handleDeleteEtapa(etapa.id)}
                          className="p-1 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 disabled:opacity-35"
                          title="Excluir etapa"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#060911] border-t border-slate-800 font-mono text-[11px] font-bold">
                  <td colSpan={6} className="py-2.5 px-3 text-slate-400 uppercase tracking-wider">
                    Consolidado das {etapas.length} etapa(s)
                  </td>
                  <td
                    className={`py-2.5 px-2 text-right tabular-nums ${
                      avancoInfo.isPonderado && Math.abs(avancoInfo.somaPesos - 100) > 0.1
                        ? 'text-rose-400'
                        : 'text-sky-300'
                    }`}
                  >
                    {avancoInfo.isPonderado ? `${avancoInfo.somaPesos}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-emerald-400">
                    {formatBRL(totalOrcamentoEtapas)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-amber-400">
                    {overallPhysicalProgress}%
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          etapas.map((etapa, idx) => {
            const isDone = etapa.percentualAvanco === 100 || etapa.status === 'concluida';
            const isInProgress =
              etapa.status === 'em_andamento' ||
              (etapa.percentualAvanco > 0 && etapa.percentualAvanco < 100 && etapa.status !== 'pausada');
            const linkedServices = servicos.filter((s) => s.etapaId === etapa.id);
            const isInlineOpen = inlineEditingId === etapa.id && inlineDraft !== null;

            return (
              <div
                key={etapa.id}
                className="p-4 hover:bg-white/[0.015] transition-colors space-y-3"
              >
                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono font-bold text-xs flex-shrink-0 tabular-nums ${
                        isDone
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : isInProgress
                          ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                          : etapa.status === 'pausada'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="w-4 h-4" /> : `#${etapa.ordem || idx + 1}`}
                    </span>

                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-sm text-slate-100">{etapa.nome}</h3>

                        {/* Seletor direto de Status da Etapa */}
                        <select
                          value={etapa.status}
                          disabled={!editModeEnabled}
                          onChange={(e) =>
                            handleUpdateStatusDirect(etapa.id, e.target.value as EtapaObra['status'])
                          }
                          aria-label={`Status da etapa ${etapa.nome}`}
                          className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border outline-none cursor-pointer disabled:opacity-50 ${
                            isDone
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : isInProgress
                              ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                              : etapa.status === 'pausada'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          <option value="nao_iniciada">Não Iniciada</option>
                          <option value="em_andamento">Em Andamento</option>
                          <option value="pausada">Pausada</option>
                          <option value="concluida">Concluída</option>
                        </select>

                        {etapa.pesoPercentual !== undefined && etapa.pesoPercentual > 0 && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/25 tabular-nums">
                            Peso {etapa.pesoPercentual}%
                          </span>
                        )}

                        {linkedServices.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab && onNavigateTab('servicos')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/25 text-[10px] font-mono hover:bg-sky-500/20"
                          >
                            <Wrench className="w-3 h-3" />
                            {linkedServices.length} serviço(s)
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums">
                        {(etapa.dataInicioEstimada || etapa.dataFimEstimada) && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-500" />
                            {etapa.dataInicioEstimada || '—'} → {etapa.dataFimEstimada || '—'}
                          </span>
                        )}
                        {etapa.responsavel && (
                          <span className="inline-flex items-center gap-1 font-sans">
                            <User className="w-3 h-3 text-slate-500" />
                            {etapa.responsavel}
                          </span>
                        )}
                        {etapa.orcamentoPrevisto !== undefined && etapa.orcamentoPrevisto > 0 && (
                          <span>Previsto: {formatBRL(etapa.orcamentoPrevisto)}</span>
                        )}
                      </div>

                      {etapa.observacoes && (
                        <p className="text-[11px] text-slate-400">{etapa.observacoes}</p>
                      )}
                    </div>
                  </div>

                  {/* Controles de Avanço e Edição */}
                  <div className="flex flex-wrap items-center gap-2 self-start xl:self-auto">
                    {/* Presets rápidos de medição */}
                    <div className="flex items-center gap-1 bg-[#060911] p-1 rounded-lg border border-slate-800">
                      {[0, 25, 50, 75, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          disabled={!editModeEnabled}
                          onClick={() => handleUpdateProgress(etapa.id, pct)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums transition-colors ${
                            etapa.percentualAvanco === pct
                              ? 'bg-amber-400 text-slate-950 font-bold'
                              : 'text-slate-400 hover:text-white hover:bg-slate-800'
                          } disabled:opacity-40`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>

                    {/* Slider + Input numérico exato */}
                    <div className="flex items-center gap-2 bg-[#060911] px-2.5 py-1 rounded-lg border border-slate-800">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        disabled={!editModeEnabled}
                        value={etapa.percentualAvanco}
                        onChange={(e) => handleUpdateProgress(etapa.id, parseInt(e.target.value, 10))}
                        className="accent-amber-400 cursor-pointer w-20 h-1.5 disabled:opacity-40"
                      />
                      <div className="flex items-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!editModeEnabled}
                          value={etapa.percentualAvanco}
                          onChange={(e) =>
                            handleUpdateProgress(etapa.id, parseInt(e.target.value, 10) || 0)
                          }
                          aria-label={`Percentual de avanço de ${etapa.nome}`}
                          className="w-11 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 text-xs font-mono font-bold text-amber-400 text-right tabular-nums outline-none focus:border-amber-400 disabled:opacity-50"
                        />
                        <span className="text-[11px] font-mono font-bold text-amber-400 ml-0.5">%</span>
                      </div>
                    </div>

                    {canEditStages && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveEtapa(idx, -1)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                          title="Mover para cima"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === etapas.length - 1}
                          onClick={() => handleMoveEtapa(idx, 1)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                          title="Mover para baixo"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            isInlineOpen ? cancelInlineEdit() : startInlineEdit(etapa)
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            isInlineOpen
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-300 border-slate-800'
                          }`}
                          title="Editar dados da etapa diretamente nesta linha"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEtapaModal(etapa)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
                          title="Abrir editor completo em janela"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateEtapa(etapa, idx)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-sky-300 border border-slate-800"
                          title="Duplicar etapa"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEtapa(etapa.id)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800"
                          title="Excluir etapa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Gaveta de Edição Rápida Inline no Cartão */}
                {isInlineOpen && inlineDraft && (
                  <div className="bg-[#060911] border border-amber-400/35 rounded-xl p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Nome / Escopo da Etapa *
                        </label>
                        <input
                          type="text"
                          value={inlineDraft.nome}
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, nome: e.target.value })
                          }
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Início Estimado
                        </label>
                        <input
                          type="date"
                          value={inlineDraft.dataInicioEstimada}
                          onChange={(e) =>
                            setInlineDraft({
                              ...inlineDraft,
                              dataInicioEstimada: e.target.value,
                            })
                          }
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Término Estimado
                        </label>
                        <input
                          type="date"
                          value={inlineDraft.dataFimEstimada}
                          onChange={(e) =>
                            setInlineDraft({
                              ...inlineDraft,
                              dataFimEstimada: e.target.value,
                            })
                          }
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Peso (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          placeholder="Auto"
                          value={inlineDraft.pesoPercentual}
                          onChange={(e) =>
                            setInlineDraft({
                              ...inlineDraft,
                              pesoPercentual: e.target.value,
                            })
                          }
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-sky-300 outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="lg:col-span-2">
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Responsável / Frente
                        </label>
                        <input
                          type="text"
                          value={inlineDraft.responsavel}
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, responsavel: e.target.value })
                          }
                          placeholder="Ex: Profissional Wagner"
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Orç. Previsto (R$)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={inlineDraft.orcamentoPrevisto}
                          onChange={(e) =>
                            setInlineDraft({
                              ...inlineDraft,
                              orcamentoPrevisto: e.target.value,
                            })
                          }
                          placeholder="0.00"
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-emerald-300 outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Observações Técnicas
                        </label>
                        <input
                          type="text"
                          value={inlineDraft.observacoes}
                          onChange={(e) =>
                            setInlineDraft({ ...inlineDraft, observacoes: e.target.value })
                          }
                          placeholder="Critérios de aceite, materiais ou observações de execução"
                          className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelInlineEdit}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-400 hover:text-white"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => saveInlineEdit(etapa.id)}
                        disabled={!inlineDraft.nome.trim()}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black disabled:opacity-40"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Salvar Etapa</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Registro Fotográfico Técnico */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-xs">
                  <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5 tabular-nums">
                    <Camera className="w-3 h-3 text-amber-400" />
                    Fotos do Canteiro ({etapa.fotosDiario?.length || 0})
                  </span>
                  <button
                    type="button"
                    disabled={!editModeEnabled}
                    onClick={() => {
                      setSelectedEtapaForPhoto(etapa.id);
                      setPhotoUrl('');
                      setPhotoCaption('');
                      setPhotoDate(new Date().toISOString().split('T')[0]);
                    }}
                    className="text-[11px] font-mono font-semibold text-amber-400 hover:underline flex items-center gap-1 disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" />
                    Anexar Foto
                  </button>
                </div>

                {etapa.fotosDiario && etapa.fotosDiario.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                    {etapa.fotosDiario.map((foto) => (
                      <div
                        key={foto.id}
                        className="bg-slate-950 rounded-lg overflow-hidden border border-slate-800 group relative aspect-video"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxPhoto(foto)}
                          className="w-full h-full block text-left"
                          title={foto.legenda}
                        >
                          <img
                            src={foto.fotoUrl}
                            alt={foto.legenda}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        </button>
                        <span className="absolute bottom-1 left-1 text-[9px] font-mono bg-slate-950/90 px-1.5 py-0.5 rounded text-slate-200 pointer-events-none">
                          {foto.data}
                        </span>
                        <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => setLightboxPhoto(foto)}
                            className="p-1 rounded bg-slate-950/85 text-slate-200 hover:text-white"
                            title="Ampliar foto"
                          >
                            <Maximize2 className="w-3 h-3" />
                          </button>
                          {editModeEnabled && (
                            <button
                              type="button"
                              onClick={() => handleDeletePhoto(etapa.id, foto.id)}
                              className="p-1 rounded bg-slate-950/85 text-rose-400 hover:bg-rose-500 hover:text-white"
                              title="Excluir foto"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Barra de Adição Rápida Inline */}
        {canEditStages && (
          <form
            onSubmit={handleQuickAdd}
            className="p-3.5 bg-[#090d16] grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
          >
            <div className="md:col-span-4">
              <input
                type="text"
                value={quickNome}
                onChange={(e) => setQuickNome(e.target.value)}
                placeholder="+ Nova etapa rápida (ex: Semana 4: Pintura & Vistoria Final)..."
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                value={quickInicio}
                onChange={(e) => setQuickInicio(e.target.value)}
                title="Início estimado"
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                value={quickFim}
                onChange={(e) => setQuickFim(e.target.value)}
                title="Término estimado"
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
              />
            </div>
            <div className="md:col-span-1">
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                placeholder="Peso %"
                value={quickPeso}
                onChange={(e) => setQuickPeso(e.target.value)}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono tabular-nums text-sky-300 text-right outline-none focus:border-amber-400"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="text"
                value={quickResp}
                onChange={(e) => setQuickResp(e.target.value)}
                placeholder={project.mestreObra || 'Responsável'}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div className="md:col-span-1 flex justify-end">
              <button
                type="submit"
                disabled={!quickNome.trim()}
                className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Incluir</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Modal Criar / Editar Etapa (Completo) */}
      {isEtapaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEtapaModal}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingEtapaId ? 'Editar Etapa da Sub-obra' : 'Nova Etapa da Sub-obra'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEtapaModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome / Escopo da Etapa *
                </label>
                <input
                  type="text"
                  required
                  value={etNome}
                  onChange={(e) => setEtNome(e.target.value)}
                  placeholder="Ex: Semana 4: Pintura, Louças & Vistoria Final"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Início Estimado
                </label>
                <input
                  type="date"
                  value={etInicio}
                  onChange={(e) => setEtInicio(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Término Estimado
                </label>
                <input
                  type="date"
                  value={etFim}
                  onChange={(e) => setEtFim(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Responsável / Frente
                </label>
                <input
                  type="text"
                  value={etResponsavel}
                  onChange={(e) => setEtResponsavel(e.target.value)}
                  placeholder="Ex: Profissional Wagner"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Peso Físico (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={etPeso}
                    onChange={(e) => setEtPeso(e.target.value)}
                    placeholder="Auto"
                    className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-sky-300 outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Orç. Previsto (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={etOrcamento}
                    onChange={(e) => setEtOrcamento(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Avanço Físico (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={etAvanco}
                  onChange={(e) => {
                    const nextPct = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                    setEtAvanco(nextPct);
                    setEtStatus(deriveEtapaStatusFromProgress(nextPct, etStatus));
                  }}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-amber-400 outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Status
                </label>
                <select
                  value={etStatus}
                  onChange={(e) => {
                    const nextSt = e.target.value as EtapaObra['status'];
                    setEtStatus(nextSt);
                    setEtAvanco(deriveProgressFromEtapaStatus(nextSt, etAvanco));
                  }}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="nao_iniciada">Não Iniciada</option>
                  <option value="em_andamento">Em Andamento</option>
                  <option value="pausada">Pausada</option>
                  <option value="concluida">Concluída</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Observações Técnicas
                </label>
                <textarea
                  rows={2}
                  value={etObs}
                  onChange={(e) => setEtObs(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsEtapaModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Etapa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Adicionar Foto RDO (Upload Local ou URL) */}
      {selectedEtapaForPhoto && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-400" />
                Anexar Foto ao Diário de Obra
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEtapaForPhoto(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddPhoto} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1.5 font-mono text-[11px]">
                  Enviar arquivo / foto do dispositivo:
                </label>
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#060911] border border-dashed border-slate-700 hover:border-amber-400/60 text-slate-300 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-amber-400" />
                  <span>
                    {photoProcessing ? 'Processando imagem...' : 'Selecionar imagem ou câmera'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSelectPhotoFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono text-[11px]">
                  Ou colar URL / Data URI da Imagem:
                </label>
                <input
                  type="text"
                  required
                  placeholder="https://exemplo.com/foto_canteiro.jpg"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-lg p-2 text-slate-200 text-xs font-mono outline-none focus:border-amber-400"
                />
              </div>

              {photoUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-800 bg-black h-32 flex items-center justify-center">
                  <img
                    src={photoUrl}
                    alt="Prévia RDO"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-mono text-[11px]">Data:</label>
                  <input
                    type="date"
                    value={photoDate}
                    onChange={(e) => setPhotoDate(e.target.value)}
                    className="w-full bg-[#060911] border border-slate-800 rounded-lg p-2 text-slate-200 text-xs font-mono outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono text-[11px]">
                    Legenda Técnica:
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Contrapiso concluído"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    className="w-full bg-[#060911] border border-slate-800 rounded-lg p-2 text-slate-200 text-xs outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedEtapaForPhoto(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!photoUrl.trim() || photoProcessing}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-40"
                >
                  Salvar Foto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Foto RDO */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-2xl w-full bg-[#0b0f19] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-white truncate">{lightboxPhoto.legenda}</h4>
                <span className="text-[11px] font-mono text-slate-400">{lightboxPhoto.data}</span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.fotoUrl}
              alt={lightboxPhoto.legenda}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
