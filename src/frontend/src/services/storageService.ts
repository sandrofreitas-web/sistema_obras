import { Material, Loja, Projeto, TaxonomiaClasse, ItemFilaOffline, PrecoCaptura, CompraReal, Cliente, ProjetoMacro } from '../types';
import {
  DEFAULT_TAXONOMIA,
  INITIAL_LOJAS,
  INITIAL_MATERIALS,
  INITIAL_PROJECT,
  INITIAL_PROJECTS,
  INITIAL_PROJECT_PASTORAL,
  INITIAL_PROJECT_MASCULINO,
  INITIAL_CLIENTES,
  INITIAL_PROJETOS_MACRO,
} from '../data/initialData';

const STORAGE_KEYS = {
  MATERIALS: 'obracerta_materials_icenv_2026',
  TAXONOMIA: 'obracerta_taxonomia_icenv_2026',
  LOJAS: 'obracerta_lojas_icenv_2026',
  CLIENTES: 'obracerta_clientes_icenv_2026',
  PROJETOS_MACRO: 'obracerta_projetos_macro_icenv_2026',
  PROJECTS: 'obracerta_projects_icenv_2026',
  ACTIVE_PROJECT_ID: 'obracerta_active_project_id_icenv_2026',
  ACTIVE_CLIENTE_ID: 'obracerta_active_cliente_id_icenv_2026',
  OFFLINE_QUEUE: 'obracerta_offline_queue_icenv_2026',
};

// Safe JSON parser
function safeParse<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch (e) {
    console.error(`Failed to parse storage key ${key}:`, e);
    return defaultValue;
  }
}

function safeSave<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to write to storage key ${key}:`, e);
  }
}

export const storageService = {
  /**
   * Reseta o banco local para os dados oficiais do Projeto Piloto ICENV 2026
   * Separado em duas fases sequenciais: 1ª Fase Casa Pastoral e 2ª Fase Banheiro Masculino
   */
  resetToPilotData(): void {
    safeSave(STORAGE_KEYS.MATERIALS, INITIAL_MATERIALS);
    safeSave(STORAGE_KEYS.TAXONOMIA, DEFAULT_TAXONOMIA);
    safeSave(STORAGE_KEYS.LOJAS, INITIAL_LOJAS);
    safeSave(STORAGE_KEYS.CLIENTES, INITIAL_CLIENTES);
    safeSave(STORAGE_KEYS.PROJETOS_MACRO, INITIAL_PROJETOS_MACRO);
    safeSave(STORAGE_KEYS.PROJECTS, INITIAL_PROJECTS);
    safeSave(STORAGE_KEYS.ACTIVE_PROJECT_ID, INITIAL_PROJECT_PASTORAL.id);
    localStorage.setItem(STORAGE_KEYS.ACTIVE_CLIENTE_ID, INITIAL_CLIENTES[0]?.id || 'cli-icenv');
    safeSave(STORAGE_KEYS.OFFLINE_QUEUE, []);
  },

  // === Clientes ===
  getClientes(): Cliente[] {
    const list = safeParse<Cliente[]>(STORAGE_KEYS.CLIENTES, []);
    if (list.length === 0) {
      safeSave(STORAGE_KEYS.CLIENTES, INITIAL_CLIENTES);
      return INITIAL_CLIENTES;
    }
    return list;
  },

  saveCliente(cliente: Cliente): Cliente {
    const list = this.getClientes();
    const idx = list.findIndex((c) => c.id === cliente.id);
    if (idx >= 0) {
      list[idx] = cliente;
    } else {
      list.unshift(cliente);
    }
    safeSave(STORAGE_KEYS.CLIENTES, list);
    return cliente;
  },

  deleteCliente(id: string): void {
    const list = this.getClientes().filter((c) => c.id !== id);
    safeSave(STORAGE_KEYS.CLIENTES, list);
  },

  // === Projetos Macro (Agrupadores de Obras por Cliente) ===
  getProjetosMacro(): ProjetoMacro[] {
    const list = safeParse<ProjetoMacro[]>(STORAGE_KEYS.PROJETOS_MACRO, []);
    if (list.length === 0) {
      safeSave(STORAGE_KEYS.PROJETOS_MACRO, INITIAL_PROJETOS_MACRO);
      return INITIAL_PROJETOS_MACRO;
    }
    return list;
  },

  saveProjetoMacro(macro: ProjetoMacro): ProjetoMacro {
    const list = this.getProjetosMacro();
    const idx = list.findIndex((m) => m.id === macro.id);
    if (idx >= 0) {
      list[idx] = macro;
    } else {
      list.unshift(macro);
    }
    safeSave(STORAGE_KEYS.PROJETOS_MACRO, list);
    return macro;
  },

  deleteProjetoMacro(id: string): void {
    const list = this.getProjetosMacro().filter((m) => m.id !== id);
    safeSave(STORAGE_KEYS.PROJETOS_MACRO, list);
  },

  // === Materiais ===
  getMaterials(): Material[] {
    const materials = safeParse<Material[]>(STORAGE_KEYS.MATERIALS, []);
    if (materials.length === 0) {
      safeSave(STORAGE_KEYS.MATERIALS, INITIAL_MATERIALS);
      return INITIAL_MATERIALS;
    }
    const missing = INITIAL_MATERIALS.filter((m) => !materials.some((x) => x.id === m.id));
    if (missing.length > 0) {
      const merged = [...materials, ...missing];
      safeSave(STORAGE_KEYS.MATERIALS, merged);
      return merged;
    }
    return materials;
  },

  saveMaterial(material: Material): Material {
    const list = this.getMaterials();
    const index = list.findIndex((m) => m.id === material.id);
    if (index >= 0) {
      list[index] = { ...material, atualizadoEm: new Date().toISOString() };
    } else {
      list.unshift(material);
    }
    safeSave(STORAGE_KEYS.MATERIALS, list);
    return material;
  },

  deleteMaterial(id: string): void {
    const list = this.getMaterials().filter((m) => m.id !== id);
    safeSave(STORAGE_KEYS.MATERIALS, list);
  },

  findMaterialById(id: string): Material | undefined {
    return this.getMaterials().find((m) => m.id === id);
  },

  /**
   * Deduplicação (Seção 3.3):
   * Verifica se o produto já existe na base por código de barras ou por semelhança de modelo/fabricante
   */
  checkDuplicateMaterial(params: {
    codigoBarras?: string;
    fabricante: string;
    modelo: string;
  }): Material | null {
    const list = this.getMaterials();
    
    // 1. Match exato por código de barras / EAN
    if (params.codigoBarras && params.codigoBarras.trim().length >= 5) {
      const matchEan = list.find(
        (m) => m.codigoBarras && m.codigoBarras.trim() === params.codigoBarras?.trim()
      );
      if (matchEan) return matchEan;
    }

    // 2. Match por fabricante + similaridade de modelo
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanFab = norm(params.fabricante);
    const cleanMod = norm(params.modelo);

    const matchModel = list.find((m) => {
      const mFab = norm(m.fabricante);
      const mMod = norm(m.modelo);
      if (mFab === cleanFab && mMod === cleanMod) return true;
      if (mFab === cleanFab && (mMod.includes(cleanMod) || cleanMod.includes(mMod))) {
        // overlap significativo
        return Math.abs(mMod.length - cleanMod.length) < 8;
      }
      return false;
    });

    return matchModel || null;
  },

  /**
   * Adiciona um registro no histórico de preços do material
   */
  addPricePoint(materialId: string, pricePoint: Omit<PrecoCaptura, 'id' | 'materialId'>): Material | null {
    const list = this.getMaterials();
    const index = list.findIndex((m) => m.id === materialId);
    if (index === -1) return null;

    const target = list[index];
    const newPrice: PrecoCaptura = {
      id: `preco-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      materialId,
      ...pricePoint,
    };

    const updatedHistory = [newPrice, ...(target.historicoPrecos || [])];
    const updated: Material = {
      ...target,
      precoAtual: pricePoint.preco,
      lojaAtual: pricePoint.loja || target.lojaAtual,
      precoPorEmbalagem: pricePoint.precoPorEmbalagem ?? target.precoPorEmbalagem,
      coberturaPorEmbalagem: pricePoint.coberturaPorEmbalagem ?? target.coberturaPorEmbalagem,
      historicoPrecos: updatedHistory,
      atualizadoEm: new Date().toISOString(),
    };

    list[index] = updated;
    safeSave(STORAGE_KEYS.MATERIALS, list);
    return updated;
  },

  // === Taxonomia ===
  getTaxonomia(): TaxonomiaClasse[] {
    const tax = safeParse<TaxonomiaClasse[]>(STORAGE_KEYS.TAXONOMIA, []);
    if (tax.length === 0) {
      safeSave(STORAGE_KEYS.TAXONOMIA, DEFAULT_TAXONOMIA);
      return DEFAULT_TAXONOMIA;
    }
    return tax;
  },

  saveTaxonomia(taxonomia: TaxonomiaClasse[]): void {
    safeSave(STORAGE_KEYS.TAXONOMIA, taxonomia);
  },

  // === Lojas ===
  getLojas(): Loja[] {
    const lojas = safeParse<Loja[]>(STORAGE_KEYS.LOJAS, []);
    if (lojas.length === 0) {
      safeSave(STORAGE_KEYS.LOJAS, INITIAL_LOJAS);
      return INITIAL_LOJAS;
    }
    const missing = INITIAL_LOJAS.filter((l) => !lojas.some((x) => x.id === l.id));
    if (missing.length > 0) {
      const merged = [...lojas, ...missing];
      safeSave(STORAGE_KEYS.LOJAS, merged);
      return merged;
    }
    return lojas;
  },

  saveLoja(loja: Loja): Loja {
    const list = this.getLojas();
    const idx = list.findIndex((l) => l.id === loja.id);
    if (idx >= 0) {
      list[idx] = loja;
    } else {
      list.push(loja);
    }
    safeSave(STORAGE_KEYS.LOJAS, list);
    return loja;
  },

  // === Projetos & Orçamentos ===
  getProjects(): Projeto[] {
    let list = safeParse<Projeto[]>(STORAGE_KEYS.PROJECTS, []);
    
    // Auto-migração: se a lista estiver vazia ou contiver apenas o projeto legado unificado
    const hasLegacyUnified = list.some((p) => p.id === 'proj-icenv-2026');
    if (list.length === 0 || hasLegacyUnified) {
      safeSave(STORAGE_KEYS.PROJECTS, INITIAL_PROJECTS);
      safeSave(STORAGE_KEYS.ACTIVE_PROJECT_ID, INITIAL_PROJECT_PASTORAL.id);
      return INITIAL_PROJECTS;
    }

    // Sincronização automática com compras, ambientes e novos itens do catálogo inicial pastoral
    let updated = false;
    list = list.map((proj) => {
      if (proj.id === INITIAL_PROJECT_PASTORAL.id) {
        let projUpdated = false;
        let ambientes = proj.ambientes || [];
        const missingAmbientes = INITIAL_PROJECT_PASTORAL.ambientes.filter(
          (a) => !ambientes.some((ea) => ea.id === a.id)
        );
        if (missingAmbientes.length > 0) {
          ambientes = [...ambientes, ...missingAmbientes];
          projUpdated = true;
        }

        let compras = proj.compras || [];
        const missingCompras = INITIAL_PROJECT_PASTORAL.compras.filter(
          (c) => !compras.some((ec) => ec.id === c.id)
        );
        if (missingCompras.length > 0) {
          compras = [...compras, ...missingCompras];
          projUpdated = true;
        }
        // Backfill condicaoPagamento / quantidadeParcelas / devolução / crédito para compras em cache sem esses campos
        const initialComprasMap = new Map(INITIAL_PROJECT_PASTORAL.compras.map((c) => [c.id, c]));
        compras = compras.map((c) => {
          const ref = initialComprasMap.get(c.id);
          if (c.id === 'compra-telhanorte-005578' && c.valorTotal === 6536.46) {
            projUpdated = true;
            return {
              ...c,
              valorUnitario: 6636.46,
              valorTotal: 6636.46,
              valorTotalNf: 6636.46,
              valorFrete: 540.34,
            };
          }
          if (
            ref &&
            (c.condicaoPagamento === undefined ||
              c.quantidadeParcelas === undefined ||
              (ref.statusFiscal && (!c.statusFiscal || (c.statusFiscal === 'ativa' && ref.statusFiscal !== 'ativa'))) ||
              (ref.creditoUtilizado !== undefined && c.creditoUtilizado === undefined) ||
              (ref.tipoDocumento && c.tipoDocumento === undefined))
          ) {
            projUpdated = true;
            return {
              ...c,
              condicaoPagamento: c.condicaoPagamento ?? ref.condicaoPagamento,
              quantidadeParcelas: c.quantidadeParcelas ?? ref.quantidadeParcelas,
              statusFiscal: (c.statusFiscal && c.statusFiscal !== 'ativa') ? c.statusFiscal : (ref.statusFiscal ?? c.statusFiscal),
              creditoUtilizado: c.creditoUtilizado ?? ref.creditoUtilizado,
              tipoDocumento: c.tipoDocumento ?? ref.tipoDocumento,
              compraOrigemId: c.compraOrigemId ?? ref.compraOrigemId,
            };
          }
          return c;
        });

        if (proj.orcamentoMateriais !== INITIAL_PROJECT_PASTORAL.orcamentoMateriais) {
          proj.orcamentoMateriais = INITIAL_PROJECT_PASTORAL.orcamentoMateriais;
          projUpdated = true;
        }

        const initialCenario = INITIAL_PROJECT_PASTORAL.cenarios[0];
        const projCenario = proj.cenarios[0];
        let cenarios = proj.cenarios;

        if (initialCenario && projCenario) {
          const initialMap = new Map(initialCenario.itens.map((i) => [i.id, i]));
          const existingItemIds = new Set(projCenario.itens.map((i) => i.id));
          
          // Atualiza itens existentes com preços reais, status comprado e statusItem (devolvido/substituido)
          let itensChanged = false;
          const mergedItens = projCenario.itens.map((it) => {
            const initialItem = initialMap.get(it.id);
            if (initialItem) {
              const needsLifecycleSync =
                (initialItem.statusItem && !it.statusItem) ||
                (initialItem.substituiItemId && !it.substituiItemId);
              const needsPriceSync =
                initialItem.comprado &&
                (!it.comprado || it.precoTotal !== initialItem.precoTotal || it.materialId !== initialItem.materialId);
              if (needsLifecycleSync || needsPriceSync) {
                itensChanged = true;
                return {
                  ...it,
                  materialId: initialItem.materialId,
                  materialNome: initialItem.materialNome,
                  fabricante: initialItem.fabricante,
                  comprado: initialItem.comprado || it.comprado,
                  precoUnitario: initialItem.comprado ? initialItem.precoUnitario : it.precoUnitario,
                  precoTotal: initialItem.comprado ? initialItem.precoTotal : it.precoTotal,
                  lojaReferencia: initialItem.lojaReferencia || it.lojaReferencia,
                  unidade: initialItem.unidade || it.unidade,
                  quantidadeBase: initialItem.quantidadeBase || it.quantidadeBase,
                  quantidadeComPerda: initialItem.quantidadeComPerda || it.quantidadeComPerda,
                  observacoes: initialItem.observacoes || it.observacoes,
                  statusItem: it.statusItem ?? initialItem.statusItem,
                  substituiItemId: it.substituiItemId ?? initialItem.substituiItemId,
                  motivoDevolucao: it.motivoDevolucao ?? initialItem.motivoDevolucao,
                };
              }
            }
            return it;
          });

          // Adiciona itens que ainda não constavam no projeto
          const newItens = initialCenario.itens.filter((i) => !existingItemIds.has(i.id));
          if (newItens.length > 0) {
            itensChanged = true;
            mergedItens.push(...newItens);
          }

          // Expurgar itens da WBS que foram substituídos por compras reais em outros fornecedores (evita duplicidades)
          const supersededItemIds = new Set(['item-pas-12']);
          const finalItens = mergedItens.filter((it) => !supersededItemIds.has(it.id));
          if (finalItens.length !== mergedItens.length) {
            itensChanged = true;
          }

          if (itensChanged) {
            projUpdated = true;
            const updatedTotal = finalItens.reduce(
              (sum, it) =>
                sum + (it.statusItem === 'devolvido' || it.statusItem === 'substituido' ? 0 : it.precoTotal || 0),
              0
            );
            cenarios = proj.cenarios.map((c, idx) =>
              (c.id === initialCenario.id || idx === 0)
                ? {
                    ...c,
                    itens: finalItens,
                    totalEstimado: updatedTotal,
                  }
                : c
            );
          }
        }

        if (projUpdated) {
          updated = true;
          return {
            ...proj,
            ambientes,
            compras,
            cenarios,
            permissaoEdicaoEtapas: proj.permissaoEdicaoEtapas ?? true,
            servicos:
              proj.servicos && proj.servicos.length > 0
                ? proj.servicos
                : INITIAL_PROJECT_PASTORAL.servicos,
            pagamentosServicos:
              proj.pagamentosServicos && proj.pagamentosServicos.length > 0
                ? proj.pagamentosServicos
                : INITIAL_PROJECT_PASTORAL.pagamentosServicos,
          };
        }

        if (
          proj.permissaoEdicaoEtapas === undefined ||
          !proj.servicos ||
          proj.servicos.length === 0 ||
          !proj.pagamentosServicos ||
          proj.pagamentosServicos.length === 0
        ) {
          updated = true;
          return {
            ...proj,
            permissaoEdicaoEtapas: proj.permissaoEdicaoEtapas ?? true,
            servicos:
              proj.servicos && proj.servicos.length > 0
                ? proj.servicos
                : INITIAL_PROJECT_PASTORAL.servicos,
            pagamentosServicos:
              proj.pagamentosServicos && proj.pagamentosServicos.length > 0
                ? proj.pagamentosServicos
                : INITIAL_PROJECT_PASTORAL.pagamentosServicos,
          };
        }
      }

      // Backfill de hierarquia Cliente -> Projeto -> Obra caso não exista no cache local
      const initialMatch = INITIAL_PROJECTS.find((ip) => ip.id === proj.id);
      if (initialMatch && !proj.clienteId && initialMatch.clienteId) {
        updated = true;
        return {
          ...proj,
          clienteId: initialMatch.clienteId,
          projetoMacroId: initialMatch.projetoMacroId,
          codigoObra: proj.codigoObra || initialMatch.codigoObra,
          tipoObra: proj.tipoObra || initialMatch.tipoObra,
          enderecoObra: proj.enderecoObra || initialMatch.enderecoObra,
          responsavelTecnico: proj.responsavelTecnico || initialMatch.responsavelTecnico,
          mestreObra: proj.mestreObra || initialMatch.mestreObra,
          regimeContratacao: proj.regimeContratacao || initialMatch.regimeContratacao,
          permissaoEdicaoEtapas: proj.permissaoEdicaoEtapas ?? true,
          servicos:
            proj.servicos && proj.servicos.length > 0
              ? proj.servicos
              : initialMatch.servicos,
          pagamentosServicos:
            proj.pagamentosServicos && proj.pagamentosServicos.length > 0
              ? proj.pagamentosServicos
              : initialMatch.pagamentosServicos,
        };
      }
      if (proj.id === 'proj-icenv-masculino' && proj.nome.includes('Banheiro Masculino') && initialMatch) {
        updated = true;
        return {
          ...proj,
          nome: initialMatch.nome,
          descricao: initialMatch.descricao,
          tipoObra: initialMatch.tipoObra,
          enderecoObra: initialMatch.enderecoObra,
          areaTotalM2: initialMatch.areaTotalM2,
          status: initialMatch.status,
          ambientes: initialMatch.ambientes,
          permissaoEdicaoEtapas: proj.permissaoEdicaoEtapas ?? true,
          servicos:
            proj.servicos && proj.servicos.length > 0
              ? proj.servicos
              : initialMatch.servicos,
          pagamentosServicos:
            proj.pagamentosServicos && proj.pagamentosServicos.length > 0
              ? proj.pagamentosServicos
              : initialMatch.pagamentosServicos,
        };
      }
      if (
        proj.id === INITIAL_PROJECT_MASCULINO.id &&
        (proj.permissaoEdicaoEtapas === undefined ||
          !proj.servicos ||
          proj.servicos.length === 0 ||
          !proj.pagamentosServicos ||
          proj.pagamentosServicos.length === 0)
      ) {
        updated = true;
        return {
          ...proj,
          permissaoEdicaoEtapas: proj.permissaoEdicaoEtapas ?? true,
          servicos:
            proj.servicos && proj.servicos.length > 0
              ? proj.servicos
              : INITIAL_PROJECT_MASCULINO.servicos,
          pagamentosServicos:
            proj.pagamentosServicos && proj.pagamentosServicos.length > 0
              ? proj.pagamentosServicos
              : INITIAL_PROJECT_MASCULINO.pagamentosServicos,
        };
      }
      if (proj.permissaoEdicaoEtapas === undefined) {
        updated = true;
        return { ...proj, permissaoEdicaoEtapas: true };
      }
      return proj;
    });

    if (updated) {
      safeSave(STORAGE_KEYS.PROJECTS, list);
    }

    return list;
  },

  saveProject(project: Projeto): Projeto {
    const list = this.getProjects();
    const idx = list.findIndex((p) => p.id === project.id);
    if (idx >= 0) {
      list[idx] = { ...project, atualizadoEm: new Date().toISOString() };
    } else {
      list.unshift(project);
    }
    safeSave(STORAGE_KEYS.PROJECTS, list);
    return project;
  },

  deleteProject(id: string): void {
    const list = this.getProjects().filter((p) => p.id !== id);
    safeSave(STORAGE_KEYS.PROJECTS, list);
  },

  getActiveProjectId(): string {
    const current = localStorage.getItem(STORAGE_KEYS.ACTIVE_PROJECT_ID);
    if (current && current !== 'proj-icenv-2026') return current;
    const projects = this.getProjects();
    const fallbackId = projects[0]?.id || INITIAL_PROJECT_PASTORAL.id;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT_ID, fallbackId);
    return fallbackId;
  },

  setActiveProjectId(id: string): void {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT_ID, id);
  },

  getActiveClienteId(): string | null {
    return localStorage.getItem(STORAGE_KEYS.ACTIVE_CLIENTE_ID);
  },

  setActiveClienteId(id: string): void {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_CLIENTE_ID, id);
  },

  getActiveProject(): Projeto | null {
    const id = this.getActiveProjectId();
    const projects = this.getProjects();
    return projects.find((p) => p.id === id) || projects[0] || null;
  },

  addRealPurchase(projectId: string, compra: Omit<CompraReal, 'id'>): Projeto | null {
    const projects = this.getProjects();
    const idx = projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return null;

    const project = projects[idx];
    const newCompra: CompraReal = {
      id: `compra-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      ...compra,
    };

    const updatedCompras = [newCompra, ...(project.compras || [])];
    const updatedProject: Projeto = {
      ...project,
      compras: updatedCompras,
      atualizadoEm: new Date().toISOString(),
    };

    projects[idx] = updatedProject;
    safeSave(STORAGE_KEYS.PROJECTS, projects);
    return updatedProject;
  },

  // === Fila Offline (Seção 3.3) ===
  getOfflineQueue(): ItemFilaOffline[] {
    return safeParse<ItemFilaOffline[]>(STORAGE_KEYS.OFFLINE_QUEUE, []);
  },

  addToOfflineQueue(item: Omit<ItemFilaOffline, 'id' | 'dataCaptura' | 'status'>): ItemFilaOffline {
    const queue = this.getOfflineQueue();
    const newItem: ItemFilaOffline = {
      id: `offline-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      dataCaptura: new Date().toISOString(),
      status: 'pendente',
      ...item,
    };
    queue.push(newItem);
    safeSave(STORAGE_KEYS.OFFLINE_QUEUE, queue);
    return newItem;
  },

  updateOfflineQueueItem(id: string, updates: Partial<ItemFilaOffline>): void {
    const queue = this.getOfflineQueue();
    const idx = queue.findIndex((q) => q.id === id);
    if (idx >= 0) {
      queue[idx] = { ...queue[idx], ...updates };
      safeSave(STORAGE_KEYS.OFFLINE_QUEUE, queue);
    }
  },

  removeFromOfflineQueue(id: string): void {
    const queue = this.getOfflineQueue().filter((q) => q.id !== id);
    safeSave(STORAGE_KEYS.OFFLINE_QUEUE, queue);
  },

  clearOfflineQueue(): void {
    safeSave(STORAGE_KEYS.OFFLINE_QUEUE, []);
  },

  // === Reset / Backup ===
  resetAllData(): void {
    safeSave(STORAGE_KEYS.MATERIALS, INITIAL_MATERIALS);
    safeSave(STORAGE_KEYS.TAXONOMIA, DEFAULT_TAXONOMIA);
    safeSave(STORAGE_KEYS.LOJAS, INITIAL_LOJAS);
    safeSave(STORAGE_KEYS.PROJECTS, [INITIAL_PROJECT]);
    safeSave(STORAGE_KEYS.ACTIVE_PROJECT_ID, INITIAL_PROJECT.id);
    safeSave(STORAGE_KEYS.OFFLINE_QUEUE, []);
  },

  exportBackup(): string {
    return JSON.stringify({
      materials: this.getMaterials(),
      taxonomia: this.getTaxonomia(),
      lojas: this.getLojas(),
      projects: this.getProjects(),
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
    }, null, 2);
  },

  importBackup(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (Array.isArray(data.materials)) safeSave(STORAGE_KEYS.MATERIALS, data.materials);
      if (Array.isArray(data.taxonomia)) safeSave(STORAGE_KEYS.TAXONOMIA, data.taxonomia);
      if (Array.isArray(data.lojas)) safeSave(STORAGE_KEYS.LOJAS, data.lojas);
      if (Array.isArray(data.projects)) safeSave(STORAGE_KEYS.PROJECTS, data.projects);
      return true;
    } catch (e) {
      console.error('Import backup failed:', e);
      return false;
    }
  },
};
