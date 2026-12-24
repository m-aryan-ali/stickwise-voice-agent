import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  PackageCheck,
  PackagePlus,
  Search,
} from 'lucide-react';
import { DistributionState, TransactionPreview } from '../types';
import { HISTORICAL_WEEKLY_TREND } from '../engine/seedData';
import { evaluateIntent } from '../engine/transactionEngine';
import { formatPkr } from '../utils/formatters';

interface InventoryCheckPageProps {
  state: DistributionState;
  onDirectCommit: (preview: TransactionPreview) => { confirmationMessage: string };
  onOpenVoiceDrawer: () => void;
}

export const InventoryCheckPage: React.FC<InventoryCheckPageProps> = ({
  state,
  onDirectCommit,
  onOpenVoiceDrawer,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [checkedCounts, setCheckedCounts] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Add New Product Form State
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategory, setProdCategory] = useState('Bakery Staples');
  const [prodRate, setProdRate] = useState('');
  const [prodCost, setProdCost] = useState('');
  const [prodOpeningQty, setProdOpeningQty] = useState('50');
  const [prodLowThreshold, setProdLowThreshold] = useState('10');
  const [prodAliases, setProdAliases] = useState('');

  // Restock Existing Product Form State
  const [restockProductId, setRestockProductId] = useState<string>(state.products[0]?.id ?? '');
  const [restockQty, setRestockQty] = useState('20');
  const [restockNote, setRestockNote] = useState('');

  useEffect(() => {
    if (state.products.length > 0 && !state.products.some((p) => p.id === restockProductId)) {
      setRestockProductId(state.products[0].id);
    }
  }, [state.products, restockProductId]);

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const res = evaluateIntent(
      state,
      {
        intent: 'add_product',
        name: prodName,
        sku: prodSku || undefined,
        category: prodCategory || 'General Inventory',
        ratePkr: Number(prodRate),
        costPkr: prodCost.trim() !== '' ? Number(prodCost) : undefined,
        quantity: Number(prodOpeningQty || 0),
        lowStockThreshold: Number(prodLowThreshold || 10),
        aliases: prodAliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        notes: `Manual add product: ${prodName.trim()}`,
      },
      `Manual Add Product: ${prodName.trim()}`
    );

    if (res.kind === 'preview') {
      try {
        const committed = onDirectCommit(res.preview);
        setNotice({ text: committed.confirmationMessage, tone: 'success' });
        if (res.preview.newProduct) {
          setRestockProductId(res.preview.newProduct.id);
        }
        setProdName('');
        setProdSku('');
        setProdRate('');
        setProdCost('');
        setProdOpeningQty('50');
        setProdLowThreshold('10');
        setProdAliases('');
      } catch (err: unknown) {
        setNotice({
          text: err instanceof Error ? err.message : 'Could not add product.',
          tone: 'error',
        });
      }
    } else if (res.kind === 'error') {
      setNotice({ text: res.assistantMessage, tone: 'error' });
    }
  };

  const handleRestock = (e: React.FormEvent) => {
    e.preventDefault();
    const targetProd = state.products.find((p) => p.id === restockProductId);
    const qty = Math.floor(Number(restockQty));
    if (!targetProd || !Number.isFinite(qty) || qty <= 0) {
      setNotice({ text: 'Please select a product and enter a quantity greater than 0.', tone: 'error' });
      return;
    }

    const res = evaluateIntent(
      state,
      {
        intent: 'restock_inventory',
        items: [{ productQuery: targetProd.name, quantity: qty }],
        notes: restockNote.trim() || `Manual van load: +${qty} ${targetProd.name}`,
      },
      `Manual Restock: +${qty} ${targetProd.name}`
    );

    if (res.kind === 'preview') {
      try {
        const committed = onDirectCommit(res.preview);
        setNotice({ text: committed.confirmationMessage, tone: 'success' });
        setCheckedCounts((prev) => {
          const next = { ...prev };
          delete next[targetProd.id];
          return next;
        });
        setRestockQty('20');
        setRestockNote('');
      } catch (err: unknown) {
        setNotice({
          text: err instanceof Error ? err.message : 'Restock failed.',
          tone: 'error',
        });
      }
    } else if (res.kind === 'error') {
      setNotice({ text: res.assistantMessage, tone: 'error' });
    }
  };

  const rows = useMemo(() => {
    const histBreadAvg = Math.ceil(
      (HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.breadSold, 0) / 6) * 1.2
    );
    const histCakeAvg = Math.ceil(
      (HISTORICAL_WEEKLY_TREND.reduce((s, d) => s + d.cakeSold, 0) / 6) * 1.2
    );

    return state.products.map((prod) => {
      const recommendedDailyLoad =
        prod.id === 'prod_bread'
          ? histBreadAvg
          : prod.id === 'prod_cake'
          ? histCakeAvg
          : Math.max(prod.lowStockThreshold * 2, Math.ceil(prod.startingStock * 0.6));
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

      {/* Live Van Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5">
          <div className="text-xs text-slate-400">Starting Van Load Value</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatPkr(totalStartValue)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {state.products.reduce((s, p) => s + p.startingStock, 0)} starting units · {state.products.length} SKUs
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

      {/* Add New Product + Restock Van Stock Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form
          onSubmit={handleAddProduct}
          className="lg:col-span-2 rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-4 w-4 text-[#16C79A]" />
              <h2 className="text-sm font-semibold text-white">Add New Product to Van Catalog</h2>
            </div>
            <button
              type="button"
              onClick={onOpenVoiceDrawer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16C79A]/15 hover:bg-[#16C79A]/25 text-[#16C79A] text-xs font-semibold transition-colors"
            >
              <Mic className="h-3.5 w-3.5" />
              Add via Voice / Text Agent
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="prod-name" className="block text-xs text-slate-400 mb-1">
                Product Name *
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="e.g. Milk"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-rate" className="block text-xs text-slate-400 mb-1">
                Sale Rate (PKR) *
              </label>
              <input
                id="prod-rate"
                type="number"
                required
                min={1}
                step={1}
                value={prodRate}
                onChange={(e) => setProdRate(e.target.value)}
                placeholder="e.g. 200"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-cost" className="block text-xs text-slate-400 mb-1">
                Cost Price (PKR)
              </label>
              <input
                id="prod-cost"
                type="number"
                min={0}
                step={1}
                value={prodCost}
                onChange={(e) => setProdCost(e.target.value)}
                placeholder="Auto 80%"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-qty" className="block text-xs text-slate-400 mb-1">
                Opening Stock (Units)
              </label>
              <input
                id="prod-qty"
                type="number"
                min={0}
                step={1}
                value={prodOpeningQty}
                onChange={(e) => setProdOpeningQty(e.target.value)}
                placeholder="50"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-category" className="block text-xs text-slate-400 mb-1">
                Category
              </label>
              <input
                id="prod-category"
                type="text"
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value)}
                placeholder="Dairy, Snacks..."
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-sku" className="block text-xs text-slate-400 mb-1">
                SKU (Optional)
              </label>
              <input
                id="prod-sku"
                type="text"
                value={prodSku}
                onChange={(e) => setProdSku(e.target.value)}
                placeholder="Auto (e.g. MLK-003)"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono uppercase focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-low" className="block text-xs text-slate-400 mb-1">
                Low Stock Alert
              </label>
              <input
                id="prod-low"
                type="number"
                min={1}
                step={1}
                value={prodLowThreshold}
                onChange={(e) => setProdLowThreshold(e.target.value)}
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-aliases" className="block text-xs text-slate-400 mb-1">
                Voice Aliases (Optional)
              </label>
              <input
                id="prod-aliases"
                type="text"
                value={prodAliases}
                onChange={(e) => setProdAliases(e.target.value)}
                placeholder="doodh, milk"
                className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              Voice / text example: &ldquo;Add product Milk rate 200 stock 50&rdquo;
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Add Product
            </button>
          </div>
        </form>

        {/* Restock Existing Product */}
        <form
          onSubmit={handleRestock}
          className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">Restock Van Stock</h2>
          </div>

          <div>
            <label htmlFor="restock-product" className="block text-xs text-slate-400 mb-1">
              Product
            </label>
            <select
              id="restock-product"
              value={restockProductId}
              onChange={(e) => setRestockProductId(e.target.value)}
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.vanStock} units on van)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="restock-qty" className="block text-xs text-slate-400 mb-1">
              Quantity to Add
            </label>
            <input
              id="restock-qty"
              type="number"
              min={1}
              step={1}
              value={restockQty}
              onChange={(e) => setRestockQty(e.target.value)}
              placeholder="e.g. 20"
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums focus:border-[#16C79A] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="restock-note" className="block text-xs text-slate-400 mb-1">
              Note (Optional)
            </label>
            <input
              id="restock-note"
              type="text"
              value={restockNote}
              onChange={(e) => setRestockNote(e.target.value)}
              placeholder="Morning warehouse refill"
              className="w-full rounded-lg bg-[#0E1626] border border-white/10 px-3 py-2 text-sm text-white focus:border-[#16C79A] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#0B111E] text-sm font-semibold transition-colors"
          >
            Load Stock into Van
          </button>

          <p className="text-[11px] text-slate-400 text-center">
            Or say &ldquo;Restock 20 bread and 10 cake&rdquo;
          </p>
        </form>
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
