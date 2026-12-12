import React, { useMemo, useState } from 'react';
import {
  Users,
  Plus,
  Building2,
  MapPin,
  Phone,
  Mail,
  Edit3,
  Check,
  Search,
  FolderKanban,
  Trash2,
  Lock,
  Unlock,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  Hammer,
  Wrench,
  ArrowUpRight,
  Sparkles,
  X,
  FolderOpen,
} from 'lucide-react';
import { Cliente, EtapaObra, Projeto, ProjetoMacro } from '../types';
import { TabType } from './Navigation';
import {
  buildEtapasFromTemplate,
  calcAvancoFisicoObra,
  createEtapaId,
  deriveEtapaStatusFromProgress,
  deriveProgressFromEtapaStatus,
} from '../utils/etapasUtils';

interface ClientsScreenProps {
  clientes: Cliente[];
  projetosMacro: ProjetoMacro[];
  obras: Projeto[];
  activeClienteId?: string | null;
  editModeEnabled?: boolean;
  onSelectCliente?: (clienteId: string) => void;
  onSaveCliente: (cliente: Cliente) => void;
  onDeleteCliente?: (clienteId: string) => void;
  onSaveProjetoMacro?: (macro: ProjetoMacro, isNew: boolean) => void;
  onDeleteProjetoMacro?: (macroId: string) => void;
  onSaveObra?: (obra: Projeto) => void;
  onOpenNewObra?: (clienteId?: string, projetoMacroId?: string) => void;
  onSelectObraAndNavigate?: (obraId: string, tab: TabType) => void;
}

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

export const ClientsScreen: React.FC<ClientsScreenProps> = ({
  clientes,
  projetosMacro,
  obras,
  activeClienteId,
  editModeEnabled = true,
  onSelectCliente,
  onSaveCliente,
  onDeleteCliente,
  onSaveProjetoMacro,
  onDeleteProjetoMacro,
  onSaveObra,
  onOpenNewObra,
  onSelectObraAndNavigate,
}) => {
  const [searchCliente, setSearchCliente] = useState('');
  const [localSelectedCliId, setLocalSelectedCliId] = useState<string>(
    activeClienteId || clientes[0]?.id || ''
  );

  // Modal Cliente
  const [editingClienteId, setEditingClienteId] = useState<string | null>(null);
  const [isClienteFormOpen, setIsClienteFormOpen] = useState(false);
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<Cliente['tipo']>('Institucional');
  const [documento, setDocumento] = useState('');
  const [contatoNome, setContatoNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [cidade, setCidade] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // Modal Projeto Agrupador (Macro)
  const [isMacroModalOpen, setIsMacroModalOpen] = useState(false);
  const [editingMacroId, setEditingMacroId] = useState<string | null>(null);
  const [macroNome, setMacroNome] = useState('');
  const [macroDesc, setMacroDesc] = useState('');
  const [macroStatus, setMacroStatus] = useState<ProjetoMacro['status']>('em_andamento');
  const [macroPasta, setMacroPasta] = useState('');
  const [macroInicio, setMacroInicio] = useState('');
  const [macroPrevisao, setMacroPrevisao] = useState('');

  // Expansão e edição de etapas por sub-obra
  const [expandedEtapasObraIds, setExpandedEtapasObraIds] = useState<Record<string, boolean>>({});
  const [newEtapaDrafts, setNewEtapaDrafts] = useState<
    Record<string, { nome: string; dataInicio: string; dataFim: string; responsavel: string }>
  >({});

  // Modal Editar Sub-obra
  const [editingObra, setEditingObra] = useState<Projeto | null>(null);
  const [obraForm, setObraForm] = useState<{
    clienteId: string;
    projetoMacroId: string;
    codigoObra: string;
    nome: string;
    status: Projeto['status'];
    tipoObra: string;
    areaTotalM2: string;
    enderecoObra: string;
    responsavelTecnico: string;
    mestreObra: string;
    dataInicio: string;
    dataPrevisao: string;
    orcamentoMaoObra: string;
    orcamentoMateriais: string;
    contingenciaPercent: string;
    permissaoEdicaoEtapas: boolean;
    descricao: string;
  }>({
    clienteId: '',
    projetoMacroId: '',
    codigoObra: '',
    nome: '',
    status: 'planejamento',
    tipoObra: '',
    areaTotalM2: '0',
    enderecoObra: '',
    responsavelTecnico: '',
    mestreObra: '',
    dataInicio: '',
    dataPrevisao: '',
    orcamentoMaoObra: '0',
    orcamentoMateriais: '0',
    contingenciaPercent: '10',
    permissaoEdicaoEtapas: true,
    descricao: '',
  });

  const selectedClienteId =
    clientes.some((c) => c.id === activeClienteId)
      ? (activeClienteId as string)
      : clientes.some((c) => c.id === localSelectedCliId)
      ? localSelectedCliId
      : clientes[0]?.id || '';

  const selectedCliente = useMemo(
    () => clientes.find((c) => c.id === selectedClienteId) || clientes[0] || null,
    [clientes, selectedClienteId]
  );

  const filteredClientes = useMemo(() => {
    const q = searchCliente.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        (c.cidade || '').toLowerCase().includes(q) ||
        (c.documento || '').toLowerCase().includes(q)
    );
  }, [clientes, searchCliente]);

  const clienteMacros = useMemo(
    () => (selectedCliente ? projetosMacro.filter((m) => m.clienteId === selectedCliente.id) : []),
    [projetosMacro, selectedCliente]
  );

  const clienteObras = useMemo(
    () => (selectedCliente ? obras.filter((o) => o.clienteId === selectedCliente.id) : []),
    [obras, selectedCliente]
  );

  const obrasAvulsas = useMemo(() => {
    const macroIds = new Set(clienteMacros.map((m) => m.id));
    return clienteObras.filter((o) => !o.projetoMacroId || !macroIds.has(o.projetoMacroId));
  }, [clienteObras, clienteMacros]);

  const obrasSemCliente = useMemo(() => {
    const cliIds = new Set(clientes.map((c) => c.id));
    return obras.filter((o) => !o.clienteId || !cliIds.has(o.clienteId));
  }, [obras, clientes]);

  const openEditObraModal = (obra: Projeto) => {
    const resolvedCliId = obra.clienteId || selectedCliente?.id || clientes[0]?.id || '';
    setEditingObra(obra);
    setObraForm({
      clienteId: resolvedCliId,
      projetoMacroId: obra.projetoMacroId || '',
      codigoObra: obra.codigoObra || '',
      nome: obra.nome,
      status: obra.status,
      tipoObra: obra.tipoObra || '',
      areaTotalM2: String(obra.areaTotalM2 ?? 0),
      enderecoObra: obra.enderecoObra || '',
      responsavelTecnico: obra.responsavelTecnico || '',
      mestreObra: obra.mestreObra || '',
      dataInicio: obra.dataInicio || '',
      dataPrevisao: obra.dataPrevisao || '',
      orcamentoMaoObra: String(obra.orcamentoMaoObra ?? 0),
      orcamentoMateriais: String(obra.orcamentoMateriais ?? 0),
      contingenciaPercent: String(obra.contingenciaPercent ?? 10),
      permissaoEdicaoEtapas: obra.permissaoEdicaoEtapas !== false,
      descricao: obra.descricao || '',
    });
  };

  const handleSaveObraModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingObra || !onSaveObra || !obraForm.nome.trim()) return;

    const cliObj = clientes.find((c) => c.id === obraForm.clienteId);
    const maoObra = Number(obraForm.orcamentoMaoObra) || 0;
    const materiais = Number(obraForm.orcamentoMateriais) || 0;
    const novoTeto =
      maoObra + materiais > 0 ? maoObra + materiais : editingObra.orcamentoTeto || 0;

    onSaveObra({
      ...editingObra,
      clienteId: obraForm.clienteId || undefined,
      cliente: cliObj ? cliObj.nome : undefined,
      projetoMacroId: obraForm.projetoMacroId || undefined,
      codigoObra: obraForm.codigoObra.trim() || undefined,
      nome: obraForm.nome.trim(),
      status: obraForm.status,
      tipoObra: obraForm.tipoObra.trim() || undefined,
      areaTotalM2: Number(obraForm.areaTotalM2) || 0,
      enderecoObra: obraForm.enderecoObra.trim() || undefined,
      responsavelTecnico: obraForm.responsavelTecnico.trim() || undefined,
      mestreObra: obraForm.mestreObra.trim() || undefined,
      dataInicio: obraForm.dataInicio || editingObra.dataInicio,
      dataPrevisao: obraForm.dataPrevisao || editingObra.dataPrevisao,
      orcamentoMaoObra: maoObra,
      orcamentoMateriais: materiais,
      orcamentoTeto: novoTeto,
      contingenciaPercent: Number(obraForm.contingenciaPercent) || 0,
      permissaoEdicaoEtapas: obraForm.permissaoEdicaoEtapas,
      descricao: obraForm.descricao.trim(),
    });
    setEditingObra(null);
  };

  const handleAssignObraMacro = (obra: Projeto, nextMacroId: string) => {
    if (!onSaveObra || !editModeEnabled) return;
    const targetClienteId = obra.clienteId || selectedCliente?.id;
    const targetCliente = clientes.find((c) => c.id === targetClienteId);
    onSaveObra({
      ...obra,
      clienteId: targetClienteId,
      cliente: targetCliente?.nome || obra.cliente,
      projetoMacroId: nextMacroId || undefined,
    });
  };

  const handleChooseCliente = (id: string) => {
    setLocalSelectedCliId(id);
    if (onSelectCliente) onSelectCliente(id);
  };

  const openNewCliente = () => {
    setEditingClienteId(null);
    setNome('');
    setTipo('Institucional');
    setDocumento('');
    setContatoNome('');
    setTelefone('');
    setEmail('');
    setCidade('');
    setObservacoes('');
    setIsClienteFormOpen(true);
  };

  const openEditCliente = (c: Cliente) => {
    setEditingClienteId(c.id);
    setNome(c.nome);
    setTipo(c.tipo);
    setDocumento(c.documento || '');
    setContatoNome(c.contatoNome || '');
    setTelefone(c.telefone || '');
    setEmail(c.email || '');
    setCidade(c.cidade || '');
    setObservacoes(c.observacoes || '');
    setIsClienteFormOpen(true);
  };

  const handleSubmitCliente = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    const savedId = editingClienteId || `cli-${Date.now()}`;
    const existing = clientes.find((c) => c.id === savedId);
    onSaveCliente({
      id: savedId,
      nome: nome.trim(),
      tipo,
      documento: documento.trim() || undefined,
      contatoNome: contatoNome.trim() || undefined,
      telefone: telefone.trim() || undefined,
      email: email.trim() || undefined,
      cidade: cidade.trim() || undefined,
      observacoes: observacoes.trim() || undefined,
      criadoEm: existing?.criadoEm || new Date().toISOString(),
    });
    setIsClienteFormOpen(false);
    handleChooseCliente(savedId);
  };

  const openNewMacro = () => {
    setEditingMacroId(null);
    setMacroNome('');
    setMacroDesc('');
    setMacroStatus('em_andamento');
    setMacroPasta('');
    setMacroInicio('');
    setMacroPrevisao('');
    setIsMacroModalOpen(true);
  };

  const openEditMacro = (m: ProjetoMacro) => {
    setEditingMacroId(m.id);
    setMacroNome(m.nome);
    setMacroDesc(m.descricao || '');
    setMacroStatus(m.status);
    setMacroPasta(m.pastaDocumentos || '');
    setMacroInicio(m.dataInicio || '');
    setMacroPrevisao(m.dataPrevisao || '');
    setIsMacroModalOpen(true);
  };

  const handleSubmitMacro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!macroNome.trim() || !selectedCliente || !onSaveProjetoMacro) return;
    const isNew = !editingMacroId;
    const existing = editingMacroId ? projetosMacro.find((m) => m.id === editingMacroId) : null;
    onSaveProjetoMacro(
      {
        id: editingMacroId || `macro-${Date.now()}`,
        clienteId: selectedCliente.id,
        nome: macroNome.trim(),
        descricao: macroDesc.trim() || undefined,
        status: macroStatus,
        pastaDocumentos: macroPasta.trim() || undefined,
        dataInicio: macroInicio || undefined,
        dataPrevisao: macroPrevisao || undefined,
        criadoEm: existing?.criadoEm || new Date().toISOString(),
      },
      isNew
    );
    setIsMacroModalOpen(false);
  };

  const getObraBudgetTeto = (obra: Projeto) => {
    const sum = (obra.orcamentoMaoObra || 0) + (obra.orcamentoMateriais || 0);
    return sum > 0 ? sum : obra.orcamentoTeto || 0;
  };

  const toggleEtapaPermission = (obra: Projeto) => {
    if (!onSaveObra || !editModeEnabled) return;
    const current = obra.permissaoEdicaoEtapas !== false;
    onSaveObra({
      ...obra,
      permissaoEdicaoEtapas: !current,
    });
  };

  const updateEtapasOfObra = (obra: Projeto, nextEtapas: EtapaObra[]) => {
    if (!onSaveObra) return;
    const normalized = nextEtapas.map((et, idx) => ({
      ...et,
      ordem: idx + 1,
    }));
    onSaveObra({
      ...obra,
      etapas: normalized,
    });
  };

  const handleAddEtapaToObra = (obra: Projeto) => {
    const draft = newEtapaDrafts[obra.id];
    if (!draft || !draft.nome.trim()) return;
    const nextEtapa: EtapaObra = {
      id: createEtapaId(),
      projetoId: obra.id,
      nome: draft.nome.trim(),
      ordem: (obra.etapas || []).length + 1,
      percentualAvanco: 0,
      dataInicioEstimada: draft.dataInicio || undefined,
      dataFimEstimada: draft.dataFim || undefined,
      responsavel: draft.responsavel.trim() || obra.mestreObra || undefined,
      status: 'nao_iniciada',
      fotosDiario: [],
    };
    updateEtapasOfObra(obra, [...(obra.etapas || []), nextEtapa]);
    setNewEtapaDrafts((prev) => ({
      ...prev,
      [obra.id]: { nome: '', dataInicio: '', dataFim: '', responsavel: '' },
    }));
  };

  const handleApplyStageTemplate = (obra: Projeto, templateKey: string) => {
    const startIdx = (obra.etapas || []).length;
    const added = buildEtapasFromTemplate(obra.id, templateKey, obra.mestreObra, startIdx);
    if (added.length === 0) return;
    updateEtapasOfObra(obra, [...(obra.etapas || []), ...added]);
  };

  const handleMoveEtapa = (obra: Projeto, index: number, direction: -1 | 1) => {
    const list = [...(obra.etapas || [])];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    updateEtapasOfObra(obra, list);
  };

  const handleUpdateEtapaField = (
    obra: Projeto,
    etapaId: string,
    patch: Partial<EtapaObra>
  ) => {
    const next = (obra.etapas || []).map((et) => {
      if (et.id !== etapaId) return et;
      const merged = { ...et, ...patch };
      if (patch.percentualAvanco !== undefined && patch.status === undefined) {
        merged.status = deriveEtapaStatusFromProgress(patch.percentualAvanco, et.status);
      } else if (patch.status !== undefined && patch.percentualAvanco === undefined) {
        merged.percentualAvanco = deriveProgressFromEtapaStatus(
          patch.status,
          et.percentualAvanco
        );
      }
      return merged;
    });
    updateEtapasOfObra(obra, next);
  };

  const handleDeleteEtapa = (obra: Projeto, etapaId: string) => {
    const next = (obra.etapas || []).filter((et) => et.id !== etapaId);
    updateEtapasOfObra(obra, next);
  };

  const renderObraCard = (obra: Projeto) => {
    const etapas = obra.etapas || [];
    const avanco = calcAvancoFisicoObra(etapas).percentual;
    const allowStageEdit = obra.permissaoEdicaoEtapas !== false;
    const canEditNow = editModeEnabled && allowStageEdit;
    const isExpanded = Boolean(expandedEtapasObraIds[obra.id]);
    const servicosCount = (obra.servicos || []).filter((s) => s.status !== 'cancelado').length;
    const draft = newEtapaDrafts[obra.id] || {
      nome: '',
      dataInicio: '',
      dataFim: '',
      responsavel: '',
    };

    return (
      <div
        key={obra.id}
        className="bg-[#060911] border border-slate-800/90 rounded-xl p-4 space-y-3"
      >
        {/* Linha principal da Sub-obra */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {obra.codigoObra && (
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono font-bold text-amber-400">
                  {obra.codigoObra}
                </span>
              )}
              <h4 className="text-sm font-bold text-white truncate">{obra.nome}</h4>
              {onSaveObra && editModeEnabled ? (
                <select
                  value={obra.status}
                  onChange={(e) =>
                    onSaveObra({ ...obra, status: e.target.value as Projeto['status'] })
                  }
                  className="bg-[#0b0f19] border border-slate-700/80 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-slate-200 outline-none focus:border-amber-400"
                >
                  <option value="planejamento">Planejamento</option>
                  <option value="em_andamento">Em Andamento</option>
                  <option value="pausado">Pausada</option>
                  <option value="concluido">Concluída</option>
                </select>
              ) : (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                  {obra.status}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
              <span>Teto: {formatBRL(getObraBudgetTeto(obra))}</span>
              <span>Avanço: {avanco}%</span>
              <span>Etapas: {etapas.length}</span>
              <span>Serviços: {servicosCount}</span>
              {obra.mestreObra && <span className="font-sans">Mestre: {obra.mestreObra}</span>}
            </div>

            {/* Vínculo rápido a Projeto Agrupador */}
            {onSaveObra && selectedCliente && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="text-[10px] font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <FolderKanban className="w-3 h-3 text-sky-400" />
                  Agrupador:
                </label>
                <select
                  value={
                    clienteMacros.some((m) => m.id === obra.projetoMacroId)
                      ? obra.projetoMacroId || ''
                      : ''
                  }
                  disabled={!editModeEnabled}
                  onChange={(e) => handleAssignObraMacro(obra, e.target.value)}
                  className="bg-[#0b0f19] border border-slate-800 hover:border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-amber-400 disabled:opacity-50 max-w-[260px] truncate"
                  title="Mover sub-obra para dentro de um Projeto Agrupador ou manter avulsa"
                >
                  <option value="">Sem agrupador (Sub-obra Avulsa)</option>
                  {clienteMacros.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSaveObra && (
              <button
                type="button"
                onClick={() => openEditObraModal(obra)}
                disabled={!editModeEnabled}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors disabled:opacity-40"
                title="Editar dados da sub-obra e vínculo com projeto/cliente"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>Editar</span>
              </button>
            )}

            {/* Switch de Permissão de Edição das Etapas */}
            <button
              type="button"
              onClick={() => toggleEtapaPermission(obra)}
              disabled={!editModeEnabled || !onSaveObra}
              title={
                allowStageEdit
                  ? 'Clique para travar a edição estrutural das etapas desta sub-obra'
                  : 'Clique para liberar a edição estrutural das etapas desta sub-obra'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                allowStageEdit
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/15'
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/15'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {allowStageEdit ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>{allowStageEdit ? 'Edição de Etapas Liberada' : 'Baseline Travada'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setExpandedEtapasObraIds((prev) => ({ ...prev, [obra.id]: !isExpanded }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors"
            >
              <Hammer className="w-3.5 h-3.5 text-amber-400" />
              <span>Etapas ({etapas.length})</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {onSelectObraAndNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectObraAndNavigate(obra.id, 'servicos')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-700/80 transition-colors"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Serviços</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectObraAndNavigate(obra.id, 'dashboard')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors"
                >
                  <span>Abrir</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Painel Expansível: Editor Estrutural de Etapas */}
        {isExpanded && (
          <div className="pt-3 border-t border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                Estrutura de Etapas da Sub-obra
              </span>

              {canEditNow ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-400" /> Template rápido:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplyStageTemplate(obra, 'reforma_sanitaria')}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300"
                  >
                    + Reforma Sanitária
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStageTemplate(obra, 'obra_civil')}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300"
                  >
                    + Obra Civil
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStageTemplate(obra, 'instalacoes_mep')}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300"
                  >
                    + MEP
                  </button>
                  {onSelectObraAndNavigate && (
                    <button
                      type="button"
                      onClick={() => onSelectObraAndNavigate(obra.id, 'etapas')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[10px] font-semibold text-amber-300"
                    >
                      <span>Abrir Cronograma Completo</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 px-2.5 py-1 rounded-lg">
                  <Lock className="w-3 h-3" />
                  {!editModeEnabled
                    ? 'Modo Somente Leitura ativo no cabeçalho.'
                    : 'Etapas travadas (Baseline). Libere a edição acima para alterar.'}
                </span>
              )}
            </div>

            {etapas.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-lg">
                Nenhuma etapa cadastrada nesta sub-obra.
              </div>
            ) : (
              <div className="space-y-2">
                {etapas.map((et, idx) => (
                  <div
                    key={et.id}
                    className="bg-[#0b0f19] border border-slate-800 rounded-lg p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                  >
                    <div className="md:col-span-4 flex items-center gap-2">
                      <span className="text-[11px] font-mono font-bold text-amber-400 w-6 text-center flex-shrink-0 tabular-nums">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={et.nome}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, { nome: e.target.value })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400 disabled:opacity-60"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <select
                        value={et.status}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, {
                            status: e.target.value as EtapaObra['status'],
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-amber-400 disabled:opacity-60"
                        title="Status da etapa"
                      >
                        <option value="nao_iniciada">Não Iniciada</option>
                        <option value="em_andamento">Em Andamento</option>
                        <option value="pausada">Pausada</option>
                        <option value="concluida">Concluída</option>
                      </select>
                    </div>

                    <div className="md:col-span-2 grid grid-cols-2 gap-1">
                      <input
                        type="date"
                        value={et.dataInicioEstimada || ''}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, {
                            dataInicioEstimada: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-1.5 py-1.5 text-[10px] font-mono text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                        title="Início estimado"
                      />
                      <input
                        type="date"
                        value={et.dataFimEstimada || ''}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, {
                            dataFimEstimada: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-1.5 py-1.5 text-[10px] font-mono text-slate-300 outline-none focus:border-amber-400 disabled:opacity-60"
                        title="Término estimado"
                      />
                    </div>

                    <div className="md:col-span-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        placeholder="Peso"
                        value={et.pesoPercentual ?? ''}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, {
                            pesoPercentual:
                              e.target.value === ''
                                ? undefined
                                : Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-1.5 py-1.5 text-[11px] font-mono tabular-nums text-sky-300 text-right outline-none focus:border-amber-400 disabled:opacity-60"
                        title="Peso (%) na ponderação física"
                      />
                    </div>

                    <div className="md:col-span-1 flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={et.percentualAvanco}
                        disabled={!canEditNow}
                        onChange={(e) =>
                          handleUpdateEtapaField(obra, et.id, {
                            percentualAvanco: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full bg-[#060911] border border-slate-800 rounded-md px-2 py-1.5 text-[11px] font-mono tabular-nums text-amber-400 text-right outline-none focus:border-amber-400 disabled:opacity-60"
                        title="Avanço físico (%)"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        disabled={!canEditNow || idx === 0}
                        onClick={() => handleMoveEtapa(obra, idx, -1)}
                        className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEditNow || idx === etapas.length - 1}
                        onClick={() => handleMoveEtapa(obra, idx, 1)}
                        className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-35"
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEditNow}
                        onClick={() => handleDeleteEtapa(obra, et.id)}
                        className="p-1.5 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 disabled:opacity-35"
                        title="Remover etapa"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canEditNow && (
              <div className="bg-[#0b0f19] border border-dashed border-slate-700/80 rounded-lg p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <div className="md:col-span-5">
                  <input
                    type="text"
                    placeholder="Nova etapa (ex: Semana 4 — Pintura & Entrega)..."
                    value={draft.nome}
                    onChange={(e) =>
                      setNewEtapaDrafts((prev) => ({
                        ...prev,
                        [obra.id]: { ...draft, nome: e.target.value },
                      }))
                    }
                    className="w-full bg-[#060911] border border-slate-800 rounded-md px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                </div>
                <div className="md:col-span-2">
                  <input
                    type="date"
                    value={draft.dataInicio}
                    onChange={(e) =>
                      setNewEtapaDrafts((prev) => ({
                        ...prev,
                        [obra.id]: { ...draft, dataInicio: e.target.value },
                      }))
                    }
                    className="w-full bg-[#060911] border border-slate-800 rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
                  />
                </div>
                <div className="md:col-span-2">
                  <input
                    type="date"
                    value={draft.dataFim}
                    onChange={(e) =>
                      setNewEtapaDrafts((prev) => ({
                        ...prev,
                        [obra.id]: { ...draft, dataFim: e.target.value },
                      }))
                    }
                    className="w-full bg-[#060911] border border-slate-800 rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-300 outline-none focus:border-amber-400"
                  />
                </div>
                <div className="md:col-span-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleAddEtapaToObra(obra)}
                    disabled={!draft.nome.trim()}
                    className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Etapa
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-16">
      {/* Cabeçalho */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
            Governança &amp; Estrutura · Clientes → Projetos → Sub-obras → Etapas
          </span>
          <h1 className="text-xl font-black text-white mt-1 flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            <span>Clientes, Projetos &amp; Fases</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Gerencie contratantes, projetos agrupadores, sub-obras e a permissão de edição das etapas de cada fase.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewCliente}
          disabled={!editModeEnabled}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95 disabled:opacity-40"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Novo Cliente
        </button>
      </div>

      {/* Layout Master-Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Coluna Esquerda: Lista de Clientes */}
        <div className="lg:col-span-4 bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchCliente}
              onChange={(e) => setSearchCliente(e.target.value)}
              placeholder="Filtrar cliente ou cidade..."
              className="w-full bg-[#060911] border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/60"
            />
          </div>

          <div className="space-y-2 max-h-[640px] overflow-y-auto custom-scrollbar pr-0.5">
            {filteredClientes.map((c) => {
              const isSelected = selectedCliente?.id === c.id;
              const macroCount = projetosMacro.filter((m) => m.clienteId === c.id).length;
              const cliObras = obras.filter((o) => o.clienteId === c.id);
              const tetoTotal = cliObras.reduce((acc, o) => acc + getObraBudgetTeto(o), 0);

              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isSelected
                      ? 'bg-amber-400/[0.07] border-amber-400/40'
                      : 'bg-[#060911] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleChooseCliente(c.id)}
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                    >
                      <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-400/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Building2 className="w-4 h-4 text-amber-400" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-xs font-bold text-white leading-snug">{c.nome}</h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                            {c.tipo}
                          </span>
                          {c.cidade && (
                            <span className="text-[10px] text-slate-400 truncate">{c.cidade}</span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditCliente(c)}
                        disabled={!editModeEnabled}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-40"
                        title="Editar cliente"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      {onDeleteCliente && cliObras.length === 0 && (
                        <button
                          type="button"
                          onClick={() => onDeleteCliente(c.id)}
                          disabled={!editModeEnabled}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 disabled:opacity-40"
                          title="Excluir cliente sem obras"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-slate-800/70 text-[11px] font-mono tabular-nums">
                    <span className="text-slate-400">
                      {macroCount} proj · <strong className="text-amber-400">{cliObras.length}</strong> sub-obras
                    </span>
                    <span className="text-slate-200 font-bold">{formatBRL(tetoTotal)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Coluna Direita: Projetos Macro, Sub-obras e Etapas do Cliente Selecionado */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedCliente ? (
            <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-8 text-center text-sm text-slate-400">
              Selecione ou cadastre um cliente para gerenciar seus projetos, sub-obras e etapas.
            </div>
          ) : (
            <>
              {/* Cabeçalho do Cliente Selecionado */}
              <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-white">{selectedCliente.nome}</h2>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-amber-300 border border-slate-700">
                        {selectedCliente.tipo}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mt-1">
                      {selectedCliente.cidade && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-500" />
                          {selectedCliente.cidade}
                        </span>
                      )}
                      {selectedCliente.telefone && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3.5 h-3.5 text-slate-500" />
                          {selectedCliente.telefone}
                        </span>
                      )}
                      {selectedCliente.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          {selectedCliente.email}
                        </span>
                      )}
                      {selectedCliente.contatoNome && (
                        <span>Contato: {selectedCliente.contatoNome}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onSaveProjetoMacro && (
                      <button
                        type="button"
                        onClick={openNewMacro}
                        disabled={!editModeEnabled}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 disabled:opacity-40"
                      >
                        <FolderKanban className="w-3.5 h-3.5 text-amber-400" />
                        + Projeto Agrupador
                      </button>
                    )}
                    {onOpenNewObra && (
                      <button
                        type="button"
                        onClick={() => onOpenNewObra(selectedCliente.id, clienteMacros[0]?.id)}
                        disabled={!editModeEnabled}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        Nova Sub-obra / Fase
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Projetos Agrupadores */}
              {clienteMacros.length === 0 && obrasAvulsas.length === 0 ? (
                <div className="bg-[#0b0f19] border border-dashed border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400 space-y-2">
                  <p>Nenhum projeto ou sub-obra cadastrado para {selectedCliente.nome}.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {clienteMacros.map((macro) => {
                    const macroObras = clienteObras.filter((o) => o.projetoMacroId === macro.id);
                    return (
                      <div
                        key={macro.id}
                        className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800/70">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <FolderKanban className="w-4 h-4 text-amber-400 flex-shrink-0" />
                              <h3 className="text-sm font-black text-white">{macro.nome}</h3>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                                {macroObras.length} sub-obra(s)
                              </span>
                            </div>
                            {macro.descricao && (
                              <p className="text-xs text-slate-400 mt-1">{macro.descricao}</p>
                            )}
                            {macro.pastaDocumentos && (
                              <p className="text-[10px] font-mono text-slate-500 mt-1 flex items-center gap-1 truncate">
                                <FolderOpen className="w-3 h-3" />
                                {macro.pastaDocumentos}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {onOpenNewObra && (
                              <button
                                type="button"
                                onClick={() => onOpenNewObra(selectedCliente.id, macro.id)}
                                disabled={!editModeEnabled}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-800 disabled:opacity-40"
                              >
                                <Plus className="w-3 h-3" />
                                Sub-obra
                              </button>
                            )}
                            {onSaveProjetoMacro && (
                              <button
                                type="button"
                                onClick={() => openEditMacro(macro)}
                                disabled={!editModeEnabled}
                                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 disabled:opacity-40"
                                title="Editar projeto agrupador"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {onDeleteProjetoMacro && (
                              <button
                                type="button"
                                onClick={() => onDeleteProjetoMacro(macro.id)}
                                disabled={!editModeEnabled}
                                className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 disabled:opacity-40"
                                title="Excluir projeto agrupador (sub-obras passam a avulsas)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {macroObras.length === 0 ? (
                          <div className="text-xs text-slate-500 py-3 px-4 rounded-xl bg-[#060911] border border-slate-800/60">
                            Nenhuma sub-obra vinculada a este projeto agrupador ainda.
                          </div>
                        ) : (
                          <div className="space-y-3">{macroObras.map(renderObraCard)}</div>
                        )}
                      </div>
                    );
                  })}

                  {obrasAvulsas.length > 0 && (
                    <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800/70">
                        <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-slate-400" />
                          Sub-obras Avulsas (sem Projeto Agrupador)
                        </h3>
                        <span className="text-[10px] font-mono text-slate-400">
                          Selecione um Agrupador no card para mover
                        </span>
                      </div>
                      <div className="space-y-3">{obrasAvulsas.map(renderObraCard)}</div>
                    </div>
                  )}

                  {obrasSemCliente.length > 0 && (
                    <div className="bg-[#0b0f19] border border-amber-400/25 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800/70">
                        <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-amber-400" />
                          Sub-obras Avulsas sem Cliente Vinculado ({obrasSemCliente.length})
                        </h3>
                        <span className="text-[10px] font-mono text-slate-400">
                          Escolha um Agrupador ou clique em Editar para vincular a {selectedCliente.nome}
                        </span>
                      </div>
                      <div className="space-y-3">{obrasSemCliente.map(renderObraCard)}</div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal Cliente */}
      {isClienteFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCliente}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingClienteId ? 'Editar Cliente' : 'Novo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setIsClienteFormOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome / Razão Social
                </label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Tipo
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as Cliente['tipo'])}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="Institucional">Institucional</option>
                  <option value="Residencial">Residencial</option>
                  <option value="Comercial">Comercial</option>
                  <option value="Pessoal">Pessoal</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  CPF / CNPJ
                </label>
                <input
                  type="text"
                  value={documento}
                  onChange={(e) => setDocumento(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Contato Principal
                </label>
                <input
                  type="text"
                  value={contatoNome}
                  onChange={(e) => setContatoNome(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Cidade / UF
                </label>
                <input
                  type="text"
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Telefone
                </label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsClienteFormOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Cliente
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Projeto Agrupador (Macro) */}
      {isMacroModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitMacro}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {editingMacroId ? 'Editar Projeto Agrupador' : 'Novo Projeto Agrupador'}
              </h3>
              <button
                type="button"
                onClick={() => setIsMacroModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome do Projeto Agrupador *
                </label>
                <input
                  type="text"
                  required
                  value={macroNome}
                  onChange={(e) => setMacroNome(e.target.value)}
                  placeholder="Ex: Expansão Predial 2027"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Status
                </label>
                <select
                  value={macroStatus}
                  onChange={(e) => setMacroStatus(e.target.value as ProjetoMacro['status'])}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="planejamento">Planejamento</option>
                  <option value="em_andamento">Em Andamento</option>
                  <option value="pausado">Pausado</option>
                  <option value="concluido">Concluído</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Pasta de Documentos
                </label>
                <input
                  type="text"
                  value={macroPasta}
                  onChange={(e) => setMacroPasta(e.target.value)}
                  placeholder="G:\...\clientes\..."
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Início
                </label>
                <input
                  type="date"
                  value={macroInicio}
                  onChange={(e) => setMacroInicio(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Previsão Término
                </label>
                <input
                  type="date"
                  value={macroPrevisao}
                  onChange={(e) => setMacroPrevisao(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={macroDesc}
                  onChange={(e) => setMacroDesc(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsMacroModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Projeto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Editar Sub-obra / Fase */}
      {editingObra && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveObraModal}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                  Estrutura &amp; Cadastro da Sub-obra
                </span>
                <h3 className="text-base font-black text-white mt-0.5">
                  Editar Sub-obra / Fase
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingObra(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Cliente Vinculado
                </label>
                <select
                  value={obraForm.clienteId}
                  onChange={(e) => {
                    const nextCliId = e.target.value;
                    const validMacros = projetosMacro.filter((m) => m.clienteId === nextCliId);
                    const keepMacro = validMacros.some((m) => m.id === obraForm.projetoMacroId);
                    setObraForm({
                      ...obraForm,
                      clienteId: nextCliId,
                      projetoMacroId: keepMacro ? obraForm.projetoMacroId : '',
                    });
                  }}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="">Sem cliente vinculado</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sky-400 block mb-1">
                  Projeto Agrupador
                </label>
                <select
                  value={obraForm.projetoMacroId}
                  onChange={(e) => setObraForm({ ...obraForm, projetoMacroId: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="">Sub-obra Avulsa (sem projeto agrupador)</option>
                  {projetosMacro
                    .filter((m) => !obraForm.clienteId || m.clienteId === obraForm.clienteId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Código
                </label>
                <input
                  type="text"
                  value={obraForm.codigoObra}
                  onChange={(e) => setObraForm({ ...obraForm, codigoObra: e.target.value })}
                  placeholder="OBRA-03"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome da Sub-obra / Fase *
                </label>
                <input
                  type="text"
                  required
                  value={obraForm.nome}
                  onChange={(e) => setObraForm({ ...obraForm, nome: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Status
                </label>
                <select
                  value={obraForm.status}
                  onChange={(e) =>
                    setObraForm({ ...obraForm, status: e.target.value as Projeto['status'] })
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="planejamento">Planejamento</option>
                  <option value="em_andamento">Em Andamento</option>
                  <option value="pausado">Pausada</option>
                  <option value="concluido">Concluída</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Tipo de Obra
                </label>
                <input
                  type="text"
                  value={obraForm.tipoObra}
                  onChange={(e) => setObraForm({ ...obraForm, tipoObra: e.target.value })}
                  placeholder="Reforma Sanitária"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Área Total (m²)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={obraForm.areaTotalM2}
                  onChange={(e) => setObraForm({ ...obraForm, areaTotalM2: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Endereço / Local
                </label>
                <input
                  type="text"
                  value={obraForm.enderecoObra}
                  onChange={(e) => setObraForm({ ...obraForm, enderecoObra: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Resp. Técnico
                </label>
                <input
                  type="text"
                  value={obraForm.responsavelTecnico}
                  onChange={(e) =>
                    setObraForm({ ...obraForm, responsavelTecnico: e.target.value })
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Mestre / Empreiteiro
                </label>
                <input
                  type="text"
                  value={obraForm.mestreObra}
                  onChange={(e) => setObraForm({ ...obraForm, mestreObra: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Início
                </label>
                <input
                  type="date"
                  value={obraForm.dataInicio}
                  onChange={(e) => setObraForm({ ...obraForm, dataInicio: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Previsão Término
                </label>
                <input
                  type="date"
                  value={obraForm.dataPrevisao}
                  onChange={(e) => setObraForm({ ...obraForm, dataPrevisao: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Teto Mão de Obra / Serviços (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={obraForm.orcamentoMaoObra}
                  onChange={(e) => setObraForm({ ...obraForm, orcamentoMaoObra: e.target.value })}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Teto Materiais (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={obraForm.orcamentoMateriais}
                  onChange={(e) =>
                    setObraForm({ ...obraForm, orcamentoMateriais: e.target.value })
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Contingência (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={obraForm.contingenciaPercent}
                  onChange={(e) =>
                    setObraForm({ ...obraForm, contingenciaPercent: e.target.value })
                  }
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#060911] border border-slate-800 rounded-xl p-3">
              <span className="text-xs font-semibold text-slate-300">
                Permissão de Edição das Etapas desta Sub-obra
              </span>
              <button
                type="button"
                onClick={() =>
                  setObraForm({
                    ...obraForm,
                    permissaoEdicaoEtapas: !obraForm.permissaoEdicaoEtapas,
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  obraForm.permissaoEdicaoEtapas
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                }`}
              >
                {obraForm.permissaoEdicaoEtapas ? (
                  <Unlock className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                {obraForm.permissaoEdicaoEtapas
                  ? 'Edição de Etapas Liberada'
                  : 'Baseline Travada'}
              </button>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Descrição / Escopo
              </label>
              <textarea
                rows={2}
                value={obraForm.descricao}
                onChange={(e) => setObraForm({ ...obraForm, descricao: e.target.value })}
                className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingObra(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar Sub-obra
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
