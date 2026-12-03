import React from 'react';
import {
  Layers,
  Calculator,
  TrendingUp,
  Hammer,
  ListTree,
  LayoutDashboard,
  FileText,
  HardHat,
  Briefcase,
  Store,
  SlidersHorizontal,
  Users,
  FileStack,
} from 'lucide-react';
import { Cliente, Projeto } from '../types';

export type TabType =
  | 'cockpit'
  | 'repositorio_nfs'
  | 'dashboard'
  | 'obra_controles'
  | 'projetos'
  | 'plantas'
  | 'etapas'
  | 'canteiro'
  | 'orcamento'
  | 'execucao'
  | 'clientes'
  | 'catalogo'
  | 'fornecedores'
  | 'taxonomia';

interface NavigationProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  activeCliente?: Cliente | null;
  activeProject?: Projeto | null;
  clientes?: Cliente[];
  obrasDoCliente?: Projeto[];
  onSelectCliente?: (clienteId: string) => void;
  onSelectProject?: (projectId: string) => void;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
  activeCliente,
  activeProject,
  clientes = [],
  obrasDoCliente = [],
  onSelectCliente,
  onSelectProject,
}) => {
  const tabs = [
    { id: 'cockpit' as TabType, label: 'Cockpit', icon: LayoutDashboard },
    { id: 'repositorio_nfs' as TabType, label: 'NFs Cliente', icon: FileStack },
    { id: 'dashboard' as TabType, label: 'Obra', icon: Briefcase },
    { id: 'obra_controles' as TabType, label: 'Controles', icon: SlidersHorizontal },
    { id: 'plantas' as TabType, label: 'Engenharia', icon: FileText },
    { id: 'etapas' as TabType, label: 'Planej.', icon: Hammer },
    { id: 'canteiro' as TabType, label: 'Canteiro', icon: HardHat },
    { id: 'orcamento' as TabType, label: 'Orçamento', icon: Calculator },
    { id: 'execucao' as TabType, label: 'Compras Fase', icon: TrendingUp },
    { id: 'clientes' as TabType, label: 'Clientes', icon: Users },
    { id: 'catalogo' as TabType, label: 'Catálogo', icon: Layers },
    { id: 'fornecedores' as TabType, label: 'Lojas', icon: Store },
    { id: 'taxonomia' as TabType, label: 'SINAPI', icon: ListTree },
  ];

  return (
    <div className="bg-[#090d16] border-t border-slate-800 fixed bottom-0 left-0 right-0 z-30 md:hidden shadow-lg">
      {clientes.length > 0 && onSelectCliente && onSelectProject && (
        <div className="px-2 pt-1.5 pb-1 border-b border-slate-800/70 flex items-center gap-1.5 text-[10px]">
          <select
            value={activeCliente?.id || ''}
            onChange={(e) => e.target.value && onSelectCliente(e.target.value)}
            className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-md px-1.5 py-1 text-amber-300 font-bold truncate outline-none"
          >
            {clientes.map((c) => (
              <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                {c.nome}
              </option>
            ))}
          </select>
          <select
            value={activeProject?.id || ''}
            onChange={(e) => e.target.value && onSelectProject(e.target.value)}
            className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-md px-1.5 py-1 text-slate-100 font-semibold truncate outline-none"
          >
            {obrasDoCliente.length === 0 && (
              <option value="">Sem fases</option>
            )}
            {obrasDoCliente.map((o) => (
              <option key={o.id} value={o.id} className="bg-slate-900 text-white">
                {o.codigoObra ? `[${o.codigoObra}] ` : ''}{o.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex overflow-x-auto no-scrollbar py-1.5 px-2 justify-between gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center min-w-[62px] py-1.5 px-2 rounded-lg transition-all active:scale-95 ${
                isActive
                  ? 'bg-amber-400 text-slate-950 font-black'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-slate-400'}`} />
              <span className="text-[10px] mt-0.5 leading-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
