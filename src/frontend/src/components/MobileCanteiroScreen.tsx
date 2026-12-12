import React, { useState, useMemo, useEffect } from 'react';
import {
  HardHat,
  TrendingUp,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  Layers,
  ChevronRight,
  ShieldCheck,
  Building2,
  Camera,
  Image as ImageIcon,
  CheckSquare,
  Square,
  Receipt,
  ArrowUpRight,
  Store,
  Sparkles,
  MessageSquare,
  RefreshCw,
  Check,
  Loader2,
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Upload,
  X,
  Minus,
} from 'lucide-react';
import { Projeto, EtapaObra, FotoDiario, ItemProjeto, RequisicaoCampo } from '../types';
import { apiService } from '../services/apiService';
import { getCompraSignedValue } from '../utils/paymentSchedule';
import {
  STAGE_TEMPLATES,
  StageTemplateKey,
  buildEtapasFromTemplate,
  calcAvancoFisicoObra,
  compressImageFileToDataUrl,
  createEtapaId,
  deriveEtapaStatusFromProgress,
  deriveProgressFromEtapaStatus,
} from '../utils/etapasUtils';

interface MobileCanteiroScreenProps {
  project: Projeto | null;
  editModeEnabled?: boolean;
  onProjectUpdated: (project: Projeto) => void;
  onNavigateTab: (tab: any) => void;
}

const formatDateBR = (iso?: string) => {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return iso;
};

export const MobileCanteiroScreen: React.FC<MobileCanteiroScreenProps> = ({
  project,
  editModeEnabled = true,
  onProjectUpdated,
  onNavigateTab,
}) => {
  if (!project) {
    return (
      <div className="p-6 text-center text-slate-400">
        <HardHat className="w-12 h-12 mx-auto text-amber-400 mb-2 opacity-50" />
        <p className="text-sm font-semibold">Nenhuma obra selecionada.</p>
      </div>
    );
  }

  // Estado de Lightbox para fotos do RDO
  const [selectedPhotoForLightbox, setSelectedPhotoForLightbox] = useState<FotoDiario | null>(null);

  // Etapas ordenadas e seleção inteligente de frente no canteiro
  const etapas = useMemo(
    () => [...(project.etapas || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)),
    [project.etapas]
  );
  const [selectedEtapaId, setSelectedEtapaId] = useState<string>('');
  const [isStageEditorOpen, setIsStageEditorOpen] = useState(false);
  const [isAddStageOpen, setIsAddStageOpen] = useState(false);
  const [newEtapaNome, setNewEtapaNome] = useState('');
  const [newEtapaInicio, setNewEtapaInicio] = useState('');
  const [newEtapaFim, setNewEtapaFim] = useState('');

  // Modal de Foto RDO no Canteiro
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoProcessing, setPhotoProcessing] = useState(false);

  useEffect(() => {
    if (etapas.length === 0) {
      setSelectedEtapaId('');
      return;
    }
    const stillExists = etapas.some((e) => e.id === selectedEtapaId);
    if (!stillExists) {
      const preferred =
        etapas.find((e) => e.status === 'em_andamento') ||
        etapas.find((e) => (e.percentualAvanco || 0) < 100) ||
        etapas[0];
      setSelectedEtapaId(preferred?.id || '');
    }
  }, [project.id, etapas, selectedEtapaId]);

  // Requisições recebidas do campo via WhatsApp / N8N
  const [requisicoes, setRequisicoes] = useState<RequisicaoCampo[]>([]);
  const [loadingRequisicoes, setLoadingRequisicoes] = useState<boolean>(false);

  const fetchRequisicoes = async () => {
    setLoadingRequisicoes(true);
    try {
      const data = await apiService.getRequisicoesCampo(project.id);
      setRequisicoes(data);
    } catch (e) {
      console.warn('Erro ao carregar requisições:', e);
    } finally {
      setLoadingRequisicoes(false);
    }
  };

  useEffect(() => {
    fetchRequisicoes();
    const interval = setInterval(fetchRequisicoes, 15000);
    return () => clearInterval(interval);
  }, [project.id]);

  const handleApproveRequisicao = async (reqId: string) => {
    const success = await apiService.updateRequisicaoStatus(reqId, 'Aprovado');
    if (success) {
      setRequisicoes((prev) =>
        prev.map((r) => (r.id === reqId ? { ...r, status: 'Aprovado' } : r))
      );
    }
  };

  // Checkbox local para checklist de conferência de materiais no canteiro (isolado por project.id)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`canteiro_checklist_${project.id}`);
      setCheckedItems(saved ? JSON.parse(saved) : {});
    } catch {
      setCheckedItems({});
    }
  }, [project.id]);

  const toggleCheckItem = (itemId: string) => {
    const next = { ...checkedItems, [itemId]: !checkedItems[itemId] };
    setCheckedItems(next);
    try {
      localStorage.setItem(`canteiro_checklist_${project.id}`, JSON.stringify(next));
    } catch (e) {
      console.error(e);
    }
  };

  // Cálculo do progresso físico global
  const percentualFisico = useMemo(() => calcAvancoFisicoObra(etapas).percentual, [etapas]);
  const allowStageEdit = project.permissaoEdicaoEtapas !== false;
  const canEditStages = editModeEnabled && allowStageEdit;

  // Etapa selecionada pelo encarregado (permite alternar entre #1..#N)
  const etapaAtiva = etapas.find((e) => e.id === selectedEtapaId) || etapas[0] || null;
  const etapaAtivaIndex = etapaAtiva ? etapas.findIndex((e) => e.id === etapaAtiva.id) : -1;

  // Cálculos financeiros consolidados (isolados por obra)
  const totalOrcado = project.orcamentoTeto || (project.orcamentoMateriais || 0) + (project.orcamentoMaoObra || 0);
  const totalRealizado = (project.compras || []).reduce((acc, c) => acc + getCompraSignedValue(c), 0);
  const percentualFinanceiro = totalOrcado > 0 ? Math.min(Math.round((totalRealizado / totalOrcado) * 100), 100) : 0;
  const saldoDisponivel = Math.max(0, totalOrcado - totalRealizado);

  // Status do Semáforo Orçamentário
  const statusSemaforo = useMemo(() => {
    const desvio = percentualFinanceiro - percentualFisico;
    if (desvio > 15) {
      return {
        cor: 'bg-rose-500 text-rose-300 border-rose-500/30',
        dot: 'bg-rose-500',
        texto: 'Atenção: Desembolso adiantado frente ao físico',
        grau: 'vermelho',
      };
    }
    if (desvio > 5) {
      return {
        cor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        dot: 'bg-amber-400',
        texto: 'Atenção aos próximos lotes de acabamento',
        grau: 'amarelo',
      };
    }
    return {
      cor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-400',
      texto: 'Orçamento sob controle e margem técnica de 10% preservada',
      grau: 'verde',
    };
  }, [percentualFinanceiro, percentualFisico]);

  const persistEtapasCanteiro = (nextEtapas: EtapaObra[]) => {
    const normalized = nextEtapas.map((et, idx) => ({ ...et, ordem: idx + 1 }));
    onProjectUpdated({
      ...project,
      etapas: normalized,
      atualizadoEm: new Date().toISOString(),
    });
  };

  // Atualização rápida do avanço da etapa pelo encarregado
  const handleUpdateEtapaAvanco = (etapaId: string, percent: number) => {
    if (!editModeEnabled) return;
    const clamped = Math.min(100, Math.max(0, Math.round(percent || 0)));
    const updatedEtapas = etapas.map((e) => {
      if (e.id === etapaId) {
        return {
          ...e,
          percentualAvanco: clamped,
          status: deriveEtapaStatusFromProgress(
            clamped,
            e.status === 'pausada' && clamped < 100 ? 'pausada' : undefined
          ),
        };
      }
      return e;
    });
    persistEtapasCanteiro(updatedEtapas);
  };

  const handleUpdateEtapaPatch = (etapaId: string, patch: Partial<EtapaObra>) => {
    const isStatusOnly = Object.keys(patch).every((k) => k === 'status' || k === 'percentualAvanco');
    if (isStatusOnly && !editModeEnabled) return;
    if (!isStatusOnly && !canEditStages) return;

    const next = etapas.map((e) => {
      if (e.id !== etapaId) return e;
      const merged = { ...e, ...patch };
      if (patch.status !== undefined && patch.percentualAvanco === undefined) {
        merged.percentualAvanco = deriveProgressFromEtapaStatus(patch.status, e.percentualAvanco);
      }
      return merged;
    });
    persistEtapasCanteiro(next);
  };

  const handleMoveEtapaCanteiro = (idx: number, delta: -1 | 1) => {
    if (!canEditStages) return;
    const target = idx + delta;
    if (target < 0 || target >= etapas.length) return;
    const copy = [...etapas];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    persistEtapasCanteiro(copy);
  };

  const handleDeleteEtapaCanteiro = (etapaId: string) => {
    if (!canEditStages) return;
    const remaining = etapas.filter((e) => e.id !== etapaId);
    persistEtapasCanteiro(remaining);
    setIsStageEditorOpen(false);
    setSelectedEtapaId(remaining[0]?.id || '');
  };

  const handleAddEtapaCanteiro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditStages || !newEtapaNome.trim()) return;
    const nova: EtapaObra = {
      id: createEtapaId(),
      projetoId: project.id,
      nome: newEtapaNome.trim(),
      ordem: etapas.length + 1,
      percentualAvanco: 0,
      dataInicioEstimada: newEtapaInicio || undefined,
      dataFimEstimada: newEtapaFim || undefined,
      responsavel: project.mestreObra || undefined,
      status: 'nao_iniciada',
      fotosDiario: [],
    };
    persistEtapasCanteiro([...etapas, nova]);
    setSelectedEtapaId(nova.id);
    setNewEtapaNome('');
    setNewEtapaInicio('');
    setNewEtapaFim('');
    setIsAddStageOpen(false);
  };

  const handleApplyTemplateCanteiro = (key: StageTemplateKey) => {
    if (!canEditStages) return;
    const added = buildEtapasFromTemplate(project.id, key, project.mestreObra, etapas.length);
    if (added.length === 0) return;
    persistEtapasCanteiro([...etapas, ...added]);
    setSelectedEtapaId(added[0].id);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoProcessing(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setPhotoUrl(dataUrl);
      if (!photoCaption) setPhotoCaption(file.name.replace(/\.[^/.]+$/, ''));
    } finally {
      setPhotoProcessing(false);
    }
  };

  const handleAddPhotoCanteiro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModeEnabled || !etapaAtiva || !photoUrl.trim()) return;
    const newPhoto: FotoDiario = {
      id: `foto-${Date.now().toString(36)}`,
      etapaId: etapaAtiva.id,
      data: new Date().toISOString().split('T')[0],
      fotoUrl: photoUrl.trim(),
      legenda: photoCaption.trim() || `RDO · ${etapaAtiva.nome}`,
    };
    const next = etapas.map((et) =>
      et.id === etapaAtiva.id
        ? { ...et, fotosDiario: [...(et.fotosDiario || []), newPhoto] }
        : et
    );
    persistEtapasCanteiro(next);
    setPhotoUrl('');
    setPhotoCaption('');
    setIsPhotoModalOpen(false);
  };

  // Coleta de todas as fotos de diário das etapas
  const fotosRdo = useMemo(() => {
    const fotos: FotoDiario[] = [];
    etapas.forEach((et) => {
      if (et.fotosDiario && et.fotosDiario.length > 0) {
        fotos.push(...et.fotosDiario);
      }
    });
    return fotos;
  }, [etapas]);

  // Itens de materiais do cenário ativo para o checklist de canteiro
  const cenarioAtivo = project.cenarios?.find((c) => c.id === project.cenarioAtivoId) || project.cenarios?.[0];
  const itensChecklist = cenarioAtivo?.itens?.slice(0, 8) || [];

  return (
    <div className="space-y-4 pb-24 text-slate-100 max-w-lg mx-auto">
      {/* 1. Header do Canteiro: Frente Ativa & Identificação */}
      <div className="bg-gradient-to-br from-slate-900 to-[#0e1726] border border-slate-800 rounded-2xl p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-emerald-400">
                Canteiro de Obras Ativo
              </span>
            </div>
            <h1 className="text-lg font-black text-white tracking-tight leading-snug">
              {project.nome}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {project.cliente || 'Cliente não vinculado'} • {project.codigoObra || project.nome}
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('projetos')}
            className="flex items-center gap-1 text-[11px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2.5 py-1.5 rounded-lg active:scale-95 transition-all"
          >
            <span>Trocar</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mestre de Obras & Previsão */}
        <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center font-bold text-[10px]">
              {(project.mestreObra || 'E').charAt(0).toUpperCase()}
            </div>
            <span className="text-slate-300 font-semibold">
              Encarregado: {project.mestreObra || 'Não definido'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-[11px] font-mono tabular-nums">
              Entrega: {formatDateBR(project.dataPrevisao)}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Termômetro Executivo: Físico vs Financeiro */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Termômetro da Obra
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {percentualFisico}% Físico • {percentualFinanceiro}% Pago
          </span>
        </div>

        {/* Barras de Comparação Visual */}
        <div className="space-y-2">
          {/* Barra de Avanço Físico */}
          <div>
            <div className="flex justify-between text-xs font-semibold mb-1">
              <span className="text-slate-400">Avanço Físico Concluído</span>
              <span className="text-amber-400 font-mono font-bold">{percentualFisico}%</span>
            </div>
            <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full transition-all duration-500"
                style={{ width: `${percentualFisico}%` }}
              />
            </div>
          </div>

          {/* Barra de Desembolso Financeiro */}
          <div>
            <div className="flex justify-between text-xs font-semibold mb-1">
              <span className="text-slate-400">Desembolso Realizado (NFs)</span>
              <span className="text-sky-400 font-mono font-bold">
                R$ {totalRealizado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({percentualFinanceiro}%)
              </span>
            </div>
            <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 rounded-full transition-all duration-500"
                style={{ width: `${percentualFinanceiro}%` }}
              />
            </div>
          </div>
        </div>

        {/* Semáforo de Risco Orçamentário */}
        <div className={`p-2.5 rounded-xl border flex items-center gap-2.5 text-xs font-medium ${statusSemaforo.cor}`}>
          <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${statusSemaforo.dot}`} />
          <p className="leading-tight text-[11px]">{statusSemaforo.texto}</p>
        </div>

        {/* Métricas Rápidas: Teto, Realizado, Saldo */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-center">
          <div className="bg-slate-950/60 p-2 rounded-xl">
            <span className="text-[10px] text-slate-500 block uppercase font-mono">Teto Orçado</span>
            <span className="text-xs font-bold font-mono text-slate-200">
              R$ {(totalOrcado / 1000).toFixed(1)}k
            </span>
          </div>
          <div className="bg-slate-950/60 p-2 rounded-xl">
            <span className="text-[10px] text-slate-500 block uppercase font-mono">Gasto Real</span>
            <span className="text-xs font-bold font-mono text-amber-400">
              R$ {(totalRealizado / 1000).toFixed(1)}k
            </span>
          </div>
          <div className="bg-slate-950/60 p-2 rounded-xl">
            <span className="text-[10px] text-slate-500 block uppercase font-mono">Saldo em Conta</span>
            <span className="text-xs font-bold font-mono text-emerald-400">
              R$ {(saldoDisponivel / 1000).toFixed(1)}k
            </span>
          </div>
        </div>
      </div>

      {/* 2.5 Requisições do Canteiro (WhatsApp / N8N Pipeline em Tempo Real) */}
      <div className="bg-gradient-to-br from-slate-900 to-[#0a151d] border border-emerald-900/40 rounded-2xl p-4 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  WhatsApp Canteiro (IA Inbound)
                </h2>
              </div>
              <p className="text-[10px] text-slate-400">Grupo Oficial Obra ICENV</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-800/40 text-emerald-300 font-bold">
              {requisicoes.length} {requisicoes.length === 1 ? 'pedido' : 'pedidos'}
            </span>
            <button
              onClick={fetchRequisicoes}
              disabled={loadingRequisicoes}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-emerald-400 transition-colors"
              title="Atualizar mensagens do WhatsApp"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRequisicoes ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          </div>
        </div>

        {requisicoes.length === 0 ? (
          <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-3 text-center">
            <p className="text-xs text-slate-400 font-medium">
              Nenhuma requisição pendente no momento.
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Mensagens ou áudios do encarregado enviados no grupo do WhatsApp aparecem aqui automaticamente.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {requisicoes.map((req) => (
              <div
                key={req.id}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/90 hover:border-emerald-800/50 transition-all space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {req.remetente_nome || 'Mestre de Obras'}
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                        {req.canal || 'WhatsApp'}
                      </span>
                    </div>
                    {req.criado_em && (
                      <span className="text-[10px] text-slate-500 font-mono block">
                        {new Date(req.criado_em).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                      req.status === 'Aprovado'
                        ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/40'
                        : 'bg-amber-950/40 text-amber-300 border border-amber-800/40'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>

                {/* Mensagem original transcrita */}
                <div className="bg-slate-900/70 rounded-lg p-2 border border-slate-800/60 text-xs text-slate-300 italic">
                  "{req.texto_original}"
                </div>

                {/* Itens estruturados extraídos pela IA */}
                {req.itens && req.itens.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <span className="text-[10px] uppercase font-mono font-semibold text-slate-400 block">
                      Itens Identificados pela IA:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {req.itens.map((it, idx) => (
                        <div
                          key={it.id || idx}
                          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-950/30 border border-emerald-800/30 text-xs font-medium text-emerald-200"
                        >
                          <span className="font-mono font-bold text-emerald-400">
                            {it.qtd_solicitada} {it.unidade_solicitada || 'un'}
                          </span>
                          <span>•</span>
                          <span className="text-slate-200">{it.descricao_informal}</span>
                          {it.loja_sugerida_nome && (
                            <span className="text-[10px] text-amber-300 font-mono">
                              ({it.loja_sugerida_nome})
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Botões de Ação */}
                {req.status !== 'Aprovado' && (
                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => handleApproveRequisicao(req.id)}
                      className="flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-700/50 px-2.5 py-1 rounded-lg transition-all active:scale-95"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Homologar Pedido</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Controle & Edição das Etapas Físicas no Canteiro */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardHat className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Etapa Física em Campo
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {etapaAtiva && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold tabular-nums">
                Etapa {etapaAtiva.ordem || etapaAtivaIndex + 1} de {etapas.length}
              </span>
            )}
            {canEditStages && (
              <button
                type="button"
                onClick={() => {
                  setIsAddStageOpen((v) => !v);
                  setIsStageEditorOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                  isAddStageOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-400'
                    : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
                }`}
              >
                <Plus className="w-3 h-3" />
                <span>Nova</span>
              </button>
            )}
            {!allowStageEdit && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-mono"
                title="Estrutura travada (Baseline)"
              >
                <Lock className="w-3 h-3" />
                Travada
              </span>
            )}
          </div>
        </div>

        {/* Form + Nova Etapa no Canteiro */}
        {isAddStageOpen && canEditStages && (
          <form
            onSubmit={handleAddEtapaCanteiro}
            className="bg-slate-950/90 border border-amber-400/40 rounded-xl p-3 space-y-2"
          >
            <input
              type="text"
              required
              value={newEtapaNome}
              onChange={(e) => setNewEtapaNome(e.target.value)}
              placeholder="Nome da nova etapa física..."
              className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={newEtapaInicio}
                onChange={(e) => setNewEtapaInicio(e.target.value)}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
              />
              <input
                type="date"
                value={newEtapaFim}
                onChange={(e) => setNewEtapaFim(e.target.value)}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddStageOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!newEtapaNome.trim()}
                className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] disabled:opacity-40"
              >
                Adicionar Etapa
              </button>
            </div>
          </form>
        )}

        {etapas.length === 0 ? (
          <div className="bg-slate-950/70 border border-dashed border-slate-800 rounded-xl p-4 text-center space-y-2.5">
            <p className="text-xs text-slate-400">
              Esta sub-obra ainda não possui etapas físicas cadastradas.
            </p>
            {canEditStages && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {(['reforma_sanitaria', 'obra_civil'] as StageTemplateKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleApplyTemplateCanteiro(key)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-amber-300"
                  >
                    + {STAGE_TEMPLATES[key].label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Pílulas touch + seletor para trocar qualquer etapa (#1..#N) */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {etapas.map((et, idx) => {
                  const isSel = etapaAtiva?.id === et.id;
                  const pct = et.percentualAvanco || 0;
                  const done = pct >= 100 || et.status === 'concluida';
                  return (
                    <button
                      key={et.id}
                      type="button"
                      onClick={() => {
                        setSelectedEtapaId(et.id);
                        setIsStageEditorOpen(false);
                      }}
                      className={`flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono tabular-nums border transition-all ${
                        isSel
                          ? 'bg-amber-400 text-slate-950 border-amber-400 font-black'
                          : done
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <span>#{et.ordem || idx + 1}</span>
                      <span>{pct}%</span>
                    </button>
                  );
                })}
              </div>

              <select
                value={etapaAtiva?.id || ''}
                onChange={(e) => {
                  setSelectedEtapaId(e.target.value);
                  setIsStageEditorOpen(false);
                }}
                aria-label="Selecionar etapa física no canteiro"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
              >
                {etapas.map((et, idx) => (
                  <option key={et.id} value={et.id}>
                    #{et.ordem || idx + 1} · {et.nome} ({et.percentualAvanco || 0}%)
                  </option>
                ))}
              </select>
            </div>

            {etapaAtiva && (
              <>
                <div className="flex items-start justify-between gap-2 pt-1">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white leading-snug">
                      {etapaAtiva.nome}
                    </h3>
                    {(etapaAtiva.dataInicioEstimada || etapaAtiva.dataFimEstimada) && (
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums block mt-0.5">
                        {formatDateBR(etapaAtiva.dataInicioEstimada)} → {formatDateBR(etapaAtiva.dataFimEstimada)}
                      </span>
                    )}
                    {etapaAtiva.observacoes && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                        {etapaAtiva.observacoes}
                      </p>
                    )}
                  </div>
                  {canEditStages && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsStageEditorOpen((v) => !v);
                        setIsAddStageOpen(false);
                      }}
                      className={`flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        isStageEditorOpen
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                      }`}
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                  )}
                </div>

                {/* Gaveta Inline para Edição da Etapa Selecionada */}
                {isStageEditorOpen && canEditStages && (
                  <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div>
                      <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                        Nome da Etapa
                      </label>
                      <input
                        type="text"
                        value={etapaAtiva.nome}
                        onChange={(e) =>
                          handleUpdateEtapaPatch(etapaAtiva.id, { nome: e.target.value })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Início
                        </label>
                        <input
                          type="date"
                          value={etapaAtiva.dataInicioEstimada || ''}
                          onChange={(e) =>
                            handleUpdateEtapaPatch(etapaAtiva.id, {
                              dataInicioEstimada: e.target.value || undefined,
                            })
                          }
                          className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-200 outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                          Término
                        </label>
                        <input
                          type="date"
                          value={etapaAtiva.dataFimEstimada || ''}
                          onChange={(e) =>
                            handleUpdateEtapaPatch(etapaAtiva.id, {
                              dataFimEstimada: e.target.value || undefined,
                            })
                          }
                          className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-200 outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                        Responsável &amp; Observações
                      </label>
                      <input
                        type="text"
                        value={etapaAtiva.responsavel || ''}
                        placeholder="Responsável da frente"
                        onChange={(e) =>
                          handleUpdateEtapaPatch(etapaAtiva.id, {
                            responsavel: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400 mb-2"
                      />
                      <textarea
                        rows={2}
                        value={etapaAtiva.observacoes || ''}
                        placeholder="Notas de campo..."
                        onChange={(e) =>
                          handleUpdateEtapaPatch(etapaAtiva.id, {
                            observacoes: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={etapaAtivaIndex <= 0}
                          onClick={() => handleMoveEtapaCanteiro(etapaAtivaIndex, -1)}
                          className="p-1.5 rounded-lg bg-slate-900 text-slate-300 border border-slate-800 disabled:opacity-35"
                          title="Mover para cima"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={etapaAtivaIndex >= etapas.length - 1}
                          onClick={() => handleMoveEtapaCanteiro(etapaAtivaIndex, 1)}
                          className="p-1.5 rounded-lg bg-slate-900 text-slate-300 border border-slate-800 disabled:opacity-35"
                          title="Mover para baixo"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteEtapaCanteiro(etapaAtiva.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Excluir Etapa</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Botões Rápidos de Status */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'em_andamento', label: 'Em Andamento' },
                      { id: 'pausada', label: 'Pausada' },
                      { id: 'concluida', label: 'Concluída' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      disabled={!editModeEnabled}
                      onClick={() => handleUpdateEtapaPatch(etapaAtiva.id, { status: st.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        etapaAtiva.status === st.id
                          ? st.id === 'concluida'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : st.id === 'pausada'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      } disabled:opacity-40`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {/* Seletor Rápido Touch de Avanço com Ajuste Fino -5 / +5 */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Atualizar avanço físico:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!editModeEnabled}
                        onClick={() =>
                          handleUpdateEtapaAvanco(
                            etapaAtiva.id,
                            (etapaAtiva.percentualAvanco || 0) - 5
                          )
                        }
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] disabled:opacity-40 inline-flex items-center gap-0.5"
                      >
                        <Minus className="w-3 h-3" />5%
                      </button>
                      <strong className="text-amber-400 font-mono tabular-nums min-w-[36px] text-center">
                        {etapaAtiva.percentualAvanco || 0}%
                      </strong>
                      <button
                        type="button"
                        disabled={!editModeEnabled}
                        onClick={() =>
                          handleUpdateEtapaAvanco(
                            etapaAtiva.id,
                            (etapaAtiva.percentualAvanco || 0) + 5
                          )
                        }
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] disabled:opacity-40 inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" />5%
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 25, 50, 75, 100].map((val) => {
                      const isSelected = (etapaAtiva.percentualAvanco || 0) === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          disabled={!editModeEnabled}
                          onClick={() => handleUpdateEtapaAvanco(etapaAtiva.id, val)}
                          className={`py-2 rounded-xl text-xs font-mono font-bold tabular-nums transition-all active:scale-90 ${
                            isSelected
                              ? 'bg-amber-400 text-slate-950 shadow-md font-black'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          } disabled:opacity-40`}
                        >
                          {val}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* 4. Diário de Obra (RDO Fotográfico do Canteiro) */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-sky-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Diário de Obra (RDO)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {editModeEnabled && etapaAtiva && (
              <button
                type="button"
                onClick={() => {
                  setPhotoUrl('');
                  setPhotoCaption('');
                  setIsPhotoModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[11px] font-bold text-amber-300"
              >
                <Camera className="w-3 h-3" />
                <span>+ Foto RDO</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('etapas')}
              className="text-[11px] font-bold text-sky-400 hover:text-sky-300 flex items-center gap-0.5"
            >
              <span>Ver Todas</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {fotosRdo.length === 0 ? (
          <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-4 text-center">
            <Camera className="w-8 h-8 text-slate-600 mx-auto mb-1.5" />
            <p className="text-xs text-slate-400 font-medium">
              Fotos da obra são sincronizadas via WhatsApp / Drive de canteiro.
            </p>
            <p className="text-[10px] text-slate-500 mt-1">
              Assim que o mestre Wagner enviar registros de evolução, eles aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {fotosRdo.slice(0, 4).map((foto) => (
              <div
                key={foto.id}
                onClick={() => setSelectedPhotoForLightbox(foto)}
                className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 group cursor-pointer active:scale-95 transition-all shadow-sm"
              >
                <img
                  src={foto.fotoUrl}
                  alt={foto.legenda}
                  className="w-full h-28 object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent">
                  <span className="text-[10px] text-slate-300 block truncate font-medium">
                    {foto.legenda}
                  </span>
                  <span className="text-[9px] text-slate-500 font-mono">
                    {foto.data}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Checklist Touch de Materiais no Canteiro */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Checklist de Materiais no Canteiro
            </h2>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          Toque para confirmar os itens que já foram descarregados no canteiro:
        </p>

        <div className="space-y-1.5">
          {itensChecklist.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-2 text-center">Nenhum insumo planejado no cenário ativo.</p>
          ) : (
            itensChecklist.map((item) => {
              const isChecked = !!checkedItems[item.id];
              return (
                <div
                  key={item.id}
                  onClick={() => toggleCheckItem(item.id)}
                  className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer active:scale-98 ${
                    isChecked
                      ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className={`text-xs font-bold block truncate ${isChecked ? 'line-through text-slate-400' : 'text-white'}`}>
                        {item.materialNome}
                      </span>
                      <span className="text-[10px] text-slate-400 block font-mono">
                        {item.quantidadeComPerda} {item.unidade} • {item.lojaReferencia || 'Depósito'}
                      </span>
                    </div>
                  </div>

                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded flex-shrink-0 font-mono ${
                    isChecked ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {isChecked ? 'No Canteiro' : 'Aguardando'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 6. Últimas NFs & Faturas Homologadas */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Últimas NFs & Recibos
            </h2>
          </div>
          <button
            onClick={() => onNavigateTab('execucao')}
            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
          >
            <span>Ver Todas</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1.5">
          {(project.compras || []).slice(0, 3).map((compra) => (
            <div
              key={compra.id}
              className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs"
            >
              <div className="min-w-0 pr-2">
                <span className="font-bold text-slate-200 block truncate">{compra.fornecedorLoja}</span>
                <span className="text-[10px] text-slate-400 block truncate font-mono">
                  {compra.numeroNotaFiscal ? `NF ${compra.numeroNotaFiscal}` : 'Recibo'} • {compra.data}
                </span>
              </div>
              <span className="font-mono font-bold text-sky-400 whitespace-nowrap">
                R$ {compra.valorTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Lightbox Modal de Alta Resolução para o Canteiro */}
      {selectedPhotoForLightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setSelectedPhotoForLightbox(null)}
        >
          <div
            className="max-w-md w-full bg-[#0b0f19] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl space-y-3 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0 pr-2">
                <span className="text-xs font-bold text-white block truncate">
                  {selectedPhotoForLightbox.legenda}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {selectedPhotoForLightbox.data} • Registro RDO
                </span>
              </div>
              <button
                onClick={() => setSelectedPhotoForLightbox(null)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center font-bold text-sm transition-colors"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>
            <img
              src={selectedPhotoForLightbox.fotoUrl}
              alt={selectedPhotoForLightbox.legenda}
              className="w-full max-h-[65vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}

      {/* Modal Foto RDO no Canteiro */}
      {isPhotoModalOpen && etapaAtiva && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-400" />
                Registrar Foto · #{etapaAtiva.ordem}
              </h3>
              <button
                type="button"
                onClick={() => setIsPhotoModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddPhotoCanteiro} className="space-y-3 text-xs">
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#060911] border border-dashed border-slate-700 hover:border-amber-400/60 text-slate-300 cursor-pointer">
                <Upload className="w-4 h-4 text-amber-400" />
                <span>{photoProcessing ? 'Processando...' : 'Câmera ou Arquivo Local'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                required
                placeholder="Ou URL / Data URI da foto..."
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg p-2 text-slate-200 text-xs font-mono outline-none focus:border-amber-400"
              />
              <input
                type="text"
                placeholder="Legenda técnica (ex: Impermeabilização testada)"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                className="w-full bg-[#060911] border border-slate-800 rounded-lg p-2 text-slate-200 text-xs outline-none focus:border-amber-400"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsPhotoModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!photoUrl.trim() || photoProcessing}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-40"
                >
                  Salvar Foto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
