import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Receipt,
  Plus,
  Calendar,
  Store,
  DollarSign,
  FileText,
  CreditCard,
  Percent,
  CheckCircle2,
  Sparkles,
  Split,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Package,
  Link2,
} from 'lucide-react';
import { Projeto, CompraReal, ConciliacaoFaseResponse } from '../types';
import { PaymentConditionControl } from './PaymentConditionControl';
import { NfItensExpandPanel } from './NfItensExpandPanel';
import {
  buildCronogramaDesembolso,
  CondicaoPagamento,
  getCompraSignedValue,
  getCompraDesembolsoLiquido,
} from '../utils/paymentSchedule';
import { getActiveCompositionItems, getItemEffectiveTotal } from '../utils/budgetComposition';
import { apiService } from '../services/apiService';

interface ExecutionScreenProps {
  project: Projeto | null;
  obras?: Projeto[];
  conciliacaoData?: ConciliacaoFaseResponse | null;
  onOpenRegisterPurchase: () => void;
  onOpenIngestNF: () => void;
  onProjectUpdated: (project: Projeto) => void;
  onOpenSplitModal?: (compra: CompraReal) => void;
  onOpenDevolucaoModal?: (compra: CompraReal, itemCompraId?: string) => void;
  onChangeItemFase?: (compra: CompraReal, itemCompraId: string, projetoId: string) => Promise<void> | void;
  onNavigateOrcamento?: () => void;
  onConciliacaoChanged?: () => void;
}

// Helpers de formatação no padrão brasileiro (pt-BR)
// 1. Nos cards de resumo/telemetria: mantém R$ (ex: R$ 1.250,50)
const formatCurrencyBR = (val: number): string => {
  return (val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

// 2. Nas listas e tabelas de desvios e compras: sem R$, com separador de milhar e vírgula decimal (ex: 1.250,50)
const formatNumberBR = (val: number): string => {
  return (val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const ExecutionScreen: React.FC<ExecutionScreenProps> = ({
  project,
  obras = [],
  conciliacaoData = null,
  onOpenRegisterPurchase,
  onOpenIngestNF,
  onProjectUpdated,
  onOpenSplitModal,
  onOpenDevolucaoModal,
  onChangeItemFase,
  onNavigateOrcamento,
  onConciliacaoChanged,
}) => {
  const [expandedCompraIds, setExpandedCompraIds] = useState<Record<string, boolean>>({});
  const toggleExpandCompra = (id: string) =>
    setExpandedCompraIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const conciliacao = conciliacaoData;

  if (!project) return null;

  const currentScenario =
    project.cenarios.find((c) => c.id === project.cenarioAtivoId) || project.cenarios[0];

  const activeWbsItems = getActiveCompositionItems(currentScenario?.itens);
  const plannedTotal = activeWbsItems.reduce((acc, i) => acc + getItemEffectiveTotal(i), 0);
  const contingencyMargin = (plannedTotal * (project.contingenciaPercent ?? 10)) / 100;
  const totalPlannedWithMargin = plannedTotal + contingencyMargin;

  // Real purchases (subtrai notas de devolução / crédito)
  const purchases = project.compras || [];
  const realTotalSpent = purchases.reduce((acc, p) => acc + getCompraSignedValue(p), 0);

  // Indicators
  const executedPercent = totalPlannedWithMargin > 0 ? (realTotalSpent / totalPlannedWithMargin) * 100 : 0;
  const balanceRemaining = totalPlannedWithMargin - realTotalSpent;
  const realCostPerM2 = project.areaTotalM2 > 0 ? realTotalSpent / project.areaTotalM2 : 0;
  const plannedCostPerM2 = project.areaTotalM2 > 0 ? totalPlannedWithMargin / project.areaTotalM2 : 0;

  // Category comparison: Planned vs Actual (usa matriz fechada da API quando disponível)
  const categoryComparison = useMemo(() => {
    if (conciliacao && conciliacao.por_classe && conciliacao.por_classe.length > 0) {
      return conciliacao.por_classe.map((row) => ({
        categoria: row.classe,
        planned: row.planejado,
        actual: row.realizado,
        deviance: row.desvio,
        deviancePercent: row.desvio_pct,
        isOverBudget: row.realizado > row.planejado && row.planejado > 0,
      }));
    }

    const map: Record<string, { planned: number; actual: number }> = {};

    // Planned by category (somente composição ativa)
    activeWbsItems.forEach((item) => {
      if (!map[item.classe]) map[item.classe] = { planned: 0, actual: 0 };
      map[item.classe].planned += getItemEffectiveTotal(item);
    });

    // Actual by category (com sinal para devoluções)
    purchases.forEach((p) => {
      const cat = p.categoria || 'Geral';
      if (!map[cat]) map[cat] = { planned: 0, actual: 0 };
      map[cat].actual += getCompraSignedValue(p);
    });

    return Object.entries(map).map(([categoria, vals]) => {
      const deviance = vals.actual - vals.planned;
      const deviancePercent = vals.planned > 0 ? (deviance / vals.planned) * 100 : 0;
      const isOverBudget = vals.actual > vals.planned && vals.planned > 0;

      return {
        categoria,
        planned: vals.planned,
        actual: vals.actual,
        deviance,
        deviancePercent,
        isOverBudget,
      };
    });
  }, [conciliacao, currentScenario, purchases]);

  // Group purchases by date / month for disbursement trend
  const sortedPurchases = useMemo(() => {
    return [...purchases].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
  }, [purchases]);

  const cronogramaDesembolso = useMemo(() => buildCronogramaDesembolso(purchases), [purchases]);

  const handlePaymentUpdate = (
    compraId: string,
    updates: {
      formaPagamento: CompraReal['formaPagamento'];
      condicaoPagamento: CondicaoPagamento;
      quantidadeParcelas: number;
    }
  ) => {
    const updatedCompras = (project.compras || []).map((c) =>
      c.id === compraId
        ? {
            ...c,
            formaPagamento: updates.formaPagamento,
            condicaoPagamento: updates.condicaoPagamento,
            quantidadeParcelas: updates.quantidadeParcelas,
          }
        : c
    );
    onProjectUpdated({
      ...project,
      compras: updatedCompras,
      atualizadoEm: new Date().toISOString(),
    });
    void apiService.updateCompraPagamento(compraId, updates);
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Header Executivo Técnico */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 uppercase tracking-wider font-mono">
              Módulo 4 • Execução Financeira
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">
            Controle de Custos: Planejado vs Realizado
          </h1>
          <p className="text-xs text-slate-400">
            Acompanhe o desembolso real, notas fiscais e balanço financeiro da obra.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Botão de Ingestão Agêntica de NF / Cupom com IA */}
          <button
            onClick={onOpenIngestNF}
            className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5 flex-shrink-0"
            title="Upload e extração automatizada de Nota Fiscal (PDF, foto de cupom térmico ou XML) via IA"
          >
            <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
            <span>+ Ingerir NF / Cupom (IA)</span>
          </button>

          {/* Botão Registro Manual de Compra */}
          <button
            onClick={onOpenRegisterPurchase}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs shadow active:scale-95 transition-all flex items-center justify-center gap-1.5 flex-shrink-0"
            title="Cadastrar compra avulsa ou despesa manualmente"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>+ Lançamento Manual</span>
          </button>
        </div>
      </div>

      {/* Barra de Telemetria Financeira Consolidada (Menos cards, dados em linha) */}
      <div className="grid grid-cols-2 md:grid-cols-4 border border-slate-800 rounded-xl overflow-hidden divide-y md:divide-y-0 md:divide-x divide-slate-800/80 bg-slate-900 shadow-sm text-xs">
        {/* 1. Planejado Total */}
        <div className="p-3.5 space-y-0.5">
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
            1. Orçado Total (Ativo)
          </span>
          <div className="text-base sm:text-lg font-black text-white font-mono tabular-nums">
            {formatCurrencyBR(totalPlannedWithMargin)}
          </div>
          <span className="text-[10px] text-slate-500 font-mono block">
            Meta: {formatCurrencyBR(plannedCostPerM2)}/m²
          </span>
        </div>

        {/* 2. Realizado Total */}
        <div className="p-3.5 space-y-0.5">
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
            2. Realizado da Obra
          </span>
          <div className="text-base sm:text-lg font-black text-emerald-400 font-mono tabular-nums">
            {formatCurrencyBR(realTotalSpent)}
          </div>
          <span className="text-[10px] text-slate-500 font-mono block">
            Atual: {formatCurrencyBR(realCostPerM2)}/m²
          </span>
        </div>

        {/* 3. % Executado com Mini Barra */}
        <div className="p-3.5 space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
              3. % Executado
            </span>
            <span className="text-xs font-bold text-amber-400 font-mono">
              {executedPercent.toFixed(1)}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
            <div
              className={`h-full rounded-full transition-all ${
                executedPercent > 100 ? 'bg-rose-500' : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.min(executedPercent, 100)}%` }}
            />
          </div>
          <span className="text-[10px] text-slate-500 font-mono block">
            {purchases.length} aquisições registradas
          </span>
        </div>

        {/* 4. Saldo Restante ou Déficit */}
        <div className="p-3.5 space-y-0.5 bg-slate-950/40">
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
            4. Saldo em Caixa
          </span>
          <div
            className={`text-base sm:text-lg font-black font-mono tabular-nums ${
              balanceRemaining >= 0 ? 'text-sky-400' : 'text-rose-400'
            }`}
          >
            {formatCurrencyBR(Math.abs(balanceRemaining))}
          </div>
          <span className="text-[10px] text-slate-500 font-mono block">
            {balanceRemaining >= 0 ? 'Dentro do teto previsto' : 'Variação a maior'}
          </span>
        </div>
      </div>

      {/* Tabela Técnica: Comparativo Planejado x Realizado por Categoria */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <h3 className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px]">
              Comparativo Planejado x Realizado por Grupo
            </h3>
            {conciliacao && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-mono text-sky-300">
                <Link2 className="w-3 h-3" />
                {conciliacao.resumo.itens_compra_vinculados}/{conciliacao.resumo.itens_compra_total} itens conciliados ao WBS ({conciliacao.resumo.cobertura_vinculo_valor_pct}%)
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {onNavigateOrcamento && conciliacao && conciliacao.resumo.itens_compra_pendentes_count > 0 && (
              <button
                type="button"
                onClick={onNavigateOrcamento}
                className="text-[11px] font-mono font-bold text-amber-400 hover:underline"
              >
                Conciliar {conciliacao.resumo.itens_compra_pendentes_count} pendente(s) →
              </button>
            )}
            <span className="text-[11px] font-mono text-slate-400">
              Desvios Analíticos em R$ e %
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-950/40 text-slate-400 font-mono text-[11px] border-b border-slate-800 tracking-wider uppercase">
                <th className="py-2.5 px-3">Grupo / Categoria</th>
                <th className="py-2.5 px-3 text-right">Planejado</th>
                <th className="py-2.5 px-3 text-right">Realizado</th>
                <th className="py-2.5 px-3 text-right">Desvio</th>
                <th className="py-2.5 px-3 text-right">Desvio (%)</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-sans">
              {categoryComparison.map((cat) => {
                const isUnder = cat.deviance <= 0;
                return (
                  <tr key={cat.categoria} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2 px-3 font-semibold text-slate-200">{cat.categoria}</td>
                    <td className="py-2 px-3 text-right font-mono text-slate-300 tabular-nums">
                      {formatNumberBR(cat.planned)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-100 tabular-nums">
                      {formatNumberBR(cat.actual)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${
                        isUnder ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {cat.deviance > 0 ? '+' : ''}
                      {formatNumberBR(cat.deviance)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${
                        isUnder ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {cat.deviancePercent > 0 ? '+' : ''}
                      {cat.deviancePercent.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-center">
                      {cat.actual === 0 ? (
                        <span className="text-[10px] font-mono text-slate-500">Pendente</span>
                      ) : isUnder ? (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          Economia
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          Excedente
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Histórico Técnico de Compras & Notas Fiscais (Tabela de Engenharia) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Receipt className="w-3.5 h-3.5 text-emerald-400" />
            <h3 className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px]">
              Histórico Técnico de Compras & Comprovantes Fiscais
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {purchases.length} aquisições registradas
          </span>
        </div>

        {purchases.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            <Receipt className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p>Nenhuma compra registrada nesta obra.</p>
            <button
              onClick={onOpenRegisterPurchase}
              className="text-emerald-400 hover:underline font-semibold mt-1 inline-block"
            >
              + Registrar primeira aquisição
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-950/40 text-slate-400 font-mono text-[11px] border-b border-slate-800 tracking-wider uppercase">
                  <th className="py-2.5 px-3 min-w-[90px]">Data</th>
                  <th className="py-2.5 px-3 min-w-[100px]">Nº NF / Doc</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Insumo Adquirido</th>
                  <th className="py-2.5 px-3 min-w-[120px]">Grupo / Cat</th>
                  <th className="py-2.5 px-3 min-w-[120px]">Fornecedor</th>
                  <th className="py-2.5 px-3 text-right min-w-[80px]">Qtd</th>
                  <th className="py-2.5 px-3 text-right min-w-[90px]">Preço Unit.</th>
                  <th className="py-2.5 px-3 text-right min-w-[100px]">Total Pago</th>
                  <th className="py-2.5 px-3 text-center min-w-[210px]">Pagamento (À vista / n vezes)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-sans">
                {sortedPurchases.map((compra) => {
                  const isDevolucaoDoc = compra.tipoDocumento === 'devolucao_credito';
                  const signedVal = getCompraSignedValue(compra);
                  const credUtilizado = Number(compra.creditoUtilizado || 0);
                  const desembolsoLiq = getCompraDesembolsoLiquido(compra);
                  const isExpanded = Boolean(expandedCompraIds[compra.id]);
                  const itensCount = compra.itensFaturados?.length || 0;
                  return (
                  <React.Fragment key={compra.id}>
                  <tr className={`transition-colors ${isExpanded ? 'bg-slate-800/50' : 'hover:bg-slate-800/40'}`}>
                    {/* Data */}
                    <td className="py-2 px-3 font-mono text-slate-300 text-[11px]">
                      <button
                        type="button"
                        onClick={() => toggleExpandCompra(compra.id)}
                        className="inline-flex items-center gap-1.5 text-slate-300 hover:text-amber-400 transition-colors"
                        title="Abrir / recolher itens desta NF"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>{new Date(compra.data).toLocaleDateString('pt-BR')}</span>
                      </button>
                    </td>

                    {/* NF */}
                    <td className="py-2 px-3 font-mono text-slate-400 text-[11px]">
                      {compra.numeroNotaFiscal ? (
                        <span className="bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 text-slate-300">
                          {compra.numeroNotaFiscal}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Descrição */}
                    <td className="py-2 px-3 font-semibold text-slate-100 text-xs">
                      <div className={isDevolucaoDoc ? 'text-rose-300' : ''}>{compra.descricao}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => toggleExpandCompra(compra.id)}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                            isExpanded
                              ? 'bg-amber-400 text-slate-950 border-amber-400 font-bold'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-400/50 hover:text-amber-300'
                          }`}
                        >
                          <Package className="w-2.5 h-2.5" />
                          <span>{itensCount > 0 ? `Abrir itens (${itensCount})` : 'Ver detalhes'}</span>
                        </button>
                        {isDevolucaoDoc && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                            DEVOLUÇÃO / CRÉDITO
                          </span>
                        )}
                        {(compra.statusFiscal === 'devolvida_credito' || compra.statusFiscal === 'estornada') && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-[10px] font-mono text-rose-300">
                            Devolvida ({compra.statusFiscal === 'devolvida_credito' ? 'Crédito em Loja' : 'Estorno'})
                          </span>
                        )}
                        {compra.statusFiscal === 'devolvida_parcial' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                            Devolvida Parcial
                          </span>
                        )}
                        {credUtilizado > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                            Crédito abatido: R$ {formatNumberBR(credUtilizado)} • Caixa: R$ {formatNumberBR(desembolsoLiq)}
                          </span>
                        )}
                        {(compra.isSplit || (compra.alocacoes && compra.alocacoes.length > 1)) && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-[10px] font-mono text-amber-300">
                            Rateada: {(compra.percentualAlocado ?? 0).toFixed(0)}% desta fase (NF R$ {formatNumberBR(compra.valorTotalNf || compra.valorTotal)})
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Categoria */}
                    <td className="py-2 px-3 text-[11px] text-slate-300">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-400/90 font-mono text-[10px]">
                        {compra.categoria}
                      </span>
                    </td>

                    {/* Fornecedor */}
                    <td className="py-2 px-3 text-[11px] text-slate-300 font-mono">
                      {compra.fornecedorLoja}
                    </td>

                    {/* Qtd */}
                    <td className="py-2 px-3 text-right font-mono text-slate-200 tabular-nums text-[11px]">
                      {compra.quantidade} {compra.unidade}
                    </td>

                    {/* Unitário */}
                    <td className="py-2 px-3 text-right font-mono text-slate-300 tabular-nums text-[11px]">
                      {formatNumberBR(compra.valorUnitario)}
                    </td>

                    {/* Total */}
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold tabular-nums text-xs ${
                        signedVal < 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {signedVal < 0 ? `- ${formatNumberBR(Math.abs(signedVal))}` : formatNumberBR(signedVal)}
                    </td>

                    {/* Forma de Pagamento */}
                    <td className="py-2 px-3 text-center">
                      {isDevolucaoDoc ? (
                        <span className="text-[10px] font-mono text-slate-500">Crédito / Abatimento</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 justify-center flex-wrap">
                          <PaymentConditionControl
                            compra={compra}
                            compact
                            onChange={(updates) => handlePaymentUpdate(compra.id, updates)}
                          />
                          {onOpenSplitModal && (
                            <button
                              type="button"
                              onClick={() => onOpenSplitModal(compra)}
                              title="Ratear esta NF entre fases do cliente"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 text-amber-400 border border-amber-400/30 text-[10px] font-bold transition-colors"
                            >
                              <Split className="w-3 h-3" />
                              Ratear
                            </button>
                          )}
                          {onOpenDevolucaoModal &&
                            compra.statusFiscal !== 'devolvida_credito' &&
                            compra.statusFiscal !== 'estornada' && (
                            <button
                              type="button"
                              onClick={() => onOpenDevolucaoModal(compra)}
                              title="Registrar devolução e gerar crédito na loja"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-500 hover:text-white text-rose-400 border border-rose-500/30 text-[10px] font-bold transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Devolver
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  {isExpanded && (
                    <NfItensExpandPanel
                      compra={compra}
                      obras={obras.length > 0 ? obras : [project]}
                      colSpan={9}
                      onDevolverItem={onOpenDevolucaoModal}
                      onChangeItemFase={onChangeItemFase}
                      onConciliacaoChanged={onConciliacaoChanged}
                    />
                  )}
                  </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cronograma de Desembolso Derivado da Forma de Pagamento */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <CreditCard className="w-3.5 h-3.5 text-amber-400" />
            <h3 className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px]">
              Cronograma de Desembolso (Resultado da Forma de Pagamento)
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">À vista: {formatCurrencyBR(cronogramaDesembolso.totalAVista)}</span>
            <span className="text-amber-300">Parcelado: {formatCurrencyBR(cronogramaDesembolso.totalParcelado)}</span>
          </div>
        </div>
        {cronogramaDesembolso.meses.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Nenhuma parcela ou pagamento projetado.
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {cronogramaDesembolso.meses.map((mes) => (
              <div
                key={mes.mesChave}
                className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="font-bold text-slate-300 uppercase">{mes.mesLabel}</span>
                  <span className="text-slate-500">{mes.parcelas.length}x</span>
                </div>
                <div className="text-sm font-mono font-black text-amber-400 tabular-nums">
                  {formatCurrencyBR(mes.valorTotal)}
                </div>
                <div className="text-[10px] font-mono text-slate-400 flex justify-between">
                  <span>À vista: {formatNumberBR(mes.valorAVista)}</span>
                  <span>Parc.: {formatNumberBR(mes.valorParcelado)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
