import React, { useMemo, useState } from 'react';
import { TrendingUp, AlertCircle, CheckCircle2, MinusCircle } from 'lucide-react';
import { DistributionState } from '../types';
import { computeMetrics } from '../engine/transactionEngine';
import { HISTORICAL_WEEKLY_TREND } from '../engine/seedData';
import { formatPkr } from '../utils/formatters';

interface RecommendationsPageProps {
  state: DistributionState;
}

export const RecommendationsPage: React.FC<RecommendationsPageProps> = ({ state }) => {
  const [bufferPct, setBufferPct] = useState<number>(20);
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
      const nextLoadGap = Math.max(0, Math.ceil(avgDailyUnits * (1 + bufferPct / 100)) - prod.vanStock);

      const unitMargin = prod.ratePkr - prod.costPkr;
      const estWeeklyRevenue = recommendedWeeklyUnits * prod.ratePkr;
      const estWeeklyProfit = recommendedWeeklyUnits * unitMargin;

      let signal: 'Buy More' | 'Normal Stock' | 'Low Demand' = 'Normal Stock';
      if (prod.vanStock <= prod.lowStockThreshold || todaySold >= 8 || nextLoadGap > 0) {
        signal = 'Buy More';
      } else if (todaySold === 0 && prod.vanStock === prod.startingStock) {
        signal = 'Normal Stock';
      }
      if (avgDailyUnits < 40) {
        signal = 'Low Demand';
      }

      return {
        product: prod,
        avgDailyUnits,
        weeklyBaselineUnits,
        recommendedWeeklyUnits,
        nextLoadGap,
        estWeeklyRevenue,
        estWeeklyProfit,
        signal,
      };
    });
  }, [state.products, metrics, bufferPct]);

  const totalProjectedProfit = recommendations.reduce((s, r) => s + r.estWeeklyProfit, 0);
  const totalProjectedRevenue = recommendations.reduce((s, r) => s + r.estWeeklyRevenue, 0);

  return (
    <div className="space-y-6">
      {/* Top Forecast Summary & Safety Buffer Control */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-6">
        <div>
          <h2 className="text-base font-semibold text-white">
            Weekly Purchase Recommendations &amp; Safety Buffer
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Demand forecast combining 6-day route velocity + live today sales with a {bufferPct}% safety buffer
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div>
            <label htmlFor="safety-buffer" className="block text-xs text-slate-400 mb-1">
              Safety Buffer: <span className="font-mono text-[#16C79A] font-semibold">{bufferPct}%</span>
            </label>
            <input
              id="safety-buffer"
              type="range"
              min={10}
              max={40}
              step={5}
              value={bufferPct}
              onChange={(e) => setBufferPct(Number(e.target.value))}
              className="w-40 accent-[#16C79A]"
            />
          </div>

          <div className="text-right font-mono tabular-nums">
            <div className="text-xs text-slate-400">Projected Weekly Profit</div>
            <div className="text-xl font-bold text-[#16C79A]">{formatPkr(totalProjectedProfit)}</div>
            <div className="text-[11px] text-slate-400">
              on {formatPkr(totalProjectedRevenue)} est. sales
            </div>
          </div>
        </div>
      </div>

      {/* SKU Recommendation Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {recommendations.map((rec) => {
          const SignalIcon =
            rec.signal === 'Buy More'
              ? AlertCircle
              : rec.signal === 'Low Demand'
              ? MinusCircle
              : CheckCircle2;
          const signalStyle =
            rec.signal === 'Buy More'
              ? 'bg-amber-500/15 text-amber-300'
              : rec.signal === 'Low Demand'
              ? 'bg-slate-700/60 text-slate-300'
              : 'bg-[#16C79A]/15 text-[#16C79A]';

          return (
            <div
              key={rec.product.id}
              className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">{rec.product.name}</h3>
                  <p className="text-xs text-slate-400 font-mono">
                    {rec.product.sku} · Cost {formatPkr(rec.product.costPkr)} / Sale{' '}
                    {formatPkr(rec.product.ratePkr)}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${signalStyle}`}
                >
                  <SignalIcon className="h-3.5 w-3.5" />
                  {rec.signal}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-3">
                  <div className="text-slate-400">Recommended Weekly</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                    {rec.recommendedWeeklyUnits} units
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Includes +{bufferPct}% buffer
                  </div>
                </div>

                <div className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-3">
                  <div className="text-slate-400">Daily Run Rate</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                    {rec.avgDailyUnits} / day
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    On Van: {rec.product.vanStock}u
                  </div>
                </div>

                <div className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-3 col-span-2 sm:col-span-1">
                  <div className="text-slate-400">Est. Weekly Profit</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#16C79A] tabular-nums">
                    {formatPkr(rec.estWeeklyProfit)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <TrendingUp className="h-3 w-3 text-[#16C79A]" />
                    {formatPkr(rec.product.ratePkr - rec.product.costPkr)}/unit margin
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-300 pt-2 border-t border-white/[0.06] flex items-center justify-between">
                <span>Suggested Tomorrow Morning Van Load</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {Math.ceil(rec.avgDailyUnits * (1 + bufferPct / 100))} units
                  {rec.nextLoadGap > 0 ? ` (Top-up +${rec.nextLoadGap}u)` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
