import React, { useState } from 'react';
import { ArrowRight, Check, FileText, RotateCcw, ShoppingBag, Banknote, X } from 'lucide-react';
import { TransactionPreview } from '../types';
import { formatPkr } from '../utils/formatters';

interface TransactionConfirmCardProps {
  preview: TransactionPreview;
  status: 'pending' | 'confirmed' | 'cancelled';
  committedTxId?: string;
  committedInvoiceId?: string;
  onConfirm: (adjustedPreview: TransactionPreview) => void;
  onCancel: () => void;
  onOpenInvoice?: (invoiceId: string) => void;
}

export const TransactionConfirmCard: React.FC<TransactionConfirmCardProps> = ({
  preview,
  status,
  committedTxId,
  committedInvoiceId,
  onConfirm,
  onCancel,
  onOpenInvoice,
}) => {
  const [cashPaidPkr, setCashPaidPkr] = useState<number>(preview.paidAmountPkr);

  const isSale = preview.actionType === 'SALE';
  const effectivePaid = isSale
    ? Math.max(0, Math.min(preview.totalAmountPkr, Math.round(cashPaidPkr || 0)))
    : preview.paidAmountPkr;

  const adjustedCreditAfter = isSale
    ? preview.creditChange.before + (preview.totalAmountPkr - effectivePaid)
    : preview.creditChange.after;

  const handleConfirmClick = () => {
    onConfirm({
      ...preview,
      paidAmountPkr: effectivePaid,
      creditChange: {
        ...preview.creditChange,
        after: adjustedCreditAfter,
      },
    });
  };

  const actionMeta = {
    SALE: {
      label: 'Sale Dispatch',
      icon: ShoppingBag,
      accent: 'text-[#16C79A] bg-[#16C79A]/15',
    },
    PAYMENT: {
      label: 'Cash Recovery',
      icon: Banknote,
      accent: 'text-sky-300 bg-sky-500/15',
    },
    RETURN: {
      label: 'Stock Return',
      icon: RotateCcw,
      accent: 'text-amber-300 bg-amber-500/15',
    },
    REVERSAL: {
      label: 'Ledger Reversal',
      icon: RotateCcw,
      accent: 'text-rose-300 bg-rose-500/15',
    },
  }[preview.actionType];

  const Icon = actionMeta.icon;

  return (
    <div className="mt-3 rounded-xl bg-[#0E1626] border border-white/15 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${actionMeta.accent}`}>
            <Icon className="h-3.5 w-3.5" />
            {actionMeta.label}
          </span>
          <span className="text-sm font-semibold text-white truncate">{preview.shop.name}</span>
          {preview.shop.area && (
            <span className="text-xs text-slate-400 hidden sm:inline">· {preview.shop.area}</span>
          )}
        </div>
        <div className="text-right shrink-0">
          <span className="font-mono text-sm font-bold text-white tabular-nums">
            {formatPkr(preview.totalAmountPkr)}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        {preview.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-white/[0.06]">
                  <th className="text-left pb-2 font-medium">SKU / Item</th>
                  <th className="text-right pb-2 font-medium">Qty</th>
                  <th className="text-right pb-2 font-medium">Rate</th>
                  <th className="text-right pb-2 font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {preview.items.map((item) => (
                  <tr key={item.productId} className="text-slate-200">
                    <td className="py-2 pr-2">
                      <span className="font-medium text-white">{item.productName}</span>
                      <span className="ml-1.5 font-mono text-[11px] text-slate-400">{item.sku}</span>
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-400">
                      {formatPkr(item.ratePkr)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums font-medium text-white">
                      {formatPkr(item.lineTotalPkr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {isSale && status === 'pending' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#131C2E] border border-white/[0.07] px-3 py-2.5">
            <label htmlFor={`cash-${preview.previewId}`} className="text-xs text-slate-300">
              Cash Paid Now (Optional)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCashPaidPkr(0)}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                  effectivePaid === 0
                    ? 'bg-[#16C79A]/20 text-[#16C79A]'
                    : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Full Khata
              </button>
              <button
                type="button"
                onClick={() => setCashPaidPkr(preview.totalAmountPkr)}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                  effectivePaid === preview.totalAmountPkr
                    ? 'bg-[#16C79A]/20 text-[#16C79A]'
                    : 'bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                Full Cash
              </button>
              <input
                id={`cash-${preview.previewId}`}
                type="number"
                min={0}
                max={preview.totalAmountPkr}
                value={cashPaidPkr}
                onChange={(e) => setCashPaidPkr(Number(e.target.value))}
                className="w-24 rounded-md bg-[#0B111E] border border-white/10 px-2.5 py-1 text-right font-mono text-xs text-white focus:border-[#16C79A] focus:outline-none tabular-nums"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg bg-[#131C2E] border border-white/[0.06] px-3 py-2.5">
            <div className="text-slate-400 mb-1.5">Shop Credit (Khata)</div>
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="text-slate-300">{formatPkr(preview.creditChange.before)}</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="font-semibold text-[#16C79A]">
                {formatPkr(adjustedCreditAfter)}
              </span>
            </div>
          </div>

          <div className="rounded-lg bg-[#131C2E] border border-white/[0.06] px-3 py-2.5">
            <div className="text-slate-400 mb-1.5">Van Stock Snapshot</div>
            {preview.stockChanges.length > 0 ? (
              <div className="space-y-1">
                {preview.stockChanges.map((sc) => (
                  <div key={sc.productId} className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">{sc.productName}</span>
                    <span className="font-mono tabular-nums text-white">
                      {sc.before} <span className="text-slate-500">→</span>{' '}
                      <span className="text-[#16C79A] font-semibold">{sc.after}</span>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">No van stock movement</div>
            )}
          </div>
        </div>

        {status === 'pending' && (
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              Confirm &amp; Commit
            </button>
          </div>
        )}

        {status === 'confirmed' && (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-[#16C79A] font-medium flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" />
              Committed to Immutable Ledger ({committedTxId})
            </span>
            {committedInvoiceId && onOpenInvoice && (
              <button
                type="button"
                onClick={() => onOpenInvoice(committedInvoiceId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-white font-medium transition-colors"
              >
                <FileText className="h-3.5 w-3.5 text-[#16C79A]" />
                View Receipt
              </button>
            )}
          </div>
        )}

        {status === 'cancelled' && (
          <div className="text-xs text-slate-400 pt-1">
            Cancelled before commit — no stock or ledger balances modified.
          </div>
        )}
      </div>
    </div>
  );
};
