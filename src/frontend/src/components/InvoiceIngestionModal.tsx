import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Sparkles,
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Store,
  Plus,
  Trash2,
  CreditCard,
  RefreshCw,
  FileCode,
  Check,
  Split,
  Files,
  Loader2,
  CheckCheck,
  Wrench,
  Package,
} from 'lucide-react';
import {
  CategoriaServicoObra,
  Cliente,
  Projeto,
  NotaFiscalExtraida,
  ItemNotaFiscalExtraido,
  ItemProjeto,
  CompraReal,
  NfAlocacaoFase,
  CreditoFornecedor,
} from '../types';
import { apiService } from '../services/apiService';
import { getActiveCompositionItems } from '../utils/budgetComposition';

interface InvoiceIngestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProject: Projeto | null;
  activeCliente?: Cliente | null;
  clientProjects?: Projeto[];
  defaultDestino?: 'materiais' | 'servicos';
  onProjectUpdated: (project: Projeto) => void;
  onMultiProjectUpdated?: (projects: Projeto[]) => void;
  onServicosCreated?: () => void;
}

type Step = 'upload' | 'processing' | 'review';
type BatchItemStatus = 'queued' | 'processing' | 'ready' | 'confirmed' | 'error';

interface BatchIngestionItem {
  id: string;
  fileKey: string;
  file: File;
  previewUrl: string | null;
  status: BatchItemStatus;
  statusMessage: string;
  extractedData: NotaFiscalExtraida;
  condicaoPagamento: 'a_vista' | 'parcelado';
  parcelas: number;
  splitMode: 'unico' | 'percentual' | 'valor_manual' | 'por_item';
  splitPctMap: Record<string, number>;
  splitValMap: Record<string, number>;
  destinoTipo: 'materiais' | 'servicos';
  categoriaServico: CategoriaServicoObra;
  statusPagamentoServico: 'pago' | 'programado' | 'pendente';
  selectedCreditoId: string;
  valorCreditoAplicar: string;
  confirmError: string | null;
  confirmedCompraId: string | null;
}

const createDefaultExtractedData = (fileName: string): NotaFiscalExtraida => ({
  sucesso: true,
  metodoExtracao: 'ia_multimodal',
  fornecedorNome: '',
  cnpj: '',
  numeroNf: '',
  serie: '',
  chaveAcesso: '',
  dataCompra: new Date().toISOString().split('T')[0],
  valorTotal: 0,
  valorFrete: 0,
  valorDesconto: 0,
  formaPagamentoSugerida: 'cartao_credito',
  itens: [],
  confiancaGeral: 0.95,
  arquivoNome: fileName,
});

const getFileKey = (file: File) => `${file.name}::${file.size}::${file.lastModified}`;

export const InvoiceIngestionModal: React.FC<InvoiceIngestionModalProps> = ({
  isOpen,
  onClose,
  activeProject,
  activeCliente,
  clientProjects,
  defaultDestino,
  onProjectUpdated,
  onMultiProjectUpdated,
  onServicosCreated,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>('upload');
  const [dragActive, setDragActive] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchIngestionItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [availableCreditos, setAvailableCreditos] = useState<CreditoFornecedor[]>([]);

  const batchItemsRef = useRef<BatchIngestionItem[]>(batchItems);
  useEffect(() => {
    batchItemsRef.current = batchItems;
  }, [batchItems]);

  const resolvedClienteId = activeCliente?.id || activeProject?.clienteId || null;

  useEffect(() => {
    if (isOpen && resolvedClienteId) {
      void apiService.getCreditosCliente(resolvedClienteId).then((list) => {
        setAvailableCreditos(list.filter((c) => c.saldoDisponivel > 0));
      });
    } else {
      setAvailableCreditos([]);
    }
  }, [isOpen, resolvedClienteId]);

  if (!isOpen || (!activeProject && !activeCliente)) return null;

  const obrasCliente =
    clientProjects && clientProjects.length > 0
      ? clientProjects.filter((p) => !resolvedClienteId || p.clienteId === resolvedClienteId)
      : activeProject
      ? [activeProject]
      : [];

  const defaultProject = activeProject || obrasCliente[0] || null;

  const projectItemsWbs: ItemProjeto[] =
    defaultProject?.cenarios?.find((c) => c.id === defaultProject.cenarioAtivoId)?.itens ||
    defaultProject?.cenarios?.[0]?.itens ||
    [];

  const currentScenario =
    defaultProject?.cenarios?.find((c) => c.id === defaultProject.cenarioAtivoId) ||
    defaultProject?.cenarios?.[0];
  const plannedItems: ItemProjeto[] = getActiveCompositionItems(currentScenario?.itens);

  const activeItem =
    batchItems.find((it) => it.id === activeBatchId) || batchItems[0] || null;

  const updateBatchItem = (id: string, updater: (prev: BatchIngestionItem) => BatchIngestionItem) => {
    setBatchItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  };

  const updateActiveItem = (updater: (prev: BatchIngestionItem) => BatchIngestionItem) => {
    if (!activeItem) return;
    updateBatchItem(activeItem.id, updater);
  };

  const handleReset = () => {
    batchItemsRef.current.forEach((it) => {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    setStep('upload');
    setBatchItems([]);
    setActiveBatchId(null);
    setErrorMessage(null);
    setIsConfirming(false);
  };

  const extractSingleFile = async (itemId: string, file: File) => {
    updateBatchItem(itemId, (prev) => ({
      ...prev,
      status: 'processing',
      statusMessage: 'Executando extração de dados fiscais (NF-e / NFS-e / NFC-e)...',
    }));

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (defaultProject) {
        formData.append('projeto_id', defaultProject.id);
      }

      const extracted = await apiService.ingestNotaFiscal(formData);
      const formaSug = extracted.formaPagamentoSugerida || 'cartao_credito';
      const condSug: 'a_vista' | 'parcelado' =
        formaSug === 'cartao_credito' || formaSug === 'boleto' ? 'parcelado' : 'a_vista';

      const suggestedDestino: 'materiais' | 'servicos' =
        defaultDestino ||
        (extracted.tipoDocumentoSugerido === 'servicos' ? 'servicos' : 'materiais');

      updateBatchItem(itemId, (prev) => ({
        ...prev,
        status: 'ready',
        statusMessage: 'Extração concluída',
        condicaoPagamento: condSug,
        destinoTipo: suggestedDestino,
        splitMode:
          suggestedDestino === 'servicos' && prev.splitMode === 'por_item'
            ? 'unico'
            : prev.splitMode,
        extractedData: {
          ...extracted,
          itens: (extracted.itens || []).map((it, idx) => ({
            ...it,
            id: it.id || `item-${idx + 1}`,
          })),
        },
      }));
    } catch (err: any) {
      console.error('Erro na ingestão do arquivo:', file.name, err);
      const errMsg = err?.detail || err?.message || 'Falha ao extrair dados da nota fiscal no servidor.';
      updateBatchItem(itemId, (prev) => ({
        ...prev,
        status: 'error',
        statusMessage: errMsg,
        confirmError: errMsg,
      }));
      setErrorMessage(errMsg);
    } finally {
      setStep((currStep) => (currStep === 'processing' ? 'review' : currStep));
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setErrorMessage(null);
    const existingKeys = new Set(batchItemsRef.current.map((it) => it.fileKey));
    const uniqueFiles = incoming.filter((f) => !existingKeys.has(getFileKey(f)));

    if (uniqueFiles.length === 0) {
      setErrorMessage('Os arquivos selecionados já estão carregados neste lote.');
      return;
    }

    const createdItems: BatchIngestionItem[] = uniqueFiles.map((file, idx) => {
      const fnLow = file.name.toLowerCase();
      const autoSrv =
        defaultDestino === 'servicos' ||
        fnLow.includes('nfse') ||
        fnLow.includes('locabem') ||
        fnLow.includes('eletr') ||
        fnLow.includes('servi');
      return {
        id: `batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        fileKey: getFileKey(file),
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
        status: 'queued',
        statusMessage: 'Na fila para leitura agêntica...',
        extractedData: createDefaultExtractedData(file.name),
        condicaoPagamento: 'parcelado',
        parcelas: 1,
        splitMode: 'unico',
        splitPctMap: defaultProject ? { [defaultProject.id]: 100 } : {},
        splitValMap: {},
        destinoTipo: autoSrv ? 'servicos' : 'materiais',
        categoriaServico: fnLow.includes('locabem') || fnLow.includes('cacamb')
          ? 'cacamba_limpeza'
          : fnLow.includes('eletr')
          ? 'hidraulica_eletrica'
          : 'empreitada_global',
        statusPagamentoServico: 'pago',
        selectedCreditoId: '',
        valorCreditoAplicar: '',
        confirmError: null,
        confirmedCompraId: null,
      };
    });

    setBatchItems((prev) => [...prev, ...createdItems]);
    setActiveBatchId((curr) => curr || createdItems[0].id);
    setStep((curr) => (curr === 'upload' ? 'processing' : curr));

    // Processa o lote com concorrência controlada (até 2 documentos simultâneos)
    for (let i = 0; i < createdItems.length; i += 2) {
      const slice = createdItems.slice(i, i + 2);
      await Promise.all(slice.map((item) => extractSingleFile(item.id, item.file)));
    }
  };

  // Drag & drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void handleFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  const handleRemoveFromBatch = (id: string) => {
    const target = batchItems.find((it) => it.id === id);
    if (!target || target.status === 'confirmed') return;
    if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);

    const remaining = batchItems.filter((it) => it.id !== id);
    setBatchItems(remaining);
    if (remaining.length === 0) {
      setActiveBatchId(null);
      setStep('upload');
    } else if (activeBatchId === id) {
      setActiveBatchId(remaining[0].id);
    }
  };

  // Atualizações no formulário da NF ativa
  const handleItemChange = (index: number, field: keyof ItemNotaFiscalExtraido, value: any) => {
    updateActiveItem((prev) => {
      const updatedItens = [...prev.extractedData.itens];
      const current = { ...updatedItens[index], [field]: value };

      if (field === 'quantidade' || field === 'valorUnitario') {
        const q = field === 'quantidade' ? Number(value) : current.quantidade;
        const u = field === 'valorUnitario' ? Number(value) : current.valorUnitario;
        current.valorTotal = Math.round(q * u * 100) / 100;
      }

      updatedItens[index] = current;
      const newTotal = updatedItens.reduce((sum, it) => sum + (it.valorTotal || 0), 0);

      return {
        ...prev,
        confirmError: null,
        extractedData: {
          ...prev.extractedData,
          itens: updatedItens,
          valorTotal:
            Math.round(
              (newTotal +
                (prev.extractedData.valorFrete || 0) -
                (prev.extractedData.valorDesconto || 0)) *
                100
            ) / 100,
        },
      };
    });
  };

  const handleAddItem = () => {
    updateActiveItem((prev) => {
      const newItem: ItemNotaFiscalExtraido = {
        id: `manual-item-${Date.now()}`,
        descricao: '',
        quantidade: 1,
        unidade: 'un',
        valorUnitario: 0,
        valorTotal: 0,
        categoriaSugerida: 'Materiais',
      };
      return {
        ...prev,
        extractedData: {
          ...prev.extractedData,
          itens: [...prev.extractedData.itens, newItem],
        },
      };
    });
  };

  const handleRemoveItem = (index: number) => {
    updateActiveItem((prev) => {
      const updatedItens = prev.extractedData.itens.filter((_, i) => i !== index);
      const newTotal = updatedItens.reduce((sum, it) => sum + (it.valorTotal || 0), 0);
      return {
        ...prev,
        extractedData: {
          ...prev.extractedData,
          itens: updatedItens,
          valorTotal:
            Math.round(
              (newTotal +
                (prev.extractedData.valorFrete || 0) -
                (prev.extractedData.valorDesconto || 0)) *
                100
            ) / 100,
        },
      };
    });
  };

  // Calcula as alocações finais por fase do cliente antes de persistir
  const computeFinalAlocacoes = (
    item: BatchIngestionItem
  ): {
    criterio: NfAlocacaoFase['criterioSplit'];
    alocacoes: NfAlocacaoFase[];
    error?: string;
  } => {
    const { extractedData, splitMode, splitPctMap, splitValMap } = item;
    const total = Math.round((extractedData.valorTotal || 0) * 100) / 100;
    if (splitMode === 'unico' || obrasCliente.length <= 1) {
      if (!defaultProject) {
        return {
          criterio: 'unico',
          alocacoes: [],
        };
      }
      return {
        criterio: 'unico',
        alocacoes: [
          {
            projetoId: defaultProject.id,
            projetoNome: defaultProject.nome,
            codigoObra: defaultProject.codigoObra,
            criterioSplit: 'unico',
            percentualAlocado: 100,
            valorAlocado: total,
          },
        ],
      };
    }

    if (splitMode === 'percentual') {
      const ativos = obrasCliente.filter((o) => (Number(splitPctMap[o.id]) || 0) > 0);
      const soma = ativos.reduce((acc, o) => acc + (Number(splitPctMap[o.id]) || 0), 0);
      if (ativos.length === 0 || Math.abs(soma - 100) > 0.1) {
        return {
          criterio: 'percentual',
          alocacoes: [],
          error: `A soma dos percentuais do split deve fechar em 100% (atual: ${soma.toFixed(1)}%).`,
        };
      }
      let accVal = 0;
      const alocacoes: NfAlocacaoFase[] = ativos.map((o, idx) => {
        const pct = Number(splitPctMap[o.id]);
        const val =
          idx < ativos.length - 1
            ? Math.round(total * (pct / 100) * 100) / 100
            : Math.round((total - accVal) * 100) / 100;
        accVal += val;
        return {
          projetoId: o.id,
          projetoNome: o.nome,
          codigoObra: o.codigoObra,
          criterioSplit: ativos.length === 1 ? 'unico' : 'percentual',
          percentualAlocado: pct,
          valorAlocado: val,
        };
      });
      return { criterio: ativos.length === 1 ? 'unico' : 'percentual', alocacoes };
    }

    if (splitMode === 'valor_manual') {
      const ativos = obrasCliente.filter((o) => (Number(splitValMap[o.id]) || 0) > 0);
      const soma =
        Math.round(ativos.reduce((acc, o) => acc + (Number(splitValMap[o.id]) || 0), 0) * 100) /
        100;
      if (ativos.length === 0 || Math.abs(soma - total) > 0.02) {
        return {
          criterio: 'valor_manual',
          alocacoes: [],
          error: `A soma dos valores do split (R$ ${soma.toFixed(2)}) deve fechar com o total da NF (R$ ${total.toFixed(2)}).`,
        };
      }
      const alocacoes: NfAlocacaoFase[] = ativos.map((o) => {
        const val = Math.round(Number(splitValMap[o.id]) * 100) / 100;
        return {
          projetoId: o.id,
          projetoNome: o.nome,
          codigoObra: o.codigoObra,
          criterioSplit: ativos.length === 1 ? 'unico' : 'valor_manual',
          percentualAlocado: total > 0 ? Math.round((val / total) * 1000) / 10 : 0,
          valorAlocado: val,
        };
      });
      return { criterio: ativos.length === 1 ? 'unico' : 'valor_manual', alocacoes };
    }

    // por_item
    const subByPhase: Record<string, number> = {};
    extractedData.itens.forEach((it) => {
      const destId = it.projetoIdDestino || defaultProject?.id || '';
      if (destId) {
        subByPhase[destId] = (subByPhase[destId] || 0) + Number(it.valorTotal || 0);
      }
    });
    const entries = Object.entries(subByPhase).filter(([, v]) => v > 0);
    const somaItens = entries.reduce((acc, [, v]) => acc + v, 0);
    if (entries.length === 0 || somaItens <= 0) {
      return {
        criterio: 'por_item',
        alocacoes: [],
        error: 'Informe valores válidos nos itens para calcular o split por item.',
      };
    }
    let accVal = 0;
    const alocacoes: NfAlocacaoFase[] = entries.map(([pid, sub], idx) => {
      const obra = obrasCliente.find((o) => o.id === pid);
      const val =
        idx < entries.length - 1
          ? Math.round(total * (sub / somaItens) * 100) / 100
          : Math.round((total - accVal) * 100) / 100;
      accVal += val;
      return {
        projetoId: pid,
        projetoNome: obra?.nome || pid,
        codigoObra: obra?.codigoObra,
        criterioSplit: entries.length === 1 ? 'unico' : 'por_item',
        percentualAlocado: total > 0 ? Math.round((val / total) * 1000) / 10 : 0,
        valorAlocado: val,
      };
    });
    return { criterio: entries.length === 1 ? 'unico' : 'por_item', alocacoes };
  };

  const persistSingleBatchItem = async (item: BatchIngestionItem): Promise<boolean> => {
    const {
      extractedData,
      condicaoPagamento,
      parcelas,
      selectedCreditoId,
      valorCreditoAplicar,
    } = item;

    if (!extractedData.fornecedorNome || extractedData.valorTotal <= 0) {
      const msg = 'Por favor, informe o fornecedor e o valor total maior que zero.';
      updateBatchItem(item.id, (prev) => ({ ...prev, confirmError: msg }));
      setErrorMessage(msg);
      return false;
    }

    const splitResult = computeFinalAlocacoes(item);
    if (splitResult.error) {
      updateBatchItem(item.id, (prev) => ({ ...prev, confirmError: splitResult.error || null }));
      setErrorMessage(splitResult.error);
      return false;
    }
    const { criterio, alocacoes } = splitResult;

    // Ramo específico para NFS-e de Serviços (Gestão de Serviços + Rateio entre Fases)
    if (item.destinoTipo === 'servicos') {
      const escopoTexto =
        extractedData.itens.map((it) => it.descricao).filter(Boolean).join('; ') ||
        extractedData.observacoes ||
        `NFS-e ${extractedData.numeroNf || 'S/N'}`;
      const resSrv = await apiService.confirmarNfseServico({
        cliente_id: resolvedClienteId,
        projeto_macro_id: defaultProject?.projetoMacroId || null,
        projeto_id: alocacoes.length === 1 ? alocacoes[0].projetoId : null,
        prestador_nome: extractedData.fornecedorNome,
        cnpj_prestador: extractedData.cnpj || null,
        numero_nfse: extractedData.numeroNf || null,
        chave_acesso_nfse: extractedData.chaveAcesso || null,
        arquivo_hash_sha256: extractedData.arquivoHashSha256 || null,
        arquivo_repositorio_path: `04. Rep_NFs/Serviços/${item.file.name}`,
        data_emissao: extractedData.dataCompra,
        valor_total: extractedData.valorTotal,
        titulo: `NFS-e ${extractedData.numeroNf || 'S/N'} — ${extractedData.fornecedorNome}`,
        escopo_etapa: escopoTexto,
        categoria: item.categoriaServico,
        forma_pagamento: extractedData.formaPagamentoSugerida,
        status_pagamento: item.statusPagamentoServico,
        observacoes: extractedData.observacoes,
        criterio_split: criterio === 'por_item' ? 'valor_manual' : criterio,
        alocacoes: alocacoes.map((a) => ({
          projeto_id: a.projetoId,
          valor_alocado: a.valorAlocado,
          percentual_alocado: a.percentualAlocado,
        })),
      });

      if (!resSrv.ok) {
        const errMsg = resSrv.errorDetail || 'Falha ao gravar NFS-e no módulo de Serviços.';
        updateBatchItem(item.id, (prev) => ({
          ...prev,
          status: 'error',
          confirmError: errMsg,
        }));
        setErrorMessage(errMsg);
        return false;
      }

      onServicosCreated?.();
      updateBatchItem(item.id, (prev) => ({
        ...prev,
        status: 'confirmed',
        statusMessage: 'NFS-e lançada em Gestão de Serviços',
        confirmError: null,
        confirmedCompraId: resSrv.servico?.id || null,
      }));
      return true;
    }

    const isSplit = alocacoes.length > 1;
    const itemCredito = availableCreditos.find((c) => c.id === selectedCreditoId) || null;
    const creditoAbatido = itemCredito
      ? Math.min(
          extractedData.valorTotal,
          itemCredito.saldoDisponivel,
          Math.max(0, parseFloat(valorCreditoAplicar || '0') || itemCredito.saldoDisponivel)
        )
      : 0;

    let backendCompraId: string | null = null;
    try {
      const json = await apiService.confirmarNotaFiscal({
        cliente_id: resolvedClienteId,
        projeto_macro_id: defaultProject?.projetoMacroId || null,
        projeto_id: defaultProject?.id || null,
        fornecedor_nome: extractedData.fornecedorNome,
        cnpj: extractedData.cnpj,
        numero_nf: extractedData.numeroNf,
        chave_acesso: extractedData.chaveAcesso || null,
        arquivo_hash_sha256: extractedData.arquivoHashSha256 || null,
        arquivo_repositorio_path: item.file.name,
        data_compra: extractedData.dataCompra,
        valor_total: extractedData.valorTotal,
        valor_frete: extractedData.valorFrete || 0,
        valor_desconto_geral: extractedData.valorDesconto || 0,
        forma_pagamento: extractedData.formaPagamentoSugerida,
        condicao_pagamento: condicaoPagamento,
        quantidade_parcelas: condicaoPagamento === 'a_vista' ? 1 : Math.max(1, parcelas),
        observacoes: extractedData.observacoes,
        criterio_split: criterio,
        credito_id: selectedCreditoId || null,
        valor_credito_aplicar: creditoAbatido > 0 ? creditoAbatido : null,
        alocacoes: alocacoes.map((a) => ({
          projeto_id: a.projetoId,
          valor_alocado: a.valorAlocado,
          percentual_alocado: a.percentualAlocado,
        })),
        itens: extractedData.itens.map((it) => ({
          ...it,
          projeto_id_destino: it.projetoIdDestino || defaultProject?.id || null,
        })),
      });
      backendCompraId = json?.compra_id || null;
    } catch (err: any) {
      const failureMsg =
        err?.detail || err?.message || 'Erro ao confirmar e gravar Nota Fiscal no PostgreSQL.';
      updateBatchItem(item.id, (prev) => ({
        ...prev,
        status: 'error',
        confirmError: failureMsg,
      }));
      setErrorMessage(failureMsg);
      return false;
    }

    if (onMultiProjectUpdated) {
      onMultiProjectUpdated([]);
    } else if (defaultProject) {
      onProjectUpdated(defaultProject);
    }

    if (resolvedClienteId) {
      void apiService.getCreditosCliente(resolvedClienteId).then((list) => {
        setAvailableCreditos(list.filter((c) => c.saldoDisponivel > 0));
      }).catch(() => {});
    }

    updateBatchItem(item.id, (prev) => ({
      ...prev,
      status: 'confirmed',
      statusMessage: 'Lançada no PostgreSQL',
      confirmError: null,
      confirmedCompraId: backendCompraId || undefined,
    }));

    return true;
  };

  const handleConfirmActive = async () => {
    if (!activeItem || isConfirming) return;
    setErrorMessage(null);
    setIsConfirming(true);
    try {
      const ok = await persistSingleBatchItem(activeItem);
      if (!ok) return;

      const snapshot = batchItemsRef.current.map((it) =>
        it.id === activeItem.id ? { ...it, status: 'confirmed' as BatchItemStatus } : it
      );
      const nextPending = snapshot.find((it) => it.status !== 'confirmed');
      if (nextPending) {
        setActiveBatchId(nextPending.id);
      } else {
        handleReset();
        onClose();
      }
    } finally {
      setIsConfirming(false);
    }
  };

  const handleConfirmAllReady = async () => {
    if (isConfirming) return;
    const targets = batchItemsRef.current.filter((it) => it.status === 'ready');
    if (targets.length === 0) return;

    setErrorMessage(null);
    setIsConfirming(true);
    try {
      let allOk = true;
      for (const item of targets) {
        const ok = await persistSingleBatchItem(item);
        if (!ok) {
          setActiveBatchId(item.id);
          allOk = false;
          break;
        }
      }
      if (allOk) {
        const hasPendingProcessing = batchItemsRef.current.some(
          (it) => it.status === 'queued' || it.status === 'processing'
        );
        if (!hasPendingProcessing) {
          handleReset();
          onClose();
        }
      }
    } finally {
      setIsConfirming(false);
    }
  };

  const readyCount = batchItems.filter((it) => it.status === 'ready').length;
  const confirmedCount = batchItems.filter((it) => it.status === 'confirmed').length;
  const processingCount = batchItems.filter(
    (it) => it.status === 'queued' || it.status === 'processing'
  ).length;

  const selectedCredito =
    activeItem && availableCreditos.find((c) => c.id === activeItem.selectedCreditoId);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 selection:bg-amber-400 selection:text-slate-950 animate-in fade-in duration-200">
      <div className="bg-[#0b101d] border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Hidden multi-file input available across upload and review */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.webp,.xml"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Header do Modal */}
        <div className="px-5 py-4 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-md shadow-amber-500/20">
              <Sparkles className="w-5 h-5 fill-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white tracking-tight">
                  Ingestão Agêntica de Notas & Cupons Fiscais
                </h2>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-400/10 text-amber-300 border border-amber-400/30">
                  Multimodal IA · Lote
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Seleção múltipla de DANFE, NFS-e de Serviços (DANFSe), NFC-e / SAT e XML com conciliação na WBS
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              handleReset();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mensagem de Erro se houver */}
        {(errorMessage || activeItem?.confirmError) && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-rose-950/40 border border-rose-800/70 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMessage || activeItem?.confirmError}</span>
          </div>
        )}

        {/* Conteúdo Dinâmico por Etapa */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ETAPA 1: UPLOAD / DRAG & DROP MULTI-ARQUIVO */}
          {step === 'upload' && (
            <div className="space-y-4">
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                  dragActive
                    ? 'border-amber-400 bg-amber-400/5 scale-[0.99]'
                    : 'border-slate-800 hover:border-slate-700 bg-slate-900/30 hover:bg-slate-900/50'
                }`}
              >
                <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center justify-center text-amber-400 shadow-inner">
                  <UploadCloud className="w-7 h-7 stroke-[2.2]" />
                </div>

                <h3 className="text-sm font-bold text-slate-100 mb-1">
                  Arraste uma ou múltiplas Notas Fiscais ou clique para selecionar
                </h3>
                <p className="text-xs text-slate-400 max-w-lg mx-auto mb-4">
                  Suporta <strong>PDFs de DANFE e NFS-e / DANFSe (Serviços)</strong>,{' '}
                  <strong>fotos de cupom (NFC-e / SAT)</strong> e arquivos <strong>XML</strong>{' '}
                  oficiais da SEFAZ — selecione vários arquivos de uma vez para processamento em lote.
                </p>

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700 text-xs font-mono text-slate-300">
                  <Files className="w-3.5 h-3.5 text-amber-400" />
                  <span>Multi-seleção habilitada: PDF, JPG, PNG, WEBP, XML</span>
                </div>
              </div>

              {/* Badges dos Fornecedores e Modelos Suportados */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 text-xs">
                <span className="font-mono text-[10px] text-slate-400 uppercase tracking-wider block mb-2 font-bold">
                  Formatos e Lojas Pré-calibrados:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-800">
                    <Store className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                    <span>Telhanorte / Sodimac</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-800">
                    <FileText className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
                    <span>NFS-e / DANFSe Serviços</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-800">
                    <Store className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                    <span>Depósitos (Cupom SAT)</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-800">
                    <FileCode className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    <span>XML SEFAZ (Direto)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 2: PROCESSAMENTO DO LOTE */}
          {step === 'processing' && (
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400">
                <Sparkles className="w-8 h-8 fill-amber-400 animate-spin" />
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">
                  Processando Lote com Agente Multimodal ({batchItems.length}{' '}
                  {batchItems.length === 1 ? 'documento' : 'documentos'})
                </h3>
                <p className="text-xs text-amber-300 font-mono">
                  Extraindo fornecedor, itens/serviços, impostos, chave e conciliação WBS...
                </p>
              </div>

              <div className="w-full max-w-lg space-y-2 text-left">
                {batchItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] text-slate-500">#{idx + 1}</span>
                      <span className="text-slate-200 font-semibold truncate">{item.file.name}</span>
                    </div>
                    <span className="text-[11px] font-mono text-amber-300 flex items-center gap-1.5 flex-shrink-0">
                      {item.status === 'ready' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                      )}
                      <span>
                        {item.status === 'ready'
                          ? 'Pronto'
                          : item.status === 'processing'
                          ? 'Extraindo...'
                          : 'Na fila'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ETAPA 3: CONFERÊNCIA & AUDITORIA DO LOTE (HUMAN-IN-THE-LOOP) */}
          {step === 'review' && activeItem && (
            <div className="space-y-4">
              {/* Barra do Lote / Fila de Arquivos */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Files className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-white">
                      Lote de Ingestão ({batchItems.length}{' '}
                      {batchItems.length === 1 ? 'arquivo' : 'arquivos'})
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      · {confirmedCount} lançada{confirmedCount === 1 ? '' : 's'} · {readyCount}{' '}
                      pronta{readyCount === 1 ? '' : 's'}
                      {processingCount > 0 ? ` · ${processingCount} em leitura IA...` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-300"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Adicionar NFs</span>
                  </button>
                </div>

                {batchItems.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {batchItems.map((item, idx) => {
                      const isActive = item.id === activeItem.id;
                      const isProcessing =
                        item.status === 'queued' || item.status === 'processing';
                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            setActiveBatchId(item.id);
                            setErrorMessage(null);
                          }}
                          className={`group flex items-center gap-2 px-3 py-2 rounded-xl border text-left cursor-pointer min-w-[210px] max-w-[260px] flex-shrink-0 transition-all ${
                            isActive
                              ? 'bg-amber-400/10 border-amber-400 text-white'
                              : item.status === 'confirmed'
                              ? 'bg-emerald-950/30 border-emerald-700/50 text-emerald-200'
                              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-mono text-slate-400">
                                #{idx + 1}{' '}
                                {item.extractedData.numeroNf
                                  ? `· NF ${item.extractedData.numeroNf}`
                                  : ''}
                              </span>
                              {item.status === 'confirmed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                              ) : isProcessing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 flex-shrink-0" />
                              ) : item.status === 'error' ? (
                                <AlertCircle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                              ) : null}
                            </div>
                            <p className="text-xs font-bold truncate">{item.file.name}</p>
                            <p className="text-[11px] font-mono text-amber-300 truncate">
                              {isProcessing
                                ? 'Extraindo...'
                                : `R$ ${(item.extractedData.valorTotal || 0).toLocaleString('pt-BR', {
                                    minimumFractionDigits: 2,
                                  })}`}
                            </p>
                          </div>
                          {item.status !== 'confirmed' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFromBatch(item.id);
                              }}
                              title="Remover do lote"
                              className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeItem.status === 'queued' || activeItem.status === 'processing' ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 bg-slate-900/30 border border-slate-800 rounded-xl">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                  <p className="text-sm font-bold text-white">{activeItem.file.name}</p>
                  <p className="text-xs font-mono text-amber-300">{activeItem.statusMessage}</p>
                </div>
              ) : (
                <>
                  {/* Banner de Origem da Extração */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      <span className="text-slate-300">
                        Extraído via{' '}
                        <strong className="text-white uppercase font-mono">
                          {activeItem.extractedData.metodoExtracao === 'xml_sefaz'
                            ? 'XML Oficial SEFAZ'
                            : 'Agente Multimodal IA'}
                        </strong>
                        {activeItem.extractedData.cnpj
                          ? ` · CNPJ ${activeItem.extractedData.cnpj}`
                          : ''}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-emerald-400">
                      Precisão: {(activeItem.extractedData.confiancaGeral * 100).toFixed(0)}%
                    </span>
                  </div>

                  {/* Seletor de Destino: Materiais vs Serviços (NFS-e) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                        Destino no Repositório:
                      </span>
                      <div className="inline-flex bg-slate-950 p-1 rounded-lg border border-slate-800 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveItem((prev) => ({ ...prev, destinoTipo: 'materiais' }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-colors ${
                            activeItem.destinoTipo === 'materiais'
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Package className="w-3.5 h-3.5" />
                          Materiais (Compras &amp; NFs)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveItem((prev) => ({
                              ...prev,
                              destinoTipo: 'servicos',
                              splitMode: prev.splitMode === 'por_item' ? 'unico' : prev.splitMode,
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-colors ${
                            activeItem.destinoTipo === 'servicos'
                              ? 'bg-sky-400 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Serviços (NFS-e → Gestão de Serviços)
                        </button>
                      </div>
                    </div>

                    {activeItem.destinoTipo === 'servicos' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={activeItem.categoriaServico}
                          onChange={(e) =>
                            updateActiveItem((prev) => ({
                              ...prev,
                              categoriaServico: e.target.value as CategoriaServicoObra,
                            }))
                          }
                          className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-sky-200 outline-none"
                        >
                          <option value="hidraulica_eletrica">Hidráulica &amp; Elétrica</option>
                          <option value="cacamba_limpeza">Caçamba &amp; Limpeza</option>
                          <option value="empreitada_global">Empreitada Global</option>
                          <option value="demolicao_civil">Demolição &amp; Civil</option>
                          <option value="pintura">Pintura</option>
                          <option value="marmoraria">Marmoraria</option>
                          <option value="gesso_drywall">Gesso &amp; Drywall</option>
                          <option value="aditivo_extra">Aditivo / Extra</option>
                        </select>
                        <select
                          value={activeItem.statusPagamentoServico}
                          onChange={(e) =>
                            updateActiveItem((prev) => ({
                              ...prev,
                              statusPagamentoServico: e.target.value as 'pago' | 'programado' | 'pendente',
                            }))
                          }
                          className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-emerald-300 outline-none"
                        >
                          <option value="pago">Pagamento: Pago</option>
                          <option value="programado">Pagamento: Programado</option>
                          <option value="pendente">Pagamento: Pendente</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Grid de Metadados Principais da NF */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900/40 p-4 rounded-xl border border-slate-800/80 text-xs">
                    {/* Fornecedor */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        Fornecedor / Prestador *
                      </label>
                      <input
                        type="text"
                        value={activeItem.extractedData.fornecedorNome}
                        onChange={(e) =>
                          updateActiveItem((prev) => ({
                            ...prev,
                            confirmError: null,
                            extractedData: {
                              ...prev.extractedData,
                              fornecedorNome: e.target.value,
                            },
                          }))
                        }
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-semibold outline-none focus:border-amber-400"
                      />
                    </div>

                    {/* Número da NF / NFS-e / Cupom */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        Número NF / NFS-e / Cupom
                      </label>
                      <input
                        type="text"
                        value={activeItem.extractedData.numeroNf || ''}
                        onChange={(e) =>
                          updateActiveItem((prev) => ({
                            ...prev,
                            extractedData: {
                              ...prev.extractedData,
                              numeroNf: e.target.value,
                            },
                          }))
                        }
                        placeholder="Ex: 107 / 001.294"
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                    </div>

                    {/* Data de Emissão */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        Data da Compra / Emissão
                      </label>
                      <input
                        type="date"
                        value={activeItem.extractedData.dataCompra}
                        onChange={(e) =>
                          updateActiveItem((prev) => ({
                            ...prev,
                            extractedData: {
                              ...prev.extractedData,
                              dataCompra: e.target.value,
                            },
                          }))
                        }
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                    </div>

                    {/* Forma de Pagamento */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        Meio de Pagamento
                      </label>
                      <select
                        value={activeItem.extractedData.formaPagamentoSugerida}
                        onChange={(e) => {
                          const novaForma = e.target.value as CompraReal['formaPagamento'];
                          const isVista =
                            novaForma === 'pix' ||
                            novaForma === 'dinheiro' ||
                            novaForma === 'cartao_debito' ||
                            novaForma === 'transferencia';
                          updateActiveItem((prev) => ({
                            ...prev,
                            condicaoPagamento: isVista ? 'a_vista' : 'parcelado',
                            parcelas: isVista ? 1 : prev.parcelas,
                            extractedData: {
                              ...prev.extractedData,
                              formaPagamentoSugerida: novaForma,
                            },
                          }));
                        }}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      >
                        <option value="cartao_credito">Cartão de Crédito</option>
                        <option value="pix">PIX</option>
                        <option value="cartao_debito">Cartão de Débito</option>
                        <option value="boleto">Boleto Bancário</option>
                        <option value="transferencia">Transferência</option>
                        <option value="dinheiro">Dinheiro em Espécie</option>
                      </select>
                    </div>

                    {/* Condição / Parcelas */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        Condição (À vista / n vezes)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={
                            activeItem.condicaoPagamento === 'a_vista'
                              ? 'a_vista'
                              : String(activeItem.parcelas)
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            updateActiveItem((prev) => ({
                              ...prev,
                              condicaoPagamento: v === 'a_vista' ? 'a_vista' : 'parcelado',
                              parcelas: v === 'a_vista' ? 1 : Math.max(1, parseInt(v, 10) || 1),
                            }));
                          }}
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        >
                          <option value="a_vista">À vista</option>
                          <option value="1">Em 1x (30d)</option>
                          {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                            <option key={n} value={String(n)}>
                              Em {n}x
                            </option>
                          ))}
                        </select>
                        {activeItem.condicaoPagamento === 'parcelado' && (
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={activeItem.parcelas}
                            onChange={(e) =>
                              updateActiveItem((prev) => ({
                                ...prev,
                                parcelas: Math.max(
                                  1,
                                  Math.min(60, parseInt(e.target.value, 10) || 1)
                                ),
                              }))
                            }
                            title="Número de vezes"
                            className="w-14 bg-slate-900 border border-amber-400/50 rounded-lg px-1.5 py-1.5 text-xs font-mono text-amber-300 text-center outline-none"
                          />
                        )}
                      </div>
                    </div>

                    {/* Valor Total da Nota */}
                    <div>
                      <label className="block text-[11px] font-bold text-amber-400 uppercase tracking-wider mb-1 font-mono">
                        Valor Total (R$) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={activeItem.extractedData.valorTotal || ''}
                        onChange={(e) =>
                          updateActiveItem((prev) => ({
                            ...prev,
                            confirmError: null,
                            extractedData: {
                              ...prev.extractedData,
                              valorTotal: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full bg-slate-900 border border-amber-400/60 rounded-lg px-2.5 py-1.5 text-sm font-black text-amber-400 outline-none focus:border-amber-400 font-mono"
                      />
                    </div>
                  </div>

                  {/* Abatimento com Crédito em Loja (apenas Materiais) */}
                  {activeItem.destinoTipo === 'materiais' && availableCreditos.length > 0 && (
                    <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                          <CreditCard className="w-4 h-4" />
                          Abater Crédito em Loja Disponível (Substituição)
                        </span>
                        {selectedCredito && (
                          <span className="text-[11px] font-mono text-emerald-300">
                            Desembolso líquido: R${' '}
                            {Math.max(
                              0,
                              activeItem.extractedData.valorTotal -
                                (parseFloat(activeItem.valorCreditoAplicar || '0') || 0)
                            ).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={activeItem.selectedCreditoId}
                          onChange={(e) => {
                            const cid = e.target.value;
                            const cred = availableCreditos.find((c) => c.id === cid);
                            updateActiveItem((prev) => ({
                              ...prev,
                              selectedCreditoId: cid,
                              valorCreditoAplicar: cred
                                ? Math.min(
                                    prev.extractedData.valorTotal,
                                    cred.saldoDisponivel
                                  ).toFixed(2)
                                : '',
                            }));
                          }}
                          className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                        >
                          <option value="">-- Não usar crédito em loja --</option>
                          {availableCreditos.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.fornecedorNome} (Doc {c.numeroNfOrigem || c.id}) — Saldo R${' '}
                              {c.saldoDisponivel.toFixed(2)}
                            </option>
                          ))}
                        </select>
                        {selectedCredito && (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={selectedCredito.saldoDisponivel}
                            value={activeItem.valorCreditoAplicar}
                            onChange={(e) =>
                              updateActiveItem((prev) => ({
                                ...prev,
                                valorCreditoAplicar: e.target.value,
                              }))
                            }
                            placeholder="Valor abatido"
                            className="bg-slate-900 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs font-mono text-emerald-300 outline-none"
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Alocação / Split entre Fases do Mesmo Cliente */}
                  {obrasCliente.length > 1 && (
                    <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Split className="w-4 h-4 text-amber-400" />
                          <span className="text-xs font-bold text-white">
                            Alocação entre Fases do Cliente
                          </span>
                        </div>
                        <div className="inline-flex bg-slate-950 p-1 rounded-lg border border-slate-800 gap-1">
                          {[
                            { id: 'unico', label: '100% Obra Ativa' },
                            { id: 'percentual', label: 'Split %' },
                            { id: 'valor_manual', label: 'Split R$' },
                            ...(activeItem.destinoTipo === 'materiais'
                              ? [{ id: 'por_item', label: 'Por Item' }]
                              : []),
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                const nextMode = opt.id as BatchIngestionItem['splitMode'];
                                updateActiveItem((prev) => {
                                  let nextValMap = prev.splitValMap;
                                  if (
                                    nextMode === 'valor_manual' &&
                                    Object.keys(prev.splitValMap).length === 0
                                  ) {
                                    const init: Record<string, number> = {};
                                    obrasCliente.forEach((o) => {
                                      init[o.id] =
                                        defaultProject && o.id === defaultProject.id
                                          ? prev.extractedData.valorTotal
                                          : 0;
                                    });
                                    nextValMap = init;
                                  }
                                  return {
                                    ...prev,
                                    splitMode: nextMode,
                                    splitValMap: nextValMap,
                                    confirmError: null,
                                  };
                                });
                              }}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all ${
                                activeItem.splitMode === opt.id
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(activeItem.splitMode === 'percentual' ||
                        activeItem.splitMode === 'valor_manual') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {obrasCliente.map((obra) => (
                            <div
                              key={obra.id}
                              className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                            >
                              <span
                                className="text-slate-200 truncate font-semibold"
                                title={obra.nome}
                              >
                                {obra.codigoObra ? `[${obra.codigoObra}] ` : ''}
                                {obra.nome}
                              </span>
                              {activeItem.splitMode === 'percentual' ? (
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.1"
                                    value={activeItem.splitPctMap[obra.id] ?? 0}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      updateActiveItem((prev) => ({
                                        ...prev,
                                        splitPctMap: { ...prev.splitPctMap, [obra.id]: val },
                                      }));
                                    }}
                                    className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-right font-mono text-amber-300"
                                  />
                                  <span className="font-mono text-slate-400">%</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <span className="font-mono text-slate-400">R$</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={activeItem.splitValMap[obra.id] ?? 0}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      updateActiveItem((prev) => ({
                                        ...prev,
                                        splitValMap: { ...prev.splitValMap, [obra.id]: val },
                                      }));
                                    }}
                                    className="w-24 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-right font-mono text-amber-300"
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {activeItem.splitMode === 'por_item' && (
                        <p className="text-[11px] text-amber-300 font-mono">
                          Selecione a &quot;Fase Destino&quot; diretamente em cada item da tabela
                          abaixo; frete e desconto serão rateados proporcionalmente.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tabela de Itens / Serviços Faturados com De-Para WBS */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-900/50">
                    <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <Receipt className="w-3.5 h-3.5 text-amber-400" />
                        <span className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px]">
                          Itens / Serviços Faturados ({activeItem.extractedData.itens.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddItem}
                        className="text-[11px] text-amber-300 hover:text-amber-200 font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>+ Adicionar Linha</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto max-h-60 overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="sticky top-0 bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                          <tr>
                            <th className="py-2 px-3">Item / Descrição do Serviço</th>
                            <th className="py-2 px-2 text-center w-16">Qtd</th>
                            <th className="py-2 px-2 text-center w-14">Un</th>
                            <th className="py-2 px-3 text-right w-24">V. Unit</th>
                            <th className="py-2 px-3 text-right w-28">Total</th>
                            {activeItem.splitMode === 'por_item' && obrasCliente.length > 1 && (
                              <th className="py-2 px-3 w-44">Fase Destino</th>
                            )}
                            <th className="py-2 px-3 w-52">Vínculo WBS (De-Para)</th>
                            <th className="py-2 px-2 text-center w-10"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-sans">
                          {activeItem.extractedData.itens.map((it, idx) => (
                            <tr key={it.id || idx} className="hover:bg-slate-800/30">
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={it.descricao}
                                  onChange={(e) =>
                                    handleItemChange(idx, 'descricao', e.target.value)
                                  }
                                  className="w-full bg-transparent border-b border-transparent hover:border-slate-700 focus:border-amber-400 text-xs text-slate-200 outline-none"
                                />
                              </td>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={it.quantidade}
                                  onChange={(e) =>
                                    handleItemChange(idx, 'quantidade', e.target.value)
                                  }
                                  className="w-14 bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-center text-xs text-white font-mono"
                                />
                              </td>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="text"
                                  value={it.unidade}
                                  onChange={(e) => handleItemChange(idx, 'unidade', e.target.value)}
                                  className="w-12 bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-center text-xs text-slate-300 font-mono"
                                />
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={it.valorUnitario}
                                  onChange={(e) =>
                                    handleItemChange(idx, 'valorUnitario', e.target.value)
                                  }
                                  className="w-20 bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-right text-xs text-white font-mono"
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                                R$ {it.valorTotal.toFixed(2)}
                              </td>
                              {activeItem.splitMode === 'por_item' && obrasCliente.length > 1 && (
                                <td className="py-2 px-3">
                                  <select
                                    value={it.projetoIdDestino || defaultProject?.id || ''}
                                    onChange={(e) =>
                                      handleItemChange(idx, 'projetoIdDestino', e.target.value)
                                    }
                                    className="w-full bg-slate-800 border border-amber-400/40 rounded px-2 py-1 text-[11px] text-amber-200 outline-none focus:border-amber-400"
                                  >
                                    {obrasCliente.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.codigoObra ? `[${o.codigoObra}] ` : ''}
                                        {o.nome}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              )}
                              <td className="py-2 px-3">
                                <select
                                  value={it.itemProjetoIdSugerido || ''}
                                  onChange={(e) =>
                                    handleItemChange(idx, 'itemProjetoIdSugerido', e.target.value)
                                  }
                                  className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-amber-400"
                                >
                                  <option value="">-- Compra Avulsa / Serviço Geral --</option>
                                  {plannedItems.map((pi) => (
                                    <option key={pi.id} value={pi.id}>
                                      {pi.materialNome} (Orçado: R$ {pi.precoTotal.toFixed(2)})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(idx)}
                                  className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                                  title="Remover linha"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* Botões de Ação Final */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Limpar / Trocar Arquivos</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleReset();
                      onClose();
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white"
                  >
                    {confirmedCount > 0 ? 'Fechar' : 'Cancelar'}
                  </button>

                  {readyCount > 1 && (
                    <button
                      type="button"
                      disabled={isConfirming}
                      onClick={() => void handleConfirmAllReady()}
                      className="px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-bold text-xs transition-all flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCheck className="w-4 h-4" />
                      <span>Confirmar Todas Prontas ({readyCount})</span>
                    </button>
                  )}

                  {activeItem.status === 'confirmed' ? (
                    <span className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-xs inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>NF já lançada</span>
                    </span>
                  ) : (
                    activeItem.status !== 'queued' &&
                    activeItem.status !== 'processing' && (
                      <button
                        type="button"
                        disabled={isConfirming}
                        onClick={() => void handleConfirmActive()}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-50"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>
                          {isConfirming
                            ? 'Lançando...'
                            : batchItems.length > 1 && readyCount + processingCount > 1
                            ? 'Confirmar NF e Próxima'
                            : 'Confirmar e Lançar no Caixa da Obra'}
                        </span>
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
