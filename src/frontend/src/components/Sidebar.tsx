import React, { useEffect, useMemo, useState } from 'react';
import {
  HardHat,
  Calculator,
  Layers,
  TrendingUp,
  Hammer,
  ListTree,
  CloudUpload,
  LayoutDashboard,
  FileText,
  Store,
  SlidersHorizontal,
  Users,
  Building2,
  FileStack,
  ChevronDown,
  ChevronRight,
  Plus,
  FolderKanban,
  Wrench,
  Lock,
} from 'lucide-react';
import { TabType } from './Navigation';
import { calcAvancoFisicoObra } from '../utils/etapasUtils';
import { Cliente, ItemFilaOffline, Projeto, ProjetoMacro } from '../types';

interface SidebarProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  activeProject: Projeto | null;
  activeCliente?: Cliente | null;
  activeProjetoMacro?: ProjetoMacro | null;
  clientes: Cliente[];
  projetosMacro: ProjetoMacro[];
  obrasDoCliente: Projeto[];
  onSelectCliente: (clienteId: string) => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: (clienteId?: string, projetoMacroId?: string) => void;
  isOnline: boolean;
  offlineQueue: ItemFilaOffline[];
  onOpenOfflineQueue: () => void;
}

interface NavItem {
  id: TabType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  badge?: string | number;
  lockedBadge?: boolean;
}

const COMMON_TAB_IDS: TabType[] = ['catalogo', 'fornecedores', 'taxonomia'];

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  activeProject,
  activeCliente,
  clientes,
  projetosMacro,
  obrasDoCliente,
  onSelectCliente,
  onSelectProject,
  onOpenNewProject,
  isOnline,
  offlineQueue,
  onOpenOfflineQueue,
}) => {
  const [cadastrosOpen, setCadastrosOpen] = useState<boolean>(() =>
    COMMON_TAB_IDS.includes(currentTab)
  );
  const [selectedMacroFilter, setSelectedMacroFilter] = useState<string>('todos');

  useEffect(() => {
    if (COMMON_TAB_IDS.includes(currentTab)) {
      setCadastrosOpen(true);
    }
  }, [currentTab]);

  useEffect(() => {
    setSelectedMacroFilter('todos');
  }, [activeCliente?.id]);

  const pendingOfflineCount = offlineQueue.filter(
    (q) => q.status === 'pendente' || q.status === 'erro'
  ).length;

  const clienteMacros = useMemo(() => {
    if (!activeCliente?.id) return projetosMacro;
    return projetosMacro.filter((m) => m.clienteId === activeCliente.id);
  }, [projetosMacro, activeCliente?.id]);

  const groupedObras = useMemo(() => {
    const groups: Array<{ macro: ProjetoMacro | null; obras: Projeto[] }> = [];
    const seen = new Set<string>();

    clienteMacros.forEach((macro) => {
      const obras = obrasDoCliente.filter((o) => o.projetoMacroId === macro.id);
      if (obras.length > 0) {
        obras.forEach((o) => seen.add(o.id));
        groups.push({ macro, obras });
      }
    });

    const avulsas = obrasDoCliente.filter((o) => !seen.has(o.id));
    if (avulsas.length > 0) {
      groups.push({ macro: null, obras: avulsas });
    }
    return groups;
  }, [clienteMacros, obrasDoCliente]);

  const avulsasObras = useMemo(() => {
    const macroIds = new Set(clienteMacros.map((m) => m.id));
    return obrasDoCliente.filter((o) => !o.projetoMacroId || !macroIds.has(o.projetoMacroId));
  }, [clienteMacros, obrasDoCliente]);

  const filteredGroups = useMemo(() => {
    if (selectedMacroFilter === 'todos') return groupedObras;
    if (selectedMacroFilter === '__avulsas__') {
      return groupedObras.filter((g) => g.macro === null);
    }
    return groupedObras.filter((g) => g.macro?.id === selectedMacroFilter);
  }, [groupedObras, selectedMacroFilter]);

  const getStatusLabel = (status: Projeto['status']) => {
    switch (status) {
      case 'em_andamento':
        return 'Em Andamento';
      case 'concluido':
        return 'Concluída';
      case 'planejamento':
        return 'Planejamento';
      default:
        return 'Pausada';
    }
  };

  const clienteItems: NavItem[] = [
    {
      id: 'cockpit',
      label: 'Visão do Portfólio',
      icon: LayoutDashboard,
      title: 'Portfólio consolidado de clientes, projetos e sub-obras',
    },
    {
      id: 'clientes',
      label: 'Clientes & Projetos',
      icon: FolderKanban,
      title: 'Cadastro de clientes, projetos agrupadores e permissão de etapas',
    },
    {
      id: 'repositorio_nfs',
      label: 'Notas Fiscais',
      icon: FileStack,
      title: 'Repositório único de NFs do cliente, créditos e rateio entre sub-obras',
    },
  ];

  const activeServicesCount = (activeProject?.servicos || []).filter(
    (s) => s.status !== 'cancelado'
  ).length;

  const subObraItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Resumo Executivo',
      icon: Building2,
      title: 'Visão físico-financeira da sub-obra ativa',
    },
    {
      id: 'orcamento',
      label: 'Orçamento (WBS)',
      icon: Calculator,
      title: 'Orçamento analítico de materiais (WBS) e cenários',
    },
    {
      id: 'servicos',
      label: 'Gestão de Serviços',
      icon: Wrench,
      title: 'Contratos de serviços, mão de obra, medições e pagamentos desta sub-obra',
      badge: activeServicesCount > 0 ? activeServicesCount : undefined,
    },
    {
      id: 'execucao',
      label: 'Compras da Fase',
      icon: TrendingUp,
      title: 'Compras, notas rateadas e desembolso desta sub-obra',
    },
    {
      id: 'etapas',
      label: 'Etapas & Cronograma',
      icon: Hammer,
      title: 'Etapas físicas, edição de cronograma e diário RDO',
      lockedBadge: activeProject?.permissaoEdicaoEtapas === false,
    },
    {
      id: 'canteiro',
      label: 'Canteiro & RDO',
      icon: HardHat,
      title: 'Painel operacional de campo e recebimentos',
    },
    {
      id: 'plantas',
      label: 'Plantas & Revisões',
      icon: FileText,
      title: 'Pranchas técnicas, revisões e áreas',
    },
    {
      id: 'obra_controles',
      label: 'Dados & Controles',
      icon: SlidersHorizontal,
      title: 'Parâmetros, responsáveis, tetos e governança da sub-obra',
    },
  ];

  const cadastroItems: NavItem[] = [
    {
      id: 'catalogo',
      label: 'Catálogo de Insumos',
      icon: Layers,
      title: 'Base global de insumos, embalagens e preços',
    },
    {
      id: 'fornecedores',
      label: 'Fornecedores',
      icon: Store,
      title: 'Lojas, depósitos e parceiros homologados',
    },
    {
      id: 'taxonomia',
      label: 'Taxonomia SINAPI',
      icon: ListTree,
      title: 'Taxonomia técnica e referências SINAPI',
    },
  ];

  const getObraAvanco = (obra: Projeto): number => {
    return calcAvancoFisicoObra(obra.etapas).percentual;
  };

  const getStatusDotClass = (status: Projeto['status']) => {
    switch (status) {
      case 'em_andamento':
        return 'bg-emerald-400';
      case 'concluido':
        return 'bg-slate-400';
      case 'planejamento':
        return 'bg-sky-400';
      default:
        return 'bg-amber-400';
    }
  };

  const renderNavItem = (item: NavItem, compact = false) => {
    const Icon = item.icon;
    const isActive = currentTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        title={item.title}
        className={`group relative w-full ${compact ? 'h-7' : 'h-8'} flex items-center justify-between gap-2 px-2.5 rounded-lg text-[12.5px] transition-colors duration-150 active:scale-[0.98] ${
          isActive
            ? 'bg-white/[0.08] text-white font-semibold'
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] font-medium'
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-amber-400" />
        )}
        <span className="flex items-center gap-2 min-w-0">
          <Icon
            className={`w-[14px] h-[14px] flex-shrink-0 transition-colors duration-150 ${
              isActive ? 'text-amber-400' : 'text-slate-500 group-hover:text-slate-300'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="flex items-center gap-1 flex-shrink-0">
          {item.lockedBadge && (
            <span title="Edição de etapas travada nesta sub-obra">
              <Lock className="w-3 h-3 text-rose-400/80" />
            </span>
          )}
          {item.badge !== undefined && (
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                isActive
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'bg-white/[0.05] text-slate-400'
              }`}
            >
              {item.badge}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <aside className="w-[268px] bg-[#060911] border-r border-white/[0.06] flex flex-col justify-between z-30 select-none flex-shrink-0 h-full">
      <div className="flex flex-col flex-1 overflow-hidden">
        {/* Brand Header */}
        <div className="h-[54px] flex items-center justify-between px-4 border-b border-white/[0.06] flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/25 text-amber-400 flex items-center justify-center flex-shrink-0">
              <HardHat className="w-4 h-4 stroke-[2.2]" />
            </div>
            <span className="font-extrabold text-sm tracking-tight text-white truncate">
              Obra<span className="text-amber-400">Certa</span>
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">v3.3</span>
        </div>

        {/* Navigation Tree: 01 Cliente | 02 Sub-obras | 03 Base Global */}
        <nav className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
          {/* ZONA 01: ESCOPO DO CLIENTE */}
          <div className="px-3 pt-3 pb-3">
            <div className="flex items-center justify-between px-1 mb-1.5">
              <label
                htmlFor="sidebar-cliente-select"
                className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400/90 flex items-center gap-1.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                01 · Cliente
              </label>
              <button
                type="button"
                onClick={() => onSelectTab('clientes')}
                className="text-[10px] font-mono text-slate-400 hover:text-amber-300 transition-colors"
                title="Gerenciar Clientes, Projetos e Permissões"
              >
                Gerenciar
              </button>
            </div>

            <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-xl p-2 mb-2.5">
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 text-amber-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="sidebar-cliente-select"
                  value={activeCliente?.id || ''}
                  onChange={(e) => {
                    if (e.target.value === '__manage_clients__') {
                      onSelectTab('clientes');
                    } else if (e.target.value) {
                      onSelectCliente(e.target.value);
                    }
                  }}
                  className="w-full h-7 appearance-none bg-transparent hover:bg-white/[0.03] rounded-md pl-7 pr-6 text-xs font-bold text-white outline-none cursor-pointer truncate"
                >
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[#0b0f19] text-white">
                      {c.nome}
                    </option>
                  ))}
                  <option value="__manage_clients__" className="bg-[#0b0f19] text-amber-400">
                    + Gerenciar clientes...
                  </option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <div className="flex items-center justify-between px-1.5 pt-1.5 mt-1 border-t border-white/[0.05] text-[10px] font-mono text-slate-400 tabular-nums">
                <span className="truncate">{activeCliente?.tipo || 'Cliente'}</span>
                <span>
                  {clienteMacros.length} proj · {obrasDoCliente.length} sub
                </span>
              </div>
            </div>

            <div className="space-y-0.5">{clienteItems.map((it) => renderNavItem(it))}</div>
          </div>

          {/* DIVISOR ESTRUTURAL: CLIENTE -> SUB-OBRAS */}
          <div className="border-y border-white/[0.06] bg-[#090d16]/90 px-3.5 py-2 flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-sky-400/90 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              02 · Sub-obras
              <span className="px-1.5 py-0.2 rounded bg-white/[0.06] text-slate-300 tabular-nums">
                {obrasDoCliente.length}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onOpenNewProject(activeCliente?.id, clienteMacros[0]?.id)}
              title="Criar Nova Sub-obra / Fase neste Cliente"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-amber-400 hover:bg-amber-400/10 transition-colors"
            >
              <Plus className="w-3 h-3" />
              Nova
            </button>
          </div>

          {/* ZONA 02: SELETOR DE SUB-OBRAS + MÓDULOS DA SUB-OBRA ATIVA */}
          <div className="px-3 pt-2.5 pb-3 flex-1 flex flex-col">
            {obrasDoCliente.length === 0 ? (
              <div className="bg-[#0a0f1c] border border-dashed border-white/[0.1] rounded-xl p-3 text-xs text-slate-400 space-y-2">
                <p>Nenhuma sub-obra cadastrada para este cliente.</p>
                <button
                  type="button"
                  onClick={() => onOpenNewProject(activeCliente?.id)}
                  className="text-amber-400 hover:text-amber-300 font-semibold transition-colors"
                >
                  + Criar primeira sub-obra
                </button>
              </div>
            ) : (
              <>
                {/* Cartão de Filtro Agrupado + Seletor de Sub-obra */}
                <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-xl p-2 mb-3 space-y-1.5">
                  {/* Filtro por Projeto Agrupador */}
                  <div className="relative">
                    <FolderKanban className="w-3.5 h-3.5 text-sky-400/90 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="sidebar-macro-filter"
                      aria-label="Filtrar por Projeto Agrupador"
                      value={selectedMacroFilter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedMacroFilter(val);
                        if (val === 'todos') return;
                        const targetGroup =
                          val === '__avulsas__'
                            ? groupedObras.find((g) => g.macro === null)
                            : groupedObras.find((g) => g.macro?.id === val);
                        if (
                          targetGroup &&
                          targetGroup.obras.length > 0 &&
                          !targetGroup.obras.some((o) => o.id === activeProject?.id)
                        ) {
                          onSelectProject(targetGroup.obras[0].id);
                        }
                      }}
                      className="w-full h-7 appearance-none bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.06] focus:border-sky-400/50 rounded-lg pl-7 pr-6 text-[11px] font-medium text-slate-300 outline-none cursor-pointer truncate transition-colors"
                    >
                      <option value="todos" className="bg-[#0b0f19] text-white">
                        Todos os Projetos ({obrasDoCliente.length})
                      </option>
                      {clienteMacros.map((macro) => {
                        const count = obrasDoCliente.filter(
                          (o) => o.projetoMacroId === macro.id
                        ).length;
                        if (count === 0) return null;
                        return (
                          <option
                            key={macro.id}
                            value={macro.id}
                            className="bg-[#0b0f19] text-white"
                          >
                            {macro.nome} ({count})
                          </option>
                        );
                      })}
                      {avulsasObras.length > 0 && (
                        <option value="__avulsas__" className="bg-[#0b0f19] text-amber-300">
                          Sub-obras Avulsas ({avulsasObras.length})
                        </option>
                      )}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Seletor Agrupado de Sub-obra (<optgroup>) */}
                  <div className="relative">
                    <HardHat className="w-3.5 h-3.5 text-amber-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="sidebar-fase-select"
                      aria-label="Selecionar Sub-obra"
                      value={activeProject?.id || ''}
                      onChange={(e) => {
                        if (e.target.value === '__new_obra__') {
                          onOpenNewProject(
                            activeCliente?.id,
                            selectedMacroFilter !== 'todos' &&
                              selectedMacroFilter !== '__avulsas__'
                              ? selectedMacroFilter
                              : clienteMacros[0]?.id
                          );
                        } else if (e.target.value) {
                          onSelectProject(e.target.value);
                        }
                      }}
                      className="w-full h-8 appearance-none bg-transparent hover:bg-white/[0.03] rounded-md pl-7 pr-6 text-xs font-bold text-white outline-none cursor-pointer truncate"
                    >
                      {filteredGroups.map((group, gIdx) => (
                        <optgroup
                          key={group.macro?.id || `avulsas-${gIdx}`}
                          label={group.macro ? group.macro.nome : 'Sub-obras Avulsas'}
                          className="bg-[#0b0f19] text-slate-400 font-semibold"
                        >
                          {group.obras.map((obra) => (
                            <option
                              key={obra.id}
                              value={obra.id}
                              className="bg-[#0b0f19] text-white font-semibold"
                            >
                              {obra.codigoObra ? `${obra.codigoObra} · ` : ''}
                              {obra.nome}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      <option value="__new_obra__" className="bg-[#0b0f19] text-amber-400">
                        + Nova sub-obra...
                      </option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Rodapé Micro-Telemetria da Sub-obra Ativa */}
                  {activeProject && (
                    <div className="flex items-center justify-between px-1.5 pt-1.5 border-t border-white/[0.05] text-[10px] font-mono text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getStatusDotClass(
                            activeProject.status
                          )}`}
                        />
                        <span className="text-amber-400 font-bold">
                          {activeProject.codigoObra || 'SUB'}
                        </span>
                        <span className="truncate text-slate-400">
                          · {getStatusLabel(activeProject.status)}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 flex-shrink-0">
                        {activeProject.permissaoEdicaoEtapas === false && (
                          <Lock
                            className="w-2.5 h-2.5 text-rose-400/80"
                            aria-label="Etapas travadas"
                          />
                        )}
                        <span>{getObraAvanco(activeProject)}%</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Módulos Exclusivos da Sub-obra Selecionada (Trilho Indentado) */}
                {activeProject && (
                  <div className="space-y-1.5">
                    <div className="px-1 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 truncate">
                        Módulos · {activeProject.codigoObra || activeProject.nome}
                      </span>
                    </div>
                    <div className="ml-2 pl-2 border-l-2 border-amber-400/30 space-y-0.5">
                      {subObraItems.map((it) => renderNavItem(it, true))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ZONA 03: BASE TÉCNICA GLOBAL (RECOLHÍVEL) */}
          <div className="mt-auto px-3 py-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setCadastrosOpen((open) => !open)}
              aria-expanded={cadastrosOpen}
              className="w-full flex items-center justify-between px-1 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300 transition-colors duration-150"
            >
              <span className="flex items-center gap-1.5">
                <Users className="w-3 h-3 text-slate-500" />
                03 · Base Técnica Global
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  cadastrosOpen ? 'rotate-90 text-slate-300' : ''
                }`}
              />
            </button>

            {cadastrosOpen && (
              <div className="mt-1 space-y-0.5">{cadastroItems.map((it) => renderNavItem(it, true))}</div>
            )}
          </div>
        </nav>
      </div>

      {/* Footer Status */}
      <div className="px-3 py-2.5 border-t border-white/[0.06] flex-shrink-0">
        {pendingOfflineCount > 0 ? (
          <button
            type="button"
            onClick={onOpenOfflineQueue}
            className="w-full h-8 flex items-center justify-between px-2.5 rounded-lg bg-amber-400/10 text-amber-300 border border-amber-400/25 hover:bg-amber-400/15 transition-colors duration-150 text-xs font-medium"
            title={`${pendingOfflineCount} registros na fila offline`}
          >
            <span className="flex items-center gap-2">
              <CloudUpload className="w-3.5 h-3.5" />
              Fila Offline
            </span>
            <span className="font-mono text-[11px] tabular-nums">{pendingOfflineCount}</span>
          </button>
        ) : (
          <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
            <span className="flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOnline ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </span>
            <span className="font-mono text-[10px] text-slate-600">HomeLab</span>
          </div>
        )}
      </div>
    </aside>
  );
};
