import React from 'react';
import { AlertTriangle, CheckCircle2, Package } from 'lucide-react';
import { DistributionState } from '../types';
import { formatPkr } from '../utils/formatters';

interface InventoryCheckPageProps {
  state: DistributionState;
}

export const InventoryCheckPage: React.FC<InventoryCheckPageProps> = ({ state }) => {
  const totalStartValue = state.products.reduce(
    (s, p) => s + p.startingStock * p.ratePkr,
    0
  );
  const totalCurrentValue = state.products.reduce(
    (s, p) => s + p.vanStock * p.ratePkr,
    0
  );
  const dispatchedValue = totalStartValue - totalCurrentValue;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="text-xs text-slate-400">Starting Van Load Value</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatPkr(totalStartValue)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {state.products.reduce((s, p) => s + p.startingStock, 0)} starting units
          </div>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="text-xs text-slate-400">Net Dispatched Value</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#16C79A] tabular-nums">
            {formatPkr(dispatchedValue)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {state.products.reduce((s, p) => s + (p.startingStock - p.vanStock), 0)} net units delivered
          </div>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="text-xs text-slate-400">Current Van Stock Value</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatPkr(totalCurrentValue)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {state.products.reduce((s, p) => s + p.vanStock, 0)} units remaining on van
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Package className="h-4 w-4 text-[#16C79A]" />
            <div>
              <h2 className="text-base font-semibold text-white">Van Inventory Comparison</h2>
              <p className="text-xs text-slate-400">
                Real-time comparison of remaining van units against morning starting load
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 bg-[#0E1626] border-b border-white/[0.08]">
                <th className="py-3 px-4 text-left font-medium">Product</th>
                <th className="py-3 px-4 text-left font-medium">SKU</th>
                <th className="py-3 px-4 text-left font-medium">Category</th>
                <th className="py-3 px-4 text-right font-medium">Unit Rate</th>
                <th className="py-3 px-4 text-right font-medium">Starting Units</th>
                <th className="py-3 px-4 text-right font-medium">Current Units</th>
                <th className="py-3 px-4 text-right font-medium">Variance</th>
                <th className="py-3 px-4 text-right font-medium">Stock Value</th>
                <th className="py-3 px-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {state.products.map((prod) => {
                const delta = prod.vanStock - prod.startingStock;
                const low = prod.vanStock <= prod.lowStockThreshold;
                return (
                  <tr key={prod.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-semibold text-white whitespace-nowrap">
                      {prod.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {prod.sku}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                      {prod.category}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {formatPkr(prod.ratePkr)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {prod.startingStock}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-white whitespace-nowrap">
                      {prod.vanStock}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {delta === 0 ? '0' : delta > 0 ? `+${delta}` : String(delta)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16C79A] whitespace-nowrap">
                      {formatPkr(prod.vanStock * prod.ratePkr)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {low ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Low Stock (&le;{prod.lowStockThreshold})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#16C79A] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Healthy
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
    </div>
  );
};
