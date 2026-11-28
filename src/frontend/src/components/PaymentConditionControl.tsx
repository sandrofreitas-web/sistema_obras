import React, { useState, useEffect } from 'react';
import { CompraReal } from '../types';
import { CondicaoPagamento, FORMA_PAGAMENTO_LABELS, resolveCondicaoCompra } from '../utils/paymentSchedule';

interface PaymentConditionControlProps {
  compra: CompraReal;
  onChange: (updates: {
    formaPagamento: CompraReal['formaPagamento'];
    condicaoPagamento: CondicaoPagamento;
    quantidadeParcelas: number;
  }) => void;
  compact?: boolean;
}

const PRESET_INSTALLMENTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const PaymentConditionControl: React.FC<PaymentConditionControlProps> = ({
  compra,
  onChange,
  compact = false,
}) => {
  const { condicaoPagamento, quantidadeParcelas } = resolveCondicaoCompra(compra);
  const isCustomInit = condicaoPagamento === 'parcelado' && !PRESET_INSTALLMENTS.includes(quantidadeParcelas) && quantidadeParcelas !== 1;
  const [customMode, setCustomMode] = useState(isCustomInit);
  const [customN, setCustomN] = useState<number>(quantidadeParcelas > 1 ? quantidadeParcelas : 2);

  useEffect(() => {
    const resolved = resolveCondicaoCompra(compra);
    const isCust =
      resolved.condicaoPagamento === 'parcelado' &&
      !PRESET_INSTALLMENTS.includes(resolved.quantidadeParcelas) &&
      resolved.quantidadeParcelas !== 1;
    setCustomMode(isCust);
    if (resolved.quantidadeParcelas > 1) {
      setCustomN(resolved.quantidadeParcelas);
    }
  }, [compra.condicaoPagamento, compra.quantidadeParcelas, compra.formaPagamento]);

  const selectValue =
    condicaoPagamento === 'a_vista'
      ? 'a_vista'
      : customMode
      ? 'custom'
      : `parcelado_${quantidadeParcelas}`;

  const handleCondicaoChange = (val: string) => {
    if (val === 'a_vista') {
      setCustomMode(false);
      onChange({
        formaPagamento: compra.formaPagamento,
        condicaoPagamento: 'a_vista',
        quantidadeParcelas: 1,
      });
      return;
    }

    if (val === 'custom') {
      setCustomMode(true);
      const n = Math.max(2, customN || 2);
      onChange({
        formaPagamento: compra.formaPagamento,
        condicaoPagamento: 'parcelado',
        quantidadeParcelas: n,
      });
      return;
    }

    if (val.startsWith('parcelado_')) {
      setCustomMode(false);
      const n = Math.max(1, parseInt(val.replace('parcelado_', ''), 10) || 1);
      onChange({
        formaPagamento: compra.formaPagamento,
        condicaoPagamento: 'parcelado',
        quantidadeParcelas: n,
      });
    }
  };

  const handleFormaChange = (novaForma: CompraReal['formaPagamento']) => {
    const isVistaForma =
      novaForma === 'pix' ||
      novaForma === 'dinheiro' ||
      novaForma === 'cartao_debito' ||
      novaForma === 'transferencia';
    onChange({
      formaPagamento: novaForma,
      condicaoPagamento: isVistaForma ? 'a_vista' : condicaoPagamento,
      quantidadeParcelas: isVistaForma ? 1 : quantidadeParcelas,
    });
  };

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'justify-center' : ''}`}>
      <select
        value={compra.formaPagamento}
        onChange={(e) => handleFormaChange(e.target.value as CompraReal['formaPagamento'])}
        aria-label="Meio de pagamento"
        className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-amber-400"
      >
        {(Object.keys(FORMA_PAGAMENTO_LABELS) as CompraReal['formaPagamento'][]).map((key) => (
          <option key={key} value={key}>
            {FORMA_PAGAMENTO_LABELS[key]}
          </option>
        ))}
      </select>

      <select
        value={selectValue}
        onChange={(e) => handleCondicaoChange(e.target.value)}
        aria-label="Condição de pagamento (À vista ou em n vezes)"
        className={`border rounded-lg px-2 py-1 text-[11px] font-mono font-bold outline-none focus:border-amber-400 ${
          condicaoPagamento === 'a_vista'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
        }`}
      >
        <option value="a_vista" className="bg-slate-900 text-emerald-400">
          À vista
        </option>
        <option value="parcelado_1" className="bg-slate-900 text-amber-300">
          Em 1x (30d)
        </option>
        {PRESET_INSTALLMENTS.map((n) => (
          <option key={n} value={`parcelado_${n}`} className="bg-slate-900 text-amber-300">
            Em {n}x
          </option>
        ))}
        <option value="custom" className="bg-slate-900 text-amber-300">
          Em n vezes...
        </option>
      </select>

      {customMode && (
        <div className="inline-flex items-center gap-1">
          <input
            type="number"
            min={2}
            max={60}
            value={customN}
            onChange={(e) => {
              const n = Math.max(2, Math.min(60, parseInt(e.target.value, 10) || 2));
              setCustomN(n);
              onChange({
                formaPagamento: compra.formaPagamento,
                condicaoPagamento: 'parcelado',
                quantidadeParcelas: n,
              });
            }}
            aria-label="Número de parcelas"
            className="w-12 bg-slate-900 border border-amber-500/40 rounded-lg px-1.5 py-1 text-[11px] font-mono text-amber-300 text-center outline-none focus:border-amber-400"
          />
          <span className="text-[10px] font-mono text-slate-400">x</span>
        </div>
      )}
    </div>
  );
};
