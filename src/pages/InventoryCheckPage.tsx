import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import { DistributionState } from '../types';
import { HISTORICAL_WEEKLY_TREND } from '../engine/seedData';
import { formatPkr } from '../utils/formatters';

interface InventoryCheckPageProps {
  state: DistributionState;
}

export const InventoryCheckPage: React.FC<InventoryCheckPageProps> = ({ state }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [checkedCounts, setCheckedCounts] = useState<Record<string, number>>({});

  const rows = useMemo(() => {
    const histBreadAvg = Math.ceil(
      (HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.breadSold, 0) / 6) * 1.2
    );
    const histCakeAvg = Math.ceil(
      (HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.cakeSold, 0) / 6) * 1.2
    );

    return state.products.map((prod) => {
      const recommendedDailyLoad = prod.id === 'prod_bread' ? histBreadAvg : histCakeAvg;
      const currentInput = checkedCounts[prod.id] ?? prod.vanStock;
      const diff = currentInput - recommendedDailyLoad;
      const low = currentInput <= prod.lowStockThreshold || diff < 0;

      return {
        prod,
        recommendedDailyLoad,
        currentInput,
        diff,
        low,
      };
    });
  }, [state.products, checkedCounts]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.prod.name.toLowerCase().includes(q) ||
        r.prod.sku.toLowerCase().includes(q) ||
        r.prod.category.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const totalStartValue = state.products.reduce(
    (s, p) => s + p.startingStock * p.ratePkr,
    0
  );
  const totalCurrentValue = state.products.reduce(
    (s, p) => s + p.vanStock * p.ratePkr,
    0
  );

  return (
    <div className="space-y-6">
      {/* Live Van Summary Strip */}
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
            {formatPkr(totalStartValue - totalCurrentValue)}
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

      {/* Search Product & Interactive Stock Input */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Search Product</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Search van SKUs and verify current physical stock against recommended load
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by product name, SKU, or category..."
            className="w-full rounded-lg bg-[#0E1626] border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none"
          />
        </div>

        <div className="space-y-2.5">
          {filteredRows.map(({ prod, recommendedDailyLoad, currentInput }) => (
            <div
              key={prod.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-[#0E1626] border border-white/[0.06] px-4 py-3"
            >
              <div>
                <div className="text-sm font-semibold text-white">{prod.name}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {prod.category} · {prod.sku} · {formatPkr(prod.ratePkr)}/unit · Recommended:{' '}
                  <span className="text-[#16C79A] font-medium font-mono">
                    {recommendedDailyLoad} units
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={currentInput}
                  onChange={(e) =>
                    setCheckedCounts((prev) => ({
                      ...prev,
                      [prod.id]: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  aria-label={`Current stock for ${prod.name}`}
                  className="w-24 rounded-lg bg-[#131C2E] border border-white/10 px-3 py-1.5 text-right font-mono text-sm text-white focus:border-[#16C79A] focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() =>
                    setCheckedCounts((prev) => ({
                      ...prev,
                      [prod.id]: prod.vanStock,
                    }))
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Sync Van
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Inventory Comparison Results */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-base font-semibold text-white">Inventory Comparison Results</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 bg-[#0E1626] border-b border-white/[0.08]">
                <th className="py-3 px-4 text-left font-medium">Product</th>
                <th className="py-3 px-4 text-right font-medium">Unit Rate</th>
                <th className="py-3 px-4 text-right font-medium">Starting Stock</th>
                <th className="py-3 px-4 text-right font-medium">Current Stock</th>
                <th className="py-3 px-4 text-right font-medium">Recommended</th>
                <th className="py-3 px-4 text-right font-medium">Difference</th>
                <th className="py-3 px-4 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredRows.map(({ prod, recommendedDailyLoad, currentInput, diff, low }) => (
                <tr key={prod.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="font-semibold text-white">{prod.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">{prod.sku}</div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                    {formatPkr(prod.ratePkr)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {prod.startingStock}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-white whitespace-nowrap">
                    {currentInput}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#16C79A] whitespace-nowrap">
                    {recommendedDailyLoad}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                      diff >= 0 ? 'text-[#16C79A]' : 'text-rose-400'
                    }`}
                  >
                    {diff >= 0 ? `${diff} excess` : `+${Math.abs(diff)} needed`}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    {low ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-300 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Restock Needed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#16C79A]/15 text-[#16C79A] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Optimal
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
