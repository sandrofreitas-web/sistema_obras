import React, { useMemo, useState } from 'react';
import {
  Wrench,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Edit3,
  Trash2,
  DollarSign,
  Calendar,
  User,
  Users,
  Hammer,
  MapPin,
  RefreshCw,
  Check,
  X,
  Receipt,
} from 'lucide-react';
import {
  CategoriaServicoObra,
  Loja,
  PagamentoServico,
  Projeto,
  RegimeServicoObra,
  ServicoObra,
  StatusServicoObra,
} from '../types';
import { TabType } from './Navigation';

interface ServicesManagementScreenProps {
  project: Projeto | null;
  obrasDoCliente: Projeto[];
  lojas: Loja[];
  editModeEnabled?: boolean;
  onProjectUpdated: (updated: Projeto) => void;
  onNavigateTab?: (tab: TabType) => void;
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

const STATUS_CONFIG: Record<
  StatusServicoObra,
  { label: string; cls: string }
> = {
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
  obrasDoCliente,
  lojas,
  editModeEnabled = true,
  onProjectUpdated,
  onNavigateTab,
}) => {
  if (!project) return null;

  const servicos = project.servicos || [];
  const pagamentos = project.pagamentosServicos || [];
  const etapas = project.etapas || [];
  const ambientes = project.ambientes || [];

  const [subTab, setSubTab] = useState<'ordens' | 'pagamentos' | 'prestadores'>('ordens');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<string>('todos');

  // Modal Ordem de Serviço
  const [isSrvModalOpen, setIsSrvModalOpen] = useState(false);
  const [editingSrvId, setEditingSrvId] = useState<string | null>(null);
  const [srvCodigo, setSrvCodigo] = useState('');
  const [srvTitulo, setSrvTitulo] = useState('');
  const [srvEscopo, setSrvEscopo] = useState('');
  const [srvCategoria, setSrvCategoria] = useState<CategoriaServicoObra>('empreitada_global');
  const [srvRegime, setSrvRegime] = useState<RegimeServicoObra>('empreitada_fechada');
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
  const [srvObs, setSrvObs] = useState('');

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

  const tetoMaoObra = project.orcamentoMaoObra || 0;
  const hasTetoDivergence =
    metrics.totalContratado > 0 && Math.abs(tetoMaoObra - metrics.totalContratado) > 0.01;

  const prestadoresSugeridos = useMemo(() => {
    const names = new Set<string>();
    if (project.mestreObra) names.add(project.mestreObra);
    obrasDoCliente.forEach((o) => {
      (o.servicos || []).forEach((s) => {
        if (s.prestadorNome) names.add(s.prestadorNome);
      });
    });
    lojas.forEach((l) => names.add(l.nome));
    return Array.from(names);
  }, [project.mestreObra, obrasDoCliente, lojas]);

  const filteredServicos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return servicos.filter((s) => {
      if (categoriaFilter !== 'todas' && s.categoria !== categoriaFilter) return false;
      if (statusFilter !== 'todos' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.titulo.toLowerCase().includes(q) ||
        s.escopoDetalhado.toLowerCase().includes(q) ||
        s.prestadorNome.toLowerCase().includes(q) ||
        (s.codigoServico || '').toLowerCase().includes(q)
      );
    });
  }, [servicos, categoriaFilter, statusFilter, searchTerm]);

  const consolidadoPrestadores = useMemo(() => {
    const map = new Map<
      string,
      {
        prestador: string;
        contratado: number;
        pago: number;
        programado: number;
        contratos: Array<{ obraCodigo: string; obraNome: string; servico: ServicoObra }>;
      }
    >();

    obrasDoCliente.forEach((obra) => {
      const obraSrvs = (obra.servicos || []).filter((s) => s.status !== 'cancelado');
      const obraPags = obra.pagamentosServicos || [];

      obraSrvs.forEach((s) => {
        const key = s.prestadorNome.trim() || 'Não informado';
        const cur = map.get(key) || {
          prestador: key,
          contratado: 0,
          pago: 0,
          programado: 0,
          contratos: [],
        };
        cur.contratado += s.valorContratado || 0;
        cur.contratos.push({
          obraCodigo: obra.codigoObra || 'OBRA',
          obraNome: obra.nome,
          servico: s,
        });
        map.set(key, cur);
      });

      obraPags.forEach((p) => {
        const key = p.prestadorNome.trim() || 'Não informado';
        const cur = map.get(key) || {
          prestador: key,
          contratado: 0,
          pago: 0,
          programado: 0,
          contratos: [],
        };
        if (p.status === 'pago') cur.pago += p.valor || 0;
        else cur.programado += p.valor || 0;
        map.set(key, cur);
      });
    });

    return Array.from(map.values()).sort((a, b) => b.contratado - a.contratado);
  }, [obrasDoCliente]);

  const saveServicosAndPagamentos = (
    nextServicos: ServicoObra[],
    nextPagamentos: PagamentoServico[],
    syncTeto = false
  ) => {
    const totalCont = nextServicos
      .filter((s) => s.status !== 'cancelado')
      .reduce((acc, s) => acc + (s.valorContratado || 0), 0);

    const nextOrcMo = syncTeto ? totalCont : project.orcamentoMaoObra;
    const nextTeto = syncTeto
      ? (nextOrcMo || 0) + (project.orcamentoMateriais || 0)
      : project.orcamentoTeto;

    onProjectUpdated({
      ...project,
      servicos: nextServicos,
      pagamentosServicos: nextPagamentos,
      orcamentoMaoObra: nextOrcMo,
      orcamentoTeto: nextTeto,
    });
  };

  const handleSyncTeto = () => {
    if (!editModeEnabled) return;
    saveServicosAndPagamentos(servicos, pagamentos, true);
  };

  const openNewSrvModal = () => {
    if (!editModeEnabled) return;
    const nextNum = servicos.length + 1;
    setEditingSrvId(null);
    setSrvCodigo(`SRV-${String(nextNum).padStart(2, '0')}`);
    setSrvTitulo('');
    setSrvEscopo('');
    setSrvCategoria('empreitada_global');
    setSrvRegime('empreitada_fechada');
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
    setSrvObs('');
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
    setSrvPrestador(s.prestadorNome);
    setSrvContato(s.prestadorContato || '');
    setSrvEtapaId(s.etapaId || '');
    setSrvAmbienteId(s.ambienteId || '');
    setSrvUnidade(s.unidade || 'vb');
    setSrvQtd(String(s.quantidade ?? 1));
    setSrvValorUnit(String(s.valorUnitario ?? s.valorContratado));
    setSrvValorContratado(String(s.valorContratado));
    setSrvPercentual(s.percentualExecutado || 0);
    setSrvInicio(s.dataInicio || '');
    setSrvFim(s.dataPrevisaoFim || '');
    setSrvStatus(s.status);
    setSrvObs(s.observacoes || '');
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

  const handleSaveSrvModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvTitulo.trim() || !srvPrestador.trim() || !editModeEnabled) return;

    const valorFinal = Number(srvValorContratado) || 0;
    const now = new Date().toISOString();

    if (editingSrvId) {
      const next = servicos.map((s) =>
        s.id === editingSrvId
          ? {
              ...s,
              codigoServico: srvCodigo.trim() || undefined,
              titulo: srvTitulo.trim(),
              escopoDetalhado: srvEscopo.trim() || srvTitulo.trim(),
              categoria: srvCategoria,
              regime: srvRegime,
              prestadorNome: srvPrestador.trim(),
              prestadorContato: srvContato.trim() || undefined,
              etapaId: srvEtapaId || undefined,
              ambienteId: srvAmbienteId || undefined,
              unidade: srvUnidade.trim() || 'vb',
              quantidade: Number(srvQtd) || 1,
              valorUnitario: Number(srvValorUnit) || valorFinal,
              valorContratado: valorFinal,
              percentualExecutado: srvPercentual,
              dataInicio: srvInicio || undefined,
              dataPrevisaoFim: srvFim || undefined,
              status: srvStatus,
              observacoes: srvObs.trim() || undefined,
              atualizadoEm: now,
            }
          : s
      );
      const nextPags = pagamentos.map((p) =>
        p.servicoId === editingSrvId ? { ...p, prestadorNome: srvPrestador.trim() } : p
      );
      saveServicosAndPagamentos(next, nextPags);
    } else {
      const novo: ServicoObra = {
        id: `srv-${project.id}-${Date.now()}`,
        projetoId: project.id,
        clienteId: project.clienteId,
        codigoServico: srvCodigo.trim() || undefined,
        titulo: srvTitulo.trim(),
        escopoDetalhado: srvEscopo.trim() || srvTitulo.trim(),
        categoria: srvCategoria,
        regime: srvRegime,
        prestadorNome: srvPrestador.trim(),
        prestadorContato: srvContato.trim() || undefined,
        etapaId: srvEtapaId || undefined,
        ambienteId: srvAmbienteId || undefined,
        unidade: srvUnidade.trim() || 'vb',
        quantidade: Number(srvQtd) || 1,
        valorUnitario: Number(srvValorUnit) || valorFinal,
        valorContratado: valorFinal,
        percentualExecutado: srvPercentual,
        dataInicio: srvInicio || undefined,
        dataPrevisaoFim: srvFim || undefined,
        status: srvStatus,
        observacoes: srvObs.trim() || undefined,
        criadoEm: now,
        atualizadoEm: now,
      };
      saveServicosAndPagamentos([novo, ...servicos], pagamentos);
    }
    setIsSrvModalOpen(false);
  };

  const handleQuickServiceProgress = (servicoId: string, pct: number) => {
    if (!editModeEnabled) return;
    const next = servicos.map((s) => {
      if (s.id !== servicoId) return s;
      const nextStatus: StatusServicoObra =
        pct >= 100
          ? 'concluido'
          : pct > 0 && (s.status === 'cotacao' || s.status === 'contratado')
          ? 'em_execucao'
          : s.status;
      return { ...s, percentualExecutado: pct, status: nextStatus, atualizadoEm: new Date().toISOString() };
    });
    saveServicosAndPagamentos(next, pagamentos);
  };

  const handleDeleteSrv = (servicoId: string) => {
    if (!editModeEnabled) return;
    const nextSrvs = servicos.filter((s) => s.id !== servicoId);
    const nextPags = pagamentos.filter((p) => p.servicoId !== servicoId);
    saveServicosAndPagamentos(nextSrvs, nextPags);
  };

  const openNewPagModal = (preselectedSrvId?: string) => {
    if (!editModeEnabled || servicos.length === 0) return;
    const targetId = preselectedSrvId || servicos[0].id;
    const srv = servicos.find((s) => s.id === targetId) || servicos[0];
    const pagoSrv = pagamentos
      .filter((p) => p.servicoId === srv.id && p.status === 'pago')
      .reduce((acc, p) => acc + (p.valor || 0), 0);
    const saldoSrv = Math.max(0, (srv.valorContratado || 0) - pagoSrv);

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
    setPagValor(String(p.valor));
    setPagForma(p.formaPagamento);
    setPagStatus(p.status);
    setPagObs(p.observacoes || '');
    setIsPagModalOpen(true);
  };

  const handleSavePagModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pagServicoId || !editModeEnabled) return;
    const srv = servicos.find((s) => s.id === pagServicoId);
    if (!srv) return;

    const val = Number(pagValor) || 0;
    if (val <= 0) return;

    if (editingPagId) {
      const next = pagamentos.map((p) =>
        p.id === editingPagId
          ? {
              ...p,
              servicoId: srv.id,
              prestadorNome: srv.prestadorNome,
              descricaoParcela: pagDescricao.trim() || srv.titulo,
              dataPagamento: pagData,
              valor: val,
              formaPagamento: pagForma,
              status: pagStatus,
              observacoes: pagObs.trim() || undefined,
            }
          : p
      );
      saveServicosAndPagamentos(servicos, next);
    } else {
      const novoPag: PagamentoServico = {
        id: `pag-${project.id}-${Date.now()}`,
        servicoId: srv.id,
        projetoId: project.id,
        clienteId: project.clienteId,
        prestadorNome: srv.prestadorNome,
        descricaoParcela: pagDescricao.trim() || srv.titulo,
        dataPagamento: pagData,
        valor: val,
        formaPagamento: pagForma,
        status: pagStatus,
        observacoes: pagObs.trim() || undefined,
        criadoEm: new Date().toISOString(),
      };
      saveServicosAndPagamentos(servicos, [novoPag, ...pagamentos]);
    }
    setIsPagModalOpen(false);
  };

  const handleTogglePagStatus = (pagId: string) => {
    if (!editModeEnabled) return;
    const next = pagamentos.map((p) =>
      p.id === pagId
        ? { ...p, status: p.status === 'pago' ? ('programado' as const) : ('pago' as const) }
        : p
    );
    saveServicosAndPagamentos(servicos, next);
  };

  const handleDeletePag = (pagId: string) => {
    if (!editModeEnabled) return;
    saveServicosAndPagamentos(
      servicos,
      pagamentos.filter((p) => p.id !== pagId)
    );
  };

  const getPagSaldoSuggestions = (srvId: string) => {
    const srv = servicos.find((s) => s.id === srvId);
    if (!srv) return { saldoRestante: 0, saldoMedidoPendente: 0 };
    const pago = pagamentos
      .filter((p) => p.servicoId === srvId && p.status === 'pago')
      .reduce((acc, p) => acc + (p.valor || 0), 0);
    const medido = (srv.valorContratado || 0) * ((srv.percentualExecutado || 0) / 100);
    return {
      saldoRestante: Math.max(0, (srv.valorContratado || 0) - pago),
      saldoMedidoPendente: Math.max(0, medido - pago),
    };
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20">
      {/* Header Executivo */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              Gestão de Serviços &amp; Mão de Obra · {project.codigoObra || project.nome}
            </span>
            {hasTetoDivergence && (
              <button
                type="button"
                onClick={handleSyncTeto}
                disabled={!editModeEnabled}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/30 text-[10px] font-mono hover:bg-sky-500/20 disabled:opacity-40"
                title="Atualiza o Teto de Mão de Obra da Sub-obra para igualar a soma dos serviços contratados"
              >
                <RefreshCw className="w-3 h-3" />
                Sincronizar Teto ({formatBRL(tetoMaoObra)} → {formatBRL(metrics.totalContratado)})
              </button>
            )}
          </div>
          <h1 className="text-xl font-black text-white mt-1 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-amber-400" />
            <span>Serviços, Empreitadas &amp; Medições da Fase</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Controle de contratos de serviço, aditivos, vínculo com etapas do cronograma e régua de medição física × desembolso.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNewPagModal()}
            disabled={!editModeEnabled || servicos.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 disabled:opacity-40"
          >
            <Receipt className="w-3.5 h-3.5" />
            Registrar Pagamento
          </button>
          <button
            type="button"
            onClick={openNewSrvModal}
            disabled={!editModeEnabled}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95 disabled:opacity-40"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Novo Serviço / Contrato
          </button>
        </div>
      </div>

      {/* 4 KPIs Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Contratado na Sub-obra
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
            {metrics.pctPago}% do total contratado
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
            Ordens de Serviço ({servicos.length})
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
            Medições &amp; Pagamentos ({pagamentos.length})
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
            Consolidado Prestadores ({consolidadoPrestadores.length})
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
                placeholder="Buscar serviço ou prestador..."
                className="bg-[#060911] border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400"
              />
            </div>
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

      {/* CONTEÚDO SUB-ABA 1: ORDENS DE SERVIÇO */}
      {subTab === 'ordens' && (
        <div className="space-y-4">
          {filteredServicos.length === 0 ? (
            <div className="bg-[#0b0f19] border border-dashed border-slate-800 rounded-2xl p-10 text-center space-y-3">
              <Wrench className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">
                Nenhum serviço cadastrado para este filtro na sub-obra.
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
              const srvPags = pagamentos.filter((p) => p.servicoId === srv.id);
              const totalPagoSrv = srvPags
                .filter((p) => p.status === 'pago')
                .reduce((acc, p) => acc + (p.valor || 0), 0);
              const totalProgSrv = srvPags
                .filter((p) => p.status !== 'pago')
                .reduce((acc, p) => acc + (p.valor || 0), 0);
              const pctPagoSrv =
                srv.valorContratado > 0
                  ? Math.min(100, Math.round((totalPagoSrv / srv.valorContratado) * 100))
                  : 0;
              const pctExec = Math.min(100, Math.max(0, srv.percentualExecutado || 0));
              const valorMedidoSrv = (srv.valorContratado || 0) * (pctExec / 100);
              const etapaVinc = etapas.find((e) => e.id === srv.etapaId);
              const ambVinc = ambientes.find((a) => a.id === srv.ambienteId);
              const isAdiantamento = pctPagoSrv > pctExec + 12;
              const stCfg = STATUS_CONFIG[srv.status] || STATUS_CONFIG.contratado;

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
                        <h3 className="text-base font-black text-white">{srv.titulo}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${stCfg.cls}`}
                        >
                          {stCfg.label}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 text-[10px] font-mono">
                          {CATEGORIA_LABELS[srv.categoria]} · {REGIME_LABELS[srv.regime]}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400">{srv.escopoDetalhado}</p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 pt-1">
                        <span className="inline-flex items-center gap-1 text-slate-200 font-semibold">
                          <User className="w-3.5 h-3.5 text-amber-400" />
                          {srv.prestadorNome}
                        </span>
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

                    {/* Valor Contratado & Ações */}
                    <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
                      <div className="text-right">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">
                          Valor Contratado
                        </span>
                        <span className="text-lg font-black font-mono tabular-nums text-white">
                          {formatBRL(srv.valorContratado)}
                        </span>
                        {srv.regime === 'preco_unitario' || srv.regime === 'diaria' ? (
                          <span className="text-[10px] font-mono text-slate-400 block tabular-nums">
                            {srv.quantidade} {srv.unidade} × {formatBRL(srv.valorUnitario || 0)}
                          </span>
                        ) : null}
                      </div>

                      {editModeEnabled && (
                        <div className="flex items-center gap-1.5">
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
                            onClick={() => handleDeleteSrv(srv.id)}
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
                                  onClick={() => handleQuickServiceProgress(srv.id, v)}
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
                                handleQuickServiceProgress(srv.id, parseInt(e.target.value, 10))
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
                            Saldo Contrato: {formatBRL(Math.max(0, srv.valorContratado - totalPagoSrv))}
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

                  {/* Parcelas vinculadas a este serviço */}
                  {srvPags.length > 0 && (
                    <div className="divide-y divide-slate-800/70 border border-slate-800/70 rounded-xl bg-[#060911]/60 px-3">
                      {srvPags.map((p) => (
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
                              onClick={() => handleTogglePagStatus(p.id)}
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
                                  onClick={() => handleDeletePag(p.id)}
                                  className="p-1 rounded text-slate-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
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
        </div>
      )}

      {/* CONTEÚDO SUB-ABA 2: TABELA DE PAGAMENTOS */}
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
                      Nenhum pagamento ou parcela programada nesta sub-obra.
                    </td>
                  </tr>
                ) : (
                  [...pagamentos]
                    .sort((a, b) => a.dataPagamento.localeCompare(b.dataPagamento))
                    .map((p) => {
                      const srv = servicos.find((s) => s.id === p.servicoId);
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
                              onClick={() => handleTogglePagStatus(p.id)}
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
                                  onClick={() => handleDeletePag(p.id)}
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

      {/* CONTEÚDO SUB-ABA 3: CONSOLIDADO DE PRESTADORES NO CLIENTE */}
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
                        {item.contratos.length} contrato(s) ativos nas sub-obras do cliente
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
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold">
                      Saldo: {formatBRL(saldo)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-800/70 bg-[#060911] border border-slate-800/70 rounded-xl px-3.5">
                  {item.contratos.map(({ obraCodigo, obraNome, servico }) => (
                    <div
                      key={servico.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono text-amber-400 mr-2">
                          [{obraCodigo}]
                        </span>
                        <span className="font-semibold text-white">{servico.titulo}</span>
                        <span className="text-slate-500 ml-2">({obraNome})</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums flex-shrink-0">
                        <span className="text-slate-400">{servico.percentualExecutado}% exec.</span>
                        <span className="font-bold text-white">
                          {formatBRL(servico.valorContratado)}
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

      {/* MODAL ORDEM DE SERVIÇO */}
      {isSrvModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSrvModal}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingSrvId ? 'Editar Contrato / Ordem de Serviço' : 'Novo Serviço / Empreitada'}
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
                  placeholder="Ex: Instalação Hidráulica, Assentamento Porcelanato ou Empreitada Geral"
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
                      placeholder="m² / diária / pt"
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
                  Valor Contratado (R$) *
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

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Etapa Vinculada (Cronograma)
                </label>
                <select
                  value={srvEtapaId}
                  onChange={(e) => setSrvEtapaId(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="">Sem vínculo específico</option>
                  {etapas.map((et) => (
                    <option key={et.id} value={et.id}>
                      #{et.ordem} · {et.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Ambiente
                </label>
                <select
                  value={srvAmbienteId}
                  onChange={(e) => setSrvAmbienteId(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="">Geral da Sub-obra</option>
                  {ambientes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Serviço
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
                  {servicos.map((s) => (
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
                  Valor (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={pagValor}
                  onChange={(e) => setPagValor(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-amber-300 font-bold outline-none focus:border-amber-400"
                />
              </div>

              {pagServicoId && (
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  {(() => {
                    const sug = getPagSaldoSuggestions(pagServicoId);
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => setPagValor(sug.saldoRestante.toFixed(2))}
                          className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300"
                        >
                          Usar Saldo Contrato ({formatBRL(sug.saldoRestante)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPagValor(sug.saldoMedidoPendente.toFixed(2))}
                          className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300"
                        >
                          Usar Medido Pendente ({formatBRL(sug.saldoMedidoPendente)})
                        </button>
                      </>
                    );
                  })()}
                </div>
              )}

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
                  <option value="cartao_credito">Cartão de Crédito</option>
                  <option value="cartao_debito">Cartão de Débito</option>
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
                <textarea
                  rows={2}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <DollarSign className="w-3.5 h-3.5" />
                Salvar Pagamento
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
