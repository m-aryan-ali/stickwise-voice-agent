import React, { useEffect, useState } from 'react';
import { Banknote, RotateCcw, Store, AlertTriangle, CheckCircle2, Plus, FileSpreadsheet, FileText } from 'lucide-react';
import { DistributionState, TransactionPreview } from '../types';
import { evaluateIntent } from '../engine/transactionEngine';
import { formatDateTime, formatPkr } from '../utils/formatters';
import { exportStateToExcel, exportStateToPdf } from '../utils/exportReports';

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
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const [newShopName, setNewShopName] = useState<string>('');
  const [newShopArea, setNewShopArea] = useState<string>('');
  const [newShopPhone, setNewShopPhone] = useState<string>('');
  const [newShopOpening, setNewShopOpening] = useState<string>('0');

  // Keep selectedShopId synchronized if a shop is removed via Reset Demo Data
  useEffect(() => {
    if (state.shops.length > 0 && !state.shops.some((s) => s.id === selectedShopId)) {
      setSelectedShopId(state.shops[0].id);
    }
  }, [state.shops, selectedShopId]);

  const handleAddShop = (e: React.FormEvent) => {
    e.preventDefault();
    const res = evaluateIntent(
      state,
      {
        intent: 'add_shop',
        name: newShopName,
        area: newShopArea,
        phone: newShopPhone,
        openingBalancePkr: Number(newShopOpening || 0),
        notes: `Manual registration (${newShopArea.trim() || 'Main Route'})`,
      },
      `Manual Add Shop: ${newShopName.trim()}`
    );

    if (res.kind === 'preview') {
      try {
        const committed = onDirectCommit(res.preview);
        setNotice({ text: committed.confirmationMessage, tone: 'success' });
        setSelectedShopId(res.preview.shop.id);
        setNewShopName('');
        setNewShopArea('');
        setNewShopPhone('');
        setNewShopOpening('0');
      } catch (err: unknown) {
        setNotice({
          text: err instanceof Error ? err.message : 'Could not add shop.',
          tone: 'error',
        });
      }
    } else if (res.kind === 'error') {
      setNotice({ text: res.assistantMessage, tone: 'error' });
    }
  };

  const handleManualPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const shop = state.shops.find((s) => s.id === selectedShopId);
    const amt = Number(paymentAmount);
    if (!shop || !Number.isFinite(amt) || amt <= 0) {
      setNotice({ text: 'Please enter a valid PKR amount greater than 0.', tone: 'error' });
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
      try {
        const committed = onDirectCommit(res.preview);
        setNotice({ text: committed.confirmationMessage, tone: 'success' });
        setPaymentAmount('');
        setPaymentNote('');
      } catch (err: unknown) {
        setNotice({
          text: err instanceof Error ? err.message : 'Payment failed to commit.',
          tone: 'error',
        });
      }
    } else if (res.kind === 'error') {
      setNotice({ text: res.assistantMessage, tone: 'error' });
    }
  };

  const handleReverseTx = (txId: string) => {
    const res = evaluateIntent(
      state,
      { intent: 'reverse_transaction', transactionId: txId },
      `Manual Reversal: ${txId}`
    );
    if (res.kind === 'preview') {
      try {
        const committed = onDirectCommit(res.preview);
        setNotice({ text: committed.confirmationMessage, tone: 'success' });
      } catch (err: unknown) {
        setNotice({
          text: err instanceof Error ? err.message : 'Reversal failed.',
          tone: 'error',
        });
      }
    } else if (res.kind === 'error') {
      setNotice({ text: res.assistantMessage, tone: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs border ${
            notice.tone === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              : 'bg-[#16C79A]/15 border-[#16C79A]/30 text-[#16C79A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.tone === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-300 hover:text-white font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shop Credit Cards + Add Shop / Manual Payment Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          {/* Add New Shop Form */}
          <form
            onSubmit={handleAddShop}
            className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#16C79A]" />
                <h3 className="text-sm font-semibold text-white">Add New Shop</h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Or say &ldquo;Add shop Malik Store area Gulberg&rdquo; in chat
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="new-shop-name" className="block text-xs text-slate-400 mb-1">
                  Shop Name
                </label>
                <input
                  id="new-shop-name"
                  type="text"
                  required
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  placeholder="e.g. Malik Store"
                  className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-shop-area" className="block text-xs text-slate-400 mb-1">
                  Area / Bazaar
                </label>
                <input
                  id="new-shop-area"
                  type="text"
                  value={newShopArea}
                  onChange={(e) => setNewShopArea(e.target.value)}
                  placeholder="e.g. Gulberg"
                  className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-shop-phone" className="block text-xs text-slate-400 mb-1">
                  Phone (Optional)
                </label>
                <input
                  id="new-shop-phone"
                  type="text"
                  value={newShopPhone}
                  onChange={(e) => setNewShopPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono focus:border-[#16C79A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-shop-balance" className="block text-xs text-slate-400 mb-1">
                  Opening Khata (PKR)
                </label>
                <input
                  id="new-shop-balance"
                  type="number"
                  min={0}
                  step={1}
                  value={newShopOpening}
                  onChange={(e) => setNewShopOpening(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Shop to Route
              </button>
            </div>
          </form>
        </div>

        {/* Manual Payment Entry Form */}
        <form
          onSubmit={handleManualPayment}
          className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-3.5 h-fit"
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const file = exportStateToExcel(state);
                setNotice({ text: `Exported ${file}`, tone: 'success' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1626] hover:bg-white/10 text-slate-200 border border-white/10 text-xs font-medium transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#16C79A]" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => {
                const file = exportStateToPdf(state);
                setNotice({ text: `Exported ${file}`, tone: 'success' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1626] hover:bg-white/10 text-slate-200 border border-white/10 text-xs font-medium transition-colors"
            >
              <FileText className="h-3.5 w-3.5 text-sky-400" />
              PDF (.pdf)
            </button>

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
                    setNotice({ text: 'Demo data restored to initial seed state.', tone: 'success' });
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
                  const canReverse =
                    tx.status === 'COMMITTED' &&
                    tx.type !== 'REVERSAL' &&
                    tx.type !== 'ADD_SHOP' &&
                    tx.type !== 'ADD_PRODUCT';

                  const typeLabel =
                    tx.type === 'ADD_SHOP'
                      ? 'NEW SHOP'
                      : tx.type === 'ADD_PRODUCT'
                      ? 'NEW SKU'
                      : tx.type;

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
                              : tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
                              ? 'text-teal-300'
                              : tx.type === 'PAYMENT' || tx.type === 'RESTOCK'
                              ? 'text-sky-400'
                              : tx.type === 'RETURN'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {typeLabel}
                        </span>
                        {isReversed && (
                          <span className="ml-1.5 text-[11px] text-rose-400">
                            ({tx.reversedByTxId})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-200 whitespace-nowrap">{tx.shopName}</td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs truncate">
                        {tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
                          ? tx.notes || 'Registered'
                          : tx.items.length > 0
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
