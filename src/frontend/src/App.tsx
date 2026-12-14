import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import {
  Material,
  Projeto,
  CompraReal,
  Cliente,
  ProjetoMacro,
  NfAlocacaoFase,
} from './types';
import { ApiError, apiService } from './services/apiService';
import { uiSession } from './services/uiSession';
import {
  invalidatePhaseQueries,
  obraQueryKeys,
  useClientes,
  useFornecedores,
  useMateriais,
  useProjetoDetalhe,
  useProjetos,
  useProjetosMacro,
  useTaxonomia,
} from './hooks/useObraQueries';
import { CondicaoPagamento } from './utils/paymentSchedule';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { Navigation, TabType } from './components/Navigation';
import { CatalogScreen } from './components/CatalogScreen';
import { BudgetScreen } from './components/BudgetScreen';
import { ExecutionScreen } from './components/ExecutionScreen';
import { PhysicalTrackingScreen } from './components/PhysicalTrackingScreen';
import { TaxonomyModal } from './components/TaxonomyModal';
import { MaterialDetailModal } from './components/MaterialDetailModal';
import { AddItemToProjectModal } from './components/AddItemToProjectModal';
import { RegisterPurchaseModal } from './components/RegisterPurchaseModal';
import { PrintBudgetModal } from './components/PrintBudgetModal';
import { ExecutiveDashboardScreen } from './components/ExecutiveDashboardScreen';
import { BlueprintsScreen } from './components/BlueprintsScreen';
import { InvoiceIngestionModal } from './components/InvoiceIngestionModal';
import { ProjectsScreen } from './components/ProjectsScreen';
import { SuppliersScreen } from './components/SuppliersScreen';
import { NewProjectModal } from './components/NewProjectModal';
import { MobileCanteiroScreen } from './components/MobileCanteiroScreen';
import { CockpitScreen } from './components/CockpitScreen';
import { ObraControlesScreen } from './components/ObraControlesScreen';
import { ClientsScreen } from './components/ClientsScreen';
import { NfRepositoryScreen } from './components/NfRepositoryScreen';
import { NfSplitModal, NfSplitTarget } from './components/NfSplitModal';
import { DevolucaoCreditoModal, DevolucaoSubmitResult } from './components/DevolucaoCreditoModal';
import { ServicesManagementScreen } from './components/ServicesManagementScreen';

export default function App() {
  const queryClient = useQueryClient();

  const [activeClienteId, setActiveClienteId] = useState<string | null>(() =>
    uiSession.getActiveClienteId()
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    uiSession.getActiveProjectId()
  );
  const [currentTab, setCurrentTabState] = useState<TabType>(() => {
    const saved = uiSession.getActiveTab() as TabType | null;
    if (saved) return saved;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'canteiro';
    }
    return 'cockpit';
  });

  const setCurrentTab = (tab: TabType) => {
    uiSession.setActiveTab(tab);
    setCurrentTabState(tab);
  };

  const [editModeEnabled, setEditModeEnabled] = useState<boolean>(true);
  const [mutationError, setMutationError] = useState<string | null>(null);

  // Modal controls
  const [selectedMaterialForDetail, setSelectedMaterialForDetail] = useState<Material | null>(null);
  const [materialForAddToProject, setMaterialForAddToProject] = useState<Material | null>(null);
  const [isAddToProjectModalOpen, setIsAddToProjectModalOpen] = useState(false);
  const [isRegisterPurchaseModalOpen, setIsRegisterPurchaseModalOpen] = useState(false);
  const [isInvoiceIngestionModalOpen, setIsInvoiceIngestionModalOpen] = useState(false);
  const [ingestDefaultDestino, setIngestDefaultDestino] = useState<
    'materiais' | 'servicos' | undefined
  >(undefined);
  const [isPrintBudgetModalOpen, setIsPrintBudgetModalOpen] = useState(false);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectPreset, setNewProjectPreset] = useState<{
    clienteId?: string;
    projetoMacroId?: string;
  }>({});
  const [splitModalTarget, setSplitModalTarget] = useState<NfSplitTarget | null>(null);
  const [devolucaoModalTarget, setDevolucaoModalTarget] = useState<{
    compra: CompraReal;
    itemId?: string | null;
  } | null>(null);

  // React Query: Fonte Única PostgreSQL
  const clientesQuery = useClientes();
  const macrosQuery = useProjetosMacro();
  const projetosQuery = useProjetos();
  const taxonomiaQuery = useTaxonomia();
  const materiaisQuery = useMateriais();
  const fornecedoresQuery = useFornecedores();

  const clientes = clientesQuery.data || [];
  const projetosMacro = macrosQuery.data || [];
  const projects = projetosQuery.data || [];
  const taxonomia = taxonomiaQuery.data?.classes || [];
  const materials = materiaisQuery.data || [];
  const lojas = fornecedoresQuery.data || [];

  const resolvedClienteId = useMemo(() => {
    if (activeClienteId && clientes.some((c) => c.id === activeClienteId)) {
      return activeClienteId;
    }
    return clientes[0]?.id || null;
  }, [activeClienteId, clientes]);

  const activeCliente = useMemo(
    () => clientes.find((c) => c.id === resolvedClienteId) || clientes[0] || null,
    [clientes, resolvedClienteId]
  );

  const obrasDoCliente = useMemo(
    () =>
      activeCliente?.id
        ? projects.filter((p) => p.clienteId === activeCliente.id)
        : projects,
    [projects, activeCliente?.id]
  );

  const baseActiveProject = useMemo(() => {
    if (activeProjectId) {
      const found = projects.find((p) => p.id === activeProjectId);
      if (found && (!activeCliente?.id || found.clienteId === activeCliente.id)) {
        return found;
      }
    }
    return obrasDoCliente[0] || null;
  }, [activeProjectId, projects, activeCliente?.id, obrasDoCliente]);

  const projectDetalheQuery = useProjetoDetalhe(
    baseActiveProject?.id || null,
    baseActiveProject
  );
  const activeDetail = projectDetalheQuery.data || null;
  const activeProject = activeDetail?.projeto || baseActiveProject;

  // Sincroniza sessionStorage com a seleção resolvida
  useEffect(() => {
    if (resolvedClienteId && resolvedClienteId !== activeClienteId) {
      setActiveClienteId(resolvedClienteId);
      uiSession.setActiveClienteId(resolvedClienteId);
    }
  }, [resolvedClienteId, activeClienteId]);

  useEffect(() => {
    if (baseActiveProject?.id && baseActiveProject.id !== activeProjectId) {
      setActiveProjectId(baseActiveProject.id);
      uiSession.setActiveProjectId(baseActiveProject.id);
    }
  }, [baseActiveProject?.id, activeProjectId]);

  const activeProjetoMacro = useMemo(
    () => projetosMacro.find((m) => m.id === activeProject?.projetoMacroId) || null,
    [projetosMacro, activeProject?.projetoMacroId]
  );

  const queryErrorObj =
    clientesQuery.error ||
    projetosQuery.error ||
    taxonomiaQuery.error ||
    materiaisQuery.error ||
    fornecedoresQuery.error ||
    macrosQuery.error ||
    projectDetalheQuery.error;

  const globalErrorText =
    mutationError ||
    (queryErrorObj instanceof ApiError
      ? `HTTP ${queryErrorObj.status}: ${queryErrorObj.detail}`
      : queryErrorObj
      ? (queryErrorObj as Error).message
      : null);

  const handleRetryAll = () => {
    setMutationError(null);
    void queryClient.invalidateQueries();
  };

  const runMutationSafe = async (fn: () => Promise<void>) => {
    setMutationError(null);
    try {
      await fn();
    } catch (err: any) {
      const msg =
        err instanceof ApiError
          ? `HTTP ${err.status}: ${err.detail}`
          : err?.detail || err?.message || 'Erro ao persistir alteração no servidor PostgreSQL.';
      setMutationError(msg);
    }
  };

  const handleSelectCliente = (clienteId: string) => {
    uiSession.setActiveClienteId(clienteId);
    setActiveClienteId(clienteId);
    if (activeProject?.clienteId !== clienteId) {
      const firstObra = projects.find((p) => p.clienteId === clienteId) || null;
      const nextId = firstObra?.id || null;
      setActiveProjectId(nextId);
      uiSession.setActiveProjectId(nextId);
    }
  };

  const handleSelectProject = (projectId: string) => {
    uiSession.setActiveProjectId(projectId);
    setActiveProjectId(projectId);
    const proj = projects.find((p) => p.id === projectId) || null;
    if (proj?.clienteId && proj.clienteId !== resolvedClienteId) {
      uiSession.setActiveClienteId(proj.clienteId);
      setActiveClienteId(proj.clienteId);
    }
  };

  const openNewProjectWithPreset = (clienteId?: string, projetoMacroId?: string) => {
    setNewProjectPreset({
      clienteId: clienteId || activeCliente?.id,
      projetoMacroId,
    });
    setIsNewProjectModalOpen(true);
  };

  const handleProjectUpdated = (updated: Projeto) => {
    void runMutationSafe(async () => {
      await apiService.updateProjeto(updated.id, updated);
      if (updated.etapas) {
        await apiService.syncEtapasProjeto(updated.id, updated.etapas);
      }
      if (updated.clienteId && updated.clienteId !== resolvedClienteId) {
        uiSession.setActiveClienteId(updated.clienteId);
        setActiveClienteId(updated.clienteId);
      }
      invalidatePhaseQueries(queryClient, [updated.id], updated.clienteId);
    });
  };

  const handleSaveCliente = async (cliente: Cliente) => {
    await runMutationSafe(async () => {
      const isExisting = clientes.some((c) => c.id === cliente.id);
      if (isExisting) {
        await apiService.updateCliente(cliente.id, cliente);
      } else {
        await apiService.createCliente(cliente);
      }
      await queryClient.invalidateQueries({ queryKey: obraQueryKeys.clientes() });
    });
  };

  const handleDeleteCliente = async (clienteId: string) => {
    if (projects.some((p) => p.clienteId === clienteId)) {
      setMutationError('Não é possível excluir um cliente que possui fases/obras vinculadas.');
      return;
    }
    await runMutationSafe(async () => {
      await apiService.deleteCliente(clienteId);
      await queryClient.invalidateQueries({ queryKey: obraQueryKeys.clientes() });
      if (resolvedClienteId === clienteId) {
        const nextCli = clientes.find((c) => c.id !== clienteId);
        if (nextCli) handleSelectCliente(nextCli.id);
      }
    });
  };

  const handleCreateProjetoMacro = async (macro: Omit<ProjetoMacro, 'id' | 'criadoEm'>) => {
    await runMutationSafe(async () => {
      await apiService.createProjetoMacro({
        ...macro,
        id: `macro-${Date.now()}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['projetos-macro'] });
    });
  };

  const handleSaveProjetoMacro = async (macro: ProjetoMacro, isNew: boolean) => {
    await runMutationSafe(async () => {
      if (isNew) {
        await apiService.createProjetoMacro(macro);
      } else {
        await apiService.updateProjetoMacro(macro.id, macro);
      }
      await queryClient.invalidateQueries({ queryKey: ['projetos-macro'] });
    });
  };

  const handleDeleteProjetoMacro = async (macroId: string) => {
    await runMutationSafe(async () => {
      await apiService.deleteProjetoMacro(macroId);
      await queryClient.invalidateQueries({ queryKey: ['projetos-macro'] });
      await queryClient.invalidateQueries({ queryKey: ['projetos'] });
    });
  };

  const handleSelectObraAndNavigate = (obraId: string, tab: TabType) => {
    handleSelectProject(obraId);
    setCurrentTab(tab);
  };

  const handleOpenSplitFromCompra = (compra: CompraReal) => {
    setSplitModalTarget({
      compraId: compra.id,
      numeroNotaFiscal: compra.numeroNotaFiscal,
      fornecedorNome: compra.fornecedorLoja,
      dataCompra: compra.data,
      valorTotalNf: compra.valorTotalNf ?? compra.valorTotal,
      alocacoesAtuais: compra.alocacoes,
      itens: (compra.itensFaturados || []).map((it, idx) => ({
        id: it.id || `item-${idx}`,
        descricao: it.descricao,
        subtotal: it.valorTotal,
        projetoId: it.projetoIdDestino || compra.projetoId,
      })),
    });
  };

  const handleSplitApplied = (
    _compraId: string,
    _criterio: NfAlocacaoFase['criterioSplit'],
    alocacoes: NfAlocacaoFase[]
  ) => {
    const affectedIds = [
      ...alocacoes.map((a) => a.projetoId),
      ...(activeProject?.id ? [activeProject.id] : []),
    ];
    invalidatePhaseQueries(queryClient, affectedIds, activeCliente?.id);
  };

  const handleChangeNfItemFase = async (
    compra: CompraReal,
    itemCompraId: string,
    newProjetoId: string
  ) => {
    await runMutationSafe(async () => {
      await apiService.splitCompraFases(compra.id, {
        criterioSplit: 'por_item',
        alocacoes: [],
        itensAlocacoes: [{ item_compra_id: itemCompraId, projeto_id: newProjetoId }],
      });
      invalidatePhaseQueries(
        queryClient,
        [compra.projetoId, newProjetoId, activeProject?.id],
        activeCliente?.id
      );
    });
  };

  const handleGlobalCompraPaymentUpdated = (
    compraId: string,
    updates: {
      formaPagamento: CompraReal['formaPagamento'];
      condicaoPagamento: CondicaoPagamento;
      quantidadeParcelas: number;
    }
  ) => {
    void runMutationSafe(async () => {
      await apiService.updateCompraPagamento(compraId, updates);
      invalidatePhaseQueries(
        queryClient,
        obrasDoCliente.map((o) => o.id),
        activeCliente?.id
      );
    });
  };

  const handleDevolucaoSuccess = (result: DevolucaoSubmitResult) => {
    const affected = [
      ...(activeProject?.id ? [activeProject.id] : []),
      ...obrasDoCliente.map((o) => o.id),
      ...(result.compraOrigemId ? [] : []),
    ];
    invalidatePhaseQueries(queryClient, affected, activeCliente?.id);
  };

  const handleDeleteMaterial = (_id: string) => {
    void queryClient.invalidateQueries({ queryKey: obraQueryKeys.materiais() });
  };

  const isInitialLoading =
    (clientesQuery.isLoading || projetosQuery.isLoading) &&
    clientes.length === 0 &&
    projects.length === 0;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#060911] text-slate-100 flex flex-row font-sans selection:bg-amber-400 selection:text-slate-950">
      {/* 1. Menu Lateral Esquerdo Compacto Sistêmico (Desktop) */}
      <div className="hidden md:flex h-full">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          activeProject={activeProject}
          activeCliente={activeCliente}
          activeProjetoMacro={activeProjetoMacro}
          clientes={clientes}
          projetosMacro={projetosMacro}
          obrasDoCliente={obrasDoCliente}
          onSelectCliente={handleSelectCliente}
          onSelectProject={handleSelectProject}
          onOpenNewProject={openNewProjectWithPreset}
          isConnected={!queryErrorObj}
        />
      </div>

      {/* 2. Coluna Principal do Workbench */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        <Header
          currentTab={currentTab}
          activeProject={activeProject}
          activeCliente={activeCliente}
          activeProjetoMacro={activeProjetoMacro}
          clientes={clientes}
          projetosMacro={projetosMacro}
          projects={obrasDoCliente}
          onSelectCliente={handleSelectCliente}
          onSelectProject={handleSelectProject}
          onOpenNewProject={() => openNewProjectWithPreset()}
          onNavigateTab={setCurrentTab}
          onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
          editModeEnabled={editModeEnabled}
          onToggleEditMode={setEditModeEnabled}
        />

        <main className="flex-1 flex flex-col overflow-hidden relative">
          {globalErrorText && (
            <div className="mx-4 mt-3 px-4 py-2.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2 z-30">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span className="truncate font-medium">{globalErrorText}</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleRetryAll}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px]"
                >
                  <RefreshCw className="w-3 h-3" />
                  Tentar novamente
                </button>
                {mutationError && (
                  <button
                    type="button"
                    onClick={() => setMutationError(null)}
                    className="p-1 text-rose-300 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {isInitialLoading ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="text-center space-y-2">
                <RefreshCw className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
                <p className="text-xs font-mono text-slate-400">
                  Carregando obras, WBS e notas fiscais do PostgreSQL...
                </p>
              </div>
            </div>
          ) : (
            <>
              {!activeProject &&
                [
                  'dashboard',
                  'obra_controles',
                  'plantas',
                  'etapas',
                  'canteiro',
                  'orcamento',
                  'servicos',
                  'execucao',
                ].includes(currentTab) && (
                  <div className="flex-1 flex items-center justify-center p-6">
                    <div className="max-w-md w-full bg-[#0b0f19] border border-slate-800 rounded-2xl p-6 text-center space-y-3">
                      <p className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                        {activeCliente?.nome || 'Cliente Selecionado'}
                      </p>
                      <h2 className="text-lg font-black text-white">Nenhuma fase/obra selecionada</h2>
                      <p className="text-xs text-slate-400">
                        Este cliente ainda não possui uma obra cadastrada ou selecionada. Cadastre a primeira fase ou acesse o Repositório de NFs do cliente.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        <button
                          onClick={() => openNewProjectWithPreset()}
                          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs"
                        >
                          + Nova Fase / Obra
                        </button>
                        <button
                          onClick={() => setCurrentTab('repositorio_nfs')}
                          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700"
                        >
                          Repositório de NFs do Cliente
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {currentTab === 'cockpit' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <CockpitScreen
                    clientes={clientes}
                    projetosMacro={projetosMacro}
                    obras={projects}
                    activeObraId={activeProject?.id || null}
                    onSelectObraAndNavigate={handleSelectObraAndNavigate}
                    onOpenNewObra={openNewProjectWithPreset}
                    onCreateProjetoMacro={handleCreateProjetoMacro}
                    onUpdateProjetoMacro={(m) => handleSaveProjetoMacro(m, false)}
                    onNavigateTab={setCurrentTab}
                    onOpenClienteRepoNfs={(cliId) => {
                      handleSelectCliente(cliId);
                      setCurrentTab('repositorio_nfs');
                    }}
                  />
                </div>
              )}

              {currentTab === 'repositorio_nfs' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <NfRepositoryScreen
                    clientes={clientes}
                    obras={projects}
                    activeClienteId={activeCliente?.id || null}
                    onSelectCliente={handleSelectCliente}
                    onOpenIngestNF={() => {
                      setIngestDefaultDestino(undefined);
                      setIsInvoiceIngestionModalOpen(true);
                    }}
                    onSelectObraAndNavigate={handleSelectObraAndNavigate}
                    onCompraPaymentUpdated={handleGlobalCompraPaymentUpdated}
                    onSplitApplied={handleSplitApplied}
                    onOpenDevolucaoModal={(compra, itemId) =>
                      setDevolucaoModalTarget({ compra, itemId: itemId || null })
                    }
                    onChangeItemFase={handleChangeNfItemFase}
                    onCreditoApplied={() => {
                      invalidatePhaseQueries(
                        queryClient,
                        projects.map((p) => p.id),
                        activeCliente?.id
                      );
                    }}
                    onServicosChanged={() => {
                      invalidatePhaseQueries(
                        queryClient,
                        obrasDoCliente.map((o) => o.id),
                        activeCliente?.id
                      );
                    }}
                  />
                </div>
              )}

              {currentTab === 'obra_controles' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ObraControlesScreen
                    obra={activeProject}
                    clientes={clientes}
                    projetosMacro={projetosMacro}
                    editModeEnabled={editModeEnabled}
                    onSaveObra={handleProjectUpdated}
                    onNavigateTab={setCurrentTab}
                  />
                </div>
              )}

              {currentTab === 'clientes' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ClientsScreen
                    clientes={clientes}
                    projetosMacro={projetosMacro}
                    obras={projects}
                    activeClienteId={activeCliente?.id || null}
                    editModeEnabled={editModeEnabled}
                    onSelectCliente={handleSelectCliente}
                    onSaveCliente={handleSaveCliente}
                    onDeleteCliente={handleDeleteCliente}
                    onSaveProjetoMacro={handleSaveProjetoMacro}
                    onDeleteProjetoMacro={handleDeleteProjetoMacro}
                    onSaveObra={handleProjectUpdated}
                    onOpenNewObra={openNewProjectWithPreset}
                    onSelectObraAndNavigate={handleSelectObraAndNavigate}
                  />
                </div>
              )}

              {currentTab === 'canteiro' && activeProject && (
                <div className="flex-1 overflow-y-auto p-3 sm:p-6 w-full">
                  <MobileCanteiroScreen
                    project={activeProject}
                    editModeEnabled={editModeEnabled}
                    onProjectUpdated={handleProjectUpdated}
                    onNavigateTab={(tab) => setCurrentTab(tab)}
                  />
                </div>
              )}

              {currentTab === 'dashboard' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ExecutiveDashboardScreen
                    project={activeProject}
                    activeCliente={activeCliente}
                    obras={obrasDoCliente}
                    conciliacaoData={activeDetail?.conciliacao || null}
                    editModeEnabled={editModeEnabled}
                    onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
                    onNavigateTab={(tab) => setCurrentTab(tab)}
                    onProjectUpdated={handleProjectUpdated}
                    onOpenSplitModal={handleOpenSplitFromCompra}
                    onOpenDevolucaoModal={(compra, itemId) =>
                      setDevolucaoModalTarget({ compra, itemId: itemId || null })
                    }
                    onChangeItemFase={handleChangeNfItemFase}
                    onConciliacaoChanged={() => {
                      invalidatePhaseQueries(queryClient, [activeProject.id], activeCliente?.id);
                    }}
                  />
                </div>
              )}

              {currentTab === 'plantas' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <BlueprintsScreen
                    projetoId={activeProject.id}
                    projetoNome={activeProject.nome}
                  />
                </div>
              )}

              {currentTab === 'orcamento' && activeProject && (
                <BudgetScreen
                  project={activeProject}
                  projects={projects}
                  onSelectProject={handleSelectProject}
                  materials={materials}
                  taxonomia={taxonomia}
                  conciliacaoData={activeDetail?.conciliacao || null}
                  onProjectUpdated={handleProjectUpdated}
                  onOpenCatalog={() => setCurrentTab('catalogo')}
                  onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
                  onOpenAddMaterialToRoom={() => setCurrentTab('catalogo')}
                  editModeEnabled={editModeEnabled}
                  onConciliacaoChanged={() => {
                    invalidatePhaseQueries(queryClient, [activeProject.id], activeCliente?.id);
                  }}
                />
              )}

              {currentTab === 'servicos' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ServicesManagementScreen
                    project={activeProject}
                    activeCliente={activeCliente}
                    obrasDoCliente={obrasDoCliente}
                    lojas={lojas}
                    editModeEnabled={editModeEnabled}
                    onProjectUpdated={handleProjectUpdated}
                    onNavigateTab={setCurrentTab}
                    onSelectObraAndNavigate={handleSelectObraAndNavigate}
                    onOpenIngestNfse={() => {
                      setIngestDefaultDestino('servicos');
                      setIsInvoiceIngestionModalOpen(true);
                    }}
                    onServicosChanged={() => {
                      invalidatePhaseQueries(
                        queryClient,
                        obrasDoCliente.map((o) => o.id),
                        activeCliente?.id
                      );
                    }}
                  />
                </div>
              )}

              {currentTab === 'catalogo' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <CatalogScreen
                    materials={materials}
                    taxonomia={taxonomia}
                    onSelectMaterial={(mat) => setSelectedMaterialForDetail(mat)}
                    onOpenAddToProject={(mat) => {
                      setMaterialForAddToProject(mat);
                      setIsAddToProjectModalOpen(true);
                    }}
                  />
                </div>
              )}

              {currentTab === 'execucao' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ExecutionScreen
                    project={activeProject}
                    obras={obrasDoCliente}
                    conciliacaoData={activeDetail?.conciliacao || null}
                    onOpenRegisterPurchase={() => setIsRegisterPurchaseModalOpen(true)}
                    onOpenIngestNF={() => setIsInvoiceIngestionModalOpen(true)}
                    onProjectUpdated={handleProjectUpdated}
                    onOpenSplitModal={handleOpenSplitFromCompra}
                    onOpenDevolucaoModal={(compra, itemId) =>
                      setDevolucaoModalTarget({ compra, itemId: itemId || null })
                    }
                    onChangeItemFase={handleChangeNfItemFase}
                    onNavigateOrcamento={() => setCurrentTab('orcamento')}
                    onConciliacaoChanged={() => {
                      invalidatePhaseQueries(queryClient, [activeProject.id], activeCliente?.id);
                    }}
                  />
                </div>
              )}

              {currentTab === 'etapas' && activeProject && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <PhysicalTrackingScreen
                    project={activeProject}
                    onProjectUpdated={handleProjectUpdated}
                    editModeEnabled={editModeEnabled}
                    onNavigateTab={setCurrentTab}
                  />
                </div>
              )}

              {currentTab === 'projetos' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <ProjectsScreen
                    projects={projects}
                    activeProject={activeProject}
                    onSelectProject={handleSelectProject}
                    onOpenNewProject={() => setIsNewProjectModalOpen(true)}
                    onNavigateTab={(tab) => setCurrentTab(tab)}
                  />
                </div>
              )}

              {currentTab === 'fornecedores' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <SuppliersScreen
                    lojas={lojas}
                    project={activeProject}
                    onNavigateTab={(tab) => setCurrentTab(tab)}
                  />
                </div>
              )}

              {currentTab === 'taxonomia' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
                  <TaxonomyModal
                    onTaxonomiaUpdated={() => {
                      void queryClient.invalidateQueries({ queryKey: obraQueryKeys.taxonomia() });
                    }}
                  />
                </div>
              )}
            </>
          )}
        </main>

        {/* Navegação Mobile Inferior Fixa */}
        <div className="md:hidden">
          <Navigation
            currentTab={currentTab}
            onSelectTab={setCurrentTab}
            activeCliente={activeCliente}
            activeProject={activeProject}
            clientes={clientes}
            obrasDoCliente={obrasDoCliente}
            onSelectCliente={handleSelectCliente}
            onSelectProject={handleSelectProject}
          />
        </div>
      </div>

      {/* Material Detail & Price History Modal */}
      <MaterialDetailModal
        material={selectedMaterialForDetail}
        onClose={() => setSelectedMaterialForDetail(null)}
        onDeleteMaterial={handleDeleteMaterial}
        onOpenAddToProject={(mat) => {
          setSelectedMaterialForDetail(null);
          setMaterialForAddToProject(mat);
          setIsAddToProjectModalOpen(true);
        }}
        onPriceUpdated={(updated) => setSelectedMaterialForDetail(updated)}
        lojas={lojas}
      />

      {/* Add Item to Room / Project Budget Modal */}
      <AddItemToProjectModal
        isOpen={isAddToProjectModalOpen}
        onClose={() => {
          setIsAddToProjectModalOpen(false);
          setMaterialForAddToProject(null);
        }}
        material={materialForAddToProject}
        activeProject={activeProject}
        onProjectUpdated={(updated) => {
          invalidatePhaseQueries(queryClient, [updated.id], updated.clienteId);
        }}
      />

      {/* Register Purchase Modal */}
      <RegisterPurchaseModal
        isOpen={isRegisterPurchaseModalOpen}
        onClose={() => setIsRegisterPurchaseModalOpen(false)}
        activeProject={activeProject}
        onProjectUpdated={(updated) => {
          invalidatePhaseQueries(queryClient, [updated.id], updated.clienteId);
        }}
      />

      {/* Print / Export Executive Budget Modal */}
      <PrintBudgetModal
        isOpen={isPrintBudgetModalOpen}
        onClose={() => setIsPrintBudgetModalOpen(false)}
        project={activeProject}
      />

      {/* Ingestão Agêntica de NF / Cupom Fiscal com IA */}
      <InvoiceIngestionModal
        isOpen={isInvoiceIngestionModalOpen}
        onClose={() => {
          setIsInvoiceIngestionModalOpen(false);
          setIngestDefaultDestino(undefined);
        }}
        activeProject={activeProject}
        activeCliente={activeCliente}
        clientProjects={obrasDoCliente}
        defaultDestino={ingestDefaultDestino}
        onProjectUpdated={(updated) => {
          invalidatePhaseQueries(queryClient, [updated.id], activeCliente?.id);
        }}
        onMultiProjectUpdated={() => {
          invalidatePhaseQueries(
            queryClient,
            obrasDoCliente.map((o) => o.id),
            activeCliente?.id
          );
        }}
        onServicosCreated={() => {
          invalidatePhaseQueries(
            queryClient,
            obrasDoCliente.map((o) => o.id),
            activeCliente?.id
          );
        }}
      />

      {/* Modal de Split de Nota Fiscal entre Fases do Cliente */}
      <NfSplitModal
        isOpen={Boolean(splitModalTarget)}
        onClose={() => setSplitModalTarget(null)}
        target={splitModalTarget}
        obrasCliente={obrasDoCliente}
        onSplitSaved={handleSplitApplied}
      />

      {/* Modal de Devolução & Crédito para Substituição */}
      <DevolucaoCreditoModal
        isOpen={Boolean(devolucaoModalTarget)}
        onClose={() => setDevolucaoModalTarget(null)}
        compra={devolucaoModalTarget?.compra || null}
        preselectedItemId={devolucaoModalTarget?.itemId || null}
        projectItems={
          activeProject?.cenarios?.find((c) => c.id === activeProject.cenarioAtivoId)?.itens ||
          activeProject?.cenarios?.[0]?.itens ||
          []
        }
        onSuccess={handleDevolucaoSuccess}
      />

      {/* New Project Creation Modal */}
      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        onClose={() => setIsNewProjectModalOpen(false)}
        clientes={clientes}
        projetosMacro={projetosMacro}
        initialClienteId={newProjectPreset.clienteId}
        initialProjetoMacroId={newProjectPreset.projetoMacroId}
        onProjectCreated={(created) => {
          setActiveProjectId(created.id);
          uiSession.setActiveProjectId(created.id);
          if (created.clienteId) {
            setActiveClienteId(created.clienteId);
            uiSession.setActiveClienteId(created.clienteId);
          }
          invalidatePhaseQueries(queryClient, [created.id], created.clienteId);
        }}
      />
    </div>
  );
}
