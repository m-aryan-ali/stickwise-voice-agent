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
  Store,
  PackagePlus,
  PackageCheck,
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

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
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
  const [chartMode, setChartMode] = useState<'area' | 'bars'>('area');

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

  const chartPoints = useMemo(() => {
    const startX = 64;
    const endX = 616;
    const step = (endX - startX) / Math.max(1, weeklySeries.length - 1);
    return weeklySeries.map((pt, idx) => {
      const x = startX + idx * step;
      const revY = 190 - Math.max(4, (pt.revenue / maxRevenue) * 155);
      const profY = 190 - Math.max(4, (pt.profit / maxRevenue) * 155);
      return { ...pt, x, revY, profY };
    });
  }, [weeklySeries, maxRevenue]);

  const revLinePath = useMemo(
    () => buildSmoothPath(chartPoints.map((p) => ({ x: p.x, y: p.revY }))),
    [chartPoints]
  );
  const revAreaPath = useMemo(() => {
    if (chartPoints.length === 0) return '';
    return `${revLinePath} L ${chartPoints[chartPoints.length - 1].x} 190 L ${chartPoints[0].x} 190 Z`;
  }, [revLinePath, chartPoints]);

  const profLinePath = useMemo(
    () => buildSmoothPath(chartPoints.map((p) => ({ x: p.x, y: p.profY }))),
    [chartPoints]
  );

  // Category distribution based on dispatched or remaining catalog value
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
  const gap = 8;
  const breadArc = Math.max(0, (categoryData.breadPct / 100) * circumference - gap);
  const cakeArc = Math.max(0, (categoryData.cakePct / 100) * circumference - gap);
  const cakeOffset = -((categoryData.breadPct / 100) * circumference);

  const kpiCards = [
    {
      label: "Today's Revenue",
      value: formatPkr(metrics.todayRevenue),
      sub: `Est. Net Profit ${formatPkr(metrics.todayProfit)}`,
      icon: TrendingUp,
      iconColor: 'text-[#16C79A]',
    },
    {
      label: 'Remaining Van Stock',
      value: `${state.products.reduce((sum, p) => sum + p.vanStock, 0)} units`,
      sub:
        state.products.length <= 3
          ? state.products.map((p) => `${p.name}: ${p.vanStock}`).join(' · ')
          : `${state.products
              .slice(0, 2)
              .map((p) => `${p.name}: ${p.vanStock}`)
              .join(' · ')} · +${state.products.length - 2} SKUs`,
      icon: Package,
      iconColor: 'text-[#16C79A]',
    },
    {
      label: 'Pending Shop Credit',
      value: formatPkr(metrics.pendingCreditPkr),
      sub: `Recovered today: ${formatPkr(metrics.todayPayments)}`,
      icon: Banknote,
      iconColor: 'text-amber-400',
    },
    {
      label: 'Invoices Generated',
      value: String(metrics.activeInvoicesCount),
      sub: 'Auto-synced with ledger commits',
      icon: FileText,
      iconColor: 'text-sky-400',
      onClick: () => onNavigate('invoices'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 4 Live KPI Cards with subtle corner glow */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              onClick={card.onClick}
              style={{
                backgroundImage:
                  'radial-gradient(circle at top right, rgba(22, 199, 154, 0.11), transparent 58%)',
              }}
              className={`rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 ${
                card.onClick ? 'cursor-pointer hover:border-[#16C79A]/40 transition-colors' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">{card.label}</div>
                  <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {card.value}
                  </div>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#16C79A]/15 border border-[#16C79A]/20">
                  <Icon className={`h-4 w-4 ${card.iconColor}`} />
                </div>
              </div>
              <div className="mt-2 text-xs text-slate-400 tabular-nums">{card.sub}</div>
            </div>
          );
        })}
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
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E1626] border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setChartMode('area')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    chartMode === 'area'
                      ? 'bg-[#16C79A] text-[#0B111E] font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Area Trend
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('bars')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    chartMode === 'bars'
                      ? 'bg-[#16C79A] text-[#0B111E] font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Daily Bars
                </button>
              </div>
            </div>
          </div>

          <div className="relative">
            <svg viewBox="0 0 640 230" className="w-full h-56 overflow-visible">
              <defs>
                <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16C79A" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#16C79A" stopOpacity="0.01" />
                </linearGradient>
              </defs>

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

              {chartMode === 'area' ? (
                <>
                  <path d={revAreaPath} fill="url(#revAreaGrad)" />
                  <path
                    d={revLinePath}
                    fill="none"
                    stroke="#16C79A"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d={profLinePath}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  {chartPoints.map((pt, idx) => (
                    <g
                      key={pt.day}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect x={pt.x - 24} y={24} width={48} height={176} fill="transparent" />
                      {hoveredDayIdx === idx && (
                        <line
                          x1={pt.x}
                          y1={30}
                          x2={pt.x}
                          y2={190}
                          stroke="rgba(22,199,154,0.35)"
                          strokeDasharray="3 3"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.revY}
                        r={hoveredDayIdx === idx || pt.day === 'Today' ? 5 : 3.5}
                        fill="#16C79A"
                        stroke="#0B111E"
                        strokeWidth="1.5"
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.profY}
                        r={hoveredDayIdx === idx ? 4.5 : 3}
                        fill="#38BDF8"
                        stroke="#0B111E"
                        strokeWidth="1.5"
                      />
                      <text
                        x={pt.x}
                        y="212"
                        textAnchor="middle"
                        className={`text-[11px] font-medium ${
                          pt.day === 'Today' ? 'fill-[#16C79A]' : 'fill-slate-400'
                        }`}
                      >
                        {pt.day}
                      </text>
                    </g>
                  ))}
                </>
              ) : (
                <>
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
                          fill={isToday ? '#16C79A' : isHovered ? '#14B8A6' : 'rgba(22, 199, 154, 0.4)'}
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
                </>
              )}
            </svg>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4 text-slate-300">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#16C79A]" />
                  Sales (PKR)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                  Profit (PKR)
                </span>
              </div>

              {hoveredDayIdx !== null && (
                <div className="flex items-center gap-4 font-mono tabular-nums rounded-lg bg-[#0E1626] border border-white/10 px-3 py-1.5">
                  <span className="text-white font-semibold">{weeklySeries[hoveredDayIdx].day}</span>
                  <span className="text-[#16C79A]">
                    Rev: {formatPkr(weeklySeries[hoveredDayIdx].revenue)}
                  </span>
                  <span className="text-sky-400">
                    Profit: {formatPkr(weeklySeries[hoveredDayIdx].profit)}
                  </span>
                </div>
              )}
            </div>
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
              <svg width="164" height="164" viewBox="0 0 164 164" className="-rotate-90">
                <circle
                  cx="82"
                  cy="82"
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
                <circle
                  cx="82"
                  cy="82"
                  r={radius}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth={hoveredSlice === 'cake' ? 22 : 18}
                  strokeDasharray={`${cakeArc} ${circumference}`}
                  strokeDashoffset={cakeOffset}
                  strokeOpacity={hoveredSlice === 'bread' ? 0.45 : 0.95}
                  onMouseEnter={() => setHoveredSlice('cake')}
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

          <div className="space-y-2 text-xs">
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
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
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
                  : tx.type === 'ADD_SHOP'
                  ? Store
                  : tx.type === 'ADD_PRODUCT'
                  ? PackagePlus
                  : tx.type === 'RESTOCK'
                  ? PackageCheck
                  : RotateCcw;
              const color =
                tx.status === 'REVERSED'
                  ? 'text-slate-400'
                  : tx.type === 'SALE'
                  ? 'text-[#16C79A]'
                  : tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
                  ? 'text-teal-300'
                  : tx.type === 'PAYMENT' || tx.type === 'RESTOCK'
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
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0E1626] border border-white/[0.06] ${color}`}
                    >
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
                          : tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
                          ? tx.notes || 'Registered in catalog'
                          : tx.type === 'RESTOCK'
                          ? `Loaded ${tx.items.map((i) => `+${i.quantity} ${i.productName}`).join(', ')}`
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
