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
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
}) => {
  const tabs = [
    { id: 'cockpit' as TabType, label: 'Cockpit', icon: LayoutDashboard },
    { id: 'repositorio_nfs' as TabType, label: 'Rep. NFs', icon: FileStack },
    { id: 'dashboard' as TabType, label: 'Obra', icon: Briefcase },
    { id: 'obra_controles' as TabType, label: 'Controles', icon: SlidersHorizontal },
    { id: 'plantas' as TabType, label: 'Engenharia', icon: FileText },
    { id: 'etapas' as TabType, label: 'Planej.', icon: Hammer },
    { id: 'canteiro' as TabType, label: 'Canteiro', icon: HardHat },
    { id: 'orcamento' as TabType, label: 'Orçamento', icon: Calculator },
    { id: 'execucao' as TabType, label: 'Compras', icon: TrendingUp },
    { id: 'clientes' as TabType, label: 'Clientes', icon: Users },
    { id: 'catalogo' as TabType, label: 'Catálogo', icon: Layers },
    { id: 'fornecedores' as TabType, label: 'Lojas', icon: Store },
    { id: 'taxonomia' as TabType, label: 'SINAPI', icon: ListTree },
  ];

  return (
    <div className="bg-[#090d16] border-t border-slate-800 fixed bottom-0 left-0 right-0 z-30 md:hidden shadow-lg">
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
