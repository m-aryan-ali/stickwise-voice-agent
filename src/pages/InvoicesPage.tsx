import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Search } from 'lucide-react';
import { DistributionState, InvoiceStatus } from '../types';
import { formatDateTime, formatPkr } from '../utils/formatters';
import { exportStateToExcel, exportStateToPdf } from '../utils/exportReports';

interface InvoicesPageProps {
  state: DistributionState;
  onOpenInvoice: (invoiceId: string) => void;
}

const FILTERS: Array<'ALL' | InvoiceStatus> = ['ALL', 'UNPAID', 'PARTIAL', 'PAID', 'VOID'];

export const InvoicesPage: React.FC<InvoicesPageProps> = ({ state, onOpenInvoice }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.shopName.toLowerCase().includes(q) ||
        inv.transactionId.toLowerCase().includes(q) ||
        inv.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });
  }, [state.invoices, searchQuery, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#131C2E] border border-white/[0.08] p-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search invoice #, shop name, or item..."
            className="w-full rounded-lg bg-[#0E1626] border border-white/10 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E1626] border border-white/[0.06]">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === f
                    ? 'bg-[#16C79A] text-[#0B111E] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => exportStateToExcel(state)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1626] hover:bg-white/10 text-slate-200 border border-white/10 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#16C79A]" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportStateToPdf(state)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1626] hover:bg-white/10 text-slate-200 border border-white/10 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 text-sky-400" />
            PDF
          </button>
        </div>
      </div>

      {/* Registry Table */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="h-8 w-8 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">
              {state.invoices.length === 0
                ? 'No invoices generated yet. Confirm a sale in Sales Agent to auto-generate a receipt.'
                : 'No invoices match your search or status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 bg-[#0E1626] border-b border-white/[0.08]">
                  <th className="py-3 px-4 text-left font-medium">Invoice #</th>
                  <th className="py-3 px-4 text-left font-medium">Shop</th>
                  <th className="py-3 px-4 text-left font-medium">Items</th>
                  <th className="py-3 px-4 text-right font-medium">Subtotal</th>
                  <th className="py-3 px-4 text-right font-medium">Cash Paid</th>
                  <th className="py-3 px-4 text-left font-medium">Status</th>
                  <th className="py-3 px-4 text-left font-medium">Issued</th>
                  <th className="py-3 px-4 text-right font-medium">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredInvoices.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => onOpenInvoice(inv.id)}
                    className="hover:bg-white/[0.03] cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#16C79A] whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-white">{inv.shopName}</div>
                      <div className="text-[11px] text-slate-400">{inv.shopArea}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">
                      {inv.items.map((i) => `${i.quantity} ${i.productName}`).join(', ')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                      {formatPkr(inv.subtotalPkr)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatPkr(inv.paidPkr)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          inv.status === 'VOID'
                            ? 'text-rose-400'
                            : inv.status === 'PAID'
                            ? 'text-[#16C79A]'
                            : inv.status === 'PARTIAL'
                            ? 'text-sky-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(inv.timestamp)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInvoice(inv.id);
                        }}
                        className="px-3 py-1.5 rounded-md bg-white/5 hover:bg-[#16C79A] hover:text-[#0B111E] text-slate-200 font-medium transition-colors"
                      >
                        View / Print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
