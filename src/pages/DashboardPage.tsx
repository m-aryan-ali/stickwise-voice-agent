import React, { useMemo, useState } from 'react';
import {
  Banknote,
  FileText,
  Mic,
  Package,
  TrendingUp,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
} from 'lucide-react';
import { DistributionState, NavPage } from '../types';
import { computeMetrics } from '../engine/transactionEngine';
import { HISTORICAL_WEEKLY_TREND } from '../engine/seedData';
import { formatPkr, formatTime } from '../utils/formatters';

interface DashboardPageProps {
  state: DistributionState;
  onNavigate: (page: NavPage) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenVoiceDrawer: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  state,
  onNavigate,
  onOpenInvoice,
  onOpenVoiceDrawer,
}) => {
  const metrics = useMemo(() => computeMetrics(state), [state]);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<'bread' | 'cake' | null>(null);

  const bread = state.products.find((p) => p.id === 'prod_bread');
  const cake = state.products.find((p) => p.id === 'prod_cake');

  const weeklySeries = useMemo(() => {
    return [
      ...HISTORICAL_WEEKLY_TREND,
      {
        day: 'Today',
        revenue: metrics.todayRevenue,
        profit: metrics.todayProfit,
        breadSold: metrics.breadSoldUnits,
        cakeSold: metrics.cakeSoldUnits,
      },
    ];
  }, [metrics]);

  const maxRevenue = Math.max(16000, ...weeklySeries.map((d) => d.revenue));

  // Category distribution based on starting/dispatched or remaining catalog mix
  const categoryData = useMemo(() => {
    const breadDispatched = Math.max(0, (bread?.startingStock ?? 100) - (bread?.vanStock ?? 100));
    const cakeDispatched = Math.max(0, (cake?.startingStock ?? 100) - (cake?.vanStock ?? 100));
    const useDispatched = breadDispatched + cakeDispatched > 0;

    const breadVal = useDispatched
      ? breadDispatched * (bread?.ratePkr ?? 100)
      : (bread?.vanStock ?? 100) * (bread?.ratePkr ?? 100);
    const cakeVal = useDispatched
      ? cakeDispatched * (cake?.ratePkr ?? 50)
      : (cake?.vanStock ?? 100) * (cake?.ratePkr ?? 50);

    const total = Math.max(1, breadVal + cakeVal);
    return {
      modeLabel: useDispatched ? 'Dispatched Sales Share' : 'Loaded Van Value Share',
      breadVal,
      cakeVal,
      total,
      breadPct: Math.round((breadVal / total) * 100),
      cakePct: Math.round((cakeVal / total) * 100),
      breadUnits: useDispatched ? breadDispatched : bread?.vanStock ?? 100,
      cakeUnits: useDispatched ? cakeDispatched : cake?.vanStock ?? 100,
    };
  }, [bread, cake]);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const breadArc = (categoryData.breadPct / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Top 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Today&apos;s Revenue</span>
            <TrendingUp className="h-4 w-4 text-[#16C79A]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {formatPkr(metrics.todayRevenue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">
            Est. Net Profit <span className="text-[#16C79A] font-medium">{formatPkr(metrics.todayProfit)}</span>
          </div>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Remaining Van Stock</span>
            <Package className="h-4 w-4 text-[#16C79A]" />
          </div>
          <div className="mt-2 flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-2xl font-bold text-white">
              {(bread?.vanStock ?? 0) + (cake?.vanStock ?? 0)}
            </span>
            <span className="text-xs text-slate-400">units on van</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
            <span>Bread: {bread?.vanStock ?? 0}</span>
            <span className="text-slate-600">·</span>
            <span>Cake: {cake?.vanStock ?? 0}</span>
          </div>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pending Shop Credit</span>
            <Banknote className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {formatPkr(metrics.pendingCreditPkr)}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">
            Recovered today:{' '}
            <span className="text-[#16C79A] font-medium">{formatPkr(metrics.todayPayments)}</span>
          </div>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Invoices Generated</span>
            <FileText className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {metrics.activeInvoicesCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-[#16C79A] hover:underline font-medium"
            >
              Open Invoice Registry
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Sales & Profit Trends Chart (2 cols) */}
        <div className="lg:col-span-2 rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Sales &amp; Profit Trends</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                7-Day Route Revenue &amp; Margin · Today updates live from ledger commits
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#16C79A]" />
                Revenue (PKR)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-sky-400" />
                Profit (PKR)
              </span>
            </div>
          </div>

          <div className="relative">
            <svg viewBox="0 0 640 230" className="w-full h-56 overflow-visible">
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 190 - ratio * 155;
                const val = Math.round(maxRevenue * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1="48"
                      y1={y}
                      x2="624"
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x="42"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {weeklySeries.map((pt, idx) => {
                const slotWidth = (624 - 64) / weeklySeries.length;
                const x = 64 + idx * slotWidth + slotWidth * 0.22;
                const barW = slotWidth * 0.56;
                const barH = Math.max(4, (pt.revenue / maxRevenue) * 155);
                const y = 190 - barH;
                const isToday = pt.day === 'Today';
                const isHovered = hoveredDayIdx === idx;

                return (
                  <g
                    key={pt.day}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={isToday ? '#16C79A' : isHovered ? '#14B8A6' : 'rgba(22, 199, 154, 0.35)'}
                    />
                    <text
                      x={x + barW / 2}
                      y="212"
                      textAnchor="middle"
                      className={`text-[11px] font-medium ${
                        isToday ? 'fill-[#16C79A]' : 'fill-slate-400'
                      }`}
                    >
                      {pt.day}
                    </text>
                  </g>
                );
              })}

              {/* Profit Trend Polyline */}
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={weeklySeries
                  .map((pt, idx) => {
                    const slotWidth = (624 - 64) / weeklySeries.length;
                    const cx = 64 + idx * slotWidth + slotWidth * 0.5;
                    const cy = 190 - Math.max(4, (pt.profit / maxRevenue) * 155);
                    return `${cx},${cy}`;
                  })
                  .join(' ')}
              />

              {weeklySeries.map((pt, idx) => {
                const slotWidth = (624 - 64) / weeklySeries.length;
                const cx = 64 + idx * slotWidth + slotWidth * 0.5;
                const cy = 190 - Math.max(4, (pt.profit / maxRevenue) * 155);
                return (
                  <circle
                    key={`pt-${pt.day}`}
                    cx={cx}
                    cy={cy}
                    r={hoveredDayIdx === idx ? 5 : 3.5}
                    fill="#38BDF8"
                    stroke="#0B111E"
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>

            {hoveredDayIdx !== null && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#0E1626] border border-white/10 px-3.5 py-2 text-xs">
                <span className="font-semibold text-white">
                  {weeklySeries[hoveredDayIdx].day} Snapshot
                </span>
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <span className="text-[#16C79A]">
                    Rev: {formatPkr(weeklySeries[hoveredDayIdx].revenue)}
                  </span>
                  <span className="text-sky-400">
                    Profit: {formatPkr(weeklySeries[hoveredDayIdx].profit)}
                  </span>
                  <span className="text-slate-300">
                    Units: {weeklySeries[hoveredDayIdx].breadSold} Bread ·{' '}
                    {weeklySeries[hoveredDayIdx].cakeSold} Cake
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Category Distribution Donut */}
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Category Distribution</h2>
            <p className="text-xs text-slate-400 mt-0.5">{categoryData.modeLabel}</p>
          </div>

          <div className="flex items-center justify-center my-4">
            <div className="relative flex items-center justify-center">
              <svg width="160" height="160" viewBox="0 0 160 160" className="-rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth={hoveredSlice === 'cake' ? 22 : 18}
                  strokeOpacity={hoveredSlice === 'bread' ? 0.45 : 0.9}
                  onMouseEnter={() => setHoveredSlice('cake')}
                  onMouseLeave={() => setHoveredSlice(null)}
                  className="cursor-pointer transition-all"
                />
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#16C79A"
                  strokeWidth={hoveredSlice === 'bread' ? 22 : 18}
                  strokeDasharray={`${breadArc} ${circumference}`}
                  strokeOpacity={hoveredSlice === 'cake' ? 0.45 : 1}
                  onMouseEnter={() => setHoveredSlice('bread')}
                  onMouseLeave={() => setHoveredSlice(null)}
                  className="cursor-pointer transition-all"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-[11px] text-slate-400">Total Mix</span>
                <span className="font-mono text-sm font-bold text-white tabular-nums">
                  {formatPkr(categoryData.total)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div
              onMouseEnter={() => setHoveredSlice('bread')}
              onMouseLeave={() => setHoveredSlice(null)}
              className="flex items-center justify-between rounded-lg bg-[#0E1626] border border-white/[0.06] px-3 py-2 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#16C79A]" />
                <span className="text-slate-200 font-medium">Bakery Staples (Bread)</span>
              </div>
              <span className="font-mono tabular-nums text-white">
                {categoryData.breadPct}% · {categoryData.breadUnits}u
              </span>
            </div>
            <div
              onMouseEnter={() => setHoveredSlice('cake')}
              onMouseLeave={() => setHoveredSlice(null)}
              className="flex items-center justify-between rounded-lg bg-[#0E1626] border border-white/[0.06] px-3 py-2 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                <span className="text-slate-200 font-medium">Confectionery (Cake)</span>
              </div>
              <span className="font-mono tabular-nums text-white">
                {categoryData.cakePct}% · {categoryData.cakeUnits}u
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Distribution Feed */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-white">Live Distribution Feed</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Immutable append-only activity log across van deliveries, payments, and returns
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenVoiceDrawer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              Record Voice Entry
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shops-ledgers')}
              className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              Full Ledger
            </button>
          </div>
        </div>

        {state.transactions.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-300">
              No van transactions committed yet on today&apos;s route.
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Use the Voice Copilot to log a delivery such as &ldquo;Saleem Dukanwala ne 8 bread
              aur 3 cake utarey&rdquo; or collect a payment.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('sales-agent')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#16C79A]/15 hover:bg-[#16C79A]/25 text-[#16C79A] text-xs font-semibold transition-colors"
            >
              <Mic className="h-3.5 w-3.5" />
              Launch Sales Agent
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {state.transactions.slice(0, 8).map((tx) => {
              const Icon =
                tx.type === 'SALE'
                  ? ArrowUpRight
                  : tx.type === 'PAYMENT'
                  ? ArrowDownLeft
                  : RotateCcw;
              const color =
                tx.status === 'REVERSED'
                  ? 'text-slate-400'
                  : tx.type === 'SALE'
                  ? 'text-[#16C79A]'
                  : tx.type === 'PAYMENT'
                  ? 'text-sky-400'
                  : tx.type === 'RETURN'
                  ? 'text-amber-300'
                  : 'text-rose-400';

              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0E1626] border border-white/[0.06] ${color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-white">
                        <span className={tx.status === 'REVERSED' ? 'line-through text-slate-400' : ''}>
                          {tx.shopName}
                        </span>
                        <span className="font-mono text-xs text-slate-400">· {tx.id}</span>
                        {tx.status === 'REVERSED' && (
                          <span className="text-xs text-rose-400 font-medium">Reversed</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate mt-0.5">
                        {tx.type === 'PAYMENT'
                          ? 'Cash recovery towards shop khata'
                          : tx.items.map((i) => `${i.quantity} ${i.productName}`).join(', ') ||
                            tx.notes}
                        {' · '}
                        <span className="font-mono">{formatTime(tx.timestamp)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-sm font-semibold ${
                          tx.status === 'REVERSED' ? 'line-through text-slate-500' : 'text-white'
                        }`}
                      >
                        {formatPkr(tx.totalAmountPkr)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Bal: {formatPkr(tx.creditChange.after)}
                      </div>
                    </div>
                    {tx.invoiceId && (
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(tx.invoiceId!)}
                        className="px-2.5 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
                      >
                        Receipt
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
