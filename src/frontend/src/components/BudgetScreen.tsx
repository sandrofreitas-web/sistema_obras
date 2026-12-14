import React, { useEffect, useState, useMemo } from 'react';
import {
  Calculator,
  Plus,
  Trash2,
  Edit2,
  Printer,
  FileSpreadsheet,
  Layers,
  ChevronDown,
  ChevronRight,
  Search,
  Building,
  Tag,
  Droplets,
  Zap,
  Bath,
  Hammer,
  Maximize2,
  Paintbrush,
  Trash,
  CheckCircle2,
  Clock,
  Sparkles,
  ListChecks,
  Sliders,
  TrendingUp,
  Percent,
  Check,
  X,
  FileText,
  Eye,
  RotateCcw,
  Link2,
  RefreshCw,
  DoorOpen,
  Package,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ConciliacaoFaseResponse,
  ConciliacaoItemWbs,
  Projeto,
  ItemProjeto,
  Material,
  TaxonomiaClasse,
} from '../types';
import { apiService } from '../services/apiService';
import { invalidatePhaseQueries } from '../hooks/useObraQueries';
import {
  getActiveCompositionItems,
  isItemActiveInComposition,
  getItemEffectiveTotal,
} from '../utils/budgetComposition';
import { ProjectItemModal } from './ProjectItemModal';
import { WbsItemInspector } from './WbsItemInspector';

interface BudgetScreenProps {
  project: Projeto | null;
  projects?: Projeto[];
  onSelectProject?: (id: string) => void;
  materials: Material[];
  taxonomia: TaxonomiaClasse[];
  onProjectUpdated?: (project: Projeto) => void;
  onOpenCatalog: () => void;
  onOpenPrintBudget: () => void;
  onOpenAddMaterialToRoom?: (ambienteId: string) => void;
  editModeEnabled?: boolean;
  conciliacaoData?: ConciliacaoFaseResponse | null;
  onConciliacaoChanged?: () => void;
}

// Icon helper for groups
const getGroupIcon = (classeNome: string) => {
  const norm = classeNome.toLowerCase();
  if (norm.includes('bruto') || norm.includes('estrutura')) return <Building className="w-4 h-4 text-amber-400" />;
  if (norm.includes('revestimento')) return <Layers className="w-4 h-4 text-emerald-400" />;
  if (norm.includes('hidr')) return <Droplets className="w-4 h-4 text-sky-400" />;
  if (norm.includes('elét') || norm.includes('elet')) return <Zap className="w-4 h-4 text-yellow-400" />;
  if (norm.includes('louça') || norm.includes('metal')) return <Bath className="w-4 h-4 text-cyan-400" />;
  if (norm.includes('marmor') || norm.includes('divisór')) return <Hammer className="w-4 h-4 text-stone-300" />;
  if (norm.includes('esquadria') || norm.includes('vidra')) return <DoorOpen className="w-4 h-4 text-indigo-400" />;
  if (norm.includes('gesso') || norm.includes('forro') || norm.includes('drywall')) return <Maximize2 className="w-4 h-4 text-teal-400" />;
  if (norm.includes('pint')) return <Paintbrush className="w-4 h-4 text-rose-400" />;
  if (norm.includes('caçamb') || norm.includes('entulho') || norm.includes('prelim')) return <Trash className="w-4 h-4 text-orange-400" />;
  if (norm.includes('diversos')) return <Package className="w-4 h-4 text-violet-400" />;
  return <Tag className="w-4 h-4 text-slate-400" />;
};

// Formatação brasileira pt-BR
const formatCurrencyBR = (val: number): string => {
  return (val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

const formatNumberBR = (val: number): string => {
  return (val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const BudgetScreen: React.FC<BudgetScreenProps> = ({
  project,
  projects,
  onSelectProject,
  materials,
  taxonomia,
  onProjectUpdated,
  onOpenCatalog,
  onOpenPrintBudget,
  editModeEnabled = true,
  conciliacaoData = null,
  onConciliacaoChanged,
}) => {
  const queryClient = useQueryClient();
  if (!project) {
    return (
      <div className="py-16 text-center text-slate-400">
        <p>Nenhum projeto de obra selecionado.</p>
      </div>
    );
  }

  // Active scenario is the primary budget container
  const currentScenario =
    project.cenarios.find((c) => c.id === project.cenarioAtivoId) || project.cenarios[0];

  const rawItems = currentScenario?.itens || [];
  const items = useMemo(() => getActiveCompositionItems(rawItems), [rawItems]);
  const returnedCount = rawItems.length - items.length;
  const [showReturnedHistory, setShowReturnedHistory] = useState(false);

  // Sub-aba ativa dentro da visão de Orçamento
  const [subTab, setSubTab] = useState<'wbs' | 'proposta' | 'compras' | 'conciliacao'>('wbs');

  // Estado da Conciliação Orçamento x Compras da Fase
  const [conciliacaoLocal, setConciliacaoLocal] = useState<ConciliacaoFaseResponse | null>(conciliacaoData);
  const conciliacao = conciliacaoData || conciliacaoLocal;
  const [loadingConciliacao, setLoadingConciliacao] = useState(false);
  const [selectedWbsLinkMap, setSelectedWbsLinkMap] = useState<Record<string, string>>({});
  const [selectedClassePromoMap, setSelectedClassePromoMap] = useState<Record<string, string>>({});
  const [savingItemCompraId, setSavingItemCompraId] = useState<string | null>(null);
  const [autoPreview, setAutoPreview] = useState<any | null>(null);
  const [isSyncTetoOpen, setIsSyncTetoOpen] = useState(false);
  const [syncTetoModo, setSyncTetoModo] = useState<'wbs_ativo' | 'realizado' | 'maior_entre_wbs_e_realizado'>('wbs_ativo');
  const [syncTetoMo, setSyncTetoMo] = useState(false);
  const [savingConcAction, setSavingConcAction] = useState(false);

  const loadConciliacao = async (projId: string) => {
    setLoadingConciliacao(true);
    try {
      const res = await apiService.getConciliacaoOrcamentoFase(projId);
      setConciliacaoLocal(res);
      setSelectedWbsLinkMap((prev) => {
        const next = { ...prev };
        res.itens_compra_pendentes.forEach((p) => {
          if (!(p.item_compra_id in next)) {
            next[p.item_compra_id] = p.sugestao_item_projeto_id || '';
          }
        });
        return next;
      });
      setSelectedClassePromoMap((prev) => {
        const next = { ...prev };
        res.itens_compra_pendentes.forEach((p) => {
          if (!(p.item_compra_id in next)) {
            next[p.item_compra_id] = p.classe_sugerida || 'Materiais Diversos';
          }
        });
        return next;
      });
    } finally {
      setLoadingConciliacao(false);
    }
  };

  useEffect(() => {
    if (conciliacaoData) {
      setConciliacaoLocal(conciliacaoData);
      setSelectedWbsLinkMap((prev) => {
        const next = { ...prev };
        conciliacaoData.itens_compra_pendentes.forEach((p) => {
          if (!(p.item_compra_id in next)) {
            next[p.item_compra_id] = p.sugestao_item_projeto_id || '';
          }
        });
        return next;
      });
      setSelectedClassePromoMap((prev) => {
        const next = { ...prev };
        conciliacaoData.itens_compra_pendentes.forEach((p) => {
          if (!(p.item_compra_id in next)) {
            next[p.item_compra_id] = p.classe_sugerida || 'Materiais Diversos';
          }
        });
        return next;
      });
    } else if (project?.id) {
      void loadConciliacao(project.id);
    }
  }, [project?.id, conciliacaoData]);

  const concWbsById = useMemo(() => {
    const m = new Map<string, ConciliacaoItemWbs>();
    (conciliacao?.itens_wbs || []).forEach((w) => m.set(w.id, w));
    return m;
  }, [conciliacao]);

  // Filter & Search States
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('todos');
  const [selectedAmbienteFilter, setSelectedAmbienteFilter] = useState<string>('todos');
  const [selectedLojaFilter, setSelectedLojaFilter] = useState<string>('todas');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<'todos' | 'planejado' | 'comprado'>('todos');
  const [groupingMode, setGroupingMode] = useState<'etapas' | 'ambientes'>('etapas');

  // Lojas / Fornecedores disponíveis nos itens deste orçamento
  const availableLojas = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.lojaReferencia && it.lojaReferencia.trim()) {
        set.add(it.lojaReferencia.trim());
      }
    });
    return Array.from(set).sort();
  }, [items]);

  // Accordion Expanded State
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Item Modal State (Create / Edit)
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [itemModalMode, setItemModalMode] = useState<'create' | 'edit'>('create');
  const [itemToEdit, setItemToEdit] = useState<ItemProjeto | null>(null);
  const [preselectedGroupForNewItem, setPreselectedGroupForNewItem] = useState<string>('');
  const [preselectedCategoryForNewItem, setPreselectedCategoryForNewItem] = useState<string>('');
  const [preselectedAmbienteForNewItem, setPreselectedAmbienteForNewItem] = useState<string>('');

  // Item Inspetor State (Opção 2 - Lateral Drawer)
  const [selectedInspectorItem, setSelectedInspectorItem] = useState<ItemProjeto | null>(null);
  const [selectedItemCode, setSelectedItemCode] = useState<string>('');

  // BDI Inline Editing State
  const [isEditingBdi, setIsEditingBdi] = useState(false);
  const [tempBdi, setTempBdi] = useState<string>(String(project.contingenciaPercent ?? 10));

  // Toggle Section
  const toggleSection = (id: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Financial calculations (apenas itens ativos entram na composição e preço)
  const rawTotalActive = useMemo(() => {
    return items.reduce((acc, item) => acc + getItemEffectiveTotal(item), 0);
  }, [items]);

  const contingencyPercent = project.contingenciaPercent ?? 10;
  const contingencyValue = (rawTotalActive * contingencyPercent) / 100;
  const materialsWithContingency = rawTotalActive + contingencyValue;
  const laborBudget = project.orcamentoMaoObra ?? 0;
  const globalProjectBudget = materialsWithContingency + laborBudget;

  // Filter items according to search and filters
  const filteredItems = useMemo(() => {
    const baseList = showReturnedHistory ? rawItems : items;
    return baseList.filter((item) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = item.materialNome.toLowerCase().includes(q);
        const matchesFab = (item.fabricante || '').toLowerCase().includes(q);
        const matchesCat = item.categoria.toLowerCase().includes(q);
        const matchesTipo = (item.tipo || '').toLowerCase().includes(q);
        const matchesLoja = (item.lojaReferencia || '').toLowerCase().includes(q);
        const roomName = project.ambientes.find((a) => a.id === item.ambienteId)?.nome || '';
        const matchesRoom = roomName.toLowerCase().includes(q);

        if (!matchesName && !matchesFab && !matchesCat && !matchesTipo && !matchesRoom && !matchesLoja) {
          return false;
        }
      }

      if (selectedGroupFilter !== 'todos' && item.classe !== selectedGroupFilter) {
        return false;
      }

      if (selectedAmbienteFilter !== 'todos' && item.ambienteId !== selectedAmbienteFilter) {
        return false;
      }

      if (selectedLojaFilter !== 'todas' && item.lojaReferencia !== selectedLojaFilter) {
        return false;
      }

      if (selectedStatusFilter === 'comprado' && !item.comprado) return false;
      if (selectedStatusFilter === 'planejado' && item.comprado) return false;

      return true;
    });
  }, [
    showReturnedHistory,
    rawItems,
    items,
    searchTerm,
    selectedGroupFilter,
    selectedAmbienteFilter,
    selectedLojaFilter,
    selectedStatusFilter,
    project.ambientes,
  ]);

  // Estrutura Analítica WBS (Nível 1: Classes Canônicas ordenadas pelo backend)
  const wbsEtapasData = useMemo(() => {
    const map: Record<string, { id: string; nome: string; itens: ItemProjeto[]; subtotal: number }> = {};

    const ordemClasses: string[] =
      taxonomia.length > 0
        ? [...taxonomia].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).map((c) => c.nome)
        : [
            'Caçambas & Serviços Preliminares',
            'Bruto / Estrutura',
            'Hidráulica',
            'Elétrica',
            'Revestimento',
            'Gesso & Drywall',
            'Esquadrias & Vidraçaria',
            'Louças & Metais',
            'Marmoraria & Divisórias',
            'Pintura',
            'Materiais Diversos',
          ];

    filteredItems.forEach((item) => {
      const cName = item.classe || 'Materiais Diversos';
      if (!map[cName]) {
        map[cName] = {
          id: cName,
          nome: cName,
          itens: [],
          subtotal: 0,
        };
      }
      map[cName].itens.push(item);
      map[cName].subtotal += getItemEffectiveTotal(item);
    });

    return Object.values(map).sort((a, b) => {
      const idxA = ordemClasses.indexOf(a.nome);
      const idxB = ordemClasses.indexOf(b.nome);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return b.subtotal - a.subtotal;
    });
  }, [filteredItems, taxonomia]);

  // Estrutura por Ambientes
  const wbsAmbientesData = useMemo(() => {
    const map: Record<string, { id: string; nome: string; itens: ItemProjeto[]; subtotal: number }> = {};

    project.ambientes.forEach((amb) => {
      map[amb.id] = {
        id: amb.id,
        nome: amb.nome,
        itens: [],
        subtotal: 0,
      };
    });

    filteredItems.forEach((item) => {
      const ambId = item.ambienteId || 'geral';
      if (!map[ambId]) {
        map[ambId] = {
          id: ambId,
          nome: 'Área Geral / Comum',
          itens: [],
          subtotal: 0,
        };
      }
      map[ambId].itens.push(item);
      map[ambId].subtotal += getItemEffectiveTotal(item);
    });

    return Object.values(map).filter((a) => a.itens.length > 0 || selectedAmbienteFilter === a.id);
  }, [filteredItems, project.ambientes, selectedAmbienteFilter]);

  // Expand / Collapse All
  const handleExpandAll = () => {
    const m: Record<string, boolean> = {};
    wbsEtapasData.forEach((e) => (m[e.id] = true));
    wbsAmbientesData.forEach((a) => (m[a.id] = true));
    setExpandedSections(m);
  };

  const handleCollapseAll = () => {
    const m: Record<string, boolean> = {};
    wbsEtapasData.forEach((e) => (m[e.id] = false));
    wbsAmbientesData.forEach((a) => (m[a.id] = false));
    setExpandedSections(m);
  };

  // --- CRUD ACTIONS ---

  const handleToggleItemComprado = async (itemId: string, currentStatus: boolean) => {
    if (!currentScenario) return;

    const updatedItens = currentScenario.itens.map((it) => {
      if (it.id === itemId) {
        return { ...it, comprado: !currentStatus, compradoManual: !currentStatus };
      }
      return it;
    });

    // Atualiza item selecionado no inspetor se for o mesmo
    if (selectedInspectorItem && selectedInspectorItem.id === itemId) {
      setSelectedInspectorItem({ ...selectedInspectorItem, comprado: !currentStatus });
    }

    await apiService.updateItemProjeto(project.id, itemId, {
      comprado_manual: !currentStatus,
    });
    invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
    onConciliacaoChanged?.();
  };

  const handleToggleItemStatus = async (
    targetItem: ItemProjeto,
    nextStatus: 'ativo' | 'devolvido' | 'substituido',
    motivo?: string
  ) => {
    if (!currentScenario) return;
    const itemId = targetItem.id;

    if (selectedInspectorItem && selectedInspectorItem.id === itemId) {
      setSelectedInspectorItem({
        ...selectedInspectorItem,
        statusItem: nextStatus,
        motivoDevolucao: nextStatus === 'ativo' ? undefined : motivo || selectedInspectorItem.motivoDevolucao,
      });
    }

    await apiService.updateItemProjetoStatus(project.id, itemId, {
      statusItem: nextStatus,
      motivoDevolucao: motivo,
    });
    invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
    onConciliacaoChanged?.();
  };

  const handleOpenAddItem = (
    preselectedClasse?: string,
    preselectedCategoria?: string,
    preselectedAmbienteId?: string
  ) => {
    setItemModalMode('create');
    setItemToEdit(null);

    // Prioriza classe passada, senão herda filtro de grupo ativo se não for 'todos'
    const targetClasse =
      preselectedClasse || (selectedGroupFilter !== 'todos' ? selectedGroupFilter : '');

    // Prioriza ambiente passado, senão herda filtro de ambiente ativo se não for 'todos'
    const targetAmbiente =
      preselectedAmbienteId || (selectedAmbienteFilter !== 'todos' ? selectedAmbienteFilter : '');

    setPreselectedGroupForNewItem(targetClasse);
    setPreselectedCategoryForNewItem(preselectedCategoria || '');
    setPreselectedAmbienteForNewItem(targetAmbiente);
    setIsItemModalOpen(true);
  };

  const handleOpenEditItem = (item: ItemProjeto) => {
    setItemModalMode('edit');
    setItemToEdit(item);
    setPreselectedGroupForNewItem(item.classe);
    setPreselectedCategoryForNewItem(item.categoria);
    setPreselectedAmbienteForNewItem(item.ambienteId);
    setIsItemModalOpen(true);
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!currentScenario) return;
    if (!window.confirm('Deseja excluir este item do orçamento da obra?')) return;

    if (selectedInspectorItem?.id === itemId) {
      setSelectedInspectorItem(null);
    }

    await apiService.deleteItemProjeto(project.id, itemId);
    invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
    onConciliacaoChanged?.();
  };

  const handleSaveItem = async (itemData: any) => {
    if (!currentScenario) return;
    const resolvedClasse = taxonomia.find(
      (t) =>
        (itemData.classeId && t.classeId === itemData.classeId) ||
        t.nome.toLowerCase() === (itemData.classe || '').toLowerCase()
    );

    if (itemModalMode === 'edit' && itemData.id) {
      await apiService.updateItemProjeto(project.id, itemData.id, {
        ambiente_id: itemData.ambienteId,
        qtd_necessaria_liquida: Number(itemData.quantidadeBase || 1),
        margem_perda_pct: Number(itemData.perdaTecnicaPercent || 0),
        preco_unitario_estimado: Number(itemData.precoUnitario || 0),
        descricao_item: itemData.materialNome,
        fabricante_item: itemData.fabricante,
        classe_id: resolvedClasse?.classeId ?? itemData.classeId ?? null,
        classe_nome: resolvedClasse?.nome || itemData.classe,
        categoria_nome: itemData.categoria,
        tipo_nome: itemData.tipo,
        unidade: itemData.unidade,
        loja_referencia: itemData.lojaReferencia,
        comprado_manual: Boolean(itemData.comprado),
        observacoes: itemData.observacoes,
      });
    } else {
      await apiService.createItemProjeto(project.id, {
        ambiente_id: itemData.ambienteId,
        material_id: itemData.materialId,
        cenario_id: currentScenario.id,
        qtd_necessaria_liquida: Number(itemData.quantidadeBase || 1),
        margem_perda_pct: Number(itemData.perdaTecnicaPercent || 0),
        preco_unitario_estimado: Number(itemData.precoUnitario || 0),
        descricao_item: itemData.materialNome,
        fabricante_item: itemData.fabricante,
        classe_id: resolvedClasse?.classeId ?? itemData.classeId ?? null,
        classe_nome: resolvedClasse?.nome || itemData.classe,
        categoria_nome: itemData.categoria,
        tipo_nome: itemData.tipo,
        unidade: itemData.unidade,
        loja_referencia: itemData.lojaReferencia,
        origem_item: 'orcamento_base',
        comprado_manual: Boolean(itemData.comprado),
        observacoes: itemData.observacoes,
      });
    }

    setIsItemModalOpen(false);
    if (selectedInspectorItem && selectedInspectorItem.id === itemData.id) {
      setSelectedInspectorItem({ ...selectedInspectorItem, ...itemData });
    }
    invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
    onConciliacaoChanged?.();
  };

  // Salvar BDI Global
  const handleSaveBdi = async () => {
    const parsed = parseFloat(tempBdi);
    if (isNaN(parsed) || parsed < 0) {
      alert('Informe um valor de BDI válido.');
      return;
    }
    const updatedProject: Projeto = {
      ...project,
      contingenciaPercent: parsed,
      atualizadoEm: new Date().toISOString(),
    };
    await apiService.updateProjeto(project.id, { contingenciaPercent: parsed });
    onProjectUpdated?.(updatedProject);
    invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
    setIsEditingBdi(false);
  };

  // Exportar Planilha CSV
  const handleExportCSV = () => {
    const rows = [
      ['DETALHAMENTO EXECUTIVO DO ORÇAMENTO WBS — ' + project.nome],
      ['CLIENTE / RESPONSÁVEL', project.cliente || 'ICENV 2026'],
      ['BASE OFICIAL', 'SINAPI SP 2026 / PRÓPRIA'],
      ['DATA EMISSÃO', new Date().toLocaleDateString('pt-BR')],
      ['BDI GLOBAL', `${contingencyPercent}%`],
      [],
      [
        'Item',
        'Etapa / Classe',
        'Descrição do Material / Composição',
        'Fabricante',
        'Ambiente',
        'Qtd Base',
        'Perda %',
        'Qtd Final Compra',
        'Unidade',
        'Custo Unitário (R$)',
        'Custo Total (R$)',
        'BDI %',
        'Preço Unit. Venda (R$)',
        'Preço Total Venda (R$)',
        'Status',
        'Loja Referência',
      ],
    ];

    let macroIndex = 1;
    wbsEtapasData.forEach((etapa) => {
      rows.push([
        `${macroIndex}.0`,
        `"${etapa.nome.toUpperCase()}"`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        etapa.subtotal.toFixed(2),
        `${contingencyPercent}%`,
        '',
        (etapa.subtotal * (1 + contingencyPercent / 100)).toFixed(2),
        '',
        '',
      ]);

      etapa.itens.filter(isItemActiveInComposition).forEach((it, subIdx) => {
        const room = project.ambientes.find((a) => a.id === it.ambienteId)?.nome || 'Geral';
        const precoUnitVenda = it.precoUnitario * (1 + contingencyPercent / 100);
        const precoTotVenda = getItemEffectiveTotal(it) * (1 + contingencyPercent / 100);

        rows.push([
          `${macroIndex}.${subIdx + 1}`,
          `"${it.classe}"`,
          `"${it.materialNome}"`,
          `"${it.fabricante || ''}"`,
          `"${room}"`,
          String(it.quantidadeBase),
          `${it.perdaTecnicaPercent}%`,
          String(it.quantidadeComPerda),
          it.unidade,
          it.precoUnitario.toFixed(2),
          getItemEffectiveTotal(it).toFixed(2),
          `${contingencyPercent}%`,
          precoUnitVenda.toFixed(2),
          precoTotVenda.toFixed(2),
          it.comprado ? 'COMPRADO' : 'PLANEJADO',
          `"${it.lojaReferencia || ''}"`,
        ]);
      });
      macroIndex++;
    });

    rows.push([]);
    rows.push(['TOTAL CUSTO DIRETO', '', '', '', '', '', '', '', '', '', rawTotalActive.toFixed(2)]);
    rows.push(['BDI GLOBAL (%)', '', '', '', '', '', '', '', '', '', `${contingencyPercent}%`]);
    rows.push(['MÃO DE OBRA CONTRATADA', '', '', '', '', '', '', '', '', '', laborBudget.toFixed(2)]);
    rows.push(['PREÇO GLOBAL DA PROPOSTA', '', '', '', '', '', '', '', '', '', globalProjectBudget.toFixed(2)]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + rows.map((e) => e.join(';')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const filename = `orcamento_wbs_${project.nome.toLowerCase().replace(/[^a-z0-9]/g, '_')}.csv`;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const activeSections = groupingMode === 'etapas' ? wbsEtapasData : wbsAmbientesData;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden select-none relative bg-[#060911]">
      {/* 1. Barra de Sub-Abas do Projeto (Estilo ERP Sienge/Mais Controle da Referência) */}
      <div className="h-10 bg-[#090d16] border-b border-slate-800/90 px-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-1 sm:gap-2 h-full">
          <button
            onClick={() => setSubTab('wbs')}
            className={`h-full px-3.5 flex items-center gap-2 text-xs font-bold transition-all relative ${
              subTab === 'wbs'
                ? 'text-sky-400 font-extrabold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Orçamento (WBS)</span>
            {subTab === 'wbs' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-400 shadow-sm shadow-sky-400/50" />
            )}
          </button>

          <button
            onClick={() => setSubTab('proposta')}
            className={`h-full px-3.5 flex items-center gap-2 text-xs font-bold transition-all relative ${
              subTab === 'proposta'
                ? 'text-sky-400 font-extrabold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Proposta Comercial</span>
            {subTab === 'proposta' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-400 shadow-sm shadow-sky-400/50" />
            )}
          </button>

          <button
            onClick={() => setSubTab('compras')}
            className={`h-full px-3.5 flex items-center gap-2 text-xs font-bold transition-all relative ${
              subTab === 'compras'
                ? 'text-sky-400 font-extrabold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Mapa de Cotação</span>
            {subTab === 'compras' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-400 shadow-sm shadow-sky-400/50" />
            )}
          </button>

          <button
            onClick={() => setSubTab('conciliacao')}
            className={`h-full px-3.5 flex items-center gap-2 text-xs font-bold transition-all relative ${
              subTab === 'conciliacao'
                ? 'text-amber-400 font-extrabold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Conciliação com Compras</span>
            {conciliacao && conciliacao.resumo.itens_compra_pendentes_count > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-mono text-[10px] font-black">
                {conciliacao.resumo.itens_compra_pendentes_count}
              </span>
            )}
            {subTab === 'conciliacao' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-400 shadow-sm shadow-amber-400/50" />
            )}
          </button>
        </div>
      </div>

      {/* 2. Barra de Filtros & Controle de Visualização da Grade (38px Compacta) */}
      <div className="h-10 bg-[#080c14] border-b border-slate-800/80 px-4 flex items-center justify-between gap-3 flex-shrink-0 text-xs">
        {/* Esquerda: Busca rápida e filtros */}
        <div className="flex items-center gap-2 flex-1 max-w-3xl min-w-0">
          {/* Campo de Busca com botão limpar X */}
          <div className="relative w-48 sm:w-64 flex-shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar insumo, fabricante, loja..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#0d121e] border border-slate-800 rounded-lg pl-8 pr-7 py-1 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded transition-colors"
                title="Limpar filtro de busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filtro por Fornecedor / Loja de Cotação */}
          <div className="flex items-center gap-1 flex-shrink-0">
            <select
              value={selectedLojaFilter}
              onChange={(e) => setSelectedLojaFilter(e.target.value)}
              className={`bg-[#0d121e] border rounded-lg px-2 py-1 text-[11px] outline-none cursor-pointer max-w-[160px] truncate transition-colors ${
                selectedLojaFilter !== 'todas'
                  ? 'border-amber-500/60 text-amber-300 font-semibold bg-amber-950/20'
                  : 'border-slate-800 text-slate-300'
              }`}
              title="Filtrar por Fornecedor / Loja de Cotação"
            >
              <option value="todas">Fornecedor: Todos</option>
              {availableLojas.map((lj) => (
                <option key={lj} value={lj}>
                  {lj}
                </option>
              ))}
            </select>
            {selectedLojaFilter !== 'todas' && (
              <button
                type="button"
                onClick={() => setSelectedLojaFilter('todas')}
                className="text-slate-400 hover:text-amber-400 p-0.5 rounded transition-colors"
                title="Limpar filtro de fornecedor"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Controles específicos da subTab */}
          {subTab === 'wbs' && (
            /* Toggle de Agrupamento WBS: Por Etapa vs Por Ambiente */
            <div className="flex items-center bg-[#0d121e] border border-slate-800 rounded-lg p-0.5 flex-shrink-0">
              <button
                onClick={() => setGroupingMode('etapas')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                  groupingMode === 'etapas'
                    ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Macro-Etapas
              </button>
              <button
                onClick={() => setGroupingMode('ambientes')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                  groupingMode === 'ambientes'
                    ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Ambientes
              </button>
            </div>
          )}

          {subTab === 'compras' && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 font-semibold">
              <ListChecks className="w-3.5 h-3.5" />
              <span>Visão Contínua de Cotação • Todos os Itens da Obra (Sem Etapas/Ambientes)</span>
            </div>
          )}

          {subTab === 'proposta' && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/20 text-[11px] text-sky-300 font-semibold">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Visão Comercial Sintética • Resumo Executivo Consolidado</span>
            </div>
          )}

          {subTab === 'conciliacao' && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 font-semibold">
              <Link2 className="w-3.5 h-3.5" />
              <span>Conciliação Fechada por Fase • WBS × Itens de NF × Tetos</span>
            </div>
          )}

          {/* Filtro Status */}
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value as any)}
            className="bg-[#0d121e] border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-300 outline-none cursor-pointer flex-shrink-0"
          >
            <option value="todos">Status: Todos</option>
            <option value="planejado">Apenas Planejados</option>
            <option value="comprado">Apenas Comprados</option>
          </select>

          {(returnedCount > 0 || showReturnedHistory) && (
            <button
              type="button"
              onClick={() => setShowReturnedHistory((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex-shrink-0 ${
                showReturnedHistory
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : 'bg-[#0d121e] text-slate-400 border-slate-800 hover:text-rose-300 hover:border-rose-500/30'
              }`}
              title="Mostrar/ocultar materiais devolvidos ou substituídos (valor R$ 0,00)"
            >
              <RotateCcw className="w-3 h-3" />
              <span>
                {showReturnedHistory ? 'Ocultar Devolvidos' : `Devolvidos (${returnedCount})`}
              </span>
            </button>
          )}
        </div>

        {/* Direita: Totalizadores de itens, Exportar CSV e Expandir/Recolher */}
        <div className="flex items-center gap-3 text-slate-400 text-[11px] flex-shrink-0">
          <span className="hidden sm:inline">
            <strong className="text-white font-mono">{filteredItems.length}</strong> itens exibidos
          </span>

          <div className="flex items-center gap-1.5 font-medium">
            <button
              onClick={handleExpandAll}
              className="hover:text-sky-400 transition-colors"
            >
              Expandir
            </button>
            <span>•</span>
            <button
              onClick={handleCollapseAll}
              className="hover:text-sky-400 transition-colors"
            >
              Recolher
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-emerald-400 border border-slate-800 transition-colors font-semibold"
            title="Exportar Planilha Orçamentária WBS em CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* 3. Área Central: Renderização Condicional da Sub-Aba Ativa */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden pb-14">
        {subTab === 'compras' ? (
          /* =========================================================================
             VISÃO 1: MAPA DE COTAÇÃO (Todos os Itens Contínuos Sem Etapas ou Ambientes)
             ========================================================================= */
          <div className="flex-1 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1050px]">
              <thead className="bg-[#0b101c] text-slate-300 border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider sticky top-0 z-10 select-none shadow-sm">
                <tr>
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
                  <th className="py-2.5 px-3">Insumo / Especificação do Material</th>
                  <th className="py-2.5 px-3 w-32">Classe / Etapa</th>
                  <th className="py-2.5 px-3 w-32">Ambiente</th>
                  <th className="py-2.5 px-3 w-36">Fornecedor / Cotação</th>
                  <th className="py-2.5 px-3 w-20 text-right">Qtde</th>
                  <th className="py-2.5 px-3 w-14 text-center">Un.</th>
                  <th className="py-2.5 px-3 w-28 text-right">Custo Unit.</th>
                  <th className="py-2.5 px-3 w-32 text-right">Custo Total</th>
                  <th className="py-2.5 px-3 w-28 text-center">Status</th>
                  <th className="py-2.5 px-3 w-20 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-16 text-center text-slate-500">
                      <p className="font-semibold text-sm">Nenhum item encontrado no Mapa de Cotação com os filtros atuais.</p>
                      <p className="text-xs text-slate-600 mt-1">Experimente limpar a busca ou selecionar outro fornecedor.</p>
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => {
                    const isSelected = selectedInspectorItem?.id === item.id;
                    const isActiveComp = isItemActiveInComposition(item);
                    const effectiveTotal = getItemEffectiveTotal(item);
                    const roomName = project.ambientes.find((a) => a.id === item.ambienteId)?.nome || 'Geral';
                    return (
                      <tr
                        key={item.id}
                        onClick={() => {
                          setSelectedInspectorItem(item);
                          setSelectedItemCode(String(idx + 1));
                        }}
                        className={`cursor-pointer transition-colors group ${
                          !isActiveComp
                            ? 'bg-rose-950/15 hover:bg-rose-950/25 text-slate-500 opacity-75'
                            : isSelected
                            ? 'bg-amber-500/15 border-y border-amber-500/40 text-white'
                            : idx % 2 === 0
                            ? 'bg-[#0a0f1d] hover:bg-[#121a2f] text-slate-300'
                            : 'bg-[#080c18] hover:bg-[#121a2f] text-slate-300'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold group-hover:text-amber-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-semibold transition-colors ${
                                  !isActiveComp
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-100 group-hover:text-amber-300'
                                }`}
                              >
                                {item.materialNome}
                              </span>
                              {!isActiveComp && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold uppercase tracking-wider text-rose-300">
                                  {item.statusItem === 'substituido' ? 'Substituído' : 'Devolvido'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5 font-mono">
                              {item.fabricante && (
                                <span className="text-amber-400/90 font-medium">Fab: {item.fabricante}</span>
                              )}
                              {item.categoria && <span>• {item.categoria}</span>}
                              {item.observacoes && (
                                <span className="text-slate-500 italic truncate max-w-[220px]">
                                  ({item.observacoes})
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700/60 truncate max-w-[130px]">
                            {item.classe || 'Geral'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800/80 text-slate-300 truncate max-w-[130px]">
                            {roomName}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {item.lojaReferencia ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-sky-950/40 text-sky-300 border border-sky-800/40 truncate max-w-[140px]">
                              {item.lojaReferencia}
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[11px] italic">A definir</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                          {formatNumberBR(item.quantidadeComPerda)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400 uppercase text-[11px]">
                          {item.unidade}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                          R$ {formatNumberBR(item.precoUnitario)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                            isActiveComp ? 'text-emerald-400' : 'text-rose-400/80 line-through'
                          }`}
                        >
                          R$ {formatNumberBR(effectiveTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleItemComprado(item.id, Boolean(item.comprado));
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                              item.comprado
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25'
                            }`}
                            title="Clique para alternar o status de compra"
                          >
                            {item.comprado ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Comprado</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>A Cotar</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                            {editModeEnabled && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEditItem(item);
                                  }}
                                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                                  title="Editar item"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteItem(item.id);
                                  }}
                                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                                  title="Excluir item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : subTab === 'proposta' ? (
          /* =========================================================================
             VISÃO 2: PROPOSTA COMERCIAL (Visão Sintética Executiva por Macro-Etapa)
             ========================================================================= */
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            <div className="max-w-5xl mx-auto space-y-6">
              <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold block">
                    Documento de Venda & Orçamento Sintético
                  </span>
                  <h3 className="text-lg font-black text-white mt-0.5">
                    Proposta Comercial • {project.nome}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Consolidação executiva por macro-etapas para aprovação do cliente ou diretoria institucional.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenPrintBudget}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs transition-colors shadow-md"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Imprimir Proposta A4</span>
                  </button>
                </div>
              </div>

              <div className="bg-[#0b101d] border border-slate-800 rounded-xl overflow-hidden shadow-sm">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#0e1424] text-slate-300 border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4 w-16 text-center">Item</th>
                      <th className="py-3 px-4">Macro-Etapa Construtiva</th>
                      <th className="py-3 px-4 w-28 text-center">Itens</th>
                      <th className="py-3 px-4 w-32 text-right">Custo Direto</th>
                      <th className="py-3 px-4 w-24 text-center">Part. %</th>
                      <th className="py-3 px-4 w-24 text-center">BDI (%)</th>
                      <th className="py-3 px-4 w-36 text-right">Preço Proposta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-xs">
                    {wbsEtapasData.map((etapa, idx) => {
                      const code = `${idx + 1}.0`;
                      const partPct = rawTotalActive > 0 ? (etapa.subtotal / rawTotalActive) * 100 : 0;
                      const precoPropostaEtapa = etapa.subtotal * (1 + contingencyPercent / 100);
                      return (
                        <tr key={etapa.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-3 px-4 text-center font-mono font-bold text-sky-400">
                            {code}
                          </td>
                          <td className="py-3 px-4 font-bold text-white text-sm">
                            {etapa.nome}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-slate-400">
                            {etapa.itens.length} {etapa.itens.length === 1 ? 'item' : 'itens'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                            R$ {formatNumberBR(etapa.subtotal)}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-slate-400 tabular-nums">
                            {partPct.toFixed(1)}%
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-amber-400 tabular-nums">
                            {contingencyPercent.toFixed(1)}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold tabular-nums text-sky-400 text-sm">
                            R$ {formatNumberBR(precoPropostaEtapa)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-4">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">1. Materiais Diretos</span>
                  <div className="text-lg font-black text-white font-mono mt-1">
                    {formatCurrencyBR(rawTotalActive)}
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">{items.length} itens orçados</span>
                </div>

                <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-4">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">2. BDI & Margem ({contingencyPercent}%)</span>
                  <div className="text-lg font-black text-amber-400 font-mono mt-1">
                    {formatCurrencyBR(contingencyValue)}
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">Reserva técnica</span>
                </div>

                <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-4">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">3. Mão de Obra</span>
                  <div className="text-lg font-black text-sky-400 font-mono mt-1">
                    {formatCurrencyBR(laborBudget)}
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">Equipe especializada</span>
                </div>

                <div className="bg-gradient-to-br from-emerald-950/40 to-[#0b101d] border border-emerald-500/40 rounded-xl p-4 shadow-sm">
                  <span className="text-[10px] font-mono uppercase text-emerald-400 font-extrabold block">4. Valor Total Proposta</span>
                  <div className="text-xl font-black text-emerald-300 font-mono mt-1">
                    {formatCurrencyBR(globalProjectBudget)}
                  </div>
                  <span className="text-[11px] text-emerald-400/80 font-mono mt-0.5 block">
                    R$ {(globalProjectBudget / (project.areaTotalM2 || 1)).toFixed(2)}/m²
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : subTab === 'conciliacao' ? (
          /* =========================================================================
             VISÃO 4: CONCILIAÇÃO ORÇAMENTO (WBS) x COMPRAS (NFs) POR FASE
             ========================================================================= */
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {!conciliacao ? (
              <div className="py-12 text-center text-xs text-slate-400 font-mono">
                {loadingConciliacao
                  ? 'Calculando conciliação fechada da fase...'
                  : 'Dados de conciliação indisponíveis.'}
              </div>
            ) : (
              <div className="max-w-7xl mx-auto space-y-5">
                {/* Barra de Telemetria Fechada */}
                <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-800 rounded-xl overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-800 bg-[#0b101d]">
                  <div className="p-3.5 space-y-0.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      1. Teto Materiais (Baseline)
                    </span>
                    <div className="text-base font-black font-mono text-white tabular-nums">
                      {formatCurrencyBR(conciliacao.resumo.teto_materiais_baseline)}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      Saldo vs Teto:{' '}
                      <strong
                        className={
                          conciliacao.resumo.saldo_vs_teto >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {formatCurrencyBR(conciliacao.resumo.saldo_vs_teto)}
                      </strong>
                    </span>
                  </div>

                  <div className="p-3.5 space-y-0.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      2. WBS Ativo (Base + Adit.)
                    </span>
                    <div className="text-base font-black font-mono text-sky-400 tabular-nums">
                      {formatCurrencyBR(conciliacao.resumo.wbs_total_ativo)}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      Base: {formatCurrencyBR(conciliacao.resumo.wbs_orcado_base)} · Adit.:{' '}
                      {formatCurrencyBR(conciliacao.resumo.wbs_aditivos)}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-0.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      3. Realizado NFs (Líq.)
                    </span>
                    <div className="text-base font-black font-mono text-emerald-400 tabular-nums">
                      {formatCurrencyBR(conciliacao.resumo.realizado_liquido_nf)}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      Frete: +{formatNumberBR(conciliacao.resumo.frete_rateado_fase)} · Ajustes:{' '}
                      {conciliacao.resumo.ajustes_frete_desconto_rateio >= 0 ? '+' : ''}
                      {formatNumberBR(conciliacao.resumo.ajustes_frete_desconto_rateio)}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-0.5">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      4. Sem Vínculo WBS
                    </span>
                    <div
                      className={`text-base font-black font-mono tabular-nums ${
                        conciliacao.resumo.itens_compra_pendentes_count > 0
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {formatCurrencyBR(conciliacao.resumo.realizado_itens_avulsos)}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      {conciliacao.resumo.itens_compra_pendentes_count} item(ns) pendente(s)
                    </span>
                  </div>

                  <div className="p-3.5 space-y-0.5 bg-slate-950/40">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                      5. Cobertura WBS
                    </span>
                    <div className="text-base font-black font-mono text-amber-400 tabular-nums">
                      {conciliacao.resumo.cobertura_vinculo_valor_pct.toFixed(1)}%
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      {conciliacao.resumo.itens_compra_vinculados}/
                      {conciliacao.resumo.itens_compra_total} itens vinculados
                    </span>
                  </div>
                </div>

                {/* Barra de Ações de Governança */}
                <div className="bg-[#0b101d] border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-400">
                    Devoluções abatidas nesta fase:{' '}
                    <strong className="text-rose-300 font-mono">
                      - {formatCurrencyBR(conciliacao.resumo.devolucoes_total)}
                    </strong>{' '}
                    · Descontos rateados:{' '}
                    <strong className="text-emerald-300 font-mono">
                      - {formatCurrencyBR(conciliacao.resumo.desconto_rateado_fase)}
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingConcAction || conciliacao.itens_compra_pendentes.length === 0}
                      onClick={async () => {
                        setSavingConcAction(true);
                        try {
                          const prev = await apiService.autoVincularConciliacaoFase(project.id, {
                            limiar_confianca: 0.75,
                            promover_avulsos: false,
                            dry_run: true,
                          });
                          setAutoPreview(prev);
                        } finally {
                          setSavingConcAction(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-bold disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Auto-Vincular (Preview ≥75%)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsSyncTetoOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sincronizar Teto da Fase</span>
                    </button>
                  </div>
                </div>

                {/* Preview de Auto-Conciliação */}
                {autoPreview && (
                  <div className="bg-sky-950/25 border border-sky-500/40 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-black text-sky-300 uppercase font-mono">
                          Preview de Auto-Conciliação ({autoPreview.vinculados} vínculos sugeridos)
                        </h4>
                        <p className="text-[11px] text-slate-400">
                          Restarão {autoPreview.pendentes_restantes} item(ns) para revisão manual ou promoção como aditivo.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAutoPreview(null)}
                          className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-xs font-semibold"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={savingConcAction || autoPreview.vinculados === 0}
                          onClick={async () => {
                            setSavingConcAction(true);
                            try {
                              await apiService.autoVincularConciliacaoFase(project.id, {
                                limiar_confianca: 0.75,
                                promover_avulsos: false,
                                dry_run: false,
                              });
                              setAutoPreview(null);
                              await loadConciliacao(project.id);
                              onConciliacaoChanged?.();
                            } finally {
                              setSavingConcAction(false);
                            }
                          }}
                          className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black disabled:opacity-40"
                        >
                          Aplicar {autoPreview.vinculados} Vínculo(s)
                        </button>
                      </div>
                    </div>
                    {autoPreview.acoes?.length > 0 && (
                      <div className="max-h-40 overflow-y-auto space-y-1 text-[11px]">
                        {autoPreview.acoes.map((ac: any) => (
                          <div
                            key={ac.item_compra_id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-slate-950/70 border border-slate-800"
                          >
                            <span className="text-slate-200 truncate">{ac.descricao_nf}</span>
                            <span className="text-sky-300 font-mono truncate">
                              → {ac.item_projeto_nome} ({Math.round((ac.score || 0) * 100)}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Modal/Painel Inline de Sincronização de Teto */}
                {isSyncTetoOpen && (
                  <div className="bg-amber-950/20 border border-amber-500/40 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-amber-300 uppercase font-mono">
                        Sincronizar Teto Aprovado da Fase ({project.codigoObra || project.nome})
                      </h4>
                      <button
                        type="button"
                        onClick={() => setIsSyncTetoOpen(false)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          {
                            key: 'wbs_ativo',
                            label: 'Usar WBS Ativo',
                            val: conciliacao.resumo.wbs_total_ativo,
                          },
                          {
                            key: 'realizado',
                            label: 'Usar Realizado NFs',
                            val: conciliacao.resumo.realizado_liquido_nf,
                          },
                          {
                            key: 'maior_entre_wbs_e_realizado',
                            label: 'Maior entre WBS e Realizado',
                            val: Math.max(
                              conciliacao.resumo.wbs_total_ativo,
                              conciliacao.resumo.realizado_liquido_nf
                            ),
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setSyncTetoModo(opt.key)}
                          className={`p-2.5 rounded-lg border text-left transition-colors ${
                            syncTetoModo === opt.key
                              ? 'bg-amber-400/15 border-amber-400 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-300'
                          }`}
                        >
                          <div className="font-bold">{opt.label}</div>
                          <div className="font-mono text-amber-300 font-black mt-0.5">
                            {formatCurrencyBR(opt.val)}
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncTetoMo}
                          onChange={(e) => setSyncTetoMo(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Sincronizar também Mão de Obra com Serviços contratados</span>
                      </label>
                      <button
                        type="button"
                        disabled={savingConcAction}
                        onClick={async () => {
                          setSavingConcAction(true);
                          try {
                            await apiService.sincronizarTetosFase(project.id, {
                              modo: syncTetoModo,
                              sincronizar_mao_obra: syncTetoMo,
                            });
                            setIsSyncTetoOpen(false);
                            await loadConciliacao(project.id);
                            onConciliacaoChanged?.();
                          } finally {
                            setSavingConcAction(false);
                          }
                        }}
                        className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black disabled:opacity-40"
                      >
                        Confirmar Atualização do Teto
                      </button>
                    </div>
                  </div>
                )}

                {/* Itens de NF Pendentes de Vínculo na Fase */}
                <div className="bg-[#0b101d] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-slate-200 uppercase">
                      Itens de NF Pendentes de Vínculo ao WBS ({conciliacao.itens_compra_pendentes.length})
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Vincule a um item previsto ou promova como Aditivo na fase
                    </span>
                  </div>
                  {conciliacao.itens_compra_pendentes.length === 0 ? (
                    <div className="p-6 text-center text-xs text-emerald-400 font-semibold">
                      100% dos itens comprados ativos desta fase estão conciliados ao WBS.
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase sticky top-0">
                          <tr>
                            <th className="py-2 px-3">NF / Fornecedor</th>
                            <th className="py-2 px-3">Item Faturado</th>
                            <th className="py-2 px-3 text-right">Qtd × Unit = Líq.</th>
                            <th className="py-2 px-3">Vincular ao Item WBS / Classe</th>
                            <th className="py-2 px-3 text-center">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {conciliacao.itens_compra_pendentes.map((pend) => {
                            const selWbs = selectedWbsLinkMap[pend.item_compra_id] ?? '';
                            const selClasse =
                              selectedClassePromoMap[pend.item_compra_id] || pend.classe_sugerida || 'Bruto / Estrutura';
                            const isBusy = savingItemCompraId === pend.item_compra_id;
                            return (
                              <tr key={pend.item_compra_id} className="hover:bg-slate-800/30">
                                <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                                  <div className="text-amber-300 font-bold">{pend.numero_nf}</div>
                                  <div className="text-slate-400 text-[10px] truncate max-w-[150px]">
                                    {pend.fornecedor_nome}
                                  </div>
                                </td>
                                <td className="py-2 px-3">
                                  <div className="text-slate-100 font-medium">{pend.descricao_nf}</div>
                                  <div className="text-[10px] font-mono text-slate-500">
                                    Classe sugerida: {pend.classe_sugerida}
                                    {pend.score_confianca > 0 && (
                                      <span className="text-sky-400">
                                        {' '}· Match {Math.round(pend.score_confianca * 100)}%
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="text-slate-300">
                                    {pend.qtd_liquida} × {formatNumberBR(pend.preco_unitario_real)}
                                  </div>
                                  <div className="text-emerald-400 font-bold">
                                    R$ {formatNumberBR(pend.valor_liquido)}
                                  </div>
                                </td>
                                <td className="py-2 px-3 space-y-1">
                                  <select
                                    value={selWbs}
                                    onChange={(e) =>
                                      setSelectedWbsLinkMap((prev) => ({
                                        ...prev,
                                        [pend.item_compra_id]: e.target.value,
                                      }))
                                    }
                                    className="w-full max-w-[260px] bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400"
                                  >
                                    <option value="">Selecionar item do WBS...</option>
                                    {conciliacao.itens_wbs
                                      .filter((w) => w.status_item !== 'devolvido' && w.status_item !== 'substituido')
                                      .map((w) => (
                                        <option key={w.id} value={w.id}>
                                          [{w.classe}] {w.material_nome}
                                        </option>
                                      ))}
                                  </select>
                                  <select
                                    value={selClasse}
                                    onChange={(e) =>
                                      setSelectedClassePromoMap((prev) => ({
                                        ...prev,
                                        [pend.item_compra_id]: e.target.value,
                                      }))
                                    }
                                    className="w-full max-w-[260px] bg-slate-950/60 border border-slate-800/80 rounded px-2 py-0.5 text-[10px] text-slate-300 outline-none"
                                    title="Classe para promoção como aditivo"
                                  >
                                    {(taxonomia.length > 0
                                      ? [...taxonomia]
                                          .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
                                          .map((c) => c.nome)
                                      : [
                                          'Caçambas & Serviços Preliminares',
                                          'Bruto / Estrutura',
                                          'Hidráulica',
                                          'Elétrica',
                                          'Revestimento',
                                          'Gesso & Drywall',
                                          'Esquadrias & Vidraçaria',
                                          'Louças & Metais',
                                          'Marmoraria & Divisórias',
                                          'Pintura',
                                          'Materiais Diversos',
                                        ]
                                    ).map((cl) => (
                                      <option key={cl} value={cl}>
                                        Classe p/ Aditivo: {cl}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2 px-3 text-center whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!selWbs || isBusy}
                                      onClick={async () => {
                                        setSavingItemCompraId(pend.item_compra_id);
                                        try {
                                          const r = await apiService.vincularItemCompraWbs(
                                            pend.item_compra_id,
                                            { item_projeto_id: selWbs }
                                          );
                                          if (r.ok) {
                                            await loadConciliacao(project.id);
                                            onConciliacaoChanged?.();
                                          }
                                        } finally {
                                          setSavingItemCompraId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-[11px] disabled:opacity-40"
                                    >
                                      Vincular
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        setSavingItemCompraId(pend.item_compra_id);
                                        try {
                                          const matchedTax = taxonomia.find(
                                            (t) => t.nome.toLowerCase() === selClasse.toLowerCase()
                                          );
                                          const r = await apiService.promoverItemCompraWbs(
                                            pend.item_compra_id,
                                            {
                                              classe_id: matchedTax?.classeId ?? null,
                                              classe_nome: selClasse,
                                              descricao_item: pend.descricao_nf,
                                            }
                                          );
                                          if (r.ok) {
                                            invalidatePhaseQueries(queryClient, [project.id], project.clienteId);
                                            await loadConciliacao(project.id);
                                            onConciliacaoChanged?.();
                                          }
                                        } finally {
                                          setSavingItemCompraId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-500/40 font-bold text-[11px] disabled:opacity-40"
                                    >
                                      + Aditivo WBS
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Tabela Fechada Planejado x Realizado por Classe */}
                <div className="bg-[#0b101d] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-slate-200 uppercase">
                      Fechamento Orçado (WBS) × Realizado (NFs) por Classe
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Soma exata = {formatCurrencyBR(conciliacao.resumo.realizado_liquido_nf)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase">
                        <tr>
                          <th className="py-2 px-3">Classe / Macro-Etapa</th>
                          <th className="py-2 px-3 text-right">Orçado WBS</th>
                          <th className="py-2 px-3 text-right">Realizado NFs</th>
                          <th className="py-2 px-3 text-right">Desvio (R$)</th>
                          <th className="py-2 px-3 text-right">Desvio (%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                        {conciliacao.por_classe.map((row) => (
                          <tr key={row.classe} className="hover:bg-slate-800/30">
                            <td className="py-2 px-3 font-sans font-semibold text-slate-200">
                              {row.classe}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {formatNumberBR(row.planejado)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-white">
                              {formatNumberBR(row.realizado)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-bold ${
                                row.desvio <= 0 ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {row.desvio > 0 ? '+' : ''}
                              {formatNumberBR(row.desvio)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right ${
                                row.desvio <= 0 ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {row.desvio_pct > 0 ? '+' : ''}
                              {row.desvio_pct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* =========================================================================
             VISÃO 3: ORÇAMENTO WBS (Visão Hierárquica em Árvore Analítica / Accordion)
             ========================================================================= */
          <div className="flex-1 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1220px]">
              {/* Header Corporativo (Inspirado no Sienge / Mais Controle) */}
              <thead className="bg-[#0b101c] text-slate-300 border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider sticky top-0 z-10 select-none shadow-sm">
              <tr>
                <th className="py-2.5 px-3 w-16 text-center">Item</th>
                <th className="py-2.5 px-3">Descrição do Insumo / Composição</th>
                <th className="py-2.5 px-3 w-32">Ambiente</th>
                <th className="py-2.5 px-3 w-20 text-right">Qtde</th>
                <th className="py-2.5 px-3 w-14 text-center">Un.</th>
                <th className="py-2.5 px-3 w-28 text-right">Custo Unit.</th>
                <th className="py-2.5 px-3 w-32 text-right">Custo Total</th>
                <th className="py-2.5 px-3 w-20 text-center">BDI</th>
                <th className="py-2.5 px-3 w-28 text-right">Preço Unit.</th>
                <th className="py-2.5 px-3 w-32 text-right">Preço Total</th>
                <th className="py-2.5 px-3 w-20 text-right">Qtd Comp.</th>
                <th className="py-2.5 px-3 w-28 text-right">Realizado</th>
                <th className="py-2.5 px-3 w-24 text-right">Desvio</th>
                <th className="py-2.5 px-3 w-28 text-center">Status</th>
                <th className="py-2.5 px-3 w-20 text-center">Ações</th>
              </tr>
            </thead>

            {/* Linhas da WBS */}
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {activeSections.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-16 text-center text-slate-500">
                    <p className="font-semibold">Nenhum item encontrado com os filtros atuais.</p>
                  </td>
                </tr>
              ) : (
                activeSections.map((section, sIdx) => {
                  const isExpanded = Boolean(expandedSections[section.id]); // Padrão: recolhido (conforme solicitado pelo usuário)
                  const macroCode = `${sIdx + 1}.0`;
                  const macroBdi = contingencyPercent;
                  const macroCustoTotal = section.subtotal;
                  const macroPrecoTotal = macroCustoTotal * (1 + macroBdi / 100);
                  const macroRealizadoTotal = section.itens.reduce((acc, it) => {
                    const ci = concWbsById.get(it.id);
                    return acc + (ci ? ci.valor_realizado_liquido : (it.valorRealizadoLiquido || 0));
                  }, 0);
                  const macroDesvio = macroRealizadoTotal - macroCustoTotal;

                  return (
                    <React.Fragment key={section.id}>
                      {/* LINHA DE MACRO-ETAPA / NÍVEL 1 (SINTÉTICA) */}
                      <tr className="bg-[#0e1424] hover:bg-[#121a2f] border-t-2 border-b border-slate-700/80 transition-colors font-bold text-white">
                        <td className="py-2.5 px-3 text-center font-mono text-sky-400 font-extrabold">
                          {macroCode}
                        </td>
                        <td className="py-2.5 px-3" colSpan={2}>
                          <button
                            onClick={() => toggleSection(section.id)}
                            className="flex items-center gap-2.5 text-left w-full group focus:outline-none"
                          >
                            <span className="p-0.5 rounded text-slate-400 group-hover:text-amber-400 transition-colors">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </span>
                            <span className="font-black tracking-tight text-white group-hover:text-sky-300 transition-colors uppercase text-xs sm:text-[13px]">
                              {section.nome}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-slate-800 text-slate-300 font-normal">
                              {section.itens.length} {section.itens.length === 1 ? 'item' : 'itens'}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-100 font-bold tabular-nums">
                          R$ {formatNumberBR(macroCustoTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-sky-400 tabular-nums">
                          {macroBdi.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-right font-mono text-sky-400 font-black tabular-nums">
                          R$ {formatNumberBR(macroPrecoTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-400 font-bold tabular-nums">
                          {macroRealizadoTotal > 0 ? `R$ ${formatNumberBR(macroRealizadoTotal)}` : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                            macroDesvio <= 0 ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {macroRealizadoTotal > 0
                            ? `${macroDesvio > 0 ? '+' : ''}${formatNumberBR(macroDesvio)}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center text-slate-400 text-[11px]">—</td>
                        <td className="py-2.5 px-3 text-center">
                          {editModeEnabled && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (groupingMode === 'etapas') {
                                  handleOpenAddItem(
                                    section.nome,
                                    undefined,
                                    selectedAmbienteFilter !== 'todos' ? selectedAmbienteFilter : undefined
                                  );
                                } else {
                                  handleOpenAddItem(
                                    selectedGroupFilter !== 'todos' ? selectedGroupFilter : undefined,
                                    undefined,
                                    section.id
                                  );
                                }
                              }}
                              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-slate-300 transition-colors text-[11px] font-semibold"
                              title={`Adicionar item em ${section.nome}`}
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span className="hidden sm:inline">Adicionar</span>
                            </button>
                          )}
                        </td>
                      </tr>

                      {/* SUB-ITENS / NÍVEL 2 (ANALÍTICA) */}
                      {isExpanded &&
                        section.itens.map((item, itemIdx) => {
                          const itemCode = `${sIdx + 1}.${itemIdx + 1}`;
                          const isSelected = selectedInspectorItem?.id === item.id;
                          const isActiveComp = isItemActiveInComposition(item);
                          const effectiveTotal = getItemEffectiveTotal(item);
                          const roomName =
                            project.ambientes.find((a) => a.id === item.ambienteId)?.nome || 'Geral';
                          const precoUnitVenda = item.precoUnitario * (1 + contingencyPercent / 100);
                          const precoTotVenda = effectiveTotal * (1 + contingencyPercent / 100);
                          const concInfo = concWbsById.get(item.id);
                          const qtdCompReal = concInfo ? concInfo.qtd_comprada_liquida : (item.qtdCompradaLiquida || 0);
                          const valCompReal = concInfo ? concInfo.valor_realizado_liquido : (item.valorRealizadoLiquido || 0);
                          const desvioItem = concInfo ? concInfo.desvio_valor : (valCompReal - effectiveTotal);
                          const statusSup = concInfo?.status_suprimento || item.statusSuprimento || (item.comprado ? 'comprado' : 'pendente');
                          const isAditivo = (concInfo?.origem_item || item.origemItem) === 'aditivo_compra';

                          return (
                            <tr
                              key={item.id}
                              onClick={() => {
                                setSelectedInspectorItem(item);
                                setSelectedItemCode(itemCode);
                              }}
                              className={`cursor-pointer transition-colors group ${
                                !isActiveComp
                                  ? 'bg-rose-950/15 hover:bg-rose-950/25 text-slate-500 opacity-75'
                                  : isSelected
                                  ? 'bg-sky-500/15 border-y border-sky-500/40 text-white'
                                  : 'hover:bg-slate-800/40 text-slate-300'
                              }`}
                            >
                              {/* Código do Item */}
                              <td className="py-2 px-3 text-center font-mono text-slate-400 font-semibold group-hover:text-white">
                                {itemCode}
                              </td>

                              {/* Descrição do Insumo / Fabricante */}
                              <td className="py-2 px-3">
                                <div className="flex flex-col min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`font-semibold transition-colors ${
                                        !isActiveComp
                                          ? 'line-through text-slate-400'
                                          : 'text-slate-100 group-hover:text-sky-300'
                                      }`}
                                    >
                                      {item.materialNome}
                                    </span>
                                    {!isActiveComp && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold uppercase tracking-wider text-rose-300">
                                        {item.statusItem === 'substituido' ? 'Substituído' : 'Devolvido'}
                                      </span>
                                    )}
                                    {isAditivo && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                                        Aditivo
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5 font-mono">
                                    {item.fabricante && (
                                      <span className="text-amber-400/90 font-medium">
                                        Fab: {item.fabricante}
                                      </span>
                                    )}
                                    {item.lojaReferencia && (
                                      <span>• Ref: {item.lojaReferencia}</span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Ambiente */}
                              <td className="py-2 px-3">
                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-300 truncate max-w-[120px]">
                                  {roomName}
                                </span>
                              </td>

                              {/* Qtde */}
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-200">
                                {formatNumberBR(item.quantidadeComPerda)}
                              </td>

                              {/* Unidade */}
                              <td className="py-2 px-3 text-center font-mono text-slate-400 text-[11px]">
                                {item.unidade}
                              </td>

                              {/* Custo Unitário */}
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {formatNumberBR(item.precoUnitario)}
                              </td>

                              {/* Custo Total */}
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                                  isActiveComp ? 'text-slate-100' : 'text-rose-400/80 line-through'
                                }`}
                              >
                                {formatNumberBR(effectiveTotal)}
                              </td>

                              {/* BDI % */}
                              <td className="py-2 px-3 text-center font-mono text-slate-400 tabular-nums">
                                {contingencyPercent.toFixed(1)}%
                              </td>

                              {/* Preço Unitário Venda */}
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                                {formatNumberBR(precoUnitVenda)}
                              </td>

                              {/* Preço Total Venda */}
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                                  isActiveComp ? 'text-sky-400' : 'text-rose-400/80 line-through'
                                }`}
                              >
                                {formatNumberBR(precoTotVenda)}
                              </td>

                              {/* Qtd Comprada */}
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {qtdCompReal > 0 ? formatNumberBR(qtdCompReal) : '—'}
                              </td>

                              {/* Realizado NFs */}
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-400">
                                {valCompReal > 0 ? formatNumberBR(valCompReal) : '—'}
                              </td>

                              {/* Desvio Item */}
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                                  valCompReal === 0
                                    ? 'text-slate-600'
                                    : desvioItem <= 0
                                    ? 'text-emerald-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {valCompReal > 0
                                  ? `${desvioItem > 0 ? '+' : ''}${formatNumberBR(desvioItem)}`
                                  : '—'}
                              </td>

                              {/* Status Compra Pill */}
                              <td className="py-2 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleItemComprado(item.id, !!item.comprado);
                                  }}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-transform active:scale-95 ${
                                    statusSup === 'excedente'
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                      : statusSup === 'parcial'
                                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                      : statusSup === 'comprado' || item.comprado
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
                                  }`}
                                  title="Status de suprimento (clique para marcar/desmarcar compra manual)"
                                >
                                  {statusSup === 'excedente'
                                    ? 'Excedente'
                                    : statusSup === 'parcial'
                                    ? 'Parcial'
                                    : statusSup === 'comprado' || item.comprado
                                    ? 'Comprado'
                                    : 'Pendente'}
                                </button>
                              </td>

                              {/* Ações */}
                              <td className="py-2 px-3 text-center">
                                <div className="flex items-center justify-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                                  {editModeEnabled && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenEditItem(item);
                                        }}
                                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                                        title="Editar item"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteItem(item.id);
                                        }}
                                        className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                                        title="Excluir item"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                      {/* Linha inline de inclusão rápida ao final da etapa expandida */}
                      {editModeEnabled && isExpanded && (
                        <tr className="bg-[#090e1c]/70 border-b border-slate-800/80">
                          <td colSpan={15} className="py-2 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                if (groupingMode === 'etapas') {
                                  handleOpenAddItem(
                                    section.nome,
                                    undefined,
                                    selectedAmbienteFilter !== 'todos' ? selectedAmbienteFilter : undefined
                                  );
                                } else {
                                  handleOpenAddItem(
                                    selectedGroupFilter !== 'todos' ? selectedGroupFilter : undefined,
                                    undefined,
                                    section.id
                                  );
                                }
                              }}
                              className="flex items-center gap-1.5 text-xs font-bold text-sky-400 hover:text-sky-300 py-1.5 px-3 rounded-lg hover:bg-sky-500/10 transition-colors border border-dashed border-sky-500/30 hover:border-sky-500/60"
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>+ Incluir insumo em {section.nome}</span>
                            </button>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

        {/* PAINEL INSPETOR LATERAL (Slide-over da Opção 2) */}
        {selectedInspectorItem && (
          <WbsItemInspector
            item={selectedInspectorItem}
            conciliacaoItem={concWbsById.get(selectedInspectorItem.id) || null}
            onUnlinkCompra={async (itemCompraId) => {
              const r = await apiService.vincularItemCompraWbs(itemCompraId, {
                item_projeto_id: null,
              });
              if (r.ok) {
                await loadConciliacao(project.id);
                onConciliacaoChanged?.();
              }
            }}
            itemCode={selectedItemCode}
            ambienteNome={
              project.ambientes.find((a) => a.id === selectedInspectorItem.ambienteId)?.nome || 'Geral'
            }
            bdiPercent={contingencyPercent}
            onClose={() => setSelectedInspectorItem(null)}
            onToggleComprado={handleToggleItemComprado}
            onToggleStatusItem={handleToggleItemStatus}
            onEditItem={(it) => {
              handleOpenEditItem(it);
            }}
            onAddItemInStage={(classe, categoria, ambienteId) => {
              handleOpenAddItem(classe, categoria, ambienteId);
            }}
          />
        )}
      </div>

      {/* 4. STICKY FOOTER SUMMARY DOCK (Barra de Rodapé Executiva da Opção 1) */}
      <footer className="h-14 bg-[#090d16]/95 backdrop-blur-md border-t border-slate-800 px-4 flex items-center justify-between absolute bottom-0 left-0 right-0 z-30 select-none shadow-2xl">
        {/* Esquerda: Ações Rápidas de Inclusão */}
        <div className="flex items-center gap-2">
          {editModeEnabled && (
            <>
              <button
                onClick={() =>
                  handleOpenAddItem(
                    selectedGroupFilter !== 'todos' ? selectedGroupFilter : undefined,
                    undefined,
                    selectedAmbienteFilter !== 'todos' ? selectedAmbienteFilter : undefined
                  )
                }
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-md active:scale-95"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>+ Inserir Etapa / Item</span>
              </button>

              <button
                onClick={onOpenCatalog}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                <span>Do Catálogo</span>
              </button>
            </>
          )}
        </div>

        {/* Direita: Resumo Executivo Consolidado */}
        <div className="flex items-center gap-3 sm:gap-6 text-xs">
          <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider hidden lg:block font-bold">
            Resumo da Obra:
          </div>

          {/* Custo Total Direto */}
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] text-slate-400 font-medium">Custo Total:</span>
            <strong className="text-white font-mono text-sm sm:text-base font-extrabold tabular-nums">
              {formatCurrencyBR(rawTotalActive)}
            </strong>
          </div>

          {/* BDI Global Editável Inline */}
          <div className="flex items-center gap-1.5 bg-[#0f172a] px-2.5 py-1 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400">BDI:</span>
            {isEditingBdi ? (
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step="0.5"
                  value={tempBdi}
                  onChange={(e) => setTempBdi(e.target.value)}
                  className="w-14 bg-slate-950 border border-sky-400 rounded px-1 text-xs font-mono text-white text-center outline-none"
                  autoFocus
                />
                <button
                  onClick={handleSaveBdi}
                  className="p-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                  title="Salvar BDI"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setIsEditingBdi(false)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
                  title="Cancelar"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setTempBdi(String(contingencyPercent));
                  setIsEditingBdi(true);
                }}
                className="flex items-center gap-1 font-mono font-bold text-sky-400 hover:underline"
                title="Clique para editar taxa de BDI"
              >
                <span>{contingencyPercent.toFixed(1)}%</span>
                <span className="text-[10px]">📝</span>
              </button>
            )}
          </div>

          {/* Preço Global da Proposta */}
          <div className="flex items-baseline gap-1.5 bg-emerald-950/20 px-3 py-1 rounded-lg border border-emerald-800/40">
            <span className="text-[11px] text-emerald-400/90 font-medium">Preço Venda:</span>
            <strong className="text-emerald-400 font-mono text-sm sm:text-base font-black tabular-nums">
              {formatCurrencyBR(globalProjectBudget)}
            </strong>
          </div>
        </div>
      </footer>

      {/* Modal de Criação / Edição de Item */}
      <ProjectItemModal
        isOpen={isItemModalOpen}
        onClose={() => setIsItemModalOpen(false)}
        mode={itemModalMode}
        itemToEdit={itemToEdit}
        initialData={itemToEdit}
        ambientes={project.ambientes}
        taxonomia={taxonomia}
        materials={materials}
        preselectedClasse={preselectedGroupForNewItem}
        preselectedGroup={preselectedGroupForNewItem}
        preselectedCategoria={preselectedCategoryForNewItem}
        preselectedCategory={preselectedCategoryForNewItem}
        preselectedAmbienteId={preselectedAmbienteForNewItem}
        onSave={handleSaveItem}
      />
    </div>
  );
};
