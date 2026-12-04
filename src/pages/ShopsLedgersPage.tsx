import React, { useState } from 'react';
import { Banknote, RotateCcw, Store, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { DistributionState, TransactionPreview } from '../types';
import { evaluateIntent } from '../engine/transactionEngine';
import { formatDateTime, formatPkr } from '../utils/formatters';

interface ShopsLedgersPageProps {
  state: DistributionState;
  onDirectCommit: (preview: TransactionPreview) => { confirmationMessage: string };
  onOpenInvoice: (invoiceId: string) => void;
  onResetDemoData: () => void;
}

export const ShopsLedgersPage: React.FC<ShopsLedgersPageProps> = ({
  state,
  onDirectCommit,
  onOpenInvoice,
  onResetDemoData,
}) => {
  const [selectedShopId, setSelectedShopId] = useState<string>(state.shops[0]?.id ?? '');
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const handleManualPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const shop = state.shops.find((s) => s.id === selectedShopId);
    const amt = Number(paymentAmount);
    if (!shop || !Number.isFinite(amt) || amt <= 0) {
      setNotice('Please enter a valid PKR amount greater than 0.');
      return;
    }

    const res = evaluateIntent(
      state,
      {
        intent: 'record_payment',
        shopQuery: shop.name,
        amountPkr: amt,
        notes: paymentNote.trim() || 'Manual counter payment',
      },
      `Manual Payment: ${shop.name} Rs. ${amt}`
    );

    if (res.kind === 'preview') {
      const committed = onDirectCommit(res.preview);
      setNotice(committed.confirmationMessage);
      setPaymentAmount('');
      setPaymentNote('');
    } else if (res.kind === 'error') {
      setNotice(res.assistantMessage);
    }
  };

  const handleReverseTx = (txId: string) => {
    const res = evaluateIntent(
      state,
      { intent: 'reverse_transaction', transactionId: txId },
      `Manual Reversal: ${txId}`
    );
    if (res.kind === 'preview') {
      const committed = onDirectCommit(res.preview);
      setNotice(committed.confirmationMessage);
    } else if (res.kind === 'error') {
      setNotice(res.assistantMessage);
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[#16C79A]/15 border border-[#16C79A]/30 px-4 py-3 text-xs text-[#16C79A]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-slate-300 hover:text-white font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shop Credit Cards + Manual Payment Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {state.shops.map((shop) => (
            <div
              key={shop.id}
              className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0E1626] border border-white/[0.06] text-[#16C79A]">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">{shop.name}</h3>
                    <p className="text-xs text-slate-400">
                      {shop.area} · {shop.phone}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.06] flex items-end justify-between">
                <div>
                  <div className="text-xs text-slate-400">Current Khata Balance</div>
                  <div
                    className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                      shop.creditBalancePkr > 0 ? 'text-amber-300' : 'text-[#16C79A]'
                    }`}
                  >
                    {formatPkr(shop.creditBalancePkr)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShopId(shop.id);
                    if (shop.creditBalancePkr > 0) {
                      setPaymentAmount(String(shop.creditBalancePkr));
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
                >
                  Select for Payment
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Manual Payment Entry Form */}
        <form
          onSubmit={handleManualPayment}
          className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-[#16C79A]" />
            <h3 className="text-sm font-semibold text-white">Manual Payment Entry</h3>
          </div>

          <div>
            <label htmlFor="pay-shop" className="block text-xs text-slate-400 mb-1">
              Shop
            </label>
            <select
              id="pay-shop"
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
            >
              {state.shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({formatPkr(s.creditBalancePkr)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pay-amount" className="block text-xs text-slate-400 mb-1">
              Amount Received (PKR)
            </label>
            <input
              id="pay-amount"
              type="number"
              min={1}
              step={1}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              placeholder="e.g. 500"
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pay-note" className="block text-xs text-slate-400 mb-1">
              Reference Note (Optional)
            </label>
            <input
              id="pay-note"
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="Cash / EasyPaisa / Bank"
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-sm font-semibold transition-colors"
          >
            Record Payment
          </button>
        </form>
      </div>

      {/* Immutable Transaction Audit Table */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-white">Immutable Transaction Audit Ledger</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Append-only history · Active entries can be voided via exact delta restoration
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 hover:bg-rose-500/15 text-slate-200 hover:text-rose-300 border border-white/10 text-xs font-medium transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo Data
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 text-xs">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
                <span className="text-rose-200">Restore seed state?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmReset(false);
                    setNotice('Demo data restored to initial seed state.');
                  }}
                  className="px-2 py-0.5 rounded bg-rose-500 text-white font-semibold"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-0.5 rounded bg-white/10 text-slate-200"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {state.transactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No transactions recorded yet. Use Sales Agent or the Manual Payment form above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 bg-[#0E1626] border-b border-white/[0.08]">
                  <th className="py-3 px-4 text-left font-medium">Tx ID</th>
                  <th className="py-3 px-4 text-left font-medium">Type</th>
                  <th className="py-3 px-4 text-left font-medium">Shop</th>
                  <th className="py-3 px-4 text-left font-medium">Details</th>
                  <th className="py-3 px-4 text-right font-medium">Amount</th>
                  <th className="py-3 px-4 text-right font-medium">Khata Snap</th>
                  <th className="py-3 px-4 text-left font-medium">Timestamp</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {state.transactions.map((tx) => {
                  const isReversed = tx.status === 'REVERSED';
                  const canReverse = tx.status === 'COMMITTED' && tx.type !== 'REVERSAL';

                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono font-semibold text-white whitespace-nowrap">
                        {tx.id}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            isReversed
                              ? 'text-slate-500 line-through'
                              : tx.type === 'SALE'
                              ? 'text-[#16C79A]'
                              : tx.type === 'PAYMENT'
                              ? 'text-sky-400'
                              : tx.type === 'RETURN'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {tx.type}
                        </span>
                        {isReversed && (
                          <span className="ml-1.5 text-[11px] text-rose-400">
                            ({tx.reversedByTxId})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-200 whitespace-nowrap">{tx.shopName}</td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs truncate">
                        {tx.items.length > 0
                          ? tx.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')
                          : tx.notes || tx.sourceCommand || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                        {formatPkr(tx.totalAmountPkr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatPkr(tx.creditChange.before)} →{' '}
                        <span className="text-white">{formatPkr(tx.creditChange.after)}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {formatDateTime(tx.timestamp)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {tx.invoiceId && (
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(tx.invoiceId!)}
                            className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-200 transition-colors"
                          >
                            Invoice
                          </button>
                        )}
                        {canReverse && (
                          <button
                            type="button"
                            onClick={() => handleReverseTx(tx.id)}
                            className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium transition-colors"
                          >
                            Void / Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
