import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wrench,
  Plus,
  Search,
  AlertTriangle,
  Edit3,
  Trash2,
  Calendar,
  User,
  Users,
  Hammer,
  MapPin,
  RefreshCw,
  Check,
  X,
  Receipt,
  Split,
  FolderSearch,
  Sparkles,
  FileText,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import {
  CategoriaServicoObra,
  Cliente,
  Loja,
  PagamentoServico,
  Projeto,
  RegimeServicoObra,
  ServicoAlocacaoFase,
  ServicoObra,
  StatusServicoObra,
} from '../types';
import {
  apiService,
  OrcamentosScanResponse,
  ServicosClienteResponse,
} from '../services/apiService';
import { ServiceSplitModal, ServiceSplitTarget } from './ServiceSplitModal';
import { TabType } from './Navigation';

interface ServicesManagementScreenProps {
  project: Projeto | null;
  activeCliente?: Cliente | null;
  obrasDoCliente: Projeto[];
  lojas: Loja[];
  editModeEnabled?: boolean;
  onProjectUpdated: (updated: Projeto) => void;
  onNavigateTab?: (tab: TabType) => void;
  onSelectObraAndNavigate?: (obraId: string, tab: TabType) => void;
  onOpenIngestNfse?: () => void;
  onServicosChanged?: () => void;
  refreshSignal?: number;
}

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const formatDateBR = (iso?: string) => {
  if (!iso) return '—';
  const parts = iso.split('T')[0].split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const CATEGORIA_LABELS: Record<CategoriaServicoObra, string> = {
  empreitada_global: 'Empreitada Global',
  demolicao_civil: 'Demolição & Civil',
  hidraulica_eletrica: 'Hidráulica & Elétrica',
  revestimentos: 'Revestimentos & Piso',
  marmoraria: 'Marmoraria',
  gesso_drywall: 'Gesso & Drywall',
  marcenaria_divisorias: 'Marcenaria & Divisórias',
  pintura: 'Pintura',
  cacamba_limpeza: 'Caçamba & Limpeza',
  projeto_laudo: 'Projeto & Laudo',
  aditivo_extra: 'Aditivo / Extra',
};

const REGIME_LABELS: Record<RegimeServicoObra, string> = {
  empreitada_fechada: 'Empreitada Fechada',
  preco_unitario: 'Preço Unitário',
  diaria: 'Diária',
  aditivo: 'Aditivo',
};

const ORIGEM_LABELS: Record<'orcamento' | 'nfse' | 'manual', string> = {
  orcamento: 'Orçamento',
  nfse: 'NFS-e',
  manual: 'Manual',
};

const STATUS_CONFIG: Record<StatusServicoObra, { label: string; cls: string }> = {
  cotacao: {
    label: 'Em Cotação',
    cls: 'bg-slate-800 text-slate-300 border-slate-700',
  },
  contratado: {
    label: 'Contratado',
    cls: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  },
  em_execucao: {
    label: 'Em Execução',
    cls: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  },
  medido: {
    label: 'Medido',
    cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  concluido: {
    label: 'Concluído',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  pausado: {
    label: 'Pausado',
    cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  cancelado: {
    label: 'Cancelado',
    cls: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  },
};

export const ServicesManagementScreen: React.FC<ServicesManagementScreenProps> = ({
  project,
  activeCliente,
  obrasDoCliente,
  lojas,
  editModeEnabled = true,
  onProjectUpdated,
  onNavigateTab,
  onSelectObraAndNavigate,
  onOpenIngestNfse,
  onServicosChanged,
  refreshSignal = 0,
}) => {
  if (!project) return null;

  const clienteId = activeCliente?.id || project.clienteId || '';

  const [scopeMode, setScopeMode] = useState<'fase' | 'cliente'>('fase');
  const [subTab, setSubTab] = useState<'ordens' | 'pagamentos' | 'prestadores' | 'documentos'>('ordens');

  const [apiClienteData, setApiClienteData] = useState<{
    raw: ServicosClienteResponse;
    servicos: ServicoObra[];
    pagamentos: PagamentoServico[];
  } | null>(null);
  const [apiFaseServicos, setApiFaseServicos] = useState<ServicoObra[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [scanResult, setScanResult] = useState<OrcamentosScanResponse | null>(null);
  const [scanningOrc, setScanningOrc] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [origemFilter, setOrigemFilter] = useState<string>('todas');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<string>('todos');

  const [splitTarget, setSplitTarget] = useState<ServiceSplitTarget | null>(null);

  // Modal Ordem de Serviço
  const [isSrvModalOpen, setIsSrvModalOpen] = useState(false);
  const [editingSrvId, setEditingSrvId] = useState<string | null>(null);
  const [srvCodigo, setSrvCodigo] = useState('');
  const [srvTitulo, setSrvTitulo] = useState('');
  const [srvEscopo, setSrvEscopo] = useState('');
  const [srvCategoria, setSrvCategoria] = useState<CategoriaServicoObra>('empreitada_global');
  const [srvRegime, setSrvRegime] = useState<RegimeServicoObra>('empreitada_fechada');
  const [srvOrigem, setSrvOrigem] = useState<'orcamento' | 'nfse' | 'manual'>('orcamento');
  const [srvNumeroNfse, setSrvNumeroNfse] = useState('');
  const [srvArquivoPath, setSrvArquivoPath] = useState('');
  const [srvPrestador, setSrvPrestador] = useState('');
  const [srvContato, setSrvContato] = useState('');
  const [srvEtapaId, setSrvEtapaId] = useState('');
  const [srvAmbienteId, setSrvAmbienteId] = useState('');
  const [srvUnidade, setSrvUnidade] = useState('vb');
  const [srvQtd, setSrvQtd] = useState<string>('1');
  const [srvValorUnit, setSrvValorUnit] = useState<string>('0');
  const [srvValorContratado, setSrvValorContratado] = useState<string>('0');
  const [srvPercentual, setSrvPercentual] = useState<number>(0);
  const [srvInicio, setSrvInicio] = useState('');
  const [srvFim, setSrvFim] = useState('');
  const [srvStatus, setSrvStatus] = useState<StatusServicoObra>('contratado');
  const [srvAllocMode, setSrvAllocMode] = useState<'unico' | 'percentual'>('unico');
  const [srvTargetFaseId, setSrvTargetFaseId] = useState<string>(project.id);
  const [srvSplitPctMap, setSrvSplitPctMap] = useState<Record<string, number>>({});
  const [savingSrv, setSavingSrv] = useState(false);

  // Modal Pagamento / Medição
  const [isPagModalOpen, setIsPagModalOpen] = useState(false);
  const [editingPagId, setEditingPagId] = useState<string | null>(null);
  const [pagServicoId, setPagServicoId] = useState('');
  const [pagDescricao, setPagDescricao] = useState('');
  const [pagData, setPagData] = useState(new Date().toISOString().split('T')[0]);
  const [pagValor, setPagValor] = useState<string>('');
  const [pagForma, setPagForma] = useState<PagamentoServico['formaPagamento']>('pix');
  const [pagStatus, setPagStatus] = useState<PagamentoServico['status']>('pago');
  const [pagObs, setPagObs] = useState('');
  const [savingPag, setSavingPag] = useState(false);

  const loadFromBackend = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cliRes, faseRes] = await Promise.all([
        clienteId ? apiService.getServicosCliente(clienteId) : Promise.resolve(null),
        apiService.getServicosProjeto(project.id),
      ]);
      if (cliRes) setApiClienteData(cliRes);
      if (faseRes) setApiFaseServicos(faseRes);
    } catch (err: any) {
      setErrorMsg(err?.detail || err?.message || 'Falha ao carregar serviços do servidor.');
    } finally {
      setLoading(false);
    }
  }, [clienteId, project.id]);

  useEffect(() => {
    void loadFromBackend();
  }, [loadFromBackend, refreshSignal]);

  const etapas = project.etapas || [];
  const ambientes = project.ambientes || [];

  // Lista ativa conforme escopo ('fase' mostra valores rateados na fase; 'cliente' mostra consolidado único)
  const faseServicos = useMemo(() => {
    if (apiFaseServicos !== null) return apiFaseServicos;
    return project.servicos || [];
  }, [apiFaseServicos, project.servicos]);

  const clienteServicos = useMemo(() => {
    if (apiClienteData) return apiClienteData.servicos;
    return faseServicos;
  }, [apiClienteData, faseServicos]);

  const servicos = scopeMode === 'cliente' ? clienteServicos : faseServicos;

  const pagamentos = useMemo(() => {
    if (scopeMode === 'cliente' && apiClienteData) {
      return apiClienteData.pagamentos;
    }
    if (apiFaseServicos !== null) {
      return apiFaseServicos.flatMap((s) => s.pagamentos || []);
    }
    return project.pagamentosServicos || [];
  }, [scopeMode, apiClienteData, apiFaseServicos, project.pagamentosServicos]);

  const activeServicos = useMemo(
    () => servicos.filter((s) => s.status !== 'cancelado'),
    [servicos]
  );

  const metrics = useMemo(() => {
    const totalBase = activeServicos
      .filter((s) => s.regime !== 'aditivo' && s.categoria !== 'aditivo_extra')
      .reduce((acc, s) => acc + (s.valorContratado || 0), 0);
    const totalAditivos = activeServicos
      .filter((s) => s.regime === 'aditivo' || s.categoria === 'aditivo_extra')
      .reduce((acc, s) => acc + (s.valorContratado || 0), 0);
    const totalContratado = totalBase + totalAditivos;

    const valorMedido = activeServicos.reduce(
      (acc, s) => acc + (s.valorContratado || 0) * ((s.percentualExecutado || 0) / 100),
      0
    );
    const pctFisicoPonderado =
      totalContratado > 0 ? Math.round((valorMedido / totalContratado) * 100) : 0;

    const totalPago = pagamentos
      .filter((p) => p.status === 'pago')
      .reduce((acc, p) => acc + (p.valor || 0), 0);
    const totalProgramado = pagamentos
      .filter((p) => p.status !== 'pago')
      .reduce((acc, p) => acc + (p.valor || 0), 0);

    const saldoRestante = Math.max(0, totalContratado - totalPago);
    const pctPago = totalContratado > 0 ? Math.round((totalPago / totalContratado) * 100) : 0;
    const desvioFisicoFinanceiro = pctPago - pctFisicoPonderado;

    return {
      totalBase,
      totalAditivos,
      totalContratado,
      valorMedido,
      pctFisicoPonderado,
      totalPago,
      totalProgramado,
      saldoRestante,
      pctPago,
      desvioFisicoFinanceiro,
    };
  }, [activeServicos, pagamentos]);

  const faseContratadoTotal = useMemo(
    () =>
      faseServicos
        .filter((s) => s.status !== 'cancelado')
        .reduce((acc, s) => acc + (s.valorContratado || 0), 0),
    [faseServicos]
  );

  const tetoMaoObra = project.orcamentoMaoObra || 0;
  const hasTetoDivergence =
    faseContratadoTotal > 0 && Math.abs(tetoMaoObra - faseContratadoTotal) > 0.05;

  const prestadoresSugeridos = useMemo(() => {
    const names = new Set<string>();
    if (project.mestreObra) names.add(project.mestreObra);
    clienteServicos.forEach((s) => {
      if (s.prestadorNome) names.add(s.prestadorNome);
    });
    lojas.forEach((l) => names.add(l.nome));
    return Array.from(names);
  }, [project.mestreObra, clienteServicos, lojas]);

  const filteredServicos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return servicos.filter((s) => {
      if (origemFilter !== 'todas' && (s.origemDocumento || 'orcamento') !== origemFilter) {
        return false;
      }
      if (categoriaFilter !== 'todas' && s.categoria !== categoriaFilter) return false;
      if (statusFilter !== 'todos' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.titulo.toLowerCase().includes(q) ||
        s.escopoDetalhado.toLowerCase().includes(q) ||
        s.prestadorNome.toLowerCase().includes(q) ||
        (s.codigoServico || '').toLowerCase().includes(q) ||
        (s.numeroNfse || '').toLowerCase().includes(q) ||
        (s.arquivoRepositorioPath || '').toLowerCase().includes(q)
      );
    });
  }, [servicos, origemFilter, categoriaFilter, statusFilter, searchTerm]);

  const consolidadoPrestadores = useMemo(() => {
    if (apiClienteData?.raw.por_prestador) {
      return apiClienteData.raw.por_prestador;
    }
    const map = new Map<string, any>();
    clienteServicos
      .filter((s) => s.status !== 'cancelado')
      .forEach((s) => {
        const key = s.prestadorNome.trim() || 'Não informado';
        const cur = map.get(key) || {
          prestador: key,
          cnpj: s.cnpjPrestador,
          contratado: 0,
          pago: 0,
          programado: 0,
          saldo: 0,
          contratos: [],
        };
        const vCont = s.valorContratadoTotal ?? s.valorContratado;
        cur.contratado += vCont;
        cur.pago += s.valorPago || 0;
        cur.programado += s.valorProgramado || 0;
        cur.saldo = Math.max(0, cur.contratado - cur.pago);
        cur.contratos.push({
          id: s.id,
          codigo_servico: s.codigoServico,
          titulo: s.titulo,
          origem_documento: s.origemDocumento || 'orcamento',
          numero_nfse: s.numeroNfse,
          valor_contratado: vCont,
          percentual_executado: s.percentualExecutado,
          is_split: s.isSplit,
          alocacoes: s.alocacoes || [],
        });
        map.set(key, cur);
      });
    return Array.from(map.values()).sort((a, b) => b.contratado - a.contratado);
  }, [apiClienteData, clienteServicos]);

  const nfseDocumentos = useMemo(
    () => clienteServicos.filter((s) => s.origemDocumento === 'nfse' || Boolean(s.numeroNfse)),
    [clienteServicos]
  );

  const handleScanOrcamentos = async () => {
    if (!clienteId) return;
    setScanningOrc(true);
    try {
      const res = await apiService.scanOrcamentosCliente(clienteId);
      setScanResult(res);
    } finally {
      setScanningOrc(false);
    }
  };

  const notifyAfterMutation = async () => {
    await loadFromBackend();
    onServicosChanged?.();
  };

  const handleSyncTeto = () => {
    if (!editModeEnabled) return;
    const nextOrcMo = Math.round(faseContratadoTotal * 100) / 100;
    const nextTeto = Math.round(((nextOrcMo || 0) + (project.orcamentoMateriais || 0)) * 100) / 100;
    onProjectUpdated({
      ...project,
      orcamentoMaoObra: nextOrcMo,
      orcamentoTeto: nextTeto,
    });
  };

  const openNewSrvModal = () => {
    if (!editModeEnabled) return;
    const nextNum = clienteServicos.length + 1;
    setEditingSrvId(null);
    setSrvCodigo(`SRV-${String(nextNum).padStart(2, '0')}`);
    setSrvTitulo('');
    setSrvEscopo('');
    setSrvCategoria('empreitada_global');
    setSrvRegime('empreitada_fechada');
    setSrvOrigem('orcamento');
    setSrvNumeroNfse('');
    setSrvArquivoPath('');
    setSrvPrestador(project.mestreObra || '');
    setSrvContato('');
    setSrvEtapaId(etapas[0]?.id || '');
    setSrvAmbienteId(ambientes[0]?.id || '');
    setSrvUnidade('vb');
    setSrvQtd('1');
    setSrvValorUnit('0');
    setSrvValorContratado('0');
    setSrvPercentual(0);
    setSrvInicio(project.dataInicio || '');
    setSrvFim(project.dataPrevisao || '');
    setSrvStatus('contratado');
    setSrvAllocMode('unico');
    setSrvTargetFaseId(project.id);
    const pctInit: Record<string, number> = {};
    obrasDoCliente.forEach((o) => {
      pctInit[o.id] = o.id === project.id ? 100 : 0;
    });
    setSrvSplitPctMap(pctInit);
    setIsSrvModalOpen(true);
  };

  const openEditSrvModal = (s: ServicoObra) => {
    if (!editModeEnabled) return;
    setEditingSrvId(s.id);
    setSrvCodigo(s.codigoServico || '');
    setSrvTitulo(s.titulo);
    setSrvEscopo(s.escopoDetalhado);
    setSrvCategoria(s.categoria);
    setSrvRegime(s.regime);
    setSrvOrigem(s.origemDocumento || 'orcamento');
    setSrvNumeroNfse(s.numeroNfse || '');
    setSrvArquivoPath(s.arquivoRepositorioPath || '');
    setSrvPrestador(s.prestadorNome);
    setSrvContato(s.prestadorContato || '');
    setSrvEtapaId(s.etapaId || '');
    setSrvAmbienteId(s.ambienteId || '');
    setSrvUnidade(s.unidade || 'vb');
    setSrvQtd(String(s.quantidade ?? 1));
    setSrvValorUnit(String(s.valorUnitario ?? s.valorContratadoTotal ?? s.valorContratado));
    setSrvValorContratado(String(s.valorContratadoTotal ?? s.valorContratado));
    setSrvPercentual(s.percentualExecutado || 0);
    setSrvInicio(s.dataInicio || '');
    setSrvFim(s.dataPrevisaoFim || '');
    setSrvStatus(s.status);
    setIsSrvModalOpen(true);
  };

  const handleRegimeOrMeasureChange = (
    nextRegime: RegimeServicoObra,
    nextQtdStr: string,
    nextUnitStr: string
  ) => {
    setSrvRegime(nextRegime);
    setSrvQtd(nextQtdStr);
    setSrvValorUnit(nextUnitStr);
    if (nextRegime === 'preco_unitario' || nextRegime === 'diaria') {
      const calc = (Number(nextQtdStr) || 0) * (Number(nextUnitStr) || 0);
      setSrvValorContratado(calc.toFixed(2));
    }
  };

  const handleSaveSrvModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvTitulo.trim() || !srvPrestador.trim() || !editModeEnabled) return;

    const valorFinal = Number(srvValorContratado) || 0;
    setSavingSrv(true);
    try {
      if (editingSrvId) {
        await apiService.updateServico(editingSrvId, {
          codigo_servico: srvCodigo.trim() || null,
          titulo: srvTitulo.trim(),
          escopo_etapa: srvEscopo.trim() || srvTitulo.trim(),
          categoria: srvCategoria,
          regime: srvRegime,
          origem_documento: srvOrigem,
          numero_nfse: srvNumeroNfse.trim() || null,
          arquivo_repositorio_path: srvArquivoPath.trim() || null,
          prestador_nome: srvPrestador.trim(),
          prestador_contato: srvContato.trim() || null,
          etapa_id: srvEtapaId || null,
          ambiente_id: srvAmbienteId || null,
          unidade: srvUnidade.trim() || 'vb',
          quantidade: Number(srvQtd) || 1,
          valor_unitario: Number(srvValorUnit) || valorFinal,
          valor_contratado: valorFinal,
          percentual_executado: srvPercentual,
          data_inicio: srvInicio || null,
          data_previsao_fim: srvFim || null,
          status: srvStatus,
        });
      } else {
        const alocacoesPayload =
          srvAllocMode === 'percentual' && obrasDoCliente.length > 1
            ? obrasDoCliente
                .filter((o) => (Number(srvSplitPctMap[o.id]) || 0) > 0)
                .map((o) => ({
                  projeto_id: o.id,
                  percentual_alocado: Number(srvSplitPctMap[o.id]),
                }))
            : [{ projeto_id: srvTargetFaseId || project.id, percentual_alocado: 100 }];

        await apiService.createServico({
          cliente_id: clienteId || project.clienteId || null,
          projeto_macro_id: project.projetoMacroId || null,
          projeto_id: alocacoesPayload.length === 1 ? alocacoesPayload[0].projeto_id : null,
          codigo_servico: srvCodigo.trim() || undefined,
          titulo: srvTitulo.trim(),
          escopo_etapa: srvEscopo.trim() || srvTitulo.trim(),
          categoria: srvCategoria,
          regime: srvRegime,
          origem_documento: srvOrigem,
          numero_nfse: srvNumeroNfse.trim() || undefined,
          arquivo_repositorio_path: srvArquivoPath.trim() || undefined,
          prestador_nome: srvPrestador.trim(),
          prestador_contato: srvContato.trim() || undefined,
          etapa_id: srvEtapaId || null,
          ambiente_id: srvAmbienteId || null,
          unidade: srvUnidade.trim() || 'vb',
          quantidade: Number(srvQtd) || 1,
          valor_unitario: Number(srvValorUnit) || valorFinal,
          valor_contratado: valorFinal,
          percentual_executado: srvPercentual,
          data_inicio: srvInicio || null,
          data_previsao_fim: srvFim || null,
          status: srvStatus,
          criterio_split: alocacoesPayload.length > 1 ? 'percentual' : 'unico',
          alocacoes: alocacoesPayload,
        });
      }
      await notifyAfterMutation();
      setIsSrvModalOpen(false);
    } finally {
      setSavingSrv(false);
    }
  };

  const handleQuickServiceProgress = async (servicoId: string, pct: number) => {
    if (!editModeEnabled) return;
    await apiService.updateServicoProgresso(servicoId, pct);
    await notifyAfterMutation();
  };

  const handleDeleteSrv = async (servicoId: string) => {
    if (!editModeEnabled) return;
    await apiService.deleteServico(servicoId);
    await notifyAfterMutation();
  };

  const openNewPagModal = (preselectedSrvId?: string) => {
    const pool = clienteServicos.length > 0 ? clienteServicos : servicos;
    if (!editModeEnabled || pool.length === 0) return;
    const targetId = preselectedSrvId || pool[0].id;
    const srv = pool.find((s) => s.id === targetId) || pool[0];
    const totalSrv = srv.valorContratadoTotal ?? srv.valorContratado ?? 0;
    const pagoSrv = (srv.pagamentos || [])
      .filter((p) => p.status === 'pago')
      .reduce((acc, p) => acc + (p.valorIntegral ?? p.valor ?? 0), 0);
    const saldoSrv = Math.max(0, totalSrv - pagoSrv);

    setEditingPagId(null);
    setPagServicoId(srv.id);
    setPagDescricao(`Parcela / Medição — ${srv.titulo}`);
    setPagData(new Date().toISOString().split('T')[0]);
    setPagValor(saldoSrv > 0 ? saldoSrv.toFixed(2) : '');
    setPagForma('pix');
    setPagStatus('pago');
    setPagObs('');
    setIsPagModalOpen(true);
  };

  const openEditPagModal = (p: PagamentoServico) => {
    if (!editModeEnabled) return;
    setEditingPagId(p.id);
    setPagServicoId(p.servicoId);
    setPagDescricao(p.descricaoParcela);
    setPagData(p.dataPagamento);
    setPagValor(String(p.valorIntegral ?? p.valor));
    setPagForma(p.formaPagamento);
    setPagStatus(p.status);
    setPagObs(p.observacoes || '');
    setIsPagModalOpen(true);
  };

  const handleSavePagModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pagServicoId || !editModeEnabled) return;
    const srv = clienteServicos.find((s) => s.id === pagServicoId) || servicos.find((s) => s.id === pagServicoId);
    if (!srv) return;
    const val = Number(pagValor) || 0;
    if (val <= 0) return;

    setSavingPag(true);
    try {
      if (editingPagId) {
        await apiService.updatePagamentoServico(editingPagId, {
          servico_mo_id: srv.id,
          prestador_nome: srv.prestadorNome,
          descricao_parcela: pagDescricao.trim() || srv.titulo,
          data_pagamento: pagData,
          valor_pago: val,
          forma_pagamento: pagForma,
          status: pagStatus,
          observacoes: pagObs.trim() || null,
        });
      } else {
        await apiService.createPagamentoServico(srv.id, {
          projeto_id: srv.projetoId || (srv.alocacoes?.length === 1 ? srv.alocacoes[0].projetoId : null),
          prestador_nome: srv.prestadorNome,
          descricao_parcela: pagDescricao.trim() || srv.titulo,
          data_pagamento: pagData,
          valor_pago: val,
          forma_pagamento: pagForma,
          status: pagStatus,
          numero_nfse: srv.numeroNfse,
          observacoes: pagObs.trim() || undefined,
        });
      }
      await notifyAfterMutation();
      setIsPagModalOpen(false);
    } finally {
      setSavingPag(false);
    }
  };

  const handleTogglePagStatus = async (p: PagamentoServico) => {
    if (!editModeEnabled) return;
    const nextStatus = p.status === 'pago' ? 'programado' : 'pago';
    await apiService.updatePagamentoServico(p.id, { status: nextStatus });
    await notifyAfterMutation();
  };

  const handleDeletePag = async (pagId: string) => {
    if (!editModeEnabled) return;
    await apiService.deletePagamentoServico(pagId);
    await notifyAfterMutation();
  };

  const totaisPorFase = apiClienteData?.raw.totais_por_fase || [];

  const getPagSaldoSuggestions = (srvId: string) => {
    const srv = clienteServicos.find((s) => s.id === srvId) || servicos.find((s) => s.id === srvId);
    if (!srv) return { saldoRestante: 0, saldoMedidoPendente: 0 };
    const total = srv.valorContratadoTotal ?? srv.valorContratado ?? 0;
    const pago = (srv.pagamentos || [])
      .filter((p) => p.status === 'pago')
      .reduce((acc, p) => acc + (p.valorIntegral ?? p.valor ?? 0), 0);
    const medido = total * ((srv.percentualExecutado || 0) / 100);
    return {
      saldoRestante: Math.max(0, total - pago),
      saldoMedidoPendente: Math.max(0, medido - pago),
    };
  };

  const openSplitForService = (srv: ServicoObra) => {
    setSplitTarget({
      servicoId: srv.id,
      codigoServico: srv.codigoServico,
      titulo: srv.titulo,
      prestadorNome: srv.prestadorNome,
      origemDocumento: srv.origemDocumento,
      numeroNfse: srv.numeroNfse,
      valorContratadoTotal: srv.valorContratadoTotal ?? srv.valorContratado,
      alocacoesAtuais: srv.alocacoes,
    });
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20">
      {errorMsg && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 flex items-center justify-between text-xs text-rose-200">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadFromBackend()}
            className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-bold text-[11px]"
          >
            Tentar novamente
          </button>
        </div>
      )}
      {/* Header Executivo */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              Gestão de Serviços, Orçamentos &amp; NFS-e ·{' '}
              {scopeMode === 'cliente'
                ? activeCliente?.nome || 'Consolidado do Cliente'
                : project.codigoObra || project.nome}
            </span>
            {hasTetoDivergence && (
              <button
                type="button"
                onClick={handleSyncTeto}
                disabled={!editModeEnabled}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/30 text-[10px] font-mono hover:bg-sky-500/20 disabled:opacity-40"
                title="Atualiza o Teto de Mão de Obra da Sub-obra para igualar o total alocado nesta fase"
              >
                <RefreshCw className="w-3 h-3" />
                Sincronizar Teto Fase ({formatBRL(tetoMaoObra)} → {formatBRL(faseContratadoTotal)})
              </button>
            )}
          </div>
          <h1 className="text-xl font-black text-white mt-1 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-amber-400" />
            <span>
              {scopeMode === 'cliente'
                ? 'Contratos de Serviços & NFS-e do Cliente'
                : 'Serviços, Empreitadas & Medições da Fase'}
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Orçamentos de mão de obra (<code className="text-slate-300">05_Orçamentos</code>), NFS-e de serviços (
            <code className="text-slate-300">04. Rep_NFs/Serviços</code>) e rateio proporcional entre fases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Fase vs Cliente */}
          <div className="inline-flex bg-[#060911] p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setScopeMode('fase')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                scopeMode === 'fase'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Fase ({project.codigoObra || 'Ativa'})
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('cliente')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                scopeMode === 'cliente'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Consolidado Cliente
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadFromBackend()}
            title="Recarregar serviços do servidor"
            className="h-9 w-9 inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>

          {onOpenIngestNfse && (
            <button
              type="button"
              onClick={onOpenIngestNfse}
              disabled={!editModeEnabled}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/30 disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ingerir NFS-e (IA)
            </button>
          )}

          <button
            type="button"
            onClick={() => openNewPagModal()}
            disabled={!editModeEnabled || clienteServicos.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 disabled:opacity-40"
          >
            <Receipt className="w-3.5 h-3.5" />
            + Pagamento
          </button>

          <button
            type="button"
            onClick={openNewSrvModal}
            disabled={!editModeEnabled}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95 disabled:opacity-40"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Novo Serviço
          </button>
        </div>
      </div>

      {/* Faixa de Distribuição por Fase do Cliente */}
      {totaisPorFase.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-3.5 rounded-xl bg-[#090d16] border border-white/[0.06] text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold flex items-center gap-1.5">
              <Layers className="w-3 h-3 text-amber-400" />
              Serviços por Fase
            </span>
            {totaisPorFase.map((f) => {
              const isCurrent = f.projeto_id === project.id && scopeMode === 'fase';
              return (
                <button
                  key={f.projeto_id}
                  type="button"
                  onClick={() => {
                    setScopeMode('fase');
                    if (f.projeto_id !== project.id && onSelectObraAndNavigate) {
                      onSelectObraAndNavigate(f.projeto_id, 'servicos');
                    }
                  }}
                  title={`Ver serviços alocados em ${f.nome}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors ${
                    isCurrent
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                      : 'hover:bg-white/[0.05] text-slate-300 border border-transparent'
                  }`}
                >
                  <span className="font-mono text-[10px] text-amber-400 font-bold">
                    {f.codigo_obra || 'FASE'}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {formatBRL(f.contratado)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    (pago {formatBRL(f.pago)})
                  </span>
                </button>
              );
            })}
          </div>
          {apiClienteData && (
            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
              Total Cliente:{' '}
              <strong className="text-amber-300">
                {formatBRL(apiClienteData.raw.resumo.total_contratado)}
              </strong>{' '}
              · {apiClienteData.raw.resumo.servicos_rateados} rateado(s)
            </div>
          )}
        </div>
      )}

      {/* 4 KPIs Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            {scopeMode === 'cliente' ? 'Contratado no Cliente' : 'Alocado na Fase'}
          </span>
          <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
            {formatBRL(metrics.totalContratado)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
            Base: {formatBRL(metrics.totalBase)} · Aditivos: {formatBRL(metrics.totalAditivos)}
          </div>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Medição Física Ponderada
          </span>
          <div className="text-2xl font-black text-amber-400 font-mono tabular-nums mt-1">
            {metrics.pctFisicoPonderado}%
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
            Valor Medido: {formatBRL(metrics.valorMedido)}
          </div>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Desembolso Pago
          </span>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums mt-1">
            {formatBRL(metrics.totalPago)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
            {metrics.pctPago}% do total {scopeMode === 'cliente' ? 'contratado' : 'alocado'}
          </div>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Saldo &amp; Equilíbrio Físico × Pago
          </span>
          <div className="text-2xl font-black text-sky-300 font-mono tabular-nums mt-1">
            {formatBRL(metrics.saldoRestante)}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-mono text-slate-400 tabular-nums">
              Prog: {formatBRL(metrics.totalProgramado)}
            </span>
            <span
              className={`font-mono font-bold px-1.5 py-0.5 rounded text-[10px] ${
                metrics.desvioFisicoFinanceiro > 12
                  ? 'bg-rose-500/15 text-rose-400'
                  : metrics.desvioFisicoFinanceiro < -15
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-400'
              }`}
            >
              {metrics.desvioFisicoFinanceiro > 12
                ? 'Adiantado'
                : metrics.desvioFisicoFinanceiro < -15
                ? 'Medido a pagar'
                : 'Equilibrado'}
            </span>
          </div>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('ordens')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'ordens'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            Contratos &amp; Serviços ({servicos.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('pagamentos')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'pagamentos'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            Pagamentos &amp; Cronograma ({pagamentos.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('prestadores')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'prestadores'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            Prestadores ({consolidadoPrestadores.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('documentos')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'documentos'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            Orçamentos &amp; NFS-e
          </button>
        </div>

        {subTab === 'ordens' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar serviço, NFS-e ou prestador..."
                className="bg-[#060911] border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />
            </div>
            <select
              value={origemFilter}
              onChange={(e) => setOrigemFilter(e.target.value)}
              className="bg-[#060911] border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none"
            >
              <option value="todas">Todas Origens</option>
              <option value="orcamento">Orçamentos (05_Orçamentos)</option>
              <option value="nfse">NFS-e (Serviços)</option>
              <option value="manual">Lançamento Manual</option>
            </select>
            <select
              value={categoriaFilter}
              onChange={(e) => setCategoriaFilter(e.target.value)}
              className="bg-[#060911] border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none"
            >
              <option value="todas">Todas Categorias</option>
              {Object.entries(CATEGORIA_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#060911] border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none"
            >
              <option value="todos">Todos Status</option>
              {Object.entries(STATUS_CONFIG).map(([k, cfg]) => (
                <option key={k} value={k}>
                  {cfg.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* SUB-ABA 1: ORDENS DE SERVIÇO & NFS-e */}
      {subTab === 'ordens' && (
        <div className="space-y-4">
          {filteredServicos.length === 0 ? (
            <div className="bg-[#0b0f19] border border-dashed border-slate-800 rounded-2xl p-10 text-center space-y-3">
              <Wrench className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">
                Nenhum serviço cadastrado para este filtro.
              </p>
              {editModeEnabled && (
                <button
                  type="button"
                  onClick={openNewSrvModal}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs"
                >
                  + Cadastrar Primeiro Serviço
                </button>
              )}
            </div>
          ) : (
            filteredServicos.map((srv) => {
              const srvPags = srv.pagamentos || pagamentos.filter((p) => p.servicoId === srv.id);
              const totalPagoSrv =
                srvPags.length > 0
                  ? srvPags
                      .filter((p) => p.status === 'pago')
                      .reduce((acc, p) => acc + (p.valor || 0), 0)
                  : srv.valorPago || 0;
              const totalProgSrv = srvPags
                .filter((p) => p.status !== 'pago')
                .reduce((acc, p) => acc + (p.valor || 0), 0);
              const valorExibido = srv.valorContratado || 0;
              const valorIntegral = srv.valorContratadoTotal ?? valorExibido;
              const pctPagoSrv =
                valorExibido > 0
                  ? Math.min(100, Math.round((totalPagoSrv / valorExibido) * 100))
                  : 0;
              const pctExec = Math.min(100, Math.max(0, srv.percentualExecutado || 0));
              const valorMedidoSrv = valorExibido * (pctExec / 100);
              const etapaVinc = etapas.find((e) => e.id === srv.etapaId);
              const ambVinc = ambientes.find((a) => a.id === srv.ambienteId);
              const isAdiantamento = pctPagoSrv > pctExec + 12;
              const stCfg = STATUS_CONFIG[srv.status] || STATUS_CONFIG.contratado;
              const isSplit = Boolean(srv.isSplit || (srv.alocacoes && srv.alocacoes.length > 1));
              const origemKey = srv.origemDocumento || 'orcamento';

              return (
                <div
                  key={srv.id}
                  className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {srv.codigoServico && (
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono font-bold text-amber-400">
                            {srv.codigoServico}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            origemKey === 'nfse'
                              ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                              : origemKey === 'orcamento'
                              ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {ORIGEM_LABELS[origemKey]}
                          {srv.numeroNfse ? ` #${srv.numeroNfse}` : ''}
                        </span>
                        <h3 className="text-base font-black text-white">{srv.titulo}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${stCfg.cls}`}
                        >
                          {stCfg.label}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 text-[10px] font-mono">
                          {CATEGORIA_LABELS[srv.categoria] || srv.categoria} ·{' '}
                          {REGIME_LABELS[srv.regime] || srv.regime}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400">{srv.escopoDetalhado}</p>

                      {/* Chips de Rateio / Alocação por Fase */}
                      {srv.alocacoes && srv.alocacoes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-mono uppercase text-slate-500">
                            {isSplit ? 'Rateio:' : 'Fase:'}
                          </span>
                          {srv.alocacoes.map((al) => (
                            <span
                              key={al.id || al.projetoId}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border tabular-nums ${
                                isSplit
                                  ? 'bg-amber-400/10 text-amber-300 border-amber-400/30'
                                  : 'bg-slate-900 text-slate-300 border-slate-800'
                              }`}
                            >
                              <strong>{al.codigoObra || al.projetoNome}</strong>
                              <span>{al.percentualAlocado.toFixed(0)}%</span>
                              <span className="text-slate-400">({formatBRL(al.valorAlocado)})</span>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 pt-1">
                        <span className="inline-flex items-center gap-1 text-slate-200 font-semibold">
                          <User className="w-3.5 h-3.5 text-amber-400" />
                          {srv.prestadorNome}
                        </span>
                        {srv.arquivoRepositorioPath && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                            <FileText className="w-3 h-3 text-sky-400" />
                            {srv.arquivoRepositorioPath}
                          </span>
                        )}
                        {etapaVinc && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab && onNavigateTab('etapas')}
                            className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                          >
                            <Hammer className="w-3 h-3" />
                            Etapa #{etapaVinc.ordem}: {etapaVinc.nome}
                          </button>
                        )}
                        {ambVinc && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-500" />
                            {ambVinc.nome}
                          </span>
                        )}
                        {(srv.dataInicio || srv.dataPrevisaoFim) && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar className="w-3 h-3 text-slate-500" />
                            {formatDateBR(srv.dataInicio)} → {formatDateBR(srv.dataPrevisaoFim)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Valor & Ações */}
                    <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
                      <div className="text-right">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">
                          {scopeMode === 'fase' && isSplit
                            ? `Alocado (${(srv.percentualAlocado ?? 0).toFixed(0)}%)`
                            : 'Valor Contratado'}
                        </span>
                        <span className="text-lg font-black font-mono tabular-nums text-white">
                          {formatBRL(valorExibido)}
                        </span>
                        {scopeMode === 'fase' && isSplit && (
                          <span className="text-[10px] font-mono text-amber-400 block tabular-nums">
                            Total contrato: {formatBRL(valorIntegral)}
                          </span>
                        )}
                        {srv.regime === 'preco_unitario' || srv.regime === 'diaria' ? (
                          <span className="text-[10px] font-mono text-slate-400 block tabular-nums">
                            {srv.quantidade} {srv.unidade} × {formatBRL(srv.valorUnitario || 0)}
                          </span>
                        ) : null}
                      </div>

                      {editModeEnabled && (
                        <div className="flex items-center gap-1.5">
                          {obrasDoCliente.length > 1 && (
                            <button
                              type="button"
                              onClick={() => openSplitForService(srv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-400/10 hover:bg-amber-400 hover:text-slate-950 text-amber-300 border border-amber-400/30 transition-colors"
                              title="Ratear serviço entre fases do cliente"
                            >
                              <Split className="w-3 h-3" />
                              Ratear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openNewPagModal(srv.id)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          >
                            + Pagamento
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSrvModal(srv)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
                            title="Editar serviço"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSrv(srv.id)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800"
                            title="Excluir serviço"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Régua Dupla: Medição Física × Desembolso Financeiro */}
                  <div className="bg-[#060911] border border-slate-800/80 rounded-xl p-3.5 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Barra 1: Medição Física */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-300">
                            Medição Física Executada
                          </span>
                          <span className="font-mono font-bold text-amber-400 tabular-nums">
                            {pctExec}% ({formatBRL(valorMedidoSrv)})
                          </span>
                        </div>
                        <div className="h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                          <div
                            className="h-full bg-amber-400 rounded-full transition-all duration-300"
                            style={{ width: `${pctExec}%` }}
                          />
                        </div>
                        {editModeEnabled && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1">
                              {[0, 25, 50, 75, 100].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => void handleQuickServiceProgress(srv.id, v)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                                    pctExec === v
                                      ? 'bg-amber-400 text-slate-950 font-bold'
                                      : 'bg-slate-900 text-slate-400 hover:text-white'
                                  }`}
                                >
                                  {v}%
                                </button>
                              ))}
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={pctExec}
                              onChange={(e) =>
                                void handleQuickServiceProgress(
                                  srv.id,
                                  parseInt(e.target.value, 10)
                                )
                              }
                              className="accent-amber-400 w-24 h-1 cursor-pointer"
                            />
                          </div>
                        )}
                      </div>

                      {/* Barra 2: Desembolso Pago */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-300">
                            Desembolso Financeiro Pago
                          </span>
                          <span className="font-mono font-bold text-emerald-400 tabular-nums">
                            {pctPagoSrv}% ({formatBRL(totalPagoSrv)})
                          </span>
                        </div>
                        <div className="h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                          <div
                            className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                            style={{ width: `${pctPagoSrv}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 tabular-nums">
                          <span>Programado: {formatBRL(totalProgSrv)}</span>
                          <span>
                            Saldo Contrato: {formatBRL(Math.max(0, valorExibido - totalPagoSrv))}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isAdiantamento && (
                      <div className="flex items-center gap-2 text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                        <span>
                          Atenção: pagamento ({pctPagoSrv}%) está acima da medição física ({pctExec}%).
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Parcelas vinculadas */}
                  {srvPags.length > 0 && (
                    <div className="divide-y divide-slate-800/70 border border-slate-800/70 rounded-xl bg-[#060911]/60 px-3">
                      {srvPags.map((p) => {
                        const isRateadoPag =
                          scopeMode === 'fase' &&
                          p.fatorRateio !== undefined &&
                          p.fatorRateio < 0.999;
                        return (
                          <div
                            key={p.id}
                            className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-mono text-slate-300 tabular-nums">
                                {formatDateBR(p.dataPagamento)}
                              </span>
                              <button
                                type="button"
                                disabled={!editModeEnabled}
                                onClick={() => void handleTogglePagStatus(p)}
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                  p.status === 'pago'
                                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                    : p.status === 'programado'
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                } disabled:opacity-60`}
                                title="Clique para alternar Pago / Programado"
                              >
                                {p.status === 'pago'
                                  ? 'Pago'
                                  : p.status === 'programado'
                                  ? 'Programado'
                                  : 'Pendente'}
                              </button>
                              <span className="text-slate-300 truncate">{p.descricaoParcela}</span>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="font-mono font-bold text-white tabular-nums">
                                {formatBRL(p.valor)}
                              </span>
                              {isRateadoPag && p.valorIntegral && (
                                <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                  (de {formatBRL(p.valorIntegral)})
                                </span>
                              )}
                              {editModeEnabled && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditPagModal(p)}
                                    className="p-1 rounded text-slate-500 hover:text-white"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeletePag(p.id)}
                                    className="p-1 rounded text-slate-500 hover:text-rose-400"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-ABA 2: TABELA DE PAGAMENTOS */}
      {subTab === 'pagamentos' && (
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#090d16] border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Prestador</th>
                  <th className="py-3 px-4">Serviço / Parcela</th>
                  <th className="py-3 px-4">Forma</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {pagamentos.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Nenhum pagamento ou parcela programada neste escopo.
                    </td>
                  </tr>
                ) : (
                  [...pagamentos]
                    .sort((a, b) => a.dataPagamento.localeCompare(b.dataPagamento))
                    .map((p) => {
                      const srv = clienteServicos.find((s) => s.id === p.servicoId) || servicos.find((s) => s.id === p.servicoId);
                      return (
                        <tr key={p.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                            {formatDateBR(p.dataPagamento)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-white">
                            {p.prestadorNome}
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-200 font-medium">{p.descricaoParcela}</div>
                            {srv && (
                              <div className="text-[10px] font-mono text-slate-500">
                                {srv.codigoServico ? `[${srv.codigoServico}] ` : ''}
                                {srv.titulo}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono uppercase text-[10px] text-slate-400">
                            {p.formaPagamento}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              disabled={!editModeEnabled}
                              onClick={() => void handleTogglePagStatus(p)}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                p.status === 'pago'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : p.status === 'programado'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                              }`}
                            >
                              {p.status === 'pago'
                                ? 'Pago'
                                : p.status === 'programado'
                                ? 'Programado'
                                : 'Pendente'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white">
                            {formatBRL(p.valor)}
                            {scopeMode === 'fase' &&
                              p.fatorRateio !== undefined &&
                              p.fatorRateio < 0.999 &&
                              p.valorIntegral && (
                                <span className="block text-[10px] text-slate-500 font-normal">
                                  de {formatBRL(p.valorIntegral)}
                                </span>
                              )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {editModeEnabled && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditPagModal(p)}
                                  className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePag(p.id)}
                                  className="p-1.5 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-ABA 3: CONSOLIDADO DE PRESTADORES */}
      {subTab === 'prestadores' && (
        <div className="space-y-4">
          {consolidadoPrestadores.map((item) => {
            const saldo = Math.max(0, item.contratado - item.pago);
            return (
              <div
                key={item.prestador}
                className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center">
                      <Users className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">{item.prestador}</h3>
                      <span className="text-[11px] font-mono text-slate-400">
                        {item.contratos.length} contrato(s) / NFS-e sem duplicidade
                        {item.cnpj ? ` · CNPJ ${item.cnpj}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-white font-bold">
                      Contratado: {formatBRL(item.contratado)}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-bold">
                      Pago: {formatBRL(item.pago)}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-300 font-bold">
                      Prog: {formatBRL(item.programado)}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold">
                      Saldo: {formatBRL(saldo)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-800/70 bg-[#060911] border border-slate-800/70 rounded-xl px-3.5">
                  {item.contratos.map((c: any) => (
                    <div
                      key={c.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex flex-wrap items-center gap-2">
                        {c.codigo_servico && (
                          <span className="text-[10px] font-mono text-amber-400 font-bold">
                            [{c.codigo_servico}]
                          </span>
                        )}
                        <span className="font-semibold text-white">{c.titulo}</span>
                        {(c.alocacoes || []).map((al: any) => (
                          <span
                            key={al.id || al.projeto_id}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300"
                          >
                            {al.codigo_obra || al.projeto_nome}{' '}
                            {c.is_split ? `${Number(al.percentual_alocado).toFixed(0)}%` : ''}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums flex-shrink-0">
                        <span className="text-slate-400">{c.percentual_executado}% exec.</span>
                        <span className="font-bold text-white">
                          {formatBRL(c.valor_contratado)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-ABA 4: DOCUMENTOS (05_Orçamentos & NFS-e Serviços) */}
      {subTab === 'documentos' && (
        <div className="space-y-4">
          <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-400" />
                  <span>Pasta 05_Orçamentos do Cliente</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Indexação automática dos PDFs e Memoriais de orçamento vinculados aos contratos de serviço.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleScanOrcamentos()}
                disabled={scanningOrc}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-50"
              >
                <FolderSearch className="w-3.5 h-3.5" />
                <span>{scanningOrc ? 'Escaneando...' : 'Escanear 05_Orçamentos'}</span>
              </button>
            </div>

            {scanResult ? (
              <div className="space-y-2">
                <p className="text-[11px] font-mono text-slate-400">
                  {scanResult.pasta_acessivel
                    ? `${scanResult.pasta_verificada} · ${scanResult.resumo.total_arquivos} arquivo(s) · ${scanResult.resumo.vinculados} vinculado(s)`
                    : scanResult.mensagem}
                </p>
                {scanResult.arquivos.length > 0 && (
                  <div className="overflow-x-auto border border-slate-800 rounded-xl">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#060911] text-[10px] font-mono uppercase text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Arquivo</th>
                          <th className="py-2 px-3">Serviços Vinculados</th>
                          <th className="py-2 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {scanResult.arquivos.map((arq) => (
                          <tr key={arq.caminho}>
                            <td className="py-2 px-3 font-medium text-white">{arq.nome_arquivo}</td>
                            <td className="py-2 px-3 text-slate-300">
                              {arq.servicos_vinculados.length > 0
                                ? arq.servicos_vinculados
                                    .map(
                                      (sv) =>
                                        `${sv.codigo_servico ? `[${sv.codigo_servico}] ` : ''}${sv.titulo} (${formatBRL(sv.valor_contratado)})`
                                    )
                                    .join(' · ')
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {arq.status_vinculo === 'vinculado' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" /> Vinculado
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                                  Pendente
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Clique em &quot;Escanear 05_Orçamentos&quot; para verificar os arquivos físicos no servidor e conferir vínculos.
              </p>
            )}
          </div>

          <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-sky-400" />
                  <span>NFS-e de Serviços (04. Rep_NFs/Serviços) — {nfseDocumentos.length}</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Notas fiscais eletrônicas de serviço (DANFSe) ingeridas e rateadas entre fases.
                </p>
              </div>
              {onOpenIngestNfse && (
                <button
                  type="button"
                  onClick={onOpenIngestNfse}
                  disabled={!editModeEnabled}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  + Ingerir NFS-e (IA)
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-xl bg-[#060911] px-4">
              {nfseDocumentos.map((nf) => (
                <div
                  key={nf.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-amber-400 font-bold">
                        NFS-e {nf.numeroNfse || 'S/N'}
                      </span>
                      <span className="font-bold text-white">{nf.prestadorNome}</span>
                      {nf.arquivoRepositorioPath && (
                        <span className="text-[10px] font-mono text-slate-500">
                          {nf.arquivoRepositorioPath}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(nf.alocacoes || []).map((al) => (
                        <span
                          key={al.id || al.projetoId}
                          className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-400/10 text-amber-300 border border-amber-400/30"
                        >
                          {al.codigoObra || al.projetoNome} {al.percentualAlocado.toFixed(0)}% (
                          {formatBRL(al.valorAlocado)})
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="font-mono font-black text-white tabular-nums">
                      {formatBRL(nf.valorContratadoTotal ?? nf.valorContratado)}
                    </span>
                    {editModeEnabled && obrasDoCliente.length > 1 && (
                      <button
                        type="button"
                        onClick={() => openSplitForService(nf)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/10 hover:bg-amber-400 hover:text-slate-950 text-amber-300 border border-amber-400/30 text-[11px] font-bold"
                      >
                        <Split className="w-3 h-3" />
                        Ratear
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL ORDEM DE SERVIÇO */}
      {isSrvModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSrvModal}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingSrvId ? 'Editar Contrato / Serviço' : 'Novo Serviço / Empreitada'}
              </h3>
              <button
                type="button"
                onClick={() => setIsSrvModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Código
                </label>
                <input
                  type="text"
                  value={srvCodigo}
                  onChange={(e) => setSrvCodigo(e.target.value)}
                  placeholder="SRV-01"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Título do Serviço *
                </label>
                <input
                  type="text"
                  required
                  value={srvTitulo}
                  onChange={(e) => setSrvTitulo(e.target.value)}
                  placeholder="Ex: Contrapiso Quintal e Garagem, Elétrica, Caçamba..."
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Categoria Técnica
                </label>
                <select
                  value={srvCategoria}
                  onChange={(e) => setSrvCategoria(e.target.value as CategoriaServicoObra)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  {Object.entries(CATEGORIA_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Regime de Contratação
                </label>
                <select
                  value={srvRegime}
                  onChange={(e) =>
                    handleRegimeOrMeasureChange(
                      e.target.value as RegimeServicoObra,
                      srvQtd,
                      srvValorUnit
                    )
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  {Object.entries(REGIME_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Origem Documento
                </label>
                <select
                  value={srvOrigem}
                  onChange={(e) => setSrvOrigem(e.target.value as 'orcamento' | 'nfse' | 'manual')}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="orcamento">Orçamento</option>
                  <option value="nfse">NFS-e</option>
                  <option value="manual">Manual</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nº NFS-e
                </label>
                <input
                  type="text"
                  value={srvNumeroNfse}
                  onChange={(e) => setSrvNumeroNfse(e.target.value)}
                  placeholder="Ex: 107"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Arquivo / Documento Vinculado
                </label>
                <input
                  type="text"
                  value={srvArquivoPath}
                  onChange={(e) => setSrvArquivoPath(e.target.value)}
                  placeholder="05_Orçamentos/Orçamento_contrapiso.pdf"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Prestador / Empreiteiro *
                </label>
                <input
                  type="text"
                  required
                  list="prestadores-list"
                  value={srvPrestador}
                  onChange={(e) => setSrvPrestador(e.target.value)}
                  placeholder="Ex: Profissional Wagner"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
                <datalist id="prestadores-list">
                  {prestadoresSugeridos.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Status
                </label>
                <select
                  value={srvStatus}
                  onChange={(e) => setSrvStatus(e.target.value as StatusServicoObra)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  {Object.entries(STATUS_CONFIG).map(([k, cfg]) => (
                    <option key={k} value={k}>
                      {cfg.label}
                    </option>
                  ))}
                </select>
              </div>

              {(srvRegime === 'preco_unitario' || srvRegime === 'diaria') && (
                <>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Unidade
                    </label>
                    <input
                      type="text"
                      value={srvUnidade}
                      onChange={(e) => setSrvUnidade(e.target.value)}
                      className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Quantidade
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={srvQtd}
                      onChange={(e) =>
                        handleRegimeOrMeasureChange(srvRegime, e.target.value, srvValorUnit)
                      }
                      className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Valor Unit. (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={srvValorUnit}
                      onChange={(e) =>
                        handleRegimeOrMeasureChange(srvRegime, srvQtd, e.target.value)
                      }
                      className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-[11px] font-semibold text-amber-400 block mb-1">
                  Valor Contratado Total (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={srvValorContratado}
                  onChange={(e) => setSrvValorContratado(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-amber-300 font-bold outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  % Executado
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={srvPercentual}
                  onChange={(e) =>
                    setSrvPercentual(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Início
                </label>
                <input
                  type="date"
                  value={srvInicio}
                  onChange={(e) => setSrvInicio(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Previsão Término
                </label>
                <input
                  type="date"
                  value={srvFim}
                  onChange={(e) => setSrvFim(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              {/* Alocação inicial entre fases quando criando novo serviço */}
              {!editingSrvId && obrasDoCliente.length > 0 && (
                <div className="sm:col-span-4 bg-[#060911] border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <Split className="w-3.5 h-3.5 text-amber-400" />
                      Alocação por Fase
                    </span>
                    {obrasDoCliente.length > 1 && (
                      <div className="inline-flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setSrvAllocMode('unico')}
                          className={`px-2.5 py-1 rounded font-bold ${
                            srvAllocMode === 'unico'
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-400'
                          }`}
                        >
                          100% em 1 Fase
                        </button>
                        <button
                          type="button"
                          onClick={() => setSrvAllocMode('percentual')}
                          className={`px-2.5 py-1 rounded font-bold ${
                            srvAllocMode === 'percentual'
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-400'
                          }`}
                        >
                          Ratear (%)
                        </button>
                      </div>
                    )}
                  </div>

                  {srvAllocMode === 'unico' ? (
                    <select
                      value={srvTargetFaseId}
                      onChange={(e) => setSrvTargetFaseId(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      {obrasDoCliente.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.codigoObra ? `[${o.codigoObra}] ` : ''}
                          {o.nome}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {obrasDoCliente.map((o) => (
                        <div
                          key={o.id}
                          className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-slate-200 truncate">
                            {o.codigoObra ? `[${o.codigoObra}] ` : ''}
                            {o.nome}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.1"
                              value={srvSplitPctMap[o.id] ?? 0}
                              onChange={(e) =>
                                setSrvSplitPctMap({
                                  ...srvSplitPctMap,
                                  [o.id]: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-right font-mono text-amber-300"
                            />
                            <span className="font-mono text-slate-400">%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="sm:col-span-4">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Escopo Detalhado
                </label>
                <textarea
                  rows={2}
                  value={srvEscopo}
                  onChange={(e) => setSrvEscopo(e.target.value)}
                  placeholder="Descrição técnica das entregas inclusas no serviço..."
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsSrvModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingSrv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {savingSrv ? 'Salvando...' : 'Salvar Serviço'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL PAGAMENTO / MEDIÇÃO */}
      {isPagModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePagModal}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingPagId ? 'Editar Pagamento de Serviço' : 'Registrar Pagamento / Medição'}
              </h3>
              <button
                type="button"
                onClick={() => setIsPagModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Serviço / Contrato *
                </label>
                <select
                  value={pagServicoId}
                  onChange={(e) => setPagServicoId(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  required
                >
                  {(clienteServicos.length > 0 ? clienteServicos : servicos).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.codigoServico ? `[${s.codigoServico}] ` : ''}
                      {s.titulo} — {s.prestadorNome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Descrição da Parcela / Medição *
                </label>
                <input
                  type="text"
                  required
                  value={pagDescricao}
                  onChange={(e) => setPagDescricao(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Data *
                </label>
                <input
                  type="date"
                  required
                  value={pagData}
                  onChange={(e) => setPagData(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-amber-400 block mb-1">
                  Valor Integral (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={pagValor}
                  onChange={(e) => setPagValor(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-amber-300 font-bold outline-none focus:border-amber-400"
                />
                {(() => {
                  const sug = getPagSaldoSuggestions(pagServicoId);
                  return (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {sug.saldoMedidoPendente > 0 && (
                        <button
                          type="button"
                          onClick={() => setPagValor(sug.saldoMedidoPendente.toFixed(2))}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/10 text-amber-300 border border-amber-400/25"
                        >
                          Medido: {formatBRL(sug.saldoMedidoPendente)}
                        </button>
                      )}
                      {sug.saldoRestante > 0 && (
                        <button
                          type="button"
                          onClick={() => setPagValor(sug.saldoRestante.toFixed(2))}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
                        >
                          Saldo: {formatBRL(sug.saldoRestante)}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Forma de Pagamento
                </label>
                <select
                  value={pagForma}
                  onChange={(e) =>
                    setPagForma(e.target.value as PagamentoServico['formaPagamento'])
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="pix">Pix</option>
                  <option value="transferencia">Transferência</option>
                  <option value="boleto">Boleto</option>
                  <option value="cartao_credito">Cartão Crédito</option>
                  <option value="cartao_debito">Cartão Débito</option>
                  <option value="dinheiro">Dinheiro</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Status
                </label>
                <select
                  value={pagStatus}
                  onChange={(e) => setPagStatus(e.target.value as PagamentoServico['status'])}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="pago">Pago</option>
                  <option value="programado">Programado</option>
                  <option value="pendente">Pendente</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Observações
                </label>
                <input
                  type="text"
                  value={pagObs}
                  onChange={(e) => setPagObs(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsPagModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPag}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-emerald-400 hover:bg-emerald-300 text-slate-950 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {savingPag ? 'Salvando...' : 'Salvar Pagamento'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL RATEIO DE SERVIÇO ENTRE FASES */}
      <ServiceSplitModal
        isOpen={Boolean(splitTarget)}
        onClose={() => setSplitTarget(null)}
        target={splitTarget}
        obrasCliente={obrasDoCliente}
        onSplitSaved={() => {
          void notifyAfterMutation();
        }}
      />
    </div>
  );
};
