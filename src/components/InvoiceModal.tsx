import React from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import { Invoice } from '../types';
import { formatDateTime, formatPkr } from '../utils/formatters';
import { exportInvoiceToPdf } from '../utils/exportReports';

interface InvoiceModalProps {
  invoice: Invoice | null;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ invoice, onClose }) => {
  if (!invoice) return null;

  const handleDownloadTxt = () => {
    const lines = [
      '========================================',
      '          STOCKWISE DISTRIBUTION        ',
      '      Retail & Van Delivery Receipt     ',
      '========================================',
      `Invoice No : ${invoice.invoiceNumber}`,
      `Tx Ref     : ${invoice.transactionId}`,
      `Date/Time  : ${formatDateTime(invoice.timestamp)}`,
      `Status     : ${invoice.status}`,
      '----------------------------------------',
      `Shop       : ${invoice.shopName}`,
      `Area       : ${invoice.shopArea}`,
      '----------------------------------------',
      'ITEMS:',
      ...invoice.items.map(
        (i) =>
          `${i.productName.padEnd(14)} ${String(i.quantity).padStart(3)} x ${formatPkr(
            i.ratePkr
          ).padStart(8)} = ${formatPkr(i.lineTotalPkr)}`
      ),
      '----------------------------------------',
      `Bill Total : ${formatPkr(invoice.subtotalPkr)}`,
      `Cash Paid  : ${formatPkr(invoice.paidPkr)}`,
      `Added Khata: ${formatPkr(invoice.balanceDuePkr)}`,
      `Prev Bal   : ${formatPkr(invoice.previousShopBalancePkr)}`,
      `New Bal    : ${formatPkr(invoice.newShopBalancePkr)}`,
      '========================================',
      '   Thank you for your business!         ',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invoice.invoiceNumber}_${invoice.shopName.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0E1626] border border-white/10 shadow-2xl overflow-hidden">
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <h2 id="invoice-modal-title" className="text-sm font-semibold text-white">
            Customer Receipt · {invoice.invoiceNumber}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportInvoiceToPdf(invoice)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-xs font-semibold text-[#0B111E] transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              .txt
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
              aria-label="Close invoice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div id="printable-invoice" className="p-6 bg-[#131C2E] text-slate-100 space-y-5">
          <div className="flex items-start justify-between border-b border-white/10 pb-4">
            <div>
              <h3 className="text-lg font-bold tracking-tight text-white">StockWise Distribution</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Van Route Dispatch &amp; Khata Receipt
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono text-sm font-bold text-[#16C79A]">
                {invoice.invoiceNumber}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 font-mono">
                Ref: {invoice.transactionId}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-400">Billed To</div>
              <div className="font-semibold text-white text-sm mt-0.5">{invoice.shopName}</div>
              <div className="text-slate-400">{invoice.shopArea}</div>
            </div>
            <div className="text-right">
              <div className="text-slate-400">Issued On</div>
              <div className="font-mono text-slate-200 mt-0.5">
                {formatDateTime(invoice.timestamp)}
              </div>
              <div
                className={`mt-1 inline-block font-semibold ${
                  invoice.status === 'VOID'
                    ? 'text-rose-400'
                    : invoice.status === 'PAID'
                    ? 'text-[#16C79A]'
                    : 'text-amber-300'
                }`}
              >
                Status: {invoice.status}
              </div>
            </div>
          </div>

          <table className="w-full text-xs border-y border-white/10">
            <thead>
              <tr className="text-slate-400 border-b border-white/[0.08]">
                <th className="py-2.5 text-left font-medium">Product</th>
                <th className="py-2.5 text-right font-medium">Qty</th>
                <th className="py-2.5 text-right font-medium">Rate</th>
                <th className="py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {invoice.items.map((item) => (
                <tr key={item.productId}>
                  <td className="py-2.5">
                    <div className="font-medium text-white">{item.productName}</div>
                    <div className="font-mono text-[11px] text-slate-400">{item.sku}</div>
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-300">
                    {formatPkr(item.ratePkr)}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-white">
                    {formatPkr(item.lineTotalPkr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Invoice Subtotal</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {formatPkr(invoice.subtotalPkr)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Cash Received on Delivery</span>
              <span className="font-mono tabular-nums">{formatPkr(invoice.paidPkr)}</span>
            </div>
            <div className="flex justify-between text-slate-300 pt-1.5 border-t border-white/[0.06]">
              <span>Previous Khata Balance</span>
              <span className="font-mono tabular-nums">
                {formatPkr(invoice.previousShopBalancePkr)}
              </span>
            </div>
            <div className="flex justify-between text-sm font-bold text-[#16C79A] pt-1">
              <span>Updated Shop Khata Balance</span>
              <span className="font-mono tabular-nums">{formatPkr(invoice.newShopBalancePkr)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
