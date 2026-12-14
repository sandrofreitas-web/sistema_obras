import React, { useMemo, useState } from 'react';
import {
  Store,
  Phone,
  Search,
  TrendingUp,
  CheckCircle2,
  ShieldCheck,
  Building,
  Plus,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Loja, Projeto } from '../types';
import { apiService } from '../services/apiService';
import { obraQueryKeys } from '../hooks/useObraQueries';

interface SuppliersScreenProps {
  lojas: Loja[];
  project: Projeto | null;
  onNavigateTab: (tabId: any) => void;
}

export const SuppliersScreen: React.FC<SuppliersScreenProps> = ({
  lojas,
  project,
  onNavigateTab,
}) => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [showAddForm, setShowAddForm] = useState(false);
  const [nome, setNome] = useState('');
  const [tipoParceiro, setTipoParceiro] = useState('Home Center');
  const [especialidade, setEspecialidade] = useState('');
  const [telefone, setTelefone] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fornecedoresCompletos = useMemo(() => {
    const activeCompras = project?.compras || [];
    return (lojas || []).map((f) => {
      const matchedCompras = activeCompras.filter(
        (c) =>
          (c.fornecedorLoja || '').trim().toLowerCase() === f.nome.trim().toLowerCase() &&
          c.tipoDocumento !== 'devolucao_credito'
      );
      const volumeFaseAtiva = matchedCompras.reduce(
        (acc, c) => acc + Number(c.valorAlocado ?? c.valorTotal ?? 0),
        0
      );
      return {
        ...f,
        tipoParceiro: f.tipoParceiro || 'Fornecedor Geral',
        especialidade: f.especialidade || 'Sem especialidade cadastrada',
        status: f.status || 'Homologado',
        historico2024: Number(f.historico2024 || 0),
        volumeFaseAtiva,
        comprasCountFaseAtiva: matchedCompras.length,
      };
    });
  }, [lojas, project?.compras]);

  const tiposOptions = useMemo(() => {
    const set = new Set<string>();
    fornecedoresCompletos.forEach((f) => set.add(f.tipoParceiro));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [fornecedoresCompletos]);

  const fornecedoresFiltrados = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return fornecedoresCompletos.filter((f) => {
      const matchSearch =
        !q ||
        f.nome.toLowerCase().includes(q) ||
        f.especialidade.toLowerCase().includes(q) ||
        (f.tipoParceiro || '').toLowerCase().includes(q);

      const matchCat =
        selectedCategory === 'todos' ||
        f.tipoParceiro.toLowerCase() === selectedCategory.toLowerCase();

      return matchSearch && matchCat;
    });
  }, [fornecedoresCompletos, searchTerm, selectedCategory]);

  const totalHistorico2024 = fornecedoresCompletos.reduce(
    (acc, f) => acc + f.historico2024,
    0
  );
  const totalVolumeFaseAtiva = fornecedoresCompletos.reduce(
    (acc, f) => acc + f.volumeFaseAtiva,
    0
  );

  const handleCreateFornecedor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!nome.trim()) return;
    setSaving(true);
    try {
      await apiService.createFornecedor({
        nome: nome.trim(),
        tipo_parceiro: tipoParceiro.trim() || 'Fornecedor',
        especialidade: especialidade.trim() || undefined,
        telefone_contato: telefone.trim() || undefined,
      });
      await queryClient.invalidateQueries({ queryKey: obraQueryKeys.fornecedores() });
      setNome('');
      setEspecialidade('');
      setTelefone('');
      setShowAddForm(false);
    } catch (err: any) {
      setErrorMsg(err?.detail || err?.message || 'Erro ao cadastrar fornecedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400/10 text-amber-400 border border-amber-400/20">
              Rede Credenciada · PostgreSQL
            </span>
            <span className="text-xs text-slate-400 font-mono">
              Base Unificada de Fornecedores
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2.5">
            <Store className="w-6 h-6 text-amber-400" />
            <span>Lojas &amp; Fornecedores</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Cadastro real de parceiros comerciais consultado diretamente do banco de dados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowAddForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs self-start md:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Novo Fornecedor</span>
        </button>
      </div>

      {errorMsg && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 flex items-center justify-between text-xs text-rose-200">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreateFornecedor}
          className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 space-y-3"
        >
          <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
            Cadastrar Novo Fornecedor / Loja
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome / Razão Social *"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={tipoParceiro}
              onChange={(e) => setTipoParceiro(e.target.value)}
              placeholder="Tipo (Home Center, Depósito...)"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="Telefone / WhatsApp"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={especialidade}
              onChange={(e) => setEspecialidade(e.target.value)}
              placeholder="Especialidade / Linha de produtos"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 text-xs text-slate-400"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !nome.trim()}
              className="px-4 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar Fornecedor'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Fornecedores no Banco</span>
            <Building className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-slate-100">
            {fornecedoresCompletos.length} parceiro(s)
          </div>
          <div className="text-xs text-emerald-400 mt-2 font-semibold">
            Sincronizado com NFs e Cotações
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Faturado na Fase Ativa</span>
            <TrendingUp className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-black text-blue-400 font-mono tabular-nums">
            R$ {totalVolumeFaseAtiva.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-400 mt-2 truncate">
            {project ? project.nome : 'Nenhuma fase selecionada'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Histórico Base Cadastrada</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums">
            R$ {totalHistorico2024.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            Volume histórico registrado em `fornecedor`
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome ou especialidade..."
            className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 text-xs">
          <button
            onClick={() => setSelectedCategory('todos')}
            className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-colors ${
              selectedCategory === 'todos'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            Todos
          </button>
          {tiposOptions.map((tipo) => (
            <button
              key={tipo}
              onClick={() => setSelectedCategory(tipo)}
              className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-colors ${
                selectedCategory === tipo
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {tipo}
            </button>
          ))}
        </div>
      </div>

      {fornecedoresFiltrados.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-2xl">
          Nenhum fornecedor encontrado para o filtro selecionado.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {fornecedoresFiltrados.map((forn) => (
            <div
              key={forn.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-700/50 mb-1.5">
                      {forn.tipoParceiro}
                    </span>
                    <h3 className="text-base font-black text-slate-900 dark:text-slate-100 tracking-tight leading-snug">
                      {forn.nome}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    {forn.status}
                  </span>
                </div>

                <p className="text-xs text-slate-400 mb-4 leading-relaxed">{forn.especialidade}</p>

                <div className="space-y-1.5 text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800/60 mb-4">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span>{forn.telefone || 'Contato não informado'}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs mb-4">
                  <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                      Histórico Cadastrado
                    </span>
                    <span className="font-bold text-slate-200 font-mono tabular-nums">
                      R$ {forn.historico2024.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                      Fase Atual ({forn.comprasCountFaseAtiva} NF)
                    </span>
                    <span
                      className={`font-bold font-mono tabular-nums ${
                        forn.volumeFaseAtiva > 0 ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      R$ {forn.volumeFaseAtiva.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  onClick={() => onNavigateTab('catalogo')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 transition-colors"
                >
                  Ver Insumos
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
