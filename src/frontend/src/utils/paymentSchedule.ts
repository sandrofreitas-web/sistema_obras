import { CompraReal } from '../types';

export type CondicaoPagamento = 'a_vista' | 'parcelado';

export interface DesembolsoParcela {
  compraId: string;
  fornecedorLoja: string;
  numeroNotaFiscal?: string;
  descricao: string;
  formaPagamento: CompraReal['formaPagamento'];
  condicaoPagamento: CondicaoPagamento;
  numeroParcela: number;
  totalParcelas: number;
  dataVencimento: string; // YYYY-MM-DD
  mesChave: string;       // YYYY-MM
  mesLabel: string;       // ex: "Novembro / 2026"
  valorParcela: number;
}

export interface DesembolsoMensal {
  mesChave: string;
  mesLabel: string;
  valorTotal: number;
  valorAVista: number;
  valorParcelado: number;
  parcelas: DesembolsoParcela[];
}

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const FORMA_PAGAMENTO_LABELS: Record<CompraReal['formaPagamento'], string> = {
  pix: 'PIX',
  dinheiro: 'Dinheiro',
  cartao_debito: 'Cartão Débito',
  transferencia: 'Transferência',
  cartao_credito: 'Cartão Crédito',
  boleto: 'Boleto',
};

/**
 * Infere a condição de pagamento (À vista vs Parcelado em N vezes) quando campos legados não a definem explicitamente.
 */
export function resolveCondicaoCompra(compra: CompraReal): {
  condicaoPagamento: CondicaoPagamento;
  quantidadeParcelas: number;
} {
  let qtd = compra.quantidadeParcelas;
  if (!qtd || qtd < 1) {
    const obsMatch = (compra.observacoes || '').match(/(\d+)\s*x/i);
    if (obsMatch) {
      qtd = Math.max(1, parseInt(obsMatch[1], 10));
    } else {
      qtd = 1;
    }
  }

  let condicao: CondicaoPagamento;
  if (compra.condicaoPagamento === 'a_vista' || compra.condicaoPagamento === 'parcelado') {
    condicao = compra.condicaoPagamento;
  } else if (qtd > 1) {
    condicao = 'parcelado';
  } else if (compra.formaPagamento === 'cartao_credito' || compra.formaPagamento === 'boleto') {
    condicao = 'parcelado';
  } else {
    condicao = 'a_vista';
  }

  return {
    condicaoPagamento: condicao,
    quantidadeParcelas: condicao === 'a_vista' ? 1 : Math.max(1, qtd),
  };
}

export function formatCondicaoPagamentoLabel(compra: CompraReal): string {
  const { condicaoPagamento, quantidadeParcelas } = resolveCondicaoCompra(compra);
  if (condicaoPagamento === 'a_vista') {
    return 'À vista';
  }
  return `Em ${quantidadeParcelas}x`;
}

function parseISODateParts(isoDate: string): { year: number; month: number; day: number } {
  const match = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: parseInt(match[1], 10),
      month: parseInt(match[2], 10),
      day: parseInt(match[3], 10),
    };
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

function addMonthsSafe(isoDate: string, monthsToAdd: number): {
  iso: string;
  mesChave: string;
  mesLabel: string;
} {
  const { year, month, day } = parseISODateParts(isoDate);
  const targetZeroMonth = month - 1 + monthsToAdd;
  const targetYear = year + Math.floor(targetZeroMonth / 12);
  const targetMonthIndex = ((targetZeroMonth % 12) + 12) % 12; // 0..11
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(targetMonthIndex + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return {
    iso: `${targetYear}-${mm}-${dd}`,
    mesChave: `${targetYear}-${mm}`,
    mesLabel: `${MESES_PT[targetMonthIndex]} / ${targetYear}`,
  };
}

export function getCompraSignedValue(compra: CompraReal): number {
  const raw = Number(compra.valorTotal || 0);
  if (compra.tipoDocumento === 'devolucao_credito') {
    return -Math.abs(raw);
  }
  return raw;
}

export function getCompraDesembolsoLiquido(compra: CompraReal): number {
  if (compra.tipoDocumento === 'devolucao_credito') {
    return 0;
  }
  const bruto = Number(compra.valorTotal || 0);
  const cred = Number(compra.creditoUtilizado || 0);
  return Math.max(0, Math.round((bruto - cred) * 100) / 100);
}

/**
 * Gera todas as parcelas individuais a partir da lista de compras e de suas formas/condições de pagamento.
 * - Compras do tipo devolucao_credito não geram saída de caixa.
 * - Compras com creditoUtilizado geram desembolso apenas sobre (valorTotal - creditoUtilizado).
 * - À vista: desembolso integral na data/mês da compra (offset 0).
 * - Parcelado (Em n vezes): n parcelas mensais a partir do mês seguinte (+1..+n meses).
 */
export function buildParcelasFromCompras(compras: CompraReal[]): DesembolsoParcela[] {
  const parcelas: DesembolsoParcela[] = [];

  for (const compra of compras) {
    if (compra.tipoDocumento === 'devolucao_credito') continue;
    const valorTotal = getCompraDesembolsoLiquido(compra);
    if (valorTotal <= 0) continue;

    const { condicaoPagamento, quantidadeParcelas } = resolveCondicaoCompra(compra);

    if (condicaoPagamento === 'a_vista') {
      const dt = addMonthsSafe(compra.data, 0);
      parcelas.push({
        compraId: compra.id,
        fornecedorLoja: compra.fornecedorLoja,
        numeroNotaFiscal: compra.numeroNotaFiscal,
        descricao: compra.descricao,
        formaPagamento: compra.formaPagamento,
        condicaoPagamento,
        numeroParcela: 1,
        totalParcelas: 1,
        dataVencimento: dt.iso,
        mesChave: dt.mesChave,
        mesLabel: dt.mesLabel,
        valorParcela: Math.round(valorTotal * 100) / 100,
      });
    } else {
      const n = Math.max(1, quantidadeParcelas);
      const valorBase = Math.round((valorTotal / n) * 100) / 100;
      for (let i = 1; i <= n; i++) {
        const dt = addMonthsSafe(compra.data, i);
        const valor =
          i < n
            ? valorBase
            : Math.round((valorTotal - valorBase * (n - 1)) * 100) / 100;

        parcelas.push({
          compraId: compra.id,
          fornecedorLoja: compra.fornecedorLoja,
          numeroNotaFiscal: compra.numeroNotaFiscal,
          descricao: compra.descricao,
          formaPagamento: compra.formaPagamento,
          condicaoPagamento,
          numeroParcela: i,
          totalParcelas: n,
          dataVencimento: dt.iso,
          mesChave: dt.mesChave,
          mesLabel: dt.mesLabel,
          valorParcela: valor,
        });
      }
    }
  }

  return parcelas.sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento));
}

/**
 * Consolida o Cronograma de Desembolso mensal diretamente a partir das formas de pagamento das compras.
 */
export function buildCronogramaDesembolso(compras: CompraReal[]): {
  meses: DesembolsoMensal[];
  totalAVista: number;
  totalParcelado: number;
  totalGeral: number;
} {
  const parcelas = buildParcelasFromCompras(compras);
  const map = new Map<string, DesembolsoMensal>();

  let totalAVista = 0;
  let totalParcelado = 0;

  for (const p of parcelas) {
    let bucket = map.get(p.mesChave);
    if (!bucket) {
      bucket = {
        mesChave: p.mesChave,
        mesLabel: p.mesLabel,
        valorTotal: 0,
        valorAVista: 0,
        valorParcelado: 0,
        parcelas: [],
      };
      map.set(p.mesChave, bucket);
    }

    bucket.parcelas.push(p);
    bucket.valorTotal = Math.round((bucket.valorTotal + p.valorParcela) * 100) / 100;
    if (p.condicaoPagamento === 'a_vista') {
      bucket.valorAVista = Math.round((bucket.valorAVista + p.valorParcela) * 100) / 100;
      totalAVista = Math.round((totalAVista + p.valorParcela) * 100) / 100;
    } else {
      bucket.valorParcelado = Math.round((bucket.valorParcelado + p.valorParcela) * 100) / 100;
      totalParcelado = Math.round((totalParcelado + p.valorParcela) * 100) / 100;
    }
  }

  const meses = Array.from(map.values()).sort((a, b) => a.mesChave.localeCompare(b.mesChave));

  return {
    meses,
    totalAVista,
    totalParcelado,
    totalGeral: Math.round((totalAVista + totalParcelado) * 100) / 100,
  };
}
