import React from 'react';
import { Projeto, ItemFilaOffline, Cliente, ProjetoMacro } from '../types';
import {
  Plus,
  Printer,
  FileSpreadsheet,
  Lock,
  Unlock,
  ChevronRight,
  RefreshCw,
  LayoutDashboard,
  Layers,
  FileStack,
  Building2,
} from 'lucide-react';
import { TabType } from './Navigation';

interface HeaderProps {
  currentTab: TabType;
  activeProject: Projeto | null;
  activeCliente?: Cliente | null;
  activeProjetoMacro?: ProjetoMacro | null;
  clientes: Cliente[];
  projetosMacro?: ProjetoMacro[];
  projects: Projeto[];
  onSelectCliente: (clienteId: string) => void;
  onSelectProject: (id: string) => void;
  onOpenNewProject: () => void;
  onNavigateTab: (tab: TabType) => void;
  isOnline: boolean;
  offlineQueue: ItemFilaOffline[];
  onOpenOfflineQueue: () => void;
  onOpenAddItem?: () => void;
  onOpenPrintBudget?: () => void;
  onExportCSV?: () => void;
  editModeEnabled?: boolean;
  onToggleEditMode?: (enabled: boolean) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  activeProject,
  activeCliente,
  activeProjetoMacro,
  clientes,
  projetosMacro = [],
  projects,
  onSelectCliente,
  onSelectProject,
  onOpenNewProject,
  onNavigateTab,
  onOpenAddItem,
  onOpenPrintBudget,
  onExportCSV,
  editModeEnabled = true,
  onToggleEditMode,
}) => {
  const isGlobalScope = currentTab === 'cockpit' || currentTab === 'projetos' || currentTab === 'repositorio_nfs';
  const isClientsScope = currentTab === 'clientes';
  const isCommonScope =
    currentTab === 'catalogo' ||
    currentTab === 'fornecedores' ||
    currentTab === 'taxonomia';

  const tabDisplayName: Partial<Record<TabType, string>> = {
    dashboard: 'Resumo Executivo',
    orcamento: 'Orçamento (WBS)',
    servicos: 'Gestão de Serviços',
    execucao: 'Compras da Fase',
    etapas: 'Etapas & Cronograma',
    canteiro: 'Canteiro & RDO',
    plantas: 'Plantas & Revisões',
    obra_controles: 'Dados & Controles',
  };

  const handleForceUpdateApp = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          await reg.unregister();
        }
      }
    } catch (e) {
      console.error('Erro ao limpar cache:', e);
    }
    window.location.reload();
  };

  const statusConfig = (() => {
    switch (activeProject?.status) {
      case 'em_andamento':
        return {
          label: 'Em Andamento',
          cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
          dot: 'bg-emerald-400 animate-pulse',
        };
      case 'planejamento':
        return {
          label: 'Planejamento',
          cls: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
          dot: 'bg-sky-400',
        };
      case 'concluido':
        return {
          label: 'Concluída',
          cls: 'bg-slate-500/10 text-slate-300 border-slate-600/30',
          dot: 'bg-slate-400',
        };
      default:
        return {
          label: 'Pausada',
          cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
          dot: 'bg-amber-400',
        };
    }
  })();

  return (
    <header className="h-[54px] bg-[#090d16] border-b border-slate-800 text-white px-4 flex items-center justify-between sticky top-0 z-20 select-none shadow-sm flex-shrink-0">
      {/* Esquerda: Breadcrumb Hierárquico Persistente (Cliente > Fase/Obra > Escopo) */}
      <div className="flex items-center gap-2 min-w-0">
        {currentTab === 'repositorio_nfs' ? (
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 bg-[#0f172a] border border-slate-700/80 rounded-lg px-2 py-1">
              <Building2 className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
              <select
                value={activeCliente?.id || ''}
                onChange={(e) => e.target.value && onSelectCliente(e.target.value)}
                className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer max-w-[180px] sm:max-w-[240px] truncate"
              >
                {clientes.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 text-amber-300 border border-amber-400/25 text-xs font-bold truncate">
              <FileStack className="w-3.5 h-3.5 flex-shrink-0" />
              Repositório de NFs do Cliente
            </span>
          </div>
        ) : isGlobalScope ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 text-amber-300 border border-amber-400/25 text-xs font-bold">
              <LayoutDashboard className="w-3.5 h-3.5" />
              Cockpit Portfólio
            </span>
            <ChevronRight className="hidden sm:block w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
            <div className="hidden sm:flex items-center gap-1.5 bg-[#0f172a] border border-slate-700/80 rounded-lg px-2 py-1">
              <Building2 className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
              <select
                value={activeCliente?.id || ''}
                onChange={(e) => e.target.value && onSelectCliente(e.target.value)}
                className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer max-w-[200px] truncate"
              >
                {clientes.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : isClientsScope ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 text-amber-300 border border-amber-400/25 text-xs font-bold truncate">
              <Building2 className="w-3.5 h-3.5 flex-shrink-0" />
              Governança · Clientes, Projetos &amp; Sub-obras
            </span>
            {activeCliente && (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-400 truncate max-w-[220px]">
                Ativo: <strong className="text-slate-200">{activeCliente.nome}</strong>
              </span>
            )}
          </div>
        ) : isCommonScope ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 text-slate-200 border border-slate-700 text-xs font-bold">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              Cadastros Comuns · Sistema
            </span>
            {activeCliente && (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-400 truncate max-w-[200px]">
                Cliente ativo: <strong className="text-slate-200">{activeCliente.nome}</strong>
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Seletor de Cliente */}
            <select
              value={activeCliente?.id || ''}
              onChange={(e) => e.target.value && onSelectCliente(e.target.value)}
              title="Cliente ativo"
              className="hidden lg:block bg-[#0f172a] hover:bg-[#162035] border border-slate-700/80 rounded-lg px-2 py-1 text-[11px] font-bold text-amber-300 outline-none cursor-pointer transition-colors truncate max-w-[180px]"
            >
              {clientes.map((c) => (
                <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                  {c.nome}
                </option>
              ))}
            </select>
            <ChevronRight className="hidden lg:block w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
            {activeProjetoMacro && (
              <>
                <span className="hidden xl:inline text-[11px] font-medium text-slate-400 truncate max-w-[160px]">
                  {activeProjetoMacro.nome}
                </span>
                <ChevronRight className="hidden xl:block w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
              </>
            )}

            {/* Seletor Rápido Agrupado de Fase / Sub-obra (apenas do Cliente ativo) */}
            <select
              value={activeProject?.id || ''}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  onOpenNewProject();
                } else if (e.target.value) {
                  onSelectProject(e.target.value);
                }
              }}
              className="bg-[#0f172a] hover:bg-[#162035] border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none cursor-pointer pr-6 transition-colors truncate max-w-[220px] sm:max-w-[280px]"
            >
              {projects.length === 0 && (
                <option value="" className="bg-slate-900 text-slate-400">
                  Nenhuma fase cadastrada
                </option>
              )}
              {(() => {
                const clientMacros = projetosMacro.filter(
                  (m) => !activeCliente?.id || m.clienteId === activeCliente.id
                );
                const seen = new Set<string>();
                const groups = clientMacros
                  .map((macro) => {
                    const list = projects.filter((p) => p.projetoMacroId === macro.id);
                    list.forEach((p) => seen.add(p.id));
                    return { label: macro.nome, list };
                  })
                  .filter((g) => g.list.length > 0);
                const avulsas = projects.filter((p) => !seen.has(p.id));
                if (avulsas.length > 0) {
                  groups.push({ label: 'Sub-obras Avulsas', list: avulsas });
                }
                if (groups.length === 0) {
                  return projects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                      {p.codigoObra ? `[${p.codigoObra}] ` : ''}{p.nome}
                    </option>
                  ));
                }
                return groups.map((g) => (
                  <optgroup key={g.label} label={g.label} className="bg-slate-900 text-slate-400">
                    {g.list.map((p) => (
                      <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                        {p.codigoObra ? `[${p.codigoObra}] ` : ''}{p.nome}
                      </option>
                    ))}
                  </optgroup>
                ));
              })()}
              <option value="__new__" className="bg-slate-900 text-amber-400 font-bold">
                + Nova Fase / Obra...
              </option>
            </select>

            {activeProject && (
              <div className="hidden sm:flex items-center gap-1.5 text-xs ml-1 flex-shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${statusConfig.cls}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} />
                  {statusConfig.label}
                </span>
                {tabDisplayName[currentTab] && (
                  <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] font-semibold text-slate-300 whitespace-nowrap">
                    {tabDisplayName[currentTab]}
                  </span>
                )}
              </div>
            )}
            <button
              onClick={() => onNavigateTab('repositorio_nfs')}
              className="hidden 2xl:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-semibold text-amber-300"
              title="Abrir Repositório de NFs do Cliente"
            >
              <FileStack className="w-3 h-3" />
              <span>NFs do Cliente</span>
            </button>
          </div>
        )}

        <div className="hidden 2xl:block h-5 w-[1px] bg-slate-800 ml-1" />
        <div className="hidden 2xl:flex items-center gap-1.5 text-xs text-slate-400">
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 font-bold">
            SINAPI SP 2026
          </span>
        </div>
      </div>

      {/* Direita: Controles Contextuais */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {!isGlobalScope && !isCommonScope && (Boolean(activeProject) || isClientsScope) && onToggleEditMode && (
          <button
            onClick={() => onToggleEditMode(!editModeEnabled)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
              editModeEnabled
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
            title="Alternar permissão de edição desta obra"
          >
            {editModeEnabled ? (
              <Unlock className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span className="hidden sm:inline text-[11px]">
              {editModeEnabled ? 'Edição Ativa' : 'Somente Leitura'}
            </span>
          </button>
        )}

        {!isGlobalScope && !isCommonScope && !isClientsScope && Boolean(activeProject) && onExportCSV && (
          <button
            onClick={onExportCSV}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            title="Exportar Planilha Orçamentária CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[11px]">CSV</span>
          </button>
        )}

        <button
          onClick={handleForceUpdateApp}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-400 border border-slate-800 transition-colors active:scale-95"
          title="Recarregar versão mais recente e limpar cache PWA"
        >
          <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline text-[11px] font-mono">v3.3</span>
        </button>

        {!isGlobalScope && !isCommonScope && !isClientsScope && Boolean(activeProject) && onOpenPrintBudget && (
          <button
            onClick={onOpenPrintBudget}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            title="Imprimir Relatório ou Gerar PDF Executivo"
          >
            <Printer className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-[11px]">PDF</span>
          </button>
        )}

        {!isGlobalScope && !isCommonScope && !isClientsScope && Boolean(activeProject) && onOpenAddItem && (
          <button
            onClick={onOpenAddItem}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-all shadow-sm active:scale-95"
            title="Incluir Novo Insumo ou Composição nesta obra"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>+ Item WBS</span>
          </button>
        )}
      </div>
    </header>
  );
};
