import React, { useEffect, useMemo, useState } from 'react';
import {
  FileStack,
  Split,
  FolderSearch,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Receipt,
  CreditCard,
  Copy,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Package,
} from 'lucide-react';
import { Cliente, CompraReal, NfAlocacaoFase, Projeto } from '../types';
import { NfItensExpandPanel } from './NfItensExpandPanel';
import {
  apiService,
  RepositorioNfClienteResponse,
  RepositorioScanResponse,
} from '../services/apiService';
import { PaymentConditionControl } from './PaymentConditionControl';
import { NfSplitModal, NfSplitTarget } from './NfSplitModal';
import { CondicaoPagamento } from '../utils/paymentSchedule';
import { TabType } from './Navigation';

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
  onCreditoApplied?: () => void;
  refreshSignal?: number;
}

const formatBRL = (val: number) =>
  (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const NfRepositoryScreen: React.FC<NfRepositoryScreenProps> = ({
  clientes,
  obras,
  activeClienteId,
  onSelectCliente,
  onOpenIngestNF,
  onSelectObraAndNavigate,
  onCompraPaymentUpdated,
  onSplitApplied,
  onOpenDevolucaoModal,
  onCreditoApplied,
  refreshSignal = 0,
}) => {
  const [selectedClienteId, setSelectedClienteId] = useState<string>(
    activeClienteId || clientes[0]?.id || ''
  );
  const [repoData, setRepoData] = useState<RepositorioNfClienteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanResult, setScanResult] = useState<RepositorioScanResponse | null>(null);
  const [scanning, setScanning] = useState(false);
  const [splitTarget, setSplitTarget] = useState<NfSplitTarget | null>(null);
  const [applyTargetMap, setApplyTargetMap] = useState<Record<string, string>>({});
  const [applyingCreditoId, setApplyingCreditoId] = useState<string | null>(null);
  const [expandedCompraIds, setExpandedCompraIds] = useState<Record<string, boolean>>({});
  const toggleExpandCompra = (id: string) =>
    setExpandedCompraIds((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    if (activeClienteId && activeClienteId !== selectedClienteId) {
      setSelectedClienteId(activeClienteId);
    } else if (!selectedClienteId && clientes.length > 0) {
      setSelectedClienteId(clientes[0].id);
    }
  }, [clientes, activeClienteId, selectedClienteId]);

  const loadRepository = async (cliId: string) => {
    if (!cliId) return;
    setLoading(true);
    try {
      const data = await apiService.getRepositorioNfsCliente(cliId);
      setRepoData(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRepository(selectedClienteId);
    setScanResult(null);
  }, [selectedClienteId, refreshSignal]);

  const handleAplicarCredito = async (creditoId: string) => {
    const compraDestinoId = applyTargetMap[creditoId];
    if (!compraDestinoId) return;
    setApplyingCreditoId(creditoId);
    try {
      const res = await apiService.aplicarCreditoEmCompra(creditoId, compraDestinoId);
      if (res) {
        await loadRepository(selectedClienteId);
        onCreditoApplied?.();
      }
    } finally {
      setApplyingCreditoId(null);
    }
  };

  const obrasCliente = useMemo(
    () => obras.filter((o) => o.clienteId === selectedClienteId),
    [obras, selectedClienteId]
  );

  // Fallback offline a partir do cache local caso a API não responda
  const notasUnicas = useMemo(() => {
    if (repoData) return repoData.notas_fiscais;
    const seen = new Map<string, any>();
    obrasCliente.forEach((obra) => {
      (obra.compras || []).forEach((c) => {
        if (!seen.has(c.id)) {
          seen.set(c.id, {
            id: c.id,
            cliente_id: selectedClienteId,
            projeto_id: obra.id,
            fornecedor_id: 0,
            fornecedor_nome: c.fornecedorLoja,
            numero_nf: c.numeroNotaFiscal,
            tipo_documento: c.tipoDocumento || 'compra',
            status_fiscal: c.statusFiscal || 'ativa',
            credito_utilizado: c.creditoUtilizado || 0,
            compra_origem_id: c.compraOrigemId || null,
            data_compra: c.data,
            valor_total: c.valorTotalNf ?? c.valorTotal,
            valor_total_nf: c.valorTotalNf ?? c.valorTotal,
            valor_desembolso_liquido:
              c.tipoDocumento === 'devolucao_credito'
                ? 0
                : Math.max(0, (c.valorTotalNf ?? c.valorTotal) - (c.creditoUtilizado || 0)),
            is_split: Boolean(c.isSplit || (c.alocacoes && c.alocacoes.length > 1)),
            alocacao_pendente: false,
            saldo_nao_alocado: 0,
            forma_pagamento: c.formaPagamento,
            condicao_pagamento: c.condicaoPagamento || 'a_vista',
            quantidade_parcelas: c.quantidadeParcelas || 1,
            alocacoes: (c.alocacoes || [
              {
                projetoId: obra.id,
                projetoNome: obra.nome,
                codigoObra: obra.codigoObra,
                criterioSplit: 'unico',
                percentualAlocado: 100,
                valorAlocado: c.valorTotal,
              },
            ]).map((a) => ({
              id: a.id || a.projetoId,
              compra_id: c.id,
              projeto_id: a.projetoId,
              projeto_nome: a.projetoNome || obra.nome,
              codigo_obra: a.codigoObra || obra.codigoObra,
              criterio_split: a.criterioSplit,
              percentual_alocado: a.percentualAlocado,
              valor_alocado: a.valorAlocado,
            })),
            itens: (c.itensFaturados || []).map((it, idx) => ({
              id: it.id || `loc-${idx}`,
              material_id: '',
              descricao: it.descricao,
              qtd_comprada: it.quantidade,
              preco_unitario_real: it.valorUnitario,
              subtotal: it.valorTotal,
              projeto_id: it.projetoIdDestino || obra.id,
            })),
            parcelas: [],
          });
        }
      });
    });
    return Array.from(seen.values());
  }, [repoData, obrasCliente, selectedClienteId]);

  const resumo = useMemo(() => {
    if (repoData) return repoData.resumo;
    const totalCompras = notasUnicas.reduce((acc, n) => acc + Number(n.valor_total_nf || 0), 0);
    return {
      total_nfs: notasUnicas.length,
      valor_total_compras: totalCompras,
      valor_devolucoes: 0,
      valor_liquido: totalCompras,
      nfs_rateadas: notasUnicas.filter((n) => n.is_split).length,
      nfs_pendentes_alocacao: 0,
    };
  }, [repoData, notasUnicas]);

  const totaisPorFase = useMemo(() => {
    if (repoData) return repoData.totais_por_fase;
    return obrasCliente.map((o) => ({
      projeto_id: o.id,
      codigo_obra: o.codigoObra,
      nome: o.nome,
      status: o.status,
      total_alocado: (o.compras || []).reduce((acc, c) => acc + Number(c.valorTotal || 0), 0),
    }));
  }, [repoData, obrasCliente]);

  const handleScanFolder = async () => {
    if (!selectedClienteId) return;
    setScanning(true);
    try {
      const res = await apiService.scanRepositorioNfsCliente(selectedClienteId);
      setScanResult(res);
    } finally {
      setScanning(false);
    }
  };

  const selectedClienteObj = clientes.find((c) => c.id === selectedClienteId) || null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Cabeçalho do Repositório */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
            Repositório Único por Cliente · Rateio Multi-Fases
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight mt-1 flex items-center gap-2">
            <FileStack className="w-6 h-6 text-amber-400" />
            <span>
              Repositório de NFs{selectedClienteObj ? ` · ${selectedClienteObj.nome}` : ''}
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Gerencie todas as NFs, créditos e rateios entre fases do cliente selecionado sem duplicar documentos ou parcelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-[#060911] border border-slate-800 rounded-xl px-3 py-1.5">
            <Building2 className="w-4 h-4 text-amber-400" />
            <select
              value={selectedClienteId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedClienteId(nextId);
                onSelectCliente?.(nextId);
              }}
              className="bg-transparent text-xs font-bold text-white outline-none"
            >
              {clientes.map((c) => (
                <option key={c.id} value={c.id} className="bg-slate-900">
                  {c.nome}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleScanFolder}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 disabled:opacity-50"
          >
            <FolderSearch className="w-4 h-4 text-sky-400" />
            <span>{scanning ? 'Escaneando...' : 'Escanear Pasta (04. Rep_NFs)'}</span>
          </button>

          <button
            onClick={onOpenIngestNF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all active:scale-95"
          >
            <Sparkles className="w-4 h-4 fill-slate-950" />
            <span>+ Ingerir NF (IA)</span>
          </button>
        </div>
      </div>

      {/* KPIs Consolidados */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">NFs Únicas</span>
          <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
            {resumo.total_nfs}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">Sem duplicidade no cliente</span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">
            Valor Líquido (NFs)
          </span>
          <div className="text-2xl font-black text-amber-400 font-mono tabular-nums mt-1">
            R$ {formatBRL(resumo.valor_liquido)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Devoluções: R$ {formatBRL(resumo.valor_devolucoes)}
          </span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">
            NFs Rateadas (Split)
          </span>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums mt-1">
            {resumo.nfs_rateadas}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Atendendo 2+ fases simultâneas
          </span>
        </div>

        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">
            Pendentes de Alocação
          </span>
          <div
            className={`text-2xl font-black font-mono tabular-nums mt-1 ${
              resumo.nfs_pendentes_alocacao > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {resumo.nfs_pendentes_alocacao}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {resumo.nfs_pendentes_alocacao === 0 ? '100% fechado por fase' : 'Requer revisão'}
          </span>
        </div>
      </div>

      {/* Totais Alocados por Fase do Cliente */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-white uppercase font-mono tracking-wider">
            Consolidado por Fase / Obra do Cliente
          </h2>
          <button
            onClick={() => void loadRepository(selectedClienteId)}
            className="text-xs text-slate-400 hover:text-amber-400 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {totaisPorFase.map((f) => (
            <button
              key={f.projeto_id}
              onClick={() => onSelectObraAndNavigate(f.projeto_id, 'dashboard')}
              className="text-left bg-slate-950/80 hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 rounded-xl p-4 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-amber-400 border border-slate-700">
                  {f.codigo_obra || 'FASE'}
                </span>
                <span className="text-[10px] font-mono text-slate-400">{f.status}</span>
              </div>
              <p className="text-xs font-bold text-white mt-2 truncate">{f.nome}</p>
              <p className="text-lg font-mono font-black text-emerald-400 tabular-nums mt-1">
                R$ {formatBRL(f.total_alocado)}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Créditos em Loja Disponíveis para Substituição */}
      {repoData && (repoData.creditos?.length || 0) > 0 && (
        <div className="bg-[#0b0f19] border border-emerald-500/30 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-400" />
                <span>Créditos em Loja & Substituições ({repoData.creditos?.length})</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Créditos originados de materiais devolvidos e seu abatimento em compras substitutas.
              </p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-mono">
              <span className="text-slate-300">Saldo disponível: </span>
              <strong className="text-emerald-400 font-black">
                R$ {formatBRL(repoData.creditos_disponiveis_total || 0)}
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {repoData.creditos?.map((cred) => {
              const candidatas = notasUnicas.filter(
                (n) =>
                  n.tipo_documento !== 'devolucao_credito' &&
                  n.fornecedor_id === cred.fornecedor_id &&
                  !n.status_fiscal?.startsWith('devolvida')
              );
              return (
                <div
                  key={cred.id}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{cred.fornecedor_nome}</span>
                      <span className="ml-2 text-[10px] font-mono text-amber-400">
                        {cred.numero_nf_origem || cred.compra_origem_id}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        cred.saldo_disponivel > 0
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {cred.saldo_disponivel > 0
                        ? `Saldo R$ ${formatBRL(cred.saldo_disponivel)}`
                        : '100% Utilizado'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                    <span>Crédito original: R$ {formatBRL(cred.valor_total)}</span>
                    <span>Utilizado: R$ {formatBRL(cred.valor_utilizado)}</span>
                  </div>
                  {cred.observacoes && (
                    <p className="text-[11px] text-slate-400">{cred.observacoes}</p>
                  )}
                  {cred.saldo_disponivel > 0 && candidatas.length > 0 && (
                    <div className="flex items-center gap-2 pt-1">
                      <select
                        value={applyTargetMap[cred.id] || ''}
                        onChange={(e) =>
                          setApplyTargetMap((m) => ({ ...m, [cred.id]: e.target.value }))
                        }
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                      >
                        <option value="">Selecionar NF substituta...</option>
                        {candidatas.map((nf) => (
                          <option key={nf.id} value={nf.id}>
                            {nf.numero_nf || nf.id} • R$ {formatBRL(nf.valor_total_nf)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!applyTargetMap[cred.id] || applyingCreditoId === cred.id}
                        onClick={() => void handleAplicarCredito(cred.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] disabled:opacity-40"
                      >
                        {applyingCreditoId === cred.id ? '...' : 'Abater'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scanner de Pasta Física */}
      {scanResult && (
        <div className="bg-[#0b0f19] border border-sky-500/30 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FolderSearch className="w-4 h-4 text-sky-400" />
                <span>Indexação da Pasta: {scanResult.pasta_verificada}</span>
              </h3>
              <p className="text-xs text-slate-400">
                {scanResult.pasta_acessivel
                  ? `${scanResult.resumo.total_arquivos} arquivo(s) · ${scanResult.resumo.ja_ingeridos} ingerido(s) · ${scanResult.resumo.pendentes} pendente(s) · ${scanResult.resumo.duplicados} duplicado(s) por SHA-256`
                  : scanResult.mensagem}
              </p>
            </div>
          </div>

          {scanResult.arquivos.length > 0 && (
            <div className="overflow-x-auto max-h-60 overflow-y-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-950 text-slate-400 font-mono text-[10px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Arquivo</th>
                    <th className="py-2 px-3">SHA-256 (curto)</th>
                    <th className="py-2 px-3">NF Vinculada</th>
                    <th className="py-2 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {scanResult.arquivos.map((arq) => (
                    <tr key={arq.caminho} className="hover:bg-slate-800/30">
                      <td className="py-2 px-3 font-semibold text-slate-200">{arq.nome_arquivo}</td>
                      <td className="py-2 px-3 font-mono text-[10px] text-slate-400">
                        {arq.sha256.slice(0, 12)}…
                      </td>
                      <td className="py-2 px-3 font-mono text-amber-300">
                        {arq.numero_nf ? `NF ${arq.numero_nf} (R$ ${formatBRL(arq.valor_total || 0)})` : '—'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {arq.status_ingestao === 'ingerido' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Ingerido
                          </span>
                        ) : arq.status_ingestao === 'duplicado' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                            <Copy className="w-3 h-3" /> Duplicado de {arq.duplicado_de}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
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

      {/* Tabela Única de NFs do Cliente com Split */}
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Receipt className="w-5 h-5 text-amber-400" />
            <span>Notas Fiscais do Cliente ({notasUnicas.length})</span>
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Data</th>
                <th className="py-2.5 px-3">Fornecedor</th>
                <th className="py-2.5 px-3">NF / Doc</th>
                <th className="py-2.5 px-3">Forma de Pagamento</th>
                <th className="py-2.5 px-3">Alocação por Fases (Split)</th>
                <th className="py-2.5 px-3 text-right">Valor Integral</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {notasUnicas.map((nf) => {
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
                  formaPagamento: (nf.forma_pagamento as CompraReal['formaPagamento']) || 'cartao_credito',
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
                        : Math.max(0, Number(it.qtd_comprada || 0) - Number(it.qtd_devolvida || 0)),
                    valorDevolvido: Number(it.valor_devolvido || 0),
                    statusItemCompra: it.status_item_compra || 'ativo',
                    itemProjetoIdSugerido: it.item_projeto_id || undefined,
                    projetoIdDestino: it.projeto_id || undefined,
                  })),
                  status: 'pago',
                };

                const isExpanded = Boolean(expandedCompraIds[nf.id]);
                const itensCount = compraShim.itensFaturados?.length || 0;

                return (
                  <React.Fragment key={nf.id}>
                  <tr className={`transition-colors ${isExpanded ? 'bg-slate-800/40' : 'hover:bg-slate-800/30'}`}>
                    <td className="py-3 px-3 font-mono text-slate-400 whitespace-nowrap">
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
                    <td className="py-3 px-3 font-bold text-white">
                      <div>{nf.fornecedor_nome}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => toggleExpandCompra(nf.id)}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono border transition-colors ${
                            isExpanded
                              ? 'bg-amber-400 text-slate-950 border-amber-400 font-bold'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-400/50 hover:text-amber-300'
                          }`}
                        >
                          <Package className="w-2.5 h-2.5" />
                          <span>{itensCount > 0 ? `Abrir itens (${itensCount})` : 'Ver detalhes'}</span>
                        </button>
                        {isDevolucaoDoc && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[9px] font-mono text-rose-300">
                            DEVOLUÇÃO / CRÉDITO
                          </span>
                        )}
                        {(nf.status_fiscal === 'devolvida_credito' ||
                          nf.status_fiscal === 'estornada') && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-[9px] font-mono text-rose-300">
                            Devolvida ({nf.status_fiscal === 'devolvida_credito' ? 'Crédito' : 'Estorno'})
                          </span>
                        )}
                        {nf.status_fiscal === 'devolvida_parcial' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[9px] font-mono text-amber-300">
                            Devolvida Parcial
                          </span>
                        )}
                        {credUtilizado > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-mono text-emerald-300">
                            Crédito abatido: R$ {formatBRL(credUtilizado)} • Caixa: R$ {formatBRL(desembolsoLiq)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-amber-400 whitespace-nowrap">
                      {nf.numero_nf || 'S/N'}
                    </td>
                    <td className="py-2.5 px-3">
                      {isDevolucaoDoc ? (
                        <span className="text-[10px] font-mono text-slate-500">Crédito / Abatimento</span>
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
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {(nf.alocacoes || []).map((al: any) => (
                          <span
                            key={al.id || al.projeto_id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border ${
                              nf.is_split
                                ? 'bg-amber-400/10 text-amber-300 border-amber-400/30'
                                : 'bg-slate-900 text-slate-300 border-slate-700'
                            }`}
                          >
                            <strong>{al.codigo_obra || al.projeto_nome}:</strong>
                            {Number(al.percentual_alocado).toFixed(0)}% (R$ {formatBRL(al.valor_alocado)})
                          </span>
                        ))}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                        isDevolucaoDoc ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {isDevolucaoDoc ? `- R$ ${formatBRL(nf.valor_total_nf)}` : `R$ ${formatBRL(nf.valor_total_nf)}`}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {!isDevolucaoDoc && (
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 text-amber-400 border border-amber-400/30 text-[11px] font-bold transition-colors"
                          >
                            <Split className="w-3.5 h-3.5" />
                            <span>Ratear</span>
                          </button>
                          {onOpenDevolucaoModal &&
                            nf.status_fiscal !== 'devolvida_credito' &&
                            nf.status_fiscal !== 'estornada' && (
                            <button
                              type="button"
                              onClick={() => onOpenDevolucaoModal(compraShim)}
                              title="Registrar devolução e crédito em loja"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-500 hover:text-white text-rose-400 border border-rose-500/30 text-[11px] font-bold transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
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
                    />
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cronograma de Desembolso Consolidado do Cliente */}
      {repoData && repoData.cronograma_desembolso.length > 0 && (
        <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-bold text-white flex items-center gap-2 mb-3">
            <CreditCard className="w-5 h-5 text-amber-400" />
            <span>Cronograma de Desembolso Consolidado do Cliente</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {repoData.cronograma_desembolso.map((m) => (
              <div key={m.mes_chave} className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-[10px] font-mono font-bold text-slate-400">{m.mes_chave}</div>
                <div className="text-sm font-mono font-black text-amber-400 tabular-nums mt-1">
                  R$ {formatBRL(m.valor_total)}
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  {m.quantidade_parcelas} parcela(s)
                </div>
              </div>
            ))}
          </div>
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
    </div>
  );
};
