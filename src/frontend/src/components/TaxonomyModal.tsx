import React, { useMemo, useState } from 'react';
import {
  ListTree,
  Plus,
  Trash2,
  Search,
  Tag,
  Building,
  Layers,
  Droplets,
  Zap,
  Bath,
  Hammer,
  Maximize2,
  Paintbrush,
  Trash,
  ChevronDown,
  ChevronRight,
  DoorOpen,
  Package,
  Edit3,
  Check,
  X,
  AlertTriangle,
} from 'lucide-react';
import { TaxonomiaArvoreItem, TaxonomiaCategoriaApi } from '../types';
import { useTaxonomia, useTaxonomiaMutations } from '../hooks/useObraQueries';

interface TaxonomyModalProps {
  onTaxonomiaUpdated?: () => void;
}

const getGroupIcon = (classeNome: string) => {
  const norm = classeNome.toLowerCase();
  if (norm.includes('bruto') || norm.includes('estrutura'))
    return <Building className="w-4 h-4 text-amber-400" />;
  if (norm.includes('revestimento'))
    return <Layers className="w-4 h-4 text-emerald-400" />;
  if (norm.includes('hidr'))
    return <Droplets className="w-4 h-4 text-sky-400" />;
  if (norm.includes('elét') || norm.includes('elet'))
    return <Zap className="w-4 h-4 text-yellow-400" />;
  if (norm.includes('louça') || norm.includes('metal'))
    return <Bath className="w-4 h-4 text-cyan-400" />;
  if (norm.includes('marmor') || norm.includes('divisór'))
    return <Hammer className="w-4 h-4 text-stone-400" />;
  if (norm.includes('esquadria') || norm.includes('vidra'))
    return <DoorOpen className="w-4 h-4 text-indigo-400" />;
  if (norm.includes('gesso') || norm.includes('forro') || norm.includes('drywall'))
    return <Maximize2 className="w-4 h-4 text-teal-400" />;
  if (norm.includes('pint'))
    return <Paintbrush className="w-4 h-4 text-rose-400" />;
  if (norm.includes('caçamb') || norm.includes('entulho') || norm.includes('prelim'))
    return <Trash className="w-4 h-4 text-orange-400" />;
  if (norm.includes('diversos'))
    return <Package className="w-4 h-4 text-violet-400" />;
  return <Tag className="w-4 h-4 text-slate-400" />;
};

const UNIDADES_PADRAO = ['un', 'm²', 'm', 'm³', 'cx', 'kg', 'saco', 'litro', 'lata', 'rolo', 'par', 'peça'];

export const TaxonomyModal: React.FC<TaxonomyModalProps> = ({ onTaxonomiaUpdated }) => {
  const { data: taxBundle, isLoading, isError, error, refetch } = useTaxonomia();
  const { createCategoria, updateCategoria, deleteCategoria } = useTaxonomiaMutations();

  const arvore: TaxonomiaArvoreItem[] = taxBundle?.arvore || [];

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('todos');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<number, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  // Formulário de nova categoria (Nível 2)
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newClasseId, setNewClasseId] = useState<number>(0);
  const [newSubgrupo, setNewSubgrupo] = useState('');
  const [newTipo, setNewTipo] = useState('');
  const [newUnidade, setNewUnidade] = useState('un');
  const [newFator, setNewFator] = useState('1');

  // Edição inline de categoria (Nível 2)
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editClasseId, setEditClasseId] = useState<number>(0);
  const [editSubgrupo, setEditSubgrupo] = useState('');
  const [editTipo, setEditTipo] = useState('');
  const [editUnidade, setEditUnidade] = useState('un');
  const [editFator, setEditFator] = useState('1');

  const toggleGroupCollapse = (classeId: number) => {
    setCollapsedGroups((prev) => ({ ...prev, [classeId]: !prev[classeId] }));
  };

  const totalClasses = arvore.length;
  const totalCategorias = useMemo(
    () => arvore.reduce((acc, cl) => acc + cl.categorias.length, 0),
    [arvore]
  );

  const filteredArvore = useMemo(() => {
    let result = arvore;
    if (selectedClassFilter !== 'todos') {
      result = result.filter((cl) => String(cl.id) === selectedClassFilter);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result
        .map((cl) => {
          const matchClass = cl.nome.toLowerCase().includes(q);
          const filteredCats = cl.categorias.filter(
            (c) =>
              matchClass ||
              c.tipo.toLowerCase().includes(q) ||
              (c.subgrupo || '').toLowerCase().includes(q)
          );
          return {
            ...cl,
            categorias: matchClass ? cl.categorias : filteredCats,
          };
        })
        .filter((cl) => cl.categorias.length > 0 || cl.nome.toLowerCase().includes(q));
    }
    return result;
  }, [arvore, selectedClassFilter, searchTerm]);

  const openAddForm = (presetClasseId?: number) => {
    setActionError(null);
    setNewClasseId(presetClasseId || arvore[0]?.id || 0);
    setNewSubgrupo('');
    setNewTipo('');
    setNewUnidade('un');
    setNewFator('1');
    setIsAddingCategory(true);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (!newClasseId || !newTipo.trim()) return;
    try {
      await createCategoria.mutateAsync({
        classe_id: newClasseId,
        subgrupo: newSubgrupo.trim() || null,
        tipo: newTipo.trim(),
        unidade_padrao: newUnidade.trim() || 'un',
        fator_embalagem_padrao: Math.max(0.001, parseFloat(newFator) || 1),
      });
      setIsAddingCategory(false);
      setNewTipo('');
      setNewSubgrupo('');
      onTaxonomiaUpdated?.();
    } catch (err: any) {
      setActionError(err?.detail || err?.message || 'Não foi possível criar a categoria.');
    }
  };

  const startEditCategory = (cat: TaxonomiaCategoriaApi) => {
    setActionError(null);
    setEditingCatId(cat.id);
    setEditClasseId(cat.classe_id);
    setEditSubgrupo(cat.subgrupo || '');
    setEditTipo(cat.tipo);
    setEditUnidade(cat.unidade_padrao || 'un');
    setEditFator(String(cat.fator_embalagem_padrao ?? 1));
  };

  const handleSaveEditCategory = async (catId: number) => {
    setActionError(null);
    if (!editTipo.trim()) return;
    try {
      await updateCategoria.mutateAsync({
        categoriaId: catId,
        payload: {
          classe_id: editClasseId,
          subgrupo: editSubgrupo.trim() || null,
          tipo: editTipo.trim(),
          unidade_padrao: editUnidade.trim() || 'un',
          fator_embalagem_padrao: Math.max(0.001, parseFloat(editFator) || 1),
        },
      });
      setEditingCatId(null);
      onTaxonomiaUpdated?.();
    } catch (err: any) {
      setActionError(err?.detail || err?.message || 'Erro ao atualizar categoria.');
    }
  };

  const handleDeleteCategory = async (cat: TaxonomiaCategoriaApi) => {
    setActionError(null);
    if (!confirm(`Excluir a categoria "${cat.tipo}"?`)) return;
    try {
      await deleteCategoria.mutateAsync(cat.id);
      onTaxonomiaUpdated?.();
    } catch (err: any) {
      setActionError(
        err?.detail ||
          err?.message ||
          'Não foi possível excluir a categoria (verifique se há materiais vinculados).'
      );
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto p-6 text-xs text-slate-400 font-mono">
        Carregando catálogo canônico de taxonomia do PostgreSQL...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-3xl mx-auto mt-6 bg-rose-950/30 border border-rose-500/40 rounded-2xl p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
        <h2 className="text-sm font-bold text-white">Falha ao carregar Taxonomia</h2>
        <p className="text-xs text-rose-200 font-mono">
          {(error as any)?.detail || (error as any)?.message || 'Erro de comunicação com o servidor.'}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center flex-shrink-0">
            <ListTree className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Taxonomia Única (11 Classes Canônicas &amp; Categorias)
              </h1>
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-400 border border-slate-700">
                PostgreSQL · Fonte Única
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {totalClasses} classes estruturais fixas (ordem do fluxo construtivo) e {totalCategorias} categorias/tipos editáveis de Nível 2.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openAddForm()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-sm transition-all self-start md:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Nova Categoria (Nível 2)</span>
        </button>
      </div>

      {actionError && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Formulário de Nova Categoria */}
      {isAddingCategory && (
        <form
          onSubmit={handleCreateCategory}
          className="bg-slate-900 border border-amber-500/30 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
              Cadastrar Nova Categoria / Tipo (Nível 2)
            </h3>
            <button
              type="button"
              onClick={() => setIsAddingCategory(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Classe Canônica *
              </label>
              <select
                value={newClasseId}
                onChange={(e) => setNewClasseId(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                {arvore.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Subgrupo (opcional)
              </label>
              <input
                type="text"
                value={newSubgrupo}
                onChange={(e) => setNewSubgrupo(e.target.value)}
                placeholder="Ex: Piso, Esquadrias, Fixação"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Tipo / Categoria *
              </label>
              <input
                type="text"
                required
                value={newTipo}
                onChange={(e) => setNewTipo(e.target.value)}
                placeholder="Ex: Janelas e Venezianas"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Unidade Padrão
              </label>
              <select
                value={newUnidade}
                onChange={(e) => setNewUnidade(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                {UNIDADES_PADRAO.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Fator Embalagem
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={newFator}
                onChange={(e) => setNewFator(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddingCategory(false)}
              className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createCategoria.isPending || !newTipo.trim()}
              className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs disabled:opacity-50"
            >
              {createCategoria.isPending ? 'Salvando...' : 'Salvar Categoria'}
            </button>
          </div>
        </form>
      )}

      {/* Barra de Filtro & Busca */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar classe, subgrupo ou categoria..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-amber-400"
          />
        </div>
        <select
          value={selectedClassFilter}
          onChange={(e) => setSelectedClassFilter(e.target.value)}
          className="w-full sm:w-72 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
        >
          <option value="todos">Todas as 11 classes canônicas</option>
          {arvore.map((cl) => (
            <option key={cl.id} value={String(cl.id)}>
              #{cl.ordem} · {cl.nome} ({cl.categorias.length})
            </option>
          ))}
        </select>
      </div>

      {/* Lista das 11 Classes Canônicas */}
      <div className="space-y-3">
        {filteredArvore.map((cl) => {
          const isCollapsed = Boolean(collapsedGroups[cl.id]);
          const bySubgrupo = new Map<string, TaxonomiaCategoriaApi[]>();
          cl.categorias.forEach((c) => {
            const grp = (c.subgrupo || 'Sem subgrupo').trim();
            const arr = bySubgrupo.get(grp) || [];
            arr.push(c);
            bySubgrupo.set(grp, arr);
          });

          return (
            <div
              key={cl.id}
              className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border-b border-slate-800/80">
                <button
                  type="button"
                  onClick={() => toggleGroupCollapse(cl.id)}
                  className="flex items-center gap-2.5 text-left"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-amber-400" />
                  )}
                  {getGroupIcon(cl.nome)}
                  <span className="text-sm font-bold text-white">{cl.nome}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                    ordem {cl.ordem}
                  </span>
                  {cl.eh_diversos && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">
                      Classe Padrão / Provisionável WBS
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-slate-400">
                    {cl.categorias.length} categoria(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => openAddForm(cl.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-amber-300 text-[11px] font-bold transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Categoria</span>
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="p-4 space-y-3">
                  {cl.categorias.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">
                      Nenhuma categoria cadastrada nesta classe.
                    </p>
                  ) : (
                    Array.from(bySubgrupo.entries()).map(([subgrupoLabel, cats]) => (
                      <div key={subgrupoLabel} className="space-y-1.5">
                        {subgrupoLabel !== 'Sem subgrupo' && (
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold px-1">
                            Subgrupo: {subgrupoLabel}
                          </div>
                        )}
                        <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-lg bg-slate-950/50">
                          {cats.map((cat) => {
                            const isEditing = editingCatId === cat.id;
                            return (
                              <div
                                key={cat.id}
                                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                {isEditing ? (
                                  <div className="w-full grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                                    <select
                                      value={editClasseId}
                                      onChange={(e) => setEditClasseId(Number(e.target.value))}
                                      className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                                    >
                                      {arvore.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.nome}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      value={editSubgrupo}
                                      onChange={(e) => setEditSubgrupo(e.target.value)}
                                      placeholder="Subgrupo"
                                      className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                                    />
                                    <input
                                      type="text"
                                      value={editTipo}
                                      onChange={(e) => setEditTipo(e.target.value)}
                                      placeholder="Tipo *"
                                      className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                                    />
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="text"
                                        value={editUnidade}
                                        onChange={(e) => setEditUnidade(e.target.value)}
                                        className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                                        title="Unidade padrão"
                                      />
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={editFator}
                                        onChange={(e) => setEditFator(e.target.value)}
                                        className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                                        title="Fator embalagem"
                                      />
                                    </div>
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        disabled={updateCategoria.isPending}
                                        onClick={() => void handleSaveEditCategory(cat.id)}
                                        className="p-1.5 rounded bg-emerald-500 text-slate-950 font-bold"
                                        title="Salvar"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingCatId(null)}
                                        className="p-1.5 rounded bg-slate-800 text-slate-300"
                                        title="Cancelar"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-semibold text-slate-100 truncate">
                                        {cat.tipo}
                                      </span>
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                                        {cat.unidade_padrao} · fator {cat.fator_embalagem_padrao}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => startEditCategory(cat)}
                                        className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-amber-300"
                                        title="Editar categoria"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deleteCategoria.isPending}
                                        onClick={() => void handleDeleteCategory(cat)}
                                        className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                                        title="Excluir categoria"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
