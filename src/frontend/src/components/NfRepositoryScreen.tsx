import React, { useEffect, useMemo, useState } from 'react';
import {
  Split,
  FolderSearch,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  CreditCard,
  Copy,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Package,
  Search,
  Store,
  X,
  Wrench,
} from 'lucide-react';
import { Cliente, CompraReal, NfAlocacaoFase, Projeto, ServicoAlocacaoFase } from '../types';
import { NfItensExpandPanel } from './NfItensExpandPanel';
import {
  apiService,
  RepositorioScanResponse,
} from '../services/apiService';
import { PaymentConditionControl } from './PaymentConditionControl';
import { NfSplitModal, NfSplitTarget } from './NfSplitModal';
import { ServiceSplitModal, ServiceSplitTarget } from './ServiceSplitModal';
import { CondicaoPagamento } from '../utils/paymentSchedule';
import { TabType } from './Navigation';
import { useRepositorioNfs } from '../hooks/useObraQueries';

interface NfRepositoryScreenProps {
  clientes: Cliente[];
  obras: Projeto[];
  activeClienteId?: string | null;
  onSelectCliente?: (clienteId: string) => void;
  onOpenIngestNF: () => void;
  onSelectObraAndNavigate: (obraId: string, tab: TabType) => void;
  onCompraPaymentUpdated: (
    compraId: string,
    updates: {
      formaPagamento: CompraReal['formaPagamento'];
      condicaoPagamento: CondicaoPagamento;
      quantidadeParcelas: number;
    }
  ) => void;
  onSplitApplied: (
    compraId: string,
    criterio: NfAlocacaoFase['criterioSplit'],
    alocacoes: NfAlocacaoFase[]
  ) => void;
  onOpenDevolucaoModal?: (compra: CompraReal, itemCompraId?: string) => void;
  onChangeItemFase?: (compra: CompraReal, itemCompraId: string, projetoId: string) => Promise<void> | void;
  onCreditoApplied?: () => void;
  onServicosChanged?: () => void;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const NfRepositoryScreen: React.FC<NfRepositoryScreenProps> = ({
  clientes,
  obras,
  activeClienteId,
  onOpenIngestNF,
  onSelectObraAndNavigate,
  onCompraPaymentUpdated,
  onSplitApplied,
  onOpenDevolucaoModal,
  onChangeItemFase,
  onCreditoApplied,
  onServicosChanged,
}) => {
  const [selectedClienteId, setSelectedClienteId] = useState<string>(
    activeClienteId || clientes[0]?.id || ''
  );
  const repoQuery = useRepositorioNfs(selectedClienteId);
  const repoData = repoQuery.data || null;
  const loading = repoQuery.isFetching;

  const [scanResult, setScanResult] = useState<RepositorioScanResponse | null>(null);
  const [scanning, setScanning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [splitTarget, setSplitTarget] = useState<NfSplitTarget | null>(null);
  const [serviceSplitTarget, setServiceSplitTarget] = useState<ServiceSplitTarget | null>(null);
  const [repoTab, setRepoTab] = useState<'materiais' | 'servicos' | 'todos'>('materiais');
  const [applyTargetMap, setApplyTargetMap] = useState<Record<string, string>>({});
  const [applyingCreditoId, setApplyingCreditoId] = useState<string | null>(null);
  const [expandedCompraIds, setExpandedCompraIds] = useState<Record<string, boolean>>({});
  const [showCreditosPanel, setShowCreditosPanel] = useState(false);
  const [showUsedCreditos, setShowUsedCreditos] = useState(false);

  // Filtros da tabela de NFs
  const [fornecedorFilter, setFornecedorFilter] = useState<string>('todos');
  const [faseFilter, setFaseFilter] = useState<string>('todas');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const toggleExpandCompra = (id: string) =>
    setExpandedCompraIds((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    if (activeClienteId && activeClienteId !== selectedClienteId) {
      setSelectedClienteId(activeClienteId);
    } else if (!selectedClienteId && clientes.length > 0) {
      setSelectedClienteId(clientes[0].id);
    }
  }, [clientes, activeClienteId, selectedClienteId]);

  const loadRepository = async (_cliId?: string) => {
    await repoQuery.refetch();
  };

  useEffect(() => {
    setScanResult(null);
    setActionError(null);
    setFornecedorFilter('todos');
    setFaseFilter('todas');
    setSearchTerm('');
  }, [selectedClienteId]);

  const handleAplicarCredito = async (creditoId: string) => {
    const compraDestinoId = applyTargetMap[creditoId];
    if (!compraDestinoId) return;
    setApplyingCreditoId(creditoId);
    setActionError(null);
    try {
      await apiService.aplicarCreditoEmCompra(creditoId, compraDestinoId);
      await repoQuery.refetch();
      onCreditoApplied?.();
    } catch (err: any) {
      setActionError(err?.detail || err?.message || 'Falha ao aplicar crédito na compra.');
    } finally {
      setApplyingCreditoId(null);
    }
  };

  const obrasCliente = useMemo(
    () => obras.filter((o) => o.clienteId === selectedClienteId),
    [obras, selectedClienteId]
  );

  const notasUnicas = useMemo(() => repoData?.notas_fiscais || [], [repoData]);

  const resumo = useMemo(
    () =>
      repoData?.resumo || {
        total_nfs: 0,
        valor_total_compras: 0,
        valor_devolucoes: 0,
        valor_liquido: 0,
        nfs_rateadas: 0,
        nfs_pendentes_alocacao: 0,
        total_nfse_servicos: 0,
        valor_total_servicos_nfse: 0,
      },
    [repoData]
  );

  const totaisPorFase = useMemo(() => repoData?.totais_por_fase || [], [repoData]);

  // Lista única de fornecedores com contagem de NFs para o filtro
  const fornecedoresOptions = useMemo(() => {
    const map = new Map<string, number>();
    notasUnicas.forEach((nf) => {
      const nome = (nf.fornecedor_nome || 'Não identificado').trim();
      map.set(nome, (map.get(nome) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [notasUnicas]);

  // Notas filtradas por fornecedor, fase e busca textual
  const notasFiltradas = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notasUnicas.filter((nf) => {
      if (
        fornecedorFilter !== 'todos' &&
        (nf.fornecedor_nome || 'Não identificado').trim() !== fornecedorFilter
      ) {
        return false;
      }
      if (faseFilter !== 'todas') {
        const hasPhase = (nf.alocacoes || []).some((a: any) => a.projeto_id === faseFilter);
        if (!hasPhase) return false;
      }
      if (q) {
        const hay = `${nf.fornecedor_nome || ''} ${nf.numero_nf || ''} ${nf.data_compra || ''} ${
          nf.observacoes || ''
        } ${(nf.itens || []).map((i: any) => i.descricao || '').join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notasUnicas, fornecedorFilter, faseFilter, searchTerm]);

  const totalFiltradoLiquido = useMemo(
    () =>
      notasFiltradas.reduce((acc, nf) => {
        const v = Number(nf.valor_total_nf || 0);
        return acc + (nf.tipo_documento === 'devolucao_credito' ? -Math.abs(v) : v);
      }, 0),
    [notasFiltradas]
  );

  const notasServicos = useMemo(() => repoData?.notas_servicos || [], [repoData]);

  const notasServicosFiltradas = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notasServicos.filter((ns: any) => {
      if (faseFilter !== 'todas') {
        const hasPhase = (ns.alocacoes || []).some((a: any) => a.projeto_id === faseFilter);
        if (!hasPhase) return false;
      }
      if (q) {
        const hay = `${ns.prestador_nome || ''} ${ns.numero_nfse || ''} ${ns.titulo || ''} ${
          ns.escopo_etapa || ''
        } ${ns.arquivo_repositorio_path || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notasServicos, faseFilter, searchTerm]);

  const totalServicosNfseFiltrado = useMemo(
    () =>
      notasServicosFiltradas.reduce(
        (acc: number, ns: any) => acc + Number(ns.valor_contratado_total ?? ns.valor_contratado ?? 0),
        0
      ),
    [notasServicosFiltradas]
  );

  const hasActiveFilter =
    fornecedorFilter !== 'todos' || faseFilter !== 'todas' || searchTerm.trim() !== '';

  const creditosAll = repoData?.creditos || [];
  const creditosAbertos = useMemo(
    () => creditosAll.filter((c) => Number(c.saldo_disponivel || 0) > 0),
    [creditosAll]
  );
  const creditosVisiveis = showUsedCreditos ? creditosAll : creditosAbertos;
  const creditosDisponiveisTotal = Number(repoData?.creditos_disponiveis_total || 0);

  const handleScanFolder = async () => {
    if (!selectedClienteId) return;
    setScanning(true);
    setActionError(null);
    try {
      const res = await apiService.scanRepositorioNfsCliente(selectedClienteId);
      setScanResult(res);
    } catch (err: any) {
      setActionError(err?.detail || err?.message || 'Erro ao escanear pasta do cliente.');
    } finally {
      setScanning(false);
    }
  };

  const selectedClienteObj = clientes.find((c) => c.id === selectedClienteId) || null;

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-16">
      {(repoQuery.isError || actionError) && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>
              {actionError ||
                (repoQuery.error as any)?.detail ||
                (repoQuery.error as any)?.message ||
                'Falha ao carregar repositório de NFs do servidor.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              void repoQuery.refetch();
            }}
            className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px]"
          >
            Tentar novamente
          </button>
        </div>
      )}
      {/* Cabeçalho Plano (sem card) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-white/[0.06]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
            <span>{selectedClienteObj?.nome || 'Cliente'}</span>
            <span>·</span>
            <span className="tabular-nums">{resumo.total_nfs} Materiais</span>
            <span>·</span>
            <span className="tabular-nums text-sky-400">
              {resumo.total_nfse_servicos ?? notasServicos.length} NFS-e Serviços
            </span>
            {resumo.nfs_rateadas > 0 && (
              <>
                <span>·</span>
                <span className="tabular-nums">{resumo.nfs_rateadas} rateadas</span>
              </>
            )}
            {resumo.nfs_pendentes_alocacao > 0 && (
              <>
                <span>·</span>
                <span className="text-rose-400 tabular-nums">
                  {resumo.nfs_pendentes_alocacao} pendentes
                </span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 mt-1">
            <h1 className="text-xl font-bold text-white tracking-tight">
              Repositório de NFs (Materiais &amp; Serviços)
            </h1>
            <div className="flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-lg font-semibold text-amber-400">
                R$ {formatBRL(resumo.valor_liquido)}
              </span>
              <span className="text-[11px] text-slate-500">
                materiais
                {resumo.valor_devolucoes > 0
                  ? ` (devoluções: R$ ${formatBRL(resumo.valor_devolucoes)})`
                  : ''}
              </span>
              {(resumo.valor_total_servicos_nfse ?? 0) > 0 && (
                <>
                  <span className="text-slate-600">+</span>
                  <span className="text-sm font-semibold text-sky-400">
                    R$ {formatBRL(resumo.valor_total_servicos_nfse || 0)}
                  </span>
                  <span className="text-[11px] text-slate-500">serviços NFS-e</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => void loadRepository(selectedClienteId)}
            title="Atualizar lista de NFs"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/[0.03] hover:bg-white/[0.06] text-slate-400 hover:text-white border border-white/[0.08] transition-colors duration-150"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleScanFolder}
            disabled={scanning}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium bg-white/[0.03] hover:bg-white/[0.06] text-slate-200 border border-white/[0.08] disabled:opacity-50 transition-colors duration-150"
          >
            <FolderSearch className="w-3.5 h-3.5 text-sky-400" />
            <span>{scanning ? 'Escaneando...' : 'Escanear Pasta'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenIngestNF}
            className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors duration-150 active:scale-[0.98]"
          >
            <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
            <span>+ Ingerir NF (IA)</span>
          </button>
        </div>
      </div>

      {/* Faixa Unificada: Consolidado por Fase + Créditos (sem cards) */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-3 rounded-xl bg-[#090d16] border border-white/[0.06] text-xs">
        {/* Consolidado por Fase */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
            Por Fase
          </span>
          {totaisPorFase.map((f) => {
            const isSelected = faseFilter === f.projeto_id;
            return (
              <div key={f.projeto_id} className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFaseFilter(isSelected ? 'todas' : f.projeto_id)}
                  title={`Filtrar NFs de ${f.nome}`}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors duration-150 ${
                    isSelected
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                      : 'hover:bg-white/[0.05] text-slate-300 border border-transparent'
                  }`}
                >
                  <span className="font-mono text-[10px] text-amber-400 font-semibold">
                    {f.codigo_obra || 'FASE'}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-white">
                    R$ {formatBRL(f.total_alocado)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectObraAndNavigate(f.projeto_id, 'dashboard')}
                  title={`Abrir resumo de ${f.nome}`}
                  className="text-[10px] text-slate-500 hover:text-amber-400 transition-colors"
                >
                  ↗
                </button>
              </div>
            );
          })}
        </div>

        {/* Créditos em Loja (resumo em 1 linha + expansor) */}
        {creditosAll.length > 0 && (
          <div className="flex items-center gap-2 pl-3 sm:border-l border-white/[0.06]">
            <CreditCard
              className={`w-3.5 h-3.5 ${
                creditosDisponiveisTotal > 0 ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
            <span className="text-[11px] text-slate-400">Créditos:</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                creditosDisponiveisTotal > 0 ? 'text-emerald-400' : 'text-slate-500'
              }`}
            >
              R$ {formatBRL(creditosDisponiveisTotal)}
            </span>
            <button
              type="button"
              onClick={() => setShowCreditosPanel((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08] transition-colors duration-150"
            >
              <span>
                {creditosAbertos.length > 0
                  ? `Gerenciar (${creditosAbertos.length})`
                  : `Histórico (${creditosAll.length})`}
              </span>
              {showCreditosPanel ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Painel Compacto de Créditos (expansível sob demanda) */}
      {showCreditosPanel && creditosAll.length > 0 && (
        <div className="rounded-xl bg-[#090d16] border border-emerald-500/20 px-4 py-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
              Créditos em Loja ({creditosAbertos.length} disponível / {creditosAll.length} total)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showUsedCreditos}
                onChange={(e) => setShowUsedCreditos(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 accent-emerald-500"
              />
              <span>Mostrar utilizados</span>
            </label>
          </div>

          {creditosVisiveis.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-1">
              Nenhum saldo de crédito aberto no momento. Marque &quot;Mostrar utilizados&quot; para consultar o histórico.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {creditosVisiveis.map((cred) => {
                const candidatas = notasUnicas.filter(
                  (n) =>
                    n.tipo_documento !== 'devolucao_credito' &&
                    n.fornecedor_id === cred.fornecedor_id &&
                    !n.status_fiscal?.startsWith('devolvida')
                );
                return (
                  <div
                    key={cred.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-white">{cred.fornecedor_nome}</span>
                        <span className="font-mono text-[10px] text-amber-400">
                          {cred.numero_nf_origem || cred.compra_origem_id}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          Total R$ {formatBRL(cred.valor_total)} · Usado R${' '}
                          {formatBRL(cred.valor_utilizado)}
                        </span>
                      </div>
                      {cred.observacoes && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {cred.observacoes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          cred.saldo_disponivel > 0 ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {cred.saldo_disponivel > 0
                          ? `Saldo R$ ${formatBRL(cred.saldo_disponivel)}`
                          : 'Utilizado'}
                      </span>

                      {cred.saldo_disponivel > 0 && candidatas.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={applyTargetMap[cred.id] || ''}
                            onChange={(e) =>
                              setApplyTargetMap((m) => ({ ...m, [cred.id]: e.target.value }))
                            }
                            className="h-7 bg-[#060911] border border-white/[0.1] rounded-md px-2 text-[11px] text-white outline-none max-w-[180px]"
                          >
                            <option value="">NF substituta...</option>
                            {candidatas.map((nf) => (
                              <option key={nf.id} value={nf.id} className="bg-[#0b0f19]">
                                {nf.numero_nf || nf.id} · R$ {formatBRL(nf.valor_total_nf)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!applyTargetMap[cred.id] || applyingCreditoId === cred.id}
                            onClick={() => void handleAplicarCredito(cred.id)}
                            className="h-7 px-2.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] disabled:opacity-40 transition-colors"
                          >
                            {applyingCreditoId === cred.id ? '...' : 'Abater'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Scanner de Pasta Física (exibido apenas quando acionado) */}
      {scanResult && (
        <div className="rounded-xl bg-[#090d16] border border-sky-500/25 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <FolderSearch className="w-3.5 h-3.5 text-sky-400" />
                <span>Indexação: {scanResult.pasta_verificada}</span>
              </h3>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                {scanResult.pasta_acessivel
                  ? `${scanResult.resumo.total_arquivos} arquivo(s) · ${scanResult.resumo.ja_ingeridos} ingerido(s) · ${scanResult.resumo.pendentes} pendente(s) · ${scanResult.resumo.duplicados} duplicado(s)`
                  : scanResult.mensagem}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScanResult(null)}
              className="p-1 rounded text-slate-500 hover:text-white"
              title="Fechar resultado do scan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {scanResult.arquivos.length > 0 && (
            <div className="overflow-x-auto max-h-60 overflow-y-auto border border-white/[0.06] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#060911] text-slate-500 font-mono text-[10px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Subpasta</th>
                    <th className="py-2 px-3">Arquivo</th>
                    <th className="py-2 px-3">SHA-256</th>
                    <th className="py-2 px-3">Documento Vinculado</th>
                    <th className="py-2 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {scanResult.arquivos.map((arq) => (
                    <tr key={arq.caminho} className="hover:bg-white/[0.02]">
                      <td className="py-1.5 px-3">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                            arq.tipo_pasta === 'servicos'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : arq.tipo_pasta === 'materiais'
                              ? 'bg-amber-400/10 text-amber-300 border-amber-400/30'
                              : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                          }`}
                        >
                          {arq.tipo_pasta === 'servicos'
                            ? 'Serviços'
                            : arq.tipo_pasta === 'materiais'
                            ? 'Materiais'
                            : 'Raiz'}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 font-medium text-slate-200">
                        {arq.caminho_relativo || arq.nome_arquivo}
                      </td>
                      <td className="py-1.5 px-3 font-mono text-[10px] text-slate-500">
                        {arq.sha256.slice(0, 12)}…
                      </td>
                      <td className="py-1.5 px-3 font-mono text-amber-300 tabular-nums">
                        {arq.numero_nfse
                          ? `NFS-e ${arq.numero_nfse} (R$ ${formatBRL(arq.valor_total || 0)})`
                          : arq.numero_nf
                          ? `NF ${arq.numero_nf} (R$ ${formatBRL(arq.valor_total || 0)})`
                          : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        {arq.status_ingestao === 'ingerido' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Ingerido
                          </span>
                        ) : arq.status_ingestao === 'duplicado' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                            <Copy className="w-3 h-3" /> Duplicado de {arq.duplicado_de}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] text-slate-300 font-mono text-[10px]">
                            <AlertTriangle className="w-3 h-3 text-amber-400" /> Pendente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Seletor Segmentado: Materiais × Serviços (NFS-e) × Todos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-[#090d16] p-1 rounded-xl border border-white/[0.06] gap-1 text-xs">
          <button
            type="button"
            onClick={() => setRepoTab('materiais')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
              repoTab === 'materiais'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/[0.04]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Materiais ({notasUnicas.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setRepoTab('servicos')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
              repoTab === 'servicos'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/[0.04]'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Serviços / NFS-e ({notasServicos.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setRepoTab('todos')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors ${
              repoTab === 'todos'
                ? 'bg-white text-slate-950'
                : 'text-slate-300 hover:bg-white/[0.04]'
            }`}
          >
            <span>Todos ({notasUnicas.length + notasServicos.length})</span>
          </button>
        </div>

        {(repoTab === 'servicos' || repoTab === 'todos') && notasServicos.length > 0 && (
          <div className="text-[11px] font-mono text-sky-300 tabular-nums">
            NFS-e Serviços: <strong>R$ {formatBRL(totalServicosNfseFiltrado)}</strong>
          </div>
        )}
      </div>

      {/* Tabela de NFS-e de Serviços (quando aba Serviços ou Todos) */}
      {(repoTab === 'servicos' || repoTab === 'todos') && (
        <div className="rounded-xl bg-[#090d16] border border-sky-500/20 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2 bg-[#060911]/60">
            <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-bold flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" />
              Notas Fiscais de Serviço (04. Rep_NFs/Serviços) · {notasServicosFiltradas.length}
            </span>
            {obrasCliente[0] && (
              <button
                type="button"
                onClick={() => onSelectObraAndNavigate(obrasCliente[0].id, 'servicos')}
                className="text-[11px] font-semibold text-sky-300 hover:text-sky-200"
              >
                Abrir Gestão de Serviços ↗
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[10px] font-mono font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Prestador / Serviço</th>
                  <th className="py-2.5 px-3">NFS-e / Arquivo</th>
                  <th className="py-2.5 px-3">Fase / Split</th>
                  <th className="py-2.5 px-3 text-right">Valor</th>
                  <th className="py-2.5 px-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-xs">
                {notasServicosFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Nenhuma NFS-e de serviço encontrada neste filtro.
                    </td>
                  </tr>
                ) : (
                  notasServicosFiltradas.map((ns: any) => {
                    const isSplit = Boolean(ns.is_split || (ns.alocacoes && ns.alocacoes.length > 1));
                    const valTotal = Number(ns.valor_contratado_total ?? ns.valor_contratado ?? 0);
                    return (
                      <tr key={ns.id} className="hover:bg-white/[0.025]">
                        <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                          {ns.data_inicio || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white">{ns.prestador_nome}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-md">
                            {ns.titulo || ns.escopo_etapa}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          <span className="text-sky-300 font-bold">
                            NFS-e {ns.numero_nfse || 'S/N'}
                          </span>
                          {ns.arquivo_repositorio_path && (
                            <span className="block text-[10px] text-slate-500 truncate max-w-[200px]">
                              {ns.arquivo_repositorio_path}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            {(ns.alocacoes || []).map((al: any) => (
                              <span
                                key={al.id || al.projeto_id}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border tabular-nums ${
                                  isSplit
                                    ? 'bg-amber-400/10 text-amber-300 border-amber-400/30'
                                    : 'bg-white/[0.03] text-slate-300 border-white/[0.08]'
                                }`}
                              >
                                <strong>{al.codigo_obra || al.projeto_nome}</strong>
                                {isSplit ? ` ${Number(al.percentual_alocado).toFixed(0)}%` : ''}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-white whitespace-nowrap">
                          R$ {formatBRL(valTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1 justify-center">
                            {obrasCliente.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setServiceSplitTarget({
                                    servicoId: ns.id,
                                    codigoServico: ns.codigo_servico,
                                    titulo: ns.titulo || ns.escopo_etapa,
                                    prestadorNome: ns.prestador_nome,
                                    origemDocumento: 'nfse',
                                    numeroNfse: ns.numero_nfse,
                                    valorContratadoTotal: valTotal,
                                    alocacoesAtuais: (ns.alocacoes || []).map((a: any) => ({
                                      id: a.id,
                                      servicoId: a.servico_id,
                                      projetoId: a.projeto_id,
                                      projetoNome: a.projeto_nome,
                                      codigoObra: a.codigo_obra,
                                      criterioSplit: a.criterio_split,
                                      percentualAlocado: Number(a.percentual_alocado),
                                      valorAlocado: Number(a.valor_alocado),
                                    })),
                                  })
                                }
                                title="Ratear NFS-e entre fases"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.04] hover:bg-amber-400 hover:text-slate-950 text-amber-300 border border-white/[0.08] text-[11px] font-medium transition-colors"
                              >
                                <Split className="w-3 h-3" />
                                <span>Ratear</span>
                              </button>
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
        </div>
      )}

      {/* Tabela Principal de NFs de Materiais */}
      {(repoTab === 'materiais' || repoTab === 'todos') && (
      <div className="rounded-xl bg-[#090d16] border border-white/[0.06] overflow-hidden">
        {/* Toolbar de Filtros */}
        <div className="px-4 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {/* Filtro por Fornecedor */}
            <div className="relative min-w-[200px] max-w-[260px] flex-1 sm:flex-initial">
              <Store className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={fornecedorFilter}
                onChange={(e) => setFornecedorFilter(e.target.value)}
                aria-label="Filtrar por fornecedor"
                className="w-full h-8 appearance-none bg-[#060911] border border-white/[0.08] focus:border-amber-400/50 rounded-lg pl-8 pr-7 text-xs text-slate-100 font-medium outline-none cursor-pointer truncate"
              >
                <option value="todos" className="bg-[#0b0f19]">
                  Todos os fornecedores ({notasUnicas.length})
                </option>
                {fornecedoresOptions.map(([nome, count]) => (
                  <option key={nome} value={nome} className="bg-[#0b0f19]">
                    {nome} ({count})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Busca por NF / item / texto */}
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar NF, item ou observação..."
                className="w-full h-8 bg-[#060911] border border-white/[0.08] focus:border-amber-400/50 rounded-lg pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 outline-none"
              />
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setFornecedorFilter('todos');
                  setFaseFilter('todas');
                  setSearchTerm('');
                }}
                className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-3 h-3" />
                <span>Limpar</span>
              </button>
            )}
          </div>

          <div className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
            {hasActiveFilter ? (
              <>
                <strong className="text-white">{notasFiltradas.length}</strong> de {notasUnicas.length}{' '}
                NFs · <strong className="text-amber-400">R$ {formatBRL(totalFiltradoLiquido)}</strong>
              </>
            ) : (
              <span>{notasUnicas.length} documentos</span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] text-[10px] font-mono font-semibold text-slate-500 uppercase tracking-wider bg-[#060911]/60">
                <th className="py-2.5 px-3">Data</th>
                <th className="py-2.5 px-3">Fornecedor</th>
                <th className="py-2.5 px-3">NF / Doc</th>
                <th className="py-2.5 px-3">Pagamento</th>
                <th className="py-2.5 px-3">Fase / Split</th>
                <th className="py-2.5 px-3 text-right">Valor</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {notasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                    Nenhuma nota fiscal encontrada para o filtro selecionado.
                  </td>
                </tr>
              ) : (
                notasFiltradas.map((nf) => {
                  const isDevolucaoDoc = nf.tipo_documento === 'devolucao_credito';
                  const credUtilizado = Number(nf.credito_utilizado || 0);
                  const desembolsoLiq =
                    nf.valor_desembolso_liquido !== undefined
                      ? Number(nf.valor_desembolso_liquido)
                      : isDevolucaoDoc
                      ? 0
                      : Math.max(0, Number(nf.valor_total_nf) - credUtilizado);
                  const compraShim: CompraReal = {
                    id: nf.id,
                    projetoId: nf.projeto_id || '',
                    descricao: nf.observacoes || '',
                    categoria: 'Materiais',
                    fornecedorLoja: nf.fornecedor_nome,
                    data: nf.data_compra,
                    quantidade: 1,
                    unidade: 'un',
                    valorUnitario: Number(nf.valor_total_nf),
                    valorTotal: Number(nf.valor_total_nf),
                    valorTotalNf: Number(nf.valor_total_nf),
                    creditoUtilizado: credUtilizado,
                    tipoDocumento: nf.tipo_documento,
                    statusFiscal: nf.status_fiscal,
                    numeroNotaFiscal: nf.numero_nf || undefined,
                    formaPagamento:
                      (nf.forma_pagamento as CompraReal['formaPagamento']) || 'cartao_credito',
                    condicaoPagamento: nf.condicao_pagamento,
                    quantidadeParcelas: nf.quantidade_parcelas,
                    valorFrete: Number((nf as any).valor_frete || 0),
                    valorDesconto: Number((nf as any).valor_desconto_geral || 0),
                    itensFaturados: (nf.itens || []).map((it: any) => ({
                      id: it.id,
                      descricao: it.descricao,
                      quantidade: Number(it.qtd_comprada || 0),
                      unidade: 'un',
                      valorUnitario: Number(it.preco_unitario_real || 0),
                      valorTotal: Number(it.subtotal || 0),
                      qtdDevolvida: Number(it.qtd_devolvida || 0),
                      qtdDisponivelDevolucao:
                        it.qtd_disponivel_devolucao !== undefined
                          ? Number(it.qtd_disponivel_devolucao)
                          : Math.max(
                              0,
                              Number(it.qtd_comprada || 0) - Number(it.qtd_devolvida || 0)
                            ),
                      valorDevolvido: Number(it.valor_devolvido || 0),
                      statusItemCompra: it.status_item_compra || 'ativo',
                      itemProjetoIdSugerido: it.item_projeto_id || undefined,
                      itemProjetoNomeVinculado: it.item_projeto_nome || undefined,
                      itemProjetoClasse: it.item_projeto_classe || undefined,
                      classeId: it.classe_id ?? undefined,
                      classeClassificacao: it.classe_classificacao || undefined,
                      projetoIdDestino: it.projeto_id || undefined,
                    })),
                    clienteId: selectedClienteId,
                    status: 'pago',
                  };

                  const isExpanded = Boolean(expandedCompraIds[nf.id]);
                  const itensCount = compraShim.itensFaturados?.length || 0;

                  return (
                    <React.Fragment key={nf.id}>
                      <tr
                        className={`transition-colors duration-150 ${
                          isExpanded ? 'bg-white/[0.04]' : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                          <button
                            type="button"
                            onClick={() => toggleExpandCompra(nf.id)}
                            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-amber-400 transition-colors"
                            title="Abrir / recolher itens desta NF"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span>{nf.data_compra}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white">{nf.fornecedor_nome}</div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <button
                              type="button"
                              onClick={() => toggleExpandCompra(nf.id)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                                isExpanded
                                  ? 'bg-amber-400/15 text-amber-300 border-amber-400/40 font-semibold'
                                  : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-200'
                              }`}
                            >
                              <Package className="w-2.5 h-2.5" />
                              <span>{itensCount > 0 ? `Itens (${itensCount})` : 'Detalhes'}</span>
                            </button>
                            {isDevolucaoDoc && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                                DEVOLUÇÃO
                              </span>
                            )}
                            {(nf.status_fiscal === 'devolvida_credito' ||
                              nf.status_fiscal === 'estornada') && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-[10px] font-mono text-rose-300">
                                Devolvida
                              </span>
                            )}
                            {nf.status_fiscal === 'devolvida_parcial' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                                Parcial
                              </span>
                            )}
                            {credUtilizado > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono text-emerald-300 tabular-nums">
                                Créd. R$ {formatBRL(credUtilizado)} · Caixa R${' '}
                                {formatBRL(desembolsoLiq)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-amber-400 whitespace-nowrap">
                          {nf.numero_nf || 'S/N'}
                        </td>
                        <td className="py-2 px-3">
                          {isDevolucaoDoc ? (
                            <span className="text-[10px] font-mono text-slate-500">Crédito</span>
                          ) : (
                            <PaymentConditionControl
                              compra={compraShim}
                              onChange={(updates) => {
                                onCompraPaymentUpdated(nf.id, updates);
                                setTimeout(() => void loadRepository(selectedClienteId), 300);
                              }}
                            />
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            {(nf.alocacoes || []).map((al: any) => (
                              <span
                                key={al.id || al.projeto_id}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border tabular-nums ${
                                  nf.is_split
                                    ? 'bg-amber-400/10 text-amber-300 border-amber-400/30'
                                    : 'bg-white/[0.03] text-slate-300 border-white/[0.08]'
                                }`}
                              >
                                <strong>{al.codigo_obra || al.projeto_nome}</strong>
                                {nf.is_split ? ` ${Number(al.percentual_alocado).toFixed(0)}%` : ''}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            isDevolucaoDoc ? 'text-rose-400' : 'text-white'
                          }`}
                        >
                          {isDevolucaoDoc
                            ? `- R$ ${formatBRL(nf.valor_total_nf)}`
                            : `R$ ${formatBRL(nf.valor_total_nf)}`}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {!isDevolucaoDoc && (
                            <div className="inline-flex items-center gap-1 justify-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setSplitTarget({
                                    compraId: nf.id,
                                    numeroNotaFiscal: nf.numero_nf || undefined,
                                    fornecedorNome: nf.fornecedor_nome,
                                    dataCompra: nf.data_compra,
                                    valorTotalNf: Number(nf.valor_total_nf),
                                    alocacoesAtuais: (nf.alocacoes || []).map((a: any) => ({
                                      id: a.id,
                                      compraId: a.compra_id,
                                      projetoId: a.projeto_id,
                                      projetoNome: a.projeto_nome,
                                      codigoObra: a.codigo_obra,
                                      criterioSplit: a.criterio_split,
                                      percentualAlocado: Number(a.percentual_alocado),
                                      valorAlocado: Number(a.valor_alocado),
                                    })),
                                    itens: (nf.itens || []).map((it: any) => ({
                                      id: it.id,
                                      descricao: it.descricao,
                                      subtotal: Number(it.subtotal),
                                      projetoId: it.projeto_id,
                                    })),
                                  })
                                }
                                title="Ratear NF entre fases"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.04] hover:bg-amber-400 hover:text-slate-950 text-amber-300 border border-white/[0.08] text-[11px] font-medium transition-colors"
                              >
                                <Split className="w-3 h-3" />
                                <span>Ratear</span>
                              </button>
                              {onOpenDevolucaoModal &&
                                nf.status_fiscal !== 'devolvida_credito' &&
                                nf.status_fiscal !== 'estornada' && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenDevolucaoModal(compraShim)}
                                    title="Registrar devolução e crédito em loja"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.04] hover:bg-rose-500 hover:text-white text-rose-400 border border-white/[0.08] text-[11px] font-medium transition-colors"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Devolver</span>
                                  </button>
                                )}
                            </div>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <NfItensExpandPanel
                          compra={compraShim}
                          obras={obrasCliente}
                          colSpan={7}
                          onDevolverItem={onOpenDevolucaoModal}
                          onChangeItemFase={onChangeItemFase}
                          onConciliacaoChanged={onCreditoApplied}
                        />
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Faixa Compacta de Desembolso Mensal (sem cards pesados) */}
      {repoData && repoData.cronograma_desembolso.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 px-3.5 rounded-xl bg-[#090d16] border border-white/[0.06] text-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
            Desembolso
          </span>
          {repoData.cronograma_desembolso.map((m) => (
            <div key={m.mes_chave} className="inline-flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-[10px] text-slate-500">{m.mes_chave}</span>
              <span className="text-xs font-semibold text-slate-200">
                R$ {formatBRL(m.valor_total)}
              </span>
              <span className="text-[10px] text-slate-600">({m.quantidade_parcelas}x)</span>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Split */}
      <NfSplitModal
        isOpen={Boolean(splitTarget)}
        onClose={() => setSplitTarget(null)}
        target={splitTarget}
        obrasCliente={obrasCliente}
        onSplitSaved={(compraId, criterio, alocacoes) => {
          onSplitApplied(compraId, criterio, alocacoes);
          void loadRepository(selectedClienteId);
        }}
      />

      {/* Modal de Split de Serviço / NFS-e */}
      <ServiceSplitModal
        isOpen={Boolean(serviceSplitTarget)}
        onClose={() => setServiceSplitTarget(null)}
        target={serviceSplitTarget}
        obrasCliente={obrasCliente}
        onSplitSaved={(
          _servicoId: string,
          _criterio: ServicoAlocacaoFase['criterioSplit'],
          _alocacoes: ServicoAlocacaoFase[]
        ) => {
          void loadRepository(selectedClienteId);
          onServicosChanged?.();
        }}
      />
    </div>
  );
};
