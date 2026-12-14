import React, { useMemo, useState } from 'react';
import {
  Building2,
  FolderKanban,
  HardHat,
  Plus,
  Search,
  FileText,
  Hammer,
  Calculator,
  TrendingUp,
  SlidersHorizontal,
  ArrowUpRight,
  Users,
  CheckCircle2,
  Clock,
  PauseCircle,
  FileStack,
  Wrench,
  Edit3,
} from 'lucide-react';
import { Cliente, Projeto, ProjetoMacro } from '../types';
import { TabType } from './Navigation';
import { getCompraSignedValue } from '../utils/paymentSchedule';
import { calcAvancoFisicoObra } from '../utils/etapasUtils';

interface CockpitScreenProps {
  clientes: Cliente[];
  projetosMacro: ProjetoMacro[];
  obras: Projeto[];
  activeObraId: string | null;
  onSelectObraAndNavigate: (obraId: string, tab: TabType) => void;
  onOpenNewObra: (clienteId?: string, projetoMacroId?: string) => void;
  onCreateProjetoMacro: (macro: Omit<ProjetoMacro, 'id' | 'criadoEm'>) => void;
  onUpdateProjetoMacro?: (macro: ProjetoMacro) => void;
  onNavigateTab: (tab: TabType) => void;
  onOpenClienteRepoNfs?: (clienteId: string) => void;
}

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

export const CockpitScreen: React.FC<CockpitScreenProps> = ({
  clientes,
  projetosMacro,
  obras,
  activeObraId,
  onSelectObraAndNavigate,
  onOpenNewObra,
  onCreateProjetoMacro,
  onUpdateProjetoMacro,
  onNavigateTab,
  onOpenClienteRepoNfs,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClienteFilter, setSelectedClienteFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<string>('todos');

  // Modal rápido de Novo/Editar Projeto (agrupador de obras)
  const [isNewMacroOpen, setIsNewMacroOpen] = useState(false);
  const [editingMacroId, setEditingMacroId] = useState<string | null>(null);
  const [macroClienteId, setMacroClienteId] = useState<string>(clientes[0]?.id || '');
  const [macroNome, setMacroNome] = useState('');
  const [macroDesc, setMacroDesc] = useState('');

  const getObraFinancials = (obra: Projeto) => {
    const teto =
      (obra.orcamentoMaoObra || 0) + (obra.orcamentoMateriais || 0) > 0
        ? (obra.orcamentoMaoObra || 0) + (obra.orcamentoMateriais || 0)
        : obra.orcamentoTeto || 0;
    const realizado =
      obra.totalComprasValor !== undefined
        ? obra.totalComprasValor
        : (obra.compras || []).reduce((acc, c) => acc + getCompraSignedValue(c), 0);
    const avanco = calcAvancoFisicoObra(obra.etapas).percentual;
    const pctGasto = teto > 0 ? Math.min(100, Math.round((realizado / teto) * 100)) : 0;
    return { teto, realizado, saldo: teto - realizado, avanco, pctGasto };
  };

  const portfolioStats = useMemo(() => {
    const totalOrcado = obras.reduce((acc, o) => acc + getObraFinancials(o).teto, 0);
    const totalRealizado = obras.reduce((acc, o) => acc + getObraFinancials(o).realizado, 0);
    const obrasAtivas = obras.filter((o) => o.status === 'em_andamento').length;
    return {
      clientesCount: clientes.length,
      projetosCount: projetosMacro.length,
      obrasCount: obras.length,
      obrasAtivas,
      totalOrcado,
      totalRealizado,
      saldoGlobal: totalOrcado - totalRealizado,
    };
  }, [clientes, projetosMacro, obras]);

  const filteredClientes = useMemo(() => {
    return clientes.filter((c) => {
      if (selectedClienteFilter !== 'todos' && c.id !== selectedClienteFilter) return false;
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      if (c.nome.toLowerCase().includes(q)) return true;
      const clientMacros = projetosMacro.filter((m) => m.clienteId === c.id);
      if (clientMacros.some((m) => m.nome.toLowerCase().includes(q))) return true;
      const clientObras = obras.filter((o) => o.clienteId === c.id);
      return clientObras.some(
        (o) =>
          o.nome.toLowerCase().includes(q) ||
          (o.codigoObra || '').toLowerCase().includes(q)
      );
    });
  }, [clientes, projetosMacro, obras, selectedClienteFilter, searchTerm]);

  const obrasSemProjeto = useMemo(() => {
    return obras.filter((o) => !o.projetoMacroId || !projetosMacro.some((m) => m.id === o.projetoMacroId));
  }, [obras, projetosMacro]);

  const renderStatusBadge = (status: Projeto['status']) => {
    switch (status) {
      case 'em_andamento':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Em Andamento
          </span>
        );
      case 'planejamento':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-400 border border-sky-500/20">
            <Clock className="w-3 h-3" />
            Planejamento
          </span>
        );
      case 'concluido':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700/40 text-slate-300 border border-slate-600/30">
            <CheckCircle2 className="w-3 h-3" />
            Concluída
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <PauseCircle className="w-3 h-3" />
            Pausada
          </span>
        );
    }
  };

  const renderObraRow = (obra: Projeto) => {
    const fin = getObraFinancials(obra);
    const isActive = obra.id === activeObraId;
    const isOverBudget = fin.teto > 0 && fin.realizado > fin.teto;

    return (
      <div
        key={obra.id}
        className={`rounded-xl border p-4 transition-all ${
          isActive
            ? 'bg-[#0f172a]/90 border-amber-400/50'
            : 'bg-[#060911]/80 border-slate-800/80 hover:border-slate-700'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Identificação e Características da Obra */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {obra.codigoObra && (
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-amber-400 border border-slate-700/80">
                  {obra.codigoObra}
                </span>
              )}
              <button
                onClick={() => onSelectObraAndNavigate(obra.id, 'dashboard')}
                className="text-sm font-extrabold text-white hover:text-amber-400 transition-colors text-left truncate"
              >
                {obra.nome}
              </button>
              {renderStatusBadge(obra.status)}
              {isActive && (
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black">
                  Selecionada
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              {obra.tipoObra && <span>Tipo: <strong className="text-slate-300 font-medium">{obra.tipoObra}</strong></span>}
              {obra.mestreObra && <span>Mestre: <strong className="text-slate-300 font-medium">{obra.mestreObra}</strong></span>}
              <span className="font-mono tabular-nums">Área: <strong className="text-slate-300">{obra.areaTotalM2} m²</strong></span>
              <span className="font-mono tabular-nums">Contingência: <strong className="text-slate-300">{obra.contingenciaPercent}%</strong></span>
            </div>
          </div>

          {/* Telemetria Físico-Financeira */}
          <div className="grid grid-cols-3 gap-4 lg:w-[380px] flex-shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800/80 pt-3 lg:pt-0 lg:pl-4">
            <div>
              <span className="text-[10px] font-mono uppercase text-slate-500 block">Teto Orçado</span>
              <span className="text-xs font-mono font-bold text-slate-200 tabular-nums">
                {formatBRL(fin.teto)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-slate-500 block">Realizado NFs</span>
              <span
                className={`text-xs font-mono font-bold tabular-nums ${
                  isOverBudget ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {formatBRL(fin.realizado)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-slate-500 block">Físico</span>
              <div className="flex items-center gap-2 mt-0.5">
                <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full"
                    style={{ width: `${fin.avanco}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono font-bold text-amber-400 tabular-nums">
                  {fin.avanco}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Acessos Diretos às Áreas da Obra */}
        <div className="mt-3 pt-3 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'obra_controles')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-amber-400" />
              Controles
            </button>
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'plantas')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <FileText className="w-3 h-3 text-sky-400" />
              Engenharia
            </button>
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'etapas')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <Hammer className="w-3 h-3 text-emerald-400" />
              Planejamento
            </button>
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'orcamento')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <Calculator className="w-3 h-3 text-amber-400" />
              Orçamentos
            </button>
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'servicos')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <Wrench className="w-3 h-3 text-sky-400" />
              Serviços
            </button>
            <button
              onClick={() => onSelectObraAndNavigate(obra.id, 'execucao')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            >
              <TrendingUp className="w-3 h-3 text-rose-400" />
              Compras
            </button>
          </div>

          <button
            onClick={() => onSelectObraAndNavigate(obra.id, 'dashboard')}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95"
          >
            <span>Abrir Obra</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const handleSaveMacro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!macroNome.trim() || !macroClienteId) return;
    if (editingMacroId && onUpdateProjetoMacro) {
      const existing = projetosMacro.find((m) => m.id === editingMacroId);
      if (existing) {
        onUpdateProjetoMacro({
          ...existing,
          clienteId: macroClienteId,
          nome: macroNome.trim(),
          descricao: macroDesc.trim() || undefined,
        });
      }
    } else {
      onCreateProjetoMacro({
        clienteId: macroClienteId,
        nome: macroNome.trim(),
        descricao: macroDesc.trim() || undefined,
        status: 'em_andamento',
      });
    }
    setEditingMacroId(null);
    setMacroNome('');
    setMacroDesc('');
    setIsNewMacroOpen(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Cabeçalho do Cockpit */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
            Visão Executiva · Portfólio Multi-Cliente
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight mt-1">
            Cockpit de Distribuição — Cliente / Projeto / Obras
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Cada projeto agrupa suas obras com áreas isoladas de Engenharia, Planejamento, Orçamentos e Compras.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigateTab('clientes')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-sky-400" />
            Gerenciar Clientes
          </button>
          <button
            onClick={() => {
              setEditingMacroId(null);
              setMacroNome('');
              setMacroDesc('');
              setMacroClienteId(clientes[0]?.id || '');
              setIsNewMacroOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition-colors"
          >
            <FolderKanban className="w-3.5 h-3.5 text-amber-400" />
            + Novo Projeto
          </button>
          <button
            onClick={() => onOpenNewObra(clientes[0]?.id, projetosMacro[0]?.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            Nova Obra
          </button>
        </div>
      </div>

      {/* KPIs Globais do Portfólio */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Estrutura Ativa
          </span>
          <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
            {portfolioStats.clientesCount}{' '}
            <span className="text-xs font-sans font-medium text-slate-400">clientes</span> ·{' '}
            {portfolioStats.obrasCount}{' '}
            <span className="text-xs font-sans font-medium text-slate-400">obras</span>
          </div>
          <span className="text-[11px] text-emerald-400 font-medium mt-1 block">
            {portfolioStats.obrasAtivas} em execução ativa
          </span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Teto Orçado Global
          </span>
          <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
            {formatBRL(portfolioStats.totalOrcado)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Soma de todas as obras
          </span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Realizado Global (NFs)
          </span>
          <div className="text-2xl font-black text-amber-400 font-mono tabular-nums mt-1">
            {formatBRL(portfolioStats.totalRealizado)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Compras e medições auditadas
          </span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Saldo Disponível Global
          </span>
          <div
            className={`text-2xl font-black font-mono tabular-nums mt-1 ${
              portfolioStats.saldoGlobal >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatBRL(portfolioStats.saldoGlobal)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Margem consolidada do portfólio
          </span>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-3 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cliente, projeto ou código/nome da obra..."
            className="w-full bg-[#060911] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/60"
          />
        </div>
        <select
          value={selectedClienteFilter}
          onChange={(e) => setSelectedClienteFilter(e.target.value)}
          className="bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none"
        >
          <option value="todos">Todos os Clientes</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none"
        >
          <option value="todos">Todos os Status</option>
          <option value="em_andamento">Em Andamento</option>
          <option value="planejamento">Planejamento</option>
          <option value="concluido">Concluída</option>
          <option value="pausado">Pausada</option>
        </select>
      </div>

      {/* Árvore Cliente -> Projeto -> Obras */}
      <div className="space-y-5">
        {filteredClientes.map((cliente) => {
          const clientMacros = projetosMacro.filter((m) => m.clienteId === cliente.id);
          const clientObras = obras.filter((o) => o.clienteId === cliente.id);
          const clientOrcado = clientObras.reduce((acc, o) => acc + getObraFinancials(o).teto, 0);
          const clientRealizado = clientObras.reduce(
            (acc, o) => acc + getObraFinancials(o).realizado,
            0
          );

          return (
            <section
              key={cliente.id}
              className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl overflow-hidden"
            >
              {/* Cabeçalho do Cliente */}
              <div className="p-4 sm:p-5 bg-[#090d16] border-b border-slate-800/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-5 h-5 text-amber-400" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black text-white">{cliente.nome}</h2>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {cliente.tipo}
                      </span>
                      {cliente.cidade && (
                        <span className="text-[11px] text-slate-400">{cliente.cidade}</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {clientMacros.length} projeto(s) · {clientObras.length} obra(s) vinculada(s)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 sm:gap-5 text-right">
                  {onOpenClienteRepoNfs && (
                    <button
                      onClick={() => onOpenClienteRepoNfs(cliente.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-amber-400 hover:text-slate-950 text-amber-400 border border-amber-400/30 transition-colors"
                    >
                      <FileStack className="w-3.5 h-3.5" />
                      Repositório de NFs & Split
                    </button>
                  )}
                  <div>
                    <span className="text-[10px] font-mono uppercase text-slate-500 block">
                      Orçado Cliente
                    </span>
                    <span className="text-sm font-mono font-bold text-white tabular-nums">
                      {formatBRL(clientOrcado)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-slate-500 block">
                      Realizado
                    </span>
                    <span className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                      {formatBRL(clientRealizado)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Projetos do Cliente */}
              <div className="p-4 sm:p-5 space-y-5">
                {clientMacros.length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-slate-800 rounded-xl text-xs text-slate-400">
                    Nenhum projeto cadastrado para este cliente ainda.
                  </div>
                ) : (
                  clientMacros.map((macro) => {
                    const macroObras = clientObras.filter((o) => {
                      if (o.projetoMacroId !== macro.id) return false;
                      if (statusFilter !== 'todos' && o.status !== statusFilter) return false;
                      return true;
                    });

                    return (
                      <div key={macro.id} className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800/60">
                          <div className="flex items-center gap-2">
                            <FolderKanban className="w-4 h-4 text-amber-400 flex-shrink-0" />
                            <h3 className="text-sm font-bold text-slate-100">{macro.nome}</h3>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                              {macroObras.length} obra(s)
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {onUpdateProjetoMacro && (
                              <button
                                onClick={() => {
                                  setEditingMacroId(macro.id);
                                  setMacroClienteId(macro.clienteId);
                                  setMacroNome(macro.nome);
                                  setMacroDesc(macro.descricao || '');
                                  setIsNewMacroOpen(true);
                                }}
                                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors"
                                title="Editar Projeto Agrupador"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => onOpenNewObra(cliente.id, macro.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-800 transition-colors self-start sm:self-auto"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Adicionar Obra neste Projeto
                            </button>
                          </div>
                        </div>

                        {macroObras.length === 0 ? (
                          <div className="text-xs text-slate-500 py-3 px-4 rounded-xl bg-[#060911] border border-slate-800/60">
                            Nenhuma obra corresponde ao filtro atual neste projeto.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {macroObras.map((obra) => renderObraRow(obra))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}

        {/* Obras sem vínculo de Projeto Macro (compatibilidade) */}
        {obrasSemProjeto.length > 0 && (
          <section className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <HardHat className="w-4 h-4 text-slate-400" />
              <h3 className="text-sm font-bold text-slate-200">
                Obras Avulsas / Sem Projeto Agrupador
              </h3>
            </div>
            <div className="space-y-3">
              {obrasSemProjeto
                .filter((o) => statusFilter === 'todos' || o.status === statusFilter)
                .map((obra) => renderObraRow(obra))}
            </div>
          </section>
        )}
      </div>

      {/* Modal Rápido: Novo Projeto (Agrupador de Obras) */}
      {isNewMacroOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMacro}
            className="bg-[#0b0f19] border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div>
              <span className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                {editingMacroId ? 'Editar Projeto do Cliente' : 'Novo Projeto do Cliente'}
              </span>
              <h3 className="text-base font-black text-white mt-0.5">
                {editingMacroId ? 'Editar Projeto Agrupador' : 'Criar Projeto Agrupador de Obras'}
              </h3>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Cliente
                </label>
                <select
                  value={macroClienteId}
                  onChange={(e) => setMacroClienteId(e.target.value)}
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  required
                >
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Nome do Projeto
                </label>
                <input
                  type="text"
                  value={macroNome}
                  onChange={(e) => setMacroNome(e.target.value)}
                  placeholder="Ex: Expansão Predial 2027"
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Descrição
                </label>
                <textarea
                  value={macroDesc}
                  onChange={(e) => setMacroDesc(e.target.value)}
                  rows={2}
                  placeholder="Escopo geral do projeto que agrupará as obras..."
                  className="w-full bg-[#060911] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsNewMacroOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950"
              >
                Criar Projeto
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
