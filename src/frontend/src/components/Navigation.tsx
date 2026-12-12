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
  Wrench,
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
  | 'servicos'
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
  const tabs: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string }>; group: 'cliente' | 'subobra' | 'sistema' }> = [
    { id: 'cockpit', label: 'Cockpit', icon: LayoutDashboard, group: 'cliente' },
    { id: 'clientes', label: 'Clientes', icon: Users, group: 'cliente' },
    { id: 'repositorio_nfs', label: 'NFs Cliente', icon: FileStack, group: 'cliente' },
    { id: 'dashboard', label: 'Obra', icon: Briefcase, group: 'subobra' },
    { id: 'orcamento', label: 'Orçamento', icon: Calculator, group: 'subobra' },
    { id: 'servicos', label: 'Serviços', icon: Wrench, group: 'subobra' },
    { id: 'execucao', label: 'Compras Fase', icon: TrendingUp, group: 'subobra' },
    { id: 'etapas', label: 'Planej.', icon: Hammer, group: 'subobra' },
    { id: 'canteiro', label: 'Canteiro', icon: HardHat, group: 'subobra' },
    { id: 'plantas', label: 'Engenharia', icon: FileText, group: 'subobra' },
    { id: 'obra_controles', label: 'Controles', icon: SlidersHorizontal, group: 'subobra' },
    { id: 'catalogo', label: 'Catálogo', icon: Layers, group: 'sistema' },
    { id: 'fornecedores', label: 'Lojas', icon: Store, group: 'sistema' },
    { id: 'taxonomia', label: 'SINAPI', icon: ListTree, group: 'sistema' },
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
        {tabs.map((tab, index) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          const prevGroup = index > 0 ? tabs[index - 1].group : tab.group;
          const showDivider = index > 0 && prevGroup !== tab.group;
          return (
            <React.Fragment key={tab.id}>
              {showDivider && (
                <div className="w-[1px] h-6 bg-slate-800 self-center mx-0.5 flex-shrink-0" />
              )}
              <button
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex flex-col items-center justify-center min-w-[62px] py-1.5 px-2 rounded-lg transition-all active:scale-95 ${
                  isActive
                    ? 'bg-amber-400 text-slate-950 font-black'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-slate-400'}`} />
                <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{tab.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
