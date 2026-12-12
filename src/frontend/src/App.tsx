import React, { useState, useEffect, useMemo } from 'react';
import { Material, Loja, Projeto, TaxonomiaClasse, ItemFilaOffline, CompraReal, Cliente, ProjetoMacro, NfAlocacaoFase, ItemProjeto } from './types';
import { storageService } from './services/storageService';
import { apiService, mapStatusFromApi } from './services/apiService';
import { CondicaoPagamento } from './utils/paymentSchedule';
import { mapApiEtapaToFrontend } from './utils/etapasUtils';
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
import { OfflineQueueModal } from './components/OfflineQueueModal';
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
  // Global State
  const [materials, setMaterials] = useState<Material[]>([]);
  const [taxonomia, setTaxonomia] = useState<TaxonomiaClasse[]>([]);
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [projetosMacro, setProjetosMacro] = useState<ProjetoMacro[]>([]);
  const [projects, setProjects] = useState<Projeto[]>([]);
  const [activeProject, setActiveProject] = useState<Projeto | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<ItemFilaOffline[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(true);

  // Active navigation tab (Canteiro no Mobile, Cockpit Cliente/Obras no Desktop)
  const [currentTab, setCurrentTab] = useState<TabType>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'canteiro';
    }
    return 'cockpit';
  });

  // Modo de Edição habilitado / bloqueado
  const [editModeEnabled, setEditModeEnabled] = useState<boolean>(true);

  // Modal controls
  const [selectedMaterialForDetail, setSelectedMaterialForDetail] = useState<Material | null>(null);
  const [materialForAddToProject, setMaterialForAddToProject] = useState<Material | null>(null);
  const [isAddToProjectModalOpen, setIsAddToProjectModalOpen] = useState(false);
  const [isRegisterPurchaseModalOpen, setIsRegisterPurchaseModalOpen] = useState(false);
  const [isInvoiceIngestionModalOpen, setIsInvoiceIngestionModalOpen] = useState(false);
  const [isOfflineQueueModalOpen, setIsOfflineQueueModalOpen] = useState(false);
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
  const [repoRefreshKey, setRepoRefreshKey] = useState<number>(0);
  const [activeClienteId, setActiveClienteId] = useState<string | null>(null);


  // Initialize and load data on mount
  useEffect(() => {
    loadAllData();

    // Online / offline event listeners
    if (typeof window !== 'undefined') {
      setIsOnline(navigator.onLine);
      const handleOnline = () => setIsOnline(true);
      const handleOffline = () => setIsOnline(false);

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }
  }, []);

  const syncComprasFromBackend = async (projId: string) => {
    try {
      const apiCompras = await apiService.getCompras(projId);
      if (!apiCompras || apiCompras.length === 0) return;

      const projs = storageService.getProjects();
      const targetProj = projs.find((p) => p.id === projId);
      if (!targetProj) return;

      let compras = targetProj.compras || [];
      let hasChanges = false;

      for (const ac of apiCompras) {
        const existingIndex = compras.findIndex(
          (c) => c.id === ac.id || (ac.numero_nf && c.numeroNotaFiscal === ac.numero_nf)
        );
        const formaPag: CompraReal['formaPagamento'] =
          ac.forma_pagamento?.toLowerCase().includes('debito') ? 'cartao_debito' :
          ac.forma_pagamento?.toLowerCase().includes('credito') ? 'cartao_credito' :
          ac.forma_pagamento?.toLowerCase().includes('pix') ? 'pix' :
          ac.forma_pagamento?.toLowerCase().includes('boleto') ? 'boleto' :
          ac.forma_pagamento?.toLowerCase().includes('transfer') ? 'transferencia' : 'dinheiro';

        const qtdParc = Number(ac.quantidade_parcelas || 1);
        const condPag: CompraReal['condicaoPagamento'] =
          ac.condicao_pagamento === 'a_vista' || ac.condicao_pagamento === 'parcelado'
            ? ac.condicao_pagamento
            : qtdParc > 1 || formaPag === 'cartao_credito' || formaPag === 'boleto'
            ? 'parcelado'
            : 'a_vista';

        const mappedAlocacoes: NfAlocacaoFase[] = Array.isArray(ac.alocacoes)
          ? ac.alocacoes.map((a: any) => ({
              id: a.id,
              compraId: a.compra_id,
              projetoId: a.projeto_id,
              projetoNome: a.projeto_nome,
              codigoObra: a.codigo_obra,
              criterioSplit: a.criterio_split,
              percentualAlocado: Number(a.percentual_alocado || 100),
              valorAlocado: Number(a.valor_alocado || 0),
              observacoes: a.observacoes,
            }))
          : [];

        const mappedItens = Array.isArray(ac.itens)
          ? ac.itens.map((it: any) => ({
              id: it.id,
              descricao: it.descricao,
              quantidade: Number(it.qtd_comprada || 0),
              unidade: 'un',
              valorUnitario: Number(it.preco_unitario_real || 0),
              valorTotal: Number(it.subtotal || 0),
              qtdDevolvida: Number(it.qtd_devolvida || 0),
              qtdDisponivelDevolucao:
                it.qtd_disponivel_devolucao !== undefined
                  ? Number(it.qtd_disponivel_devolucao)
                  : Math.max(0, Number(it.qtd_comprada || 0) - Number(it.qtd_devolvida || 0)),
              valorDevolvido: Number(it.valor_devolvido || 0),
              statusItemCompra: it.status_item_compra || 'ativo',
              itemProjetoIdSugerido: it.item_projeto_id || undefined,
              projetoIdDestino: it.projeto_id || undefined,
            }))
          : undefined;

        if (existingIndex === -1) {
          const nova: CompraReal = {
            id: ac.id,
            clienteId: ac.cliente_id || targetProj.clienteId,
            projetoId: projId,
            descricao: `NF ${ac.numero_nf || 'S/N'} • ${ac.fornecedor_nome}`,
            categoria: 'Materiais',
            fornecedorLoja: ac.fornecedor_nome,
            data: ac.data_compra,
            quantidade: 1,
            unidade: 'un',
            valorUnitario: Number(ac.valor_total),
            valorTotal: Number(ac.valor_total),
            valorTotalNf: Number(ac.valor_total_nf ?? ac.valor_total),
            valorAlocado: Number(ac.valor_alocado ?? ac.valor_total),
            percentualAlocado: ac.percentual_alocado !== undefined && ac.percentual_alocado !== null ? Number(ac.percentual_alocado) : 100,
            fatorRateio: ac.fator_rateio !== undefined ? Number(ac.fator_rateio) : 1,
            isSplit: Boolean(ac.is_split),
            alocacoes: mappedAlocacoes,
            tipoDocumento: ac.tipo_documento || 'compra',
            statusFiscal: ac.status_fiscal || 'ativa',
            creditoUtilizado: Number(ac.credito_utilizado || 0),
            compraOrigemId: ac.compra_origem_id || undefined,
            valorFrete: Number(ac.valor_frete || 0),
            valorDesconto: Number(ac.valor_desconto_geral || 0),
            itensFaturados: mappedItens,
            valorPlanejado: Number(ac.valor_total),
            numeroNotaFiscal: ac.numero_nf || undefined,
            formaPagamento: formaPag,
            condicaoPagamento: condPag,
            quantidadeParcelas: condPag === 'a_vista' ? 1 : qtdParc,
            status: 'pago',
            observacoes: ac.observacoes || '',
          };
          compras = [nova, ...compras];
          hasChanges = true;
        } else {
          const prev = compras[existingIndex];
          const nextValor = Number(ac.valor_total);
          const nextTotalNf = Number(ac.valor_total_nf ?? ac.valor_total);
          const nextSplit = Boolean(ac.is_split);
          const nextStatusFiscal = ac.status_fiscal || 'ativa';
          const nextCreditoUtilizado = Number(ac.credito_utilizado || 0);
          const nextItensLen = mappedItens?.length || 0;
          const prevItensDevSum = (prev.itensFaturados || []).reduce(
            (s, it) => s + Number(it.qtdDevolvida || 0),
            0
          );
          const nextItensDevSum = (mappedItens || []).reduce(
            (s: number, it: any) => s + Number(it.qtdDevolvida || 0),
            0
          );
          if (
            prev.valorTotal !== nextValor ||
            prev.valorTotalNf !== nextTotalNf ||
            prev.isSplit !== nextSplit ||
            prev.statusFiscal !== nextStatusFiscal ||
            (prev.creditoUtilizado || 0) !== nextCreditoUtilizado ||
            (prev.alocacoes?.length || 0) !== mappedAlocacoes.length ||
            (nextItensLen > 0 && (prev.itensFaturados?.length || 0) !== nextItensLen) ||
            Math.abs(prevItensDevSum - nextItensDevSum) > 0.001
          ) {
            compras = compras.map((c, idx) =>
              idx === existingIndex
                ? {
                    ...c,
                    clienteId: ac.cliente_id || c.clienteId || targetProj.clienteId,
                    valorTotal: nextValor,
                    valorTotalNf: nextTotalNf,
                    valorAlocado: Number(ac.valor_alocado ?? nextValor),
                    percentualAlocado:
                      ac.percentual_alocado !== undefined && ac.percentual_alocado !== null
                        ? Number(ac.percentual_alocado)
                        : c.percentualAlocado,
                    fatorRateio: ac.fator_rateio !== undefined ? Number(ac.fator_rateio) : c.fatorRateio,
                    isSplit: nextSplit,
                    alocacoes: mappedAlocacoes,
                    tipoDocumento: ac.tipo_documento || c.tipoDocumento,
                    statusFiscal: nextStatusFiscal,
                    creditoUtilizado: nextCreditoUtilizado,
                    compraOrigemId: ac.compra_origem_id || c.compraOrigemId,
                    valorFrete: Number(ac.valor_frete ?? c.valorFrete ?? 0),
                    valorDesconto: Number(ac.valor_desconto_geral ?? c.valorDesconto ?? 0),
                    itensFaturados: mappedItens && mappedItens.length > 0 ? mappedItens : c.itensFaturados,
                  }
                : c
            );
            hasChanges = true;
          }
        }
      }

      if (hasChanges) {
        storageService.saveProject({ ...targetProj, compras });
        setProjects(storageService.getProjects());
        setActiveProject(storageService.getActiveProject());
      }
    } catch (err) {
      console.warn('Sincronização em background de compras offline/API:', err);
    }
  };

  const syncBackendPortfolio = async () => {
    try {
      const [apiClientes, apiMacros, apiProjetos, cockpit] = await Promise.all([
        apiService.getClientes(),
        apiService.getProjetosMacro(),
        apiService.getProjetos(),
        apiService.getCockpitDistribuicao(),
      ]);

      if (apiClientes.length > 0) {
        apiClientes.forEach((c) => storageService.saveCliente(c));
        setClientes(storageService.getClientes());
      }

      if (apiMacros.length > 0) {
        apiMacros.forEach((m) => storageService.saveProjetoMacro(m));
        setProjetosMacro(storageService.getProjetosMacro());
      }

      if (apiProjetos && apiProjetos.length > 0) {
        const localProjects = storageService.getProjects();
        const activeId = storageService.getActiveProject()?.id;

        for (const ap of apiProjetos) {
          const existing = localProjects.find((p) => p.id === ap.id);
          const apiEtapas = Array.isArray(ap.etapas)
            ? ap.etapas.map((rawEt: any, idx: number) => mapApiEtapaToFrontend(rawEt, ap.id, idx))
            : [];
          if (existing) {
            const hydratedEtapas =
              (!existing.etapas || existing.etapas.length === 0) && apiEtapas.length > 0
                ? apiEtapas
                : existing.etapas;
            const resolvedPermissao =
              existing.permissaoEdicaoEtapas !== undefined
                ? existing.permissaoEdicaoEtapas
                : ap.permissao_edicao_etapas !== undefined
                ? Boolean(ap.permissao_edicao_etapas)
                : true;
            storageService.saveProject({
              ...existing,
              clienteId: 'cliente_id' in ap ? (ap.cliente_id || undefined) : existing.clienteId,
              projetoMacroId:
                'projeto_macro_id' in ap ? (ap.projeto_macro_id || undefined) : existing.projetoMacroId,
              codigoObra: ap.codigo_obra ?? existing.codigoObra,
              nome: ap.nome || existing.nome,
              status: mapStatusFromApi(ap.status),
              tipoObra: ap.tipo_obra ?? existing.tipoObra,
              enderecoObra: ap.endereco_obra ?? existing.enderecoObra,
              responsavelTecnico: ap.responsavel_tecnico ?? existing.responsavelTecnico,
              mestreObra: ap.mestre_obra ?? existing.mestreObra,
              regimeContratacao: ap.regime_contratacao ?? existing.regimeContratacao,
              areaTotalM2: ap.area_total_m2 !== undefined ? Number(ap.area_total_m2) : existing.areaTotalM2,
              contingenciaPercent:
                ap.contingencia_percent !== undefined
                  ? Number(ap.contingencia_percent)
                  : existing.contingenciaPercent,
              dataInicio: ap.data_inicio ?? existing.dataInicio,
              dataPrevisao: ap.data_previsao_fim ?? existing.dataPrevisao,
              orcamentoTeto: ap.orcamento_teto !== undefined ? Number(ap.orcamento_teto) : existing.orcamentoTeto,
              orcamentoMaoObra:
                ap.orcamento_mao_obra !== undefined ? Number(ap.orcamento_mao_obra) : existing.orcamentoMaoObra,
              orcamentoMateriais:
                ap.orcamento_materiais !== undefined ? Number(ap.orcamento_materiais) : existing.orcamentoMateriais,
              reservaTecnica:
                ap.reserva_tecnica !== undefined ? Number(ap.reserva_tecnica) : existing.reservaTecnica,
              descricao: ap.descricao ?? existing.descricao,
              observacoesTecnicas: ap.observacoes_tecnicas ?? existing.observacoesTecnicas,
              permissaoEdicaoEtapas: resolvedPermissao,
              etapas: hydratedEtapas,
            });
          } else {
            const cenarioStdId = `cenario-${ap.id}-std`;
            storageService.saveProject({
              id: ap.id,
              clienteId: ap.cliente_id ?? undefined,
              projetoMacroId: ap.projeto_macro_id ?? undefined,
              codigoObra: ap.codigo_obra ?? undefined,
              nome: ap.nome,
              descricao: ap.descricao || '',
              tipoObra: ap.tipo_obra ?? undefined,
              enderecoObra: ap.endereco_obra ?? undefined,
              responsavelTecnico: ap.responsavel_tecnico ?? undefined,
              mestreObra: ap.mestre_obra ?? undefined,
              regimeContratacao: ap.regime_contratacao ?? undefined,
              observacoesTecnicas: ap.observacoes_tecnicas ?? undefined,
              permissaoEdicaoEtapas:
                ap.permissao_edicao_etapas !== undefined
                  ? Boolean(ap.permissao_edicao_etapas)
                  : true,
              orcamentoMaoObra: Number(ap.orcamento_mao_obra || 0),
              orcamentoMateriais: Number(ap.orcamento_materiais || 0),
              orcamentoTeto: Number(ap.orcamento_teto || 0),
              reservaTecnica: Number(ap.reserva_tecnica || 0),
              areaTotalM2: Number(ap.area_total_m2 || 0),
              dataInicio: ap.data_inicio || new Date().toISOString().split('T')[0],
              dataPrevisao: ap.data_previsao_fim || new Date().toISOString().split('T')[0],
              status: mapStatusFromApi(ap.status),
              contingenciaPercent: Number(ap.contingencia_percent ?? 10),
              cenarioAtivoId: cenarioStdId,
              cenarios: [{ id: cenarioStdId, projetoId: ap.id, nome: 'Cenário Executivo Padrão', itens: [] }],
              ambientes: [],
              etapas: apiEtapas,
              compras: [],
              criadoEm: new Date().toISOString(),
              atualizadoEm: new Date().toISOString(),
            });
          }
        }

        const refreshed = storageService.getProjects();
        setProjects(refreshed);
        const refreshedClientes = storageService.getClientes();
        const savedCliId = storageService.getActiveClienteId();
        const validCli =
          refreshedClientes.find((c) => c.id === savedCliId) || refreshedClientes[0] || null;
        if (validCli) {
          setActiveClienteId(validCli.id);
          storageService.setActiveClienteId(validCli.id);
        }
        const activeMatched = activeId ? refreshed.find((p) => p.id === activeId) : null;
        const nextActive =
          activeMatched && (!validCli || activeMatched.clienteId === validCli.id)
            ? activeMatched
            : refreshed.find((p) => !validCli || p.clienteId === validCli.id) || null;
        setActiveProject(nextActive);
        if (nextActive) {
          storageService.setActiveProjectId(nextActive.id);
        }
      }

      if (cockpit) {
        // Distribuição consultada com sucesso para garantir sincronia do cockpit
        void cockpit;
      }
    } catch (err) {
      console.warn('Sincronização em background do portfólio com PostgreSQL:', err);
    }
  };

  const loadAllData = () => {
    const mats = storageService.getMaterials();
    const tax = storageService.getTaxonomia();
    const lj = storageService.getLojas();
    const clis = storageService.getClientes();
    const macros = storageService.getProjetosMacro();
    const projs = storageService.getProjects();
    const active = storageService.getActiveProject();
    const queue = storageService.getOfflineQueue();

    const resolvedClienteId =
      storageService.getActiveClienteId() || active?.clienteId || clis[0]?.id || null;
    const alignedActive =
      active && (!resolvedClienteId || active.clienteId === resolvedClienteId)
        ? active
        : projs.find((p) => p.clienteId === resolvedClienteId) || null;

    if (resolvedClienteId) {
      storageService.setActiveClienteId(resolvedClienteId);
    }
    if (alignedActive) {
      storageService.setActiveProjectId(alignedActive.id);
    }

    setMaterials(mats);
    setTaxonomia(tax);
    setLojas(lj);
    setClientes(clis);
    setProjetosMacro(macros);
    setProjects(projs);
    setActiveClienteId(resolvedClienteId);
    setActiveProject(alignedActive);
    setOfflineQueue(queue);

    syncBackendPortfolio();

    if (alignedActive?.id) {
      syncComprasFromBackend(alignedActive.id);
    }
  };

  const activeCliente = useMemo(
    () => clientes.find((c) => c.id === activeClienteId) || clientes[0] || null,
    [clientes, activeClienteId]
  );

  const obrasDoCliente = useMemo(
    () =>
      activeCliente?.id
        ? projects.filter((p) => p.clienteId === activeCliente.id)
        : projects,
    [projects, activeCliente?.id]
  );

  const activeProjetoMacro = useMemo(
    () => projetosMacro.find((m) => m.id === activeProject?.projetoMacroId) || null,
    [projetosMacro, activeProject?.projetoMacroId]
  );

  const handleSelectCliente = (clienteId: string) => {
    storageService.setActiveClienteId(clienteId);
    setActiveClienteId(clienteId);
    if (activeProject?.clienteId !== clienteId) {
      const firstObra = projects.find((p) => p.clienteId === clienteId) || null;
      setActiveProject(firstObra);
      if (firstObra) {
        storageService.setActiveProjectId(firstObra.id);
        syncComprasFromBackend(firstObra.id);
      }
    }
  };

  const handleSelectProject = (projectId: string) => {
    storageService.setActiveProjectId(projectId);
    const proj = projects.find((p) => p.id === projectId) || null;
    setActiveProject(proj);
    if (proj?.clienteId && proj.clienteId !== activeClienteId) {
      storageService.setActiveClienteId(proj.clienteId);
      setActiveClienteId(proj.clienteId);
    }
    if (projectId) {
      syncComprasFromBackend(projectId);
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
    storageService.saveProject(updated);
    setActiveProject((prev) => (!prev || prev.id === updated.id ? updated : prev));
    if (activeProject?.id === updated.id && updated.clienteId && updated.clienteId !== activeClienteId) {
      storageService.setActiveClienteId(updated.clienteId);
      setActiveClienteId(updated.clienteId);
    }
    setProjects(storageService.getProjects());
    void apiService.updateProjeto(updated.id, updated);
    void apiService.syncEtapasProjeto(updated.id, updated.etapas || []);
    void apiService.syncServicosProjeto(
      updated.id,
      updated.clienteId,
      updated.servicos || [],
      updated.pagamentosServicos || []
    );
  };

  const handleSaveCliente = async (cliente: Cliente) => {
    const isExisting = clientes.some((c) => c.id === cliente.id);
    storageService.saveCliente(cliente);
    setClientes(storageService.getClientes());
    if (isExisting) {
      await apiService.updateCliente(cliente.id, cliente);
    } else {
      await apiService.createCliente(cliente);
    }
  };

  const handleDeleteCliente = async (clienteId: string) => {
    if (projects.some((p) => p.clienteId === clienteId)) return;
    storageService.deleteCliente(clienteId);
    const next = storageService.getClientes();
    setClientes(next);
    if (activeClienteId === clienteId && next[0]) {
      handleSelectCliente(next[0].id);
    }
    await apiService.deleteCliente(clienteId);
  };

  const handleCreateProjetoMacro = async (macro: Omit<ProjetoMacro, 'id' | 'criadoEm'>) => {
    const newMacro: ProjetoMacro = {
      ...macro,
      id: `macro-${Date.now()}`,
      criadoEm: new Date().toISOString(),
    };
    storageService.saveProjetoMacro(newMacro);
    setProjetosMacro(storageService.getProjetosMacro());
    await apiService.createProjetoMacro(newMacro);
  };

  const handleSaveProjetoMacro = async (macro: ProjetoMacro, isNew: boolean) => {
    storageService.saveProjetoMacro(macro);
    setProjetosMacro(storageService.getProjetosMacro());
    if (isNew) {
      await apiService.createProjetoMacro(macro);
    } else {
      await apiService.updateProjetoMacro(macro.id, macro);
    }
  };

  const handleDeleteProjetoMacro = async (macroId: string) => {
    const updatedProjs = projects.map((p) =>
      p.projetoMacroId === macroId ? { ...p, projetoMacroId: undefined } : p
    );
    updatedProjs.forEach((p) => {
      if (projects.find((orig) => orig.id === p.id)?.projetoMacroId === macroId) {
        storageService.saveProject(p);
      }
    });
    storageService.deleteProjetoMacro(macroId);
    setProjetosMacro(storageService.getProjetosMacro());
    const refreshed = storageService.getProjects();
    setProjects(refreshed);
    if (activeProject?.projetoMacroId === macroId) {
      setActiveProject(refreshed.find((p) => p.id === activeProject.id) || null);
    }
    await apiService.deleteProjetoMacro(macroId);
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
    compraId: string,
    criterio: NfAlocacaoFase['criterioSplit'],
    alocacoes: NfAlocacaoFase[]
  ) => {
    const allProjs = storageService.getProjects();
    let templateCompra: CompraReal | null = null;
    for (const p of allProjs) {
      const found = (p.compras || []).find((c) => c.id === compraId);
      if (found) {
        templateCompra = found;
        break;
      }
    }

    const targetMap = new Map(alocacoes.map((a) => [a.projetoId, a]));
    const isSplit = alocacoes.length > 1;
    const totalNf =
      templateCompra?.valorTotalNf ??
      templateCompra?.valorTotal ??
      alocacoes.reduce((acc, a) => acc + a.valorAlocado, 0);

    for (const p of allProjs) {
      const targetAlloc = targetMap.get(p.id);
      const hasCurrently = (p.compras || []).some((c) => c.id === compraId);

      if (targetAlloc && templateCompra) {
        const updatedCompra: CompraReal = {
          ...templateCompra,
          projetoId: p.id,
          valorTotal: targetAlloc.valorAlocado,
          valorUnitario: targetAlloc.valorAlocado,
          valorTotalNf: totalNf,
          valorAlocado: targetAlloc.valorAlocado,
          percentualAlocado: targetAlloc.percentualAlocado,
          fatorRateio: totalNf > 0 ? targetAlloc.valorAlocado / totalNf : 1,
          isSplit,
          alocacoes: alocacoes.map((a) => ({ ...a, criterioSplit: criterio })),
        };
        const nextCompras = hasCurrently
          ? (p.compras || []).map((c) => (c.id === compraId ? updatedCompra : c))
          : [updatedCompra, ...(p.compras || [])];
        storageService.saveProject({ ...p, compras: nextCompras });
      } else if (!targetAlloc && hasCurrently) {
        storageService.saveProject({
          ...p,
          compras: (p.compras || []).filter((c) => c.id !== compraId),
        });
      }
    }

    const refreshed = storageService.getProjects();
    setProjects(refreshed);
    const activeId = storageService.getActiveProject()?.id;
    if (activeId) {
      setActiveProject(refreshed.find((p) => p.id === activeId) || refreshed[0] || null);
    }
  };

  const handleChangeNfItemFase = async (
    compra: CompraReal,
    itemCompraId: string,
    newProjetoId: string
  ) => {
    const res = await apiService.splitCompraFases(compra.id, {
      criterioSplit: 'por_item',
      alocacoes: [],
      itensAlocacoes: [{ item_compra_id: itemCompraId, projeto_id: newProjetoId }],
    });
    if (!res) return;

    const allProjs = storageService.getProjects();
    for (const p of allProjs) {
      const hasCompra = (p.compras || []).some((c) => c.id === compra.id);
      if (hasCompra) {
        storageService.saveProject({
          ...p,
          compras: (p.compras || []).map((c) =>
            c.id === compra.id
              ? {
                  ...c,
                  itensFaturados: (c.itensFaturados || []).map((it) =>
                    it.id === itemCompraId ? { ...it, projetoIdDestino: newProjetoId } : it
                  ),
                }
              : c
          ),
        });
      }
    }

    const mappedAlocs: NfAlocacaoFase[] = (res.alocacoes || []).map((a: any) => ({
      id: a.id,
      compraId: a.compra_id,
      projetoId: a.projeto_id,
      projetoNome: a.projeto_nome,
      codigoObra: a.codigo_obra,
      criterioSplit: a.criterio_split,
      percentualAlocado: Number(a.percentual_alocado),
      valorAlocado: Number(a.valor_alocado),
    }));
    const criterio: NfAlocacaoFase['criterioSplit'] =
      mappedAlocs.length > 1 ? 'por_item' : 'unico';
    handleSplitApplied(compra.id, criterio, mappedAlocs);
    setRepoRefreshKey((k) => k + 1);
  };

  const handleGlobalCompraPaymentUpdated = (
    compraId: string,
    updates: {
      formaPagamento: CompraReal['formaPagamento'];
      condicaoPagamento: CondicaoPagamento;
      quantidadeParcelas: number;
    }
  ) => {
    void apiService.updateCompraPagamento(compraId, updates);
    const allProjs = storageService.getProjects();
    let changed = false;
    for (const p of allProjs) {
      if ((p.compras || []).some((c) => c.id === compraId)) {
        changed = true;
        storageService.saveProject({
          ...p,
          compras: (p.compras || []).map((c) =>
            c.id === compraId
              ? {
                  ...c,
                  formaPagamento: updates.formaPagamento,
                  condicaoPagamento: updates.condicaoPagamento,
                  quantidadeParcelas: updates.quantidadeParcelas,
                }
              : c
          ),
        });
      }
    }
    if (changed) {
      const refreshed = storageService.getProjects();
      setProjects(refreshed);
      const activeId = storageService.getActiveProject()?.id;
      if (activeId) {
        setActiveProject(refreshed.find((p) => p.id === activeId) || refreshed[0] || null);
      }
    }
  };

  const handleDevolucaoSuccess = (result: DevolucaoSubmitResult) => {
    const allProjs = storageService.getProjects();
    const targetItemSet = new Set(result.itemProjetoIds || []);
    const returnedItensById = new Map((result.itens || []).map((i) => [i.itemCompraId, i]));
    const nextItemStatus: ItemProjeto['statusItem'] =
      result.modalidade === 'credito_loja' ? 'substituido' : 'devolvido';
    const affectedProjIds: string[] = [];

    for (const p of allProjs) {
      const origCompra = (p.compras || []).find((c) => c.id === result.compraOrigemId);
      const hasItems = (p.cenarios || []).some((cen) =>
        (cen.itens || []).some((it) => targetItemSet.has(it.id))
      );
      if (!origCompra && !hasItems) continue;

      // Coleta vínculos WBS de itens da NF devolvidos integralmente
      if (origCompra?.itensFaturados) {
        origCompra.itensFaturados.forEach((inf) => {
          const matched = inf.id ? returnedItensById.get(inf.id) : undefined;
          if (matched && inf.itemProjetoIdSugerido) {
            const disp = inf.qtdDisponivelDevolucao ?? Math.max(0, inf.quantidade - (inf.qtdDevolvida || 0));
            if (matched.qtdDevolvida >= disp - 0.01) {
              targetItemSet.add(inf.itemProjetoIdSugerido);
            }
          }
        });
      }

      affectedProjIds.push(p.id);
      let nextCompras = p.compras || [];
      if (origCompra) {
        const origTotal = Number(origCompra.valorTotalNf ?? origCompra.valorTotal ?? 0);
        const isParcial =
          result.backendResponse?.status_fiscal_compra === 'devolvida_parcial' ||
          (!result.backendResponse && result.valorDevolucao < origTotal - 0.02);
        const nextStatusFiscal: CompraReal['statusFiscal'] = isParcial
          ? 'devolvida_parcial'
          : result.modalidade === 'credito_loja'
          ? 'devolvida_credito'
          : 'estornada';

        const devId =
          result.backendResponse?.compra_devolucao_id ||
          `dev-${result.compraOrigemId}-${Date.now()}`;
        const devDoc: CompraReal = {
          id: devId,
          clienteId: origCompra.clienteId || p.clienteId,
          projetoId: p.id,
          descricao: `Devolução (${origCompra.numeroNotaFiscal || origCompra.id})${
            result.motivo ? ` • ${result.motivo}` : ''
          }`,
          categoria: origCompra.categoria || 'Materiais',
          fornecedorLoja: origCompra.fornecedorLoja,
          data: result.dataDevolucao,
          quantidade: 1,
          unidade: 'un',
          valorUnitario: result.valorDevolucao,
          valorTotal: result.valorDevolucao,
          valorTotalNf: result.valorDevolucao,
          valorPlanejado: 0,
          numeroNotaFiscal: result.numeroDocDevolucao || `DEV-${origCompra.numeroNotaFiscal || ''}`,
          formaPagamento: origCompra.formaPagamento,
          condicaoPagamento: 'a_vista',
          quantidadeParcelas: 1,
          status: 'pago',
          tipoDocumento: 'devolucao_credito',
          statusFiscal: 'ativa',
          compraOrigemId: origCompra.id,
          observacoes: result.motivo,
        };
        nextCompras = [
          devDoc,
          ...nextCompras
            .filter((c) => c.id !== devId)
            .map((c) => {
              if (c.id !== result.compraOrigemId) return c;
              const updatedItensFat = (c.itensFaturados || []).map((inf) => {
                const reqIt = inf.id ? returnedItensById.get(inf.id) : undefined;
                if (!reqIt) return inf;
                const novaQtdDev = Math.min(inf.quantidade, (inf.qtdDevolvida || 0) + reqIt.qtdDevolvida);
                const novaDisp = Math.max(0, inf.quantidade - novaQtdDev);
                return {
                  ...inf,
                  qtdDevolvida: novaQtdDev,
                  qtdDisponivelDevolucao: novaDisp,
                  statusItemCompra: (novaDisp <= 0.01 ? 'devolvido' : 'devolvido_parcial') as
                    | 'ativo'
                    | 'devolvido_parcial'
                    | 'devolvido',
                };
              });
              return {
                ...c,
                statusFiscal: nextStatusFiscal,
                itensFaturados: updatedItensFat.length > 0 ? updatedItensFat : c.itensFaturados,
              };
            }),
        ];
      }

      const nextCenarios =
        targetItemSet.size > 0
          ? p.cenarios.map((cen) => ({
              ...cen,
              itens: cen.itens.map((it) =>
                targetItemSet.has(it.id)
                  ? {
                      ...it,
                      statusItem: nextItemStatus,
                      motivoDevolucao: result.motivo || 'Devolvido / Substituído',
                    }
                  : it
              ),
            }))
          : p.cenarios;

      storageService.saveProject({
        ...p,
        compras: nextCompras,
        cenarios: nextCenarios,
        atualizadoEm: new Date().toISOString(),
      });
    }

    const refreshed = storageService.getProjects();
    setProjects(refreshed);
    const activeId = storageService.getActiveProject()?.id;
    if (activeId) {
      setActiveProject(refreshed.find((p) => p.id === activeId) || refreshed[0] || null);
    }
    setRepoRefreshKey((k) => k + 1);
    affectedProjIds.forEach((pid) => {
      void syncComprasFromBackend(pid);
    });
  };

  const handleSaveMaterial = (newMaterial: Material) => {
    setMaterials(storageService.getMaterials());
    setSelectedMaterialForDetail(newMaterial);
  };

  const handlePriceUpdated = (updatedMaterial: Material) => {
    setMaterials(storageService.getMaterials());
    setSelectedMaterialForDetail(updatedMaterial);
  };

  const handleDeleteMaterial = (id: string) => {
    storageService.deleteMaterial(id);
    setMaterials(storageService.getMaterials());
  };

  const handleOpenAddMaterialToRoom = (ambienteId: string) => {
    setCurrentTab('catalogo');
  };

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
          isOnline={isOnline}
          offlineQueue={offlineQueue}
          onOpenOfflineQueue={() => setIsOfflineQueueModalOpen(true)}
        />
      </div>

      {/* 2. Coluna Principal do Workbench de Engenharia (100% Full-Width) */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {/* Header Superior de Contexto da Obra */}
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
          isOnline={isOnline}
          offlineQueue={offlineQueue}
          onOpenOfflineQueue={() => setIsOfflineQueueModalOpen(true)}
          onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
          editModeEnabled={editModeEnabled}
          onToggleEditMode={setEditModeEnabled}
        />

        {/* Área de Trabalho Central 100% Fluida */}
        <main className="flex-1 flex flex-col overflow-hidden relative">
          {!activeProject &&
            ['dashboard', 'obra_controles', 'plantas', 'etapas', 'canteiro', 'orcamento', 'servicos', 'execucao'].includes(
              currentTab
            ) && (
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
                onOpenIngestNF={() => setIsInvoiceIngestionModalOpen(true)}
                onSelectObraAndNavigate={handleSelectObraAndNavigate}
                onCompraPaymentUpdated={handleGlobalCompraPaymentUpdated}
                onSplitApplied={handleSplitApplied}
                onOpenDevolucaoModal={(compra, itemId) =>
                  setDevolucaoModalTarget({ compra, itemId: itemId || null })
                }
                onChangeItemFase={handleChangeNfItemFase}
                onCreditoApplied={() => {
                  projects.forEach((p) => void syncComprasFromBackend(p.id));
                  setRepoRefreshKey((k) => k + 1);
                }}
                refreshSignal={repoRefreshKey}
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
                obras={obrasDoCliente}
                editModeEnabled={editModeEnabled}
                onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
                onNavigateTab={(tab) => setCurrentTab(tab)}
                onProjectUpdated={handleProjectUpdated}
                onOpenSplitModal={handleOpenSplitFromCompra}
                onOpenDevolucaoModal={(compra, itemId) =>
                  setDevolucaoModalTarget({ compra, itemId: itemId || null })
                }
                onChangeItemFase={handleChangeNfItemFase}
              />
            </div>
          )}

          {currentTab === 'plantas' && activeProject && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
              <BlueprintsScreen
                projetoId={activeProject?.id}
                projetoNome={activeProject?.nome}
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
              onProjectUpdated={handleProjectUpdated}
              onOpenCatalog={() => setCurrentTab('catalogo')}
              onOpenPrintBudget={() => setIsPrintBudgetModalOpen(true)}
              onOpenAddMaterialToRoom={handleOpenAddMaterialToRoom}
              editModeEnabled={editModeEnabled}
            />
          )}

          {currentTab === 'servicos' && activeProject && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 w-full">
              <ServicesManagementScreen
                project={activeProject}
                obrasDoCliente={obrasDoCliente}
                lojas={lojas}
                editModeEnabled={editModeEnabled}
                onProjectUpdated={handleProjectUpdated}
                onNavigateTab={setCurrentTab}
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
                onOpenRegisterPurchase={() => setIsRegisterPurchaseModalOpen(true)}
                onOpenIngestNF={() => setIsInvoiceIngestionModalOpen(true)}
                onProjectUpdated={handleProjectUpdated}
                onOpenSplitModal={handleOpenSplitFromCompra}
                onOpenDevolucaoModal={(compra, itemId) =>
                  setDevolucaoModalTarget({ compra, itemId: itemId || null })
                }
                onChangeItemFase={handleChangeNfItemFase}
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
                taxonomia={taxonomia}
                onTaxonomiaUpdated={(newTax) => setTaxonomia(newTax)}
              />
            </div>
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
        onPriceUpdated={handlePriceUpdated}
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
        onProjectUpdated={handleProjectUpdated}
      />

      {/* Register Purchase Modal */}
      <RegisterPurchaseModal
        isOpen={isRegisterPurchaseModalOpen}
        onClose={() => setIsRegisterPurchaseModalOpen(false)}
        activeProject={activeProject}
        onProjectUpdated={handleProjectUpdated}
      />

      {/* Offline Queue Modal */}
      <OfflineQueueModal
        isOpen={isOfflineQueueModalOpen}
        onClose={() => setIsOfflineQueueModalOpen(false)}
        queue={offlineQueue}
        onQueueUpdated={() => setOfflineQueue(storageService.getOfflineQueue())}
        onMaterialsRefreshed={() => setMaterials(storageService.getMaterials())}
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
        onClose={() => setIsInvoiceIngestionModalOpen(false)}
        activeProject={activeProject}
        activeCliente={activeCliente}
        clientProjects={obrasDoCliente}
        onProjectUpdated={(updated) => {
          handleProjectUpdated(updated);
          setRepoRefreshKey((k) => k + 1);
        }}
        onMultiProjectUpdated={() => {
          const refreshed = storageService.getProjects();
          setProjects(refreshed);
          const activeId = storageService.getActiveProject()?.id;
          if (activeId) {
            setActiveProject(refreshed.find((p) => p.id === activeId) || refreshed[0] || null);
          }
          setRepoRefreshKey((k) => k + 1);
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
        onProjectCreated={(newProj) => {
          setProjects(storageService.getProjects());
          setActiveProject(newProj);
          if (newProj.clienteId) {
            storageService.setActiveClienteId(newProj.clienteId);
            setActiveClienteId(newProj.clienteId);
          }
        }}
      />
    </div>
  );
}
