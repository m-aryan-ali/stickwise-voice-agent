import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Download,
  MinusCircle,
  Search,
} from 'lucide-react';
import { DistributionState } from '../types';
import { computeMetrics } from '../engine/transactionEngine';
import { HISTORICAL_WEEKLY_TREND } from '../engine/seedData';
import { formatPkr } from '../utils/formatters';

interface RecommendationsPageProps {
  state: DistributionState;
}

type SignalType = 'Buy More' | 'Normal Stock' | 'Low Demand';

export const RecommendationsPage: React.FC<RecommendationsPageProps> = ({ state }) => {
  const [bufferPct, setBufferPct] = useState<number>(20);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SignalType>('ALL');
  const [sortBy, setSortBy] = useState<'estProfit' | 'weeklyDemand' | 'recStock'>('estProfit');

  const metrics = useMemo(() => computeMetrics(state), [state]);

  const recommendations = useMemo(() => {
    const histBreadTotal = HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.breadSold, 0);
    const histCakeTotal = HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.cakeSold, 0);

    return state.products.map((prod) => {
      const histTotal = prod.id === 'prod_bread' ? histBreadTotal : histCakeTotal;
      const todaySold =
        prod.id === 'prod_bread' ? metrics.breadSoldUnits : metrics.cakeSoldUnits;
      const weeklyBaselineUnits = histTotal + todaySold;
      const avgDailyUnits = Math.round(weeklyBaselineUnits / 7);
      const recommendedWeeklyUnits = Math.ceil(weeklyBaselineUnits * (1 + bufferPct / 100));
      const nextLoadGap = Math.max(
        0,
        Math.ceil(avgDailyUnits * (1 + bufferPct / 100)) - prod.vanStock
      );

      const unitMargin = prod.ratePkr - prod.costPkr;
      const estWeeklyRevenue = recommendedWeeklyUnits * prod.ratePkr;
      const estWeeklyProfit = recommendedWeeklyUnits * unitMargin;

      let signal: SignalType = 'Normal Stock';
      if (prod.vanStock <= prod.lowStockThreshold || todaySold >= 8 || nextLoadGap > 0) {
        signal = 'Buy More';
      } else if (avgDailyUnits < 40) {
        signal = 'Low Demand';
      }

      return {
        product: prod,
        avgDailyUnits,
        weeklyBaselineUnits,
        recommendedWeeklyUnits,
        nextLoadGap,
        unitMargin,
        estWeeklyRevenue,
        estWeeklyProfit,
        signal,
      };
    });
  }, [state.products, metrics, bufferPct]);

  const counts = useMemo(() => {
    return {
      buyMore: recommendations.filter((r) => r.signal === 'Buy More').length,
      normal: recommendations.filter((r) => r.signal === 'Normal Stock').length,
      low: recommendations.filter((r) => r.signal === 'Low Demand').length,
    };
  }, [recommendations]);

  const categories = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.category))),
    [state.products]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recommendations
      .filter((r) => {
        if (categoryFilter !== 'ALL' && r.product.category !== categoryFilter) return false;
        if (statusFilter !== 'ALL' && r.signal !== statusFilter) return false;
        if (!q) return true;
        return (
          r.product.name.toLowerCase().includes(q) ||
          r.product.sku.toLowerCase().includes(q) ||
          r.product.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'weeklyDemand') return b.weeklyBaselineUnits - a.weeklyBaselineUnits;
        if (sortBy === 'recStock') return b.recommendedWeeklyUnits - a.recommendedWeeklyUnits;
        return b.estWeeklyProfit - a.estWeeklyProfit;
      });
  }, [recommendations, searchQuery, categoryFilter, statusFilter, sortBy]);

  const handleExportCsv = () => {
    const header = [
      'Product',
      'SKU',
      'Category',
      'Weekly Demand',
      `Recommended (+${bufferPct}% Buffer)`,
      'Profit/Unit (PKR)',
      'Est Weekly Profit (PKR)',
      'Signal',
    ].join(',');
    const rows = filtered.map((r) =>
      [
        `"${r.product.name}"`,
        r.product.sku,
        `"${r.product.category}"`,
        r.weeklyBaselineUnits,
        r.recommendedWeeklyUnits,
        r.unitMargin,
        r.estWeeklyProfit,
        `"${r.signal}"`,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockwise_recommendations_${bufferPct}pct.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalProjectedProfit = filtered.reduce((s, r) => s + r.estWeeklyProfit, 0);

  return (
    <div className="space-y-5">
      {/* Top 3 Tinted Signal Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'Buy More' ? 'ALL' : 'Buy More'))}
          className={`text-left rounded-xl p-5 border transition-colors ${
            statusFilter === 'Buy More'
              ? 'bg-[#0F2C27] border-[#16C79A]'
              : 'bg-[#0D2320] border-[#16C79A]/25 hover:border-[#16C79A]/50'
          }`}
        >
          <div className="text-xs font-medium text-[#16C79A]">Buy More</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#16C79A] tabular-nums">
            {counts.buyMore} products
          </div>
          <div className="mt-1 text-xs text-slate-400">
            High velocity or van stock &le; threshold
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'Normal Stock' ? 'ALL' : 'Normal Stock'))}
          className={`text-left rounded-xl p-5 border transition-colors ${
            statusFilter === 'Normal Stock'
              ? 'bg-[#0F2C27] border-[#16C79A]'
              : 'bg-[#0F2227] border-teal-500/25 hover:border-teal-400/50'
          }`}
        >
          <div className="text-xs font-medium text-teal-300">Normal Stock</div>
          <div className="mt-1 font-mono text-2xl font-bold text-teal-300 tabular-nums">
            {counts.normal} products
          </div>
          <div className="mt-1 text-xs text-slate-400">Balanced route coverage</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'Low Demand' ? 'ALL' : 'Low Demand'))}
          className={`text-left rounded-xl p-5 border transition-colors ${
            statusFilter === 'Low Demand'
              ? 'bg-[#282012] border-amber-400'
              : 'bg-[#1D1810] border-amber-500/25 hover:border-amber-400/50'
          }`}
        >
          <div className="text-xs font-medium text-amber-300">Low Demand</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {counts.low} products
          </div>
          <div className="mt-1 text-xs text-slate-400">Conservative restock suggested</div>
        </button>
      </div>

      {/* Filter & Buffer Toolbar */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products or SKU..."
            className="w-full rounded-lg bg-[#0E1626] border border-white/10 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg bg-[#0E1626] border border-white/10 px-3 py-1.5 text-xs">
            <span className="text-slate-400">Safety Buffer:</span>
            <input
              type="range"
              min={10}
              max={40}
              step={5}
              value={bufferPct}
              onChange={(e) => setBufferPct(Number(e.target.value))}
              className="w-20 accent-[#16C79A]"
              aria-label="Safety Buffer Percentage"
            />
            <span className="font-mono font-semibold text-[#16C79A]">{bufferPct}%</span>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-xs text-white focus:border-[#16C79A] focus:outline-none"
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SignalType)}
            className="rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-xs text-white focus:border-[#16C79A] focus:outline-none"
            aria-label="Filter by status"
          >
            <option value="ALL">All Status</option>
            <option value="Buy More">Buy More</option>
            <option value="Normal Stock">Normal Stock</option>
            <option value="Low Demand">Low Demand</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1626] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Recommendations Table */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] text-xs">
          <span className="text-slate-400">
            Weekly stock recommendations with <strong className="text-white">{bufferPct}%</strong>{' '}
            safety buffer
          </span>
          <span className="font-mono tabular-nums text-slate-300">
            Est. Weekly Profit:{' '}
            <strong className="text-[#16C79A]">{formatPkr(totalProjectedProfit)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 bg-[#0E1626] border-b border-white/[0.08]">
                <th className="py-3 px-4 text-left font-medium">Product Name</th>
                <th className="py-3 px-4 text-left font-medium">Category</th>
                <th className="py-3 px-4 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => setSortBy('weeklyDemand')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Weekly Demand
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => setSortBy('recStock')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Rec. Stock
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right font-medium">Profit/Unit</th>
                <th className="py-3 px-4 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => setSortBy('estProfit')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Est. Profit
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filtered.map((rec) => {
                const SignalIcon =
                  rec.signal === 'Buy More'
                    ? AlertCircle
                    : rec.signal === 'Low Demand'
                    ? MinusCircle
                    : CheckCircle2;
                const badgeClass =
                  rec.signal === 'Buy More'
                    ? 'bg-[#16C79A]/15 text-[#16C79A]'
                    : rec.signal === 'Low Demand'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-sky-500/15 text-sky-300';

                return (
                  <tr key={rec.product.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-white">{rec.product.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {rec.product.sku} · On Van: {rec.product.vanStock}u
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                      {rec.product.category}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white whitespace-nowrap">
                      {rec.weeklyBaselineUnits} ({rec.avgDailyUnits}/day)
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#16C79A] whitespace-nowrap">
                      {rec.recommendedWeeklyUnits} units
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatPkr(rec.unitMargin)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16C79A] whitespace-nowrap">
                      {formatPkr(rec.estWeeklyProfit)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${badgeClass}`}
                      >
                        <SignalIcon className="h-3 w-3" />
                        {rec.signal}
                      </span>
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
