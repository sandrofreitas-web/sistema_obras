import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { TabType } from './Navigation';
import { Cliente, ItemFilaOffline, Projeto, ProjetoMacro } from '../types';

interface SidebarProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  activeProject: Projeto | null;
  activeCliente?: Cliente | null;
  activeProjetoMacro?: ProjetoMacro | null;
  clientes: Cliente[];
  obrasDoCliente: Projeto[];
  onSelectCliente: (clienteId: string) => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  isOnline: boolean;
  offlineQueue: ItemFilaOffline[];
  onOpenOfflineQueue: () => void;
}

interface NavItem {
  id: TabType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
}

const COMMON_TAB_IDS: TabType[] = ['clientes', 'catalogo', 'fornecedores', 'taxonomia'];

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  activeProject,
  activeCliente,
  clientes,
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

  useEffect(() => {
    if (COMMON_TAB_IDS.includes(currentTab)) {
      setCadastrosOpen(true);
    }
  }, [currentTab]);

  const pendingOfflineCount = offlineQueue.filter(
    (q) => q.status === 'pendente' || q.status === 'erro'
  ).length;

  const clienteItems: NavItem[] = [
    {
      id: 'cockpit',
      label: 'Visão Geral',
      icon: LayoutDashboard,
      title: 'Portfólio consolidado de clientes, projetos e obras',
    },
    {
      id: 'repositorio_nfs',
      label: 'Notas Fiscais',
      icon: FileStack,
      title: 'Repositório único de NFs do cliente, créditos e rateio entre fases',
    },
  ];

  const faseItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Resumo',
      icon: Building2,
      title: 'Visão físico-financeira da fase ativa',
    },
    {
      id: 'orcamento',
      label: 'Orçamento',
      icon: Calculator,
      title: 'Orçamento analítico (WBS), cenários e composição',
    },
    {
      id: 'execucao',
      label: 'Compras',
      icon: TrendingUp,
      title: 'Compras, notas rateadas e desembolso desta fase',
    },
    {
      id: 'etapas',
      label: 'Cronograma',
      icon: Hammer,
      title: 'Etapas físicas e diário de obra (RDO)',
    },
    {
      id: 'canteiro',
      label: 'Canteiro',
      icon: HardHat,
      title: 'Painel operacional de campo e recebimentos',
    },
    {
      id: 'plantas',
      label: 'Plantas',
      icon: FileText,
      title: 'Pranchas técnicas, revisões e áreas',
    },
    {
      id: 'obra_controles',
      label: 'Dados da Obra',
      icon: SlidersHorizontal,
      title: 'Parâmetros, responsáveis, tetos e contingência',
    },
  ];

  const cadastroItems: NavItem[] = [
    {
      id: 'clientes',
      label: 'Clientes',
      icon: Users,
      title: 'Cadastro de clientes e contratantes',
    },
    {
      id: 'catalogo',
      label: 'Catálogo',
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
      label: 'SINAPI',
      icon: ListTree,
      title: 'Taxonomia técnica e referências SINAPI',
    },
  ];

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = currentTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        title={item.title}
        className={`group relative w-full h-8 flex items-center gap-2.5 px-2.5 rounded-lg text-[13px] transition-colors duration-150 active:scale-[0.98] ${
          isActive
            ? 'bg-white/[0.07] text-white font-semibold'
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] font-medium'
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-amber-400" />
        )}
        <Icon
          className={`w-[15px] h-[15px] flex-shrink-0 transition-colors duration-150 ${
            isActive ? 'text-amber-400' : 'text-slate-500 group-hover:text-slate-300'
          }`}
        />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="w-60 bg-[#060911] border-r border-white/[0.06] flex flex-col justify-between z-30 select-none flex-shrink-0 h-full">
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
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">v3.2</span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 custom-scrollbar">
          {/* SEÇÃO 1: CLIENTE */}
          <div>
            <label
              htmlFor="sidebar-cliente-select"
              className="block px-1 mb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500"
            >
              Cliente
            </label>
            <div className="relative mb-2">
              <Building2 className="w-3.5 h-3.5 text-amber-400/80 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                className="w-full h-8 appearance-none bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] focus:border-amber-400/50 rounded-lg pl-8 pr-7 text-xs font-semibold text-white outline-none cursor-pointer truncate transition-colors duration-150"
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
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="space-y-0.5">{clienteItems.map(renderNavItem)}</div>
          </div>

          {/* SEÇÃO 2: FASE / OBRA */}
          <div className="mt-4 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between px-1 mb-1.5">
              <label
                htmlFor="sidebar-fase-select"
                className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500"
              >
                Fase / Obra
              </label>
              <button
                type="button"
                onClick={onOpenNewProject}
                title="Nova Fase / Obra"
                className="p-0.5 rounded text-slate-500 hover:text-amber-400 hover:bg-white/[0.05] transition-colors duration-150"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative mb-2">
              <select
                id="sidebar-fase-select"
                value={activeProject?.id || ''}
                onChange={(e) => {
                  if (e.target.value === '__new_obra__') {
                    onOpenNewProject();
                  } else if (e.target.value) {
                    onSelectProject(e.target.value);
                  }
                }}
                className="w-full h-8 appearance-none bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] focus:border-amber-400/50 rounded-lg pl-2.5 pr-7 text-xs font-medium text-slate-100 outline-none cursor-pointer truncate transition-colors duration-150"
              >
                {obrasDoCliente.length === 0 && (
                  <option value="" className="bg-[#0b0f19] text-slate-400">
                    Nenhuma fase cadastrada
                  </option>
                )}
                {obrasDoCliente.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#0b0f19] text-white">
                    {p.codigoObra ? `${p.codigoObra} · ` : ''}
                    {p.nome}
                  </option>
                ))}
                <option value="__new_obra__" className="bg-[#0b0f19] text-amber-400">
                  + Nova fase / obra...
                </option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {!activeProject ? (
              <div className="px-2 py-2.5 text-xs text-slate-500 space-y-2">
                <p>Sem fases cadastradas para este cliente.</p>
                <button
                  type="button"
                  onClick={onOpenNewProject}
                  className="text-amber-400 hover:text-amber-300 font-semibold transition-colors duration-150"
                >
                  + Criar primeira fase
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">{faseItems.map(renderNavItem)}</div>
            )}
          </div>

          {/* SEÇÃO 3: CADASTROS (RECOLHÍVEL) */}
          <div className="mt-4 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setCadastrosOpen((open) => !open)}
              aria-expanded={cadastrosOpen}
              className="w-full flex items-center justify-between px-1 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300 transition-colors duration-150"
            >
              <span>Cadastros</span>
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  cadastrosOpen ? 'rotate-90 text-slate-300' : ''
                }`}
              />
            </button>

            {cadastrosOpen && (
              <div className="mt-1 space-y-0.5">{cadastroItems.map(renderNavItem)}</div>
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
