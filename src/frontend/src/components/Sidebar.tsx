import React from 'react';
import {
  HardHat,
  Calculator,
  Layers,
  TrendingUp,
  Hammer,
  ListTree,
  Wifi,
  WifiOff,
  CloudUpload,
  LayoutDashboard,
  FileText,
  Store,
  SlidersHorizontal,
  Users,
  Building2,
  FolderKanban,
  FileStack,
} from 'lucide-react';
import { TabType } from './Navigation';
import { Cliente, ItemFilaOffline, Projeto, ProjetoMacro } from '../types';

interface SidebarProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  activeProject: Projeto | null;
  activeCliente?: Cliente | null;
  activeProjetoMacro?: ProjetoMacro | null;
  isOnline: boolean;
  offlineQueue: ItemFilaOffline[];
  onOpenOfflineQueue: () => void;
}

interface NavItem {
  id: TabType;
  label: string;
  short: string;
  icon: any;
  desc: string;
  badge?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  activeProject,
  activeCliente,
  activeProjetoMacro,
  isOnline,
  offlineQueue,
  onOpenOfflineQueue,
}) => {
  const pendingOfflineCount = offlineQueue.filter(
    (q) => q.status === 'pendente' || q.status === 'erro'
  ).length;

  const globalItems: NavItem[] = [
    {
      id: 'cockpit',
      label: 'Cockpit Cliente / Obras',
      short: 'Distribuição & Portfólio',
      icon: LayoutDashboard,
      desc: 'Visão consolidada de Clientes, Projetos e Obras',
    },
    {
      id: 'repositorio_nfs',
      label: 'Repositório de NFs',
      short: 'NFs do Cliente & Split',
      icon: FileStack,
      desc: 'Repositório único de notas fiscais por cliente e rateio entre fases',
    },
  ];

  const obraItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Visão da Obra',
      short: 'Cockpit Físico-Financeiro',
      icon: Building2,
      desc: 'Resumo executivo físico-financeiro desta obra',
    },
    {
      id: 'obra_controles',
      label: 'Controles & Dados',
      short: 'Características da Obra',
      icon: SlidersHorizontal,
      desc: 'Parâmetros, responsáveis, teto e contingência',
    },
    {
      id: 'plantas',
      label: 'Engenharia',
      short: 'Plantas, Revisões & Áreas',
      icon: FileText,
      desc: 'Pranchas DWG/PDF, revisões R00/R01 e medidas',
    },
    {
      id: 'etapas',
      label: 'Planejamento',
      short: 'Cronograma Físico & RDO',
      icon: Hammer,
      desc: 'Etapas da obra, avanço físico e diário com fotos',
    },
    {
      id: 'canteiro',
      label: 'Canteiro de Campo',
      short: 'Frentes & Recebimento',
      icon: HardHat,
      desc: 'Painel operacional rápido de campo',
      badge: 'Campo',
    },
    {
      id: 'orcamento',
      label: 'Orçamentos (WBS)',
      short: 'EAP, Cenários & BDI',
      icon: Calculator,
      desc: 'Estrutura analítica de custos da obra',
    },
    {
      id: 'execucao',
      label: 'Compras & NFs',
      short: 'Desembolso & Balcão',
      icon: TrendingUp,
      desc: 'Notas fiscais auditadas e requisições da obra',
    },
  ];

  const commonItems: NavItem[] = [
    {
      id: 'clientes',
      label: 'Clientes',
      short: 'Cadastro Institucional',
      icon: Users,
      desc: 'Gestão global de clientes e contratantes',
    },
    {
      id: 'catalogo',
      label: 'Catálogo de Insumos',
      short: 'Base Global de Preços',
      icon: Layers,
      desc: 'Materiais, embalagens e cotações compartilhadas',
    },
    {
      id: 'fornecedores',
      label: 'Lojas & Fornecedores',
      short: 'Rede Homologada',
      icon: Store,
      desc: 'Depósitos, home centers e parceiros',
    },
    {
      id: 'taxonomia',
      label: 'Taxonomia & SINAPI',
      short: 'Normas & Classes',
      icon: ListTree,
      desc: 'Classificação técnica compartilhada',
    },
  ];

  const renderNavButton = (item: NavItem, compact = false) => {
    const Icon = item.icon;
    const isActive = currentTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => onSelectTab(item.id)}
        className={`w-full flex items-center gap-2.5 px-2.5 ${
          compact ? 'py-1.5' : 'py-2'
        } rounded-xl text-left transition-all active:scale-[0.98] ${
          isActive
            ? 'bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-400/15'
            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
        }`}
        title={item.desc}
      >
        <Icon
          className={`w-4 h-4 flex-shrink-0 ${
            isActive ? 'text-slate-950 stroke-[2.5]' : 'text-slate-400'
          }`}
        />
        <div className="whitespace-nowrap overflow-hidden flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-bold block truncate">{item.label}</span>
            {item.badge && (
              <span
                className={`text-[9px] font-mono px-1.5 py-0.2 rounded font-bold uppercase tracking-tight ${
                  isActive
                    ? 'bg-slate-950 text-amber-400'
                    : 'bg-amber-400/20 text-amber-300'
                }`}
              >
                {item.badge}
              </span>
            )}
          </div>
          <span
            className={`text-[10px] block -mt-0.5 truncate ${
              isActive ? 'text-slate-900/80 font-medium' : 'text-slate-500'
            }`}
          >
            {item.short}
          </span>
        </div>
        {isActive && (
          <span className="w-1.5 h-1.5 rounded-full bg-slate-950 flex-shrink-0" />
        )}
      </button>
    );
  };

  return (
    <aside className="w-64 bg-[#070a12] border-r border-slate-800/80 flex flex-col justify-between z-30 select-none flex-shrink-0 shadow-2xl h-full">
      {/* Top Brand Logo */}
      <div className="flex flex-col flex-1 overflow-hidden">
        <div className="h-[54px] flex items-center px-4 border-b border-slate-800/60 overflow-hidden flex-shrink-0">
          <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black flex-shrink-0 shadow-md shadow-amber-400/20">
            <HardHat className="w-4 h-4 stroke-[2.4]" />
          </div>
          <div className="ml-3 whitespace-nowrap overflow-hidden">
            <span className="font-extrabold text-sm tracking-tight text-white block">
              Obra<span className="text-amber-400">Certa</span>
            </span>
            <span className="text-[9px] font-mono uppercase text-slate-400 font-semibold tracking-wider block -mt-0.5">
              ERP Engenharia
            </span>
          </div>
        </div>

        {/* Stratified Navigation */}
        <nav className="p-2.5 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
          {/* ZONA 1: COCKPIT GLOBAL */}
          <div className="space-y-1">
            <div className="px-2 pt-0.5">
              <span className="text-[9px] font-mono uppercase tracking-widest text-slate-500 font-bold block">
                Portfólio Global
              </span>
            </div>
            <div className="space-y-0.5">
              {globalItems.map((item) => renderNavButton(item))}
            </div>
          </div>

          {/* ZONA 2: ÁREA DA OBRA / PROJETO ATIVO (ISOLADA) */}
          <div className="rounded-2xl bg-[#0b0f19] border border-slate-800/80 p-2 space-y-1.5">
            <div className="px-1.5 pt-0.5 pb-1.5 border-b border-slate-800/70">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-mono uppercase tracking-widest text-amber-400 font-bold flex items-center gap-1">
                  <FolderKanban className="w-3 h-3" />
                  Área da Obra
                </span>
                {activeProject?.codigoObra && (
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700/70 font-bold">
                    {activeProject.codigoObra}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-bold text-slate-100 truncate mt-1">
                {activeProject?.nome || 'Selecione uma obra'}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {activeCliente?.nome || activeProject?.cliente || 'Sem cliente'}
                {activeProjetoMacro ? ` · ${activeProjetoMacro.nome}` : ''}
              </p>
            </div>

            <div className="space-y-0.5">
              {obraItems.map((item) => renderNavButton(item, true))}
            </div>
          </div>

          {/* ZONA 3: ÁREAS COMUNS (SEPARADAS DO PROJETO) */}
          <div className="pt-1 border-t border-slate-800/70 space-y-1">
            <div className="px-2 pt-1">
              <span className="text-[9px] font-mono uppercase tracking-widest text-slate-500 font-bold block">
                Áreas Comuns · Cadastros
              </span>
            </div>
            <div className="space-y-0.5">
              {commonItems.map((item) => renderNavButton(item, true))}
            </div>
          </div>
        </nav>
      </div>

      {/* Bottom Telemetry & Utilities */}
      <div className="p-3 border-t border-slate-800/60 space-y-2 bg-[#06080e] flex-shrink-0">
        {pendingOfflineCount > 0 ? (
          <button
            onClick={onOpenOfflineQueue}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-all animate-pulse"
            title={`${pendingOfflineCount} registros na fila offline`}
          >
            <div className="flex items-center gap-2">
              <CloudUpload className="w-4 h-4" />
              <span className="text-[11px] font-bold">Fila Offline</span>
            </div>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">
              {pendingOfflineCount}
            </span>
          </button>
        ) : (
          <div
            className={`flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] font-medium border ${
              isOnline
                ? 'text-emerald-400 bg-emerald-950/20 border-emerald-800/30'
                : 'text-rose-400 bg-rose-950/20 border-rose-800/30'
            }`}
          >
            <div className="flex items-center gap-2">
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="font-mono text-[10px]">
                {isOnline ? 'Online (HomeLab)' : 'Modo Offline'}
              </span>
            </div>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>
        )}
      </div>
    </aside>
  );
};
