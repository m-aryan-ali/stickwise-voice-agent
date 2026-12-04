import {
  CreditChangeSnapshot,
  DistributionState,
  Invoice,
  LedgerTransaction,
  LineItem,
  ParsedIntent,
  Product,
  Shop,
  StockChangeSnapshot,
  TransactionPreview,
} from '../types';
import { formatPkr } from '../utils/formatters';

export type EngineResolution =
  | {
      kind: 'preview';
      preview: TransactionPreview;
      assistantMessage: string;
    }
  | {
      kind: 'read_only';
      title: string;
      assistantMessage: string;
      ttsPromptText: string;
      rows: Array<{ label: string; value: string; highlight?: boolean }>;
    }
  | {
      kind: 'error';
      assistantMessage: string;
    };

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function resolveShop(shops: Shop[], query: string): Shop | null {
  const q = normalizeText(query);
  if (!q) return null;

  // 1. Exact name or alias match
  for (const shop of shops) {
    if (normalizeText(shop.name) === q) return shop;
    if (shop.aliases.some((alias) => normalizeText(alias) === q)) return shop;
  }

  // 2. Substring match on name or aliases
  for (const shop of shops) {
    const nName = normalizeText(shop.name);
    if (nName.includes(q) || q.includes(nName)) return shop;
    for (const alias of shop.aliases) {
      const nAlias = normalizeText(alias);
      if (nAlias.includes(q) || q.includes(nAlias)) return shop;
    }
  }

  // 3. Token overlap
  const tokens = q.split(' ').filter((t) => t.length >= 3);
  for (const shop of shops) {
    const haystack = [shop.name, ...shop.aliases].map(normalizeText).join(' ');
    if (tokens.some((tok) => haystack.includes(tok))) return shop;
  }

  return null;
}

export function resolveProduct(products: Product[], query: string): Product | null {
  const q = normalizeText(query);
  if (!q) return null;

  for (const prod of products) {
    if (normalizeText(prod.name) === q || normalizeText(prod.sku) === q) return prod;
    if (prod.aliases.some((alias) => normalizeText(alias) === q)) return prod;
  }

  for (const prod of products) {
    const nName = normalizeText(prod.name);
    if (nName.includes(q) || q.includes(nName)) return prod;
    for (const alias of prod.aliases) {
      const nAlias = normalizeText(alias);
      if (nAlias.includes(q) || q.includes(nAlias)) return prod;
    }
  }

  return null;
}

function makePreviewId(): string {
  return `prev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function evaluateIntent(
  state: DistributionState,
  parsed: ParsedIntent,
  sourceCommand: string
): EngineResolution {
  switch (parsed.intent) {
    case 'record_sale': {
      const shop = resolveShop(state.shops, parsed.shopQuery);
      if (!shop) {
        const knownShops = state.shops.map((s) => s.name).join(', ');
        return {
          kind: 'error',
          assistantMessage: `Dukan "${parsed.shopQuery || 'unknown'}" route list mein nahi mili. Available shops: ${knownShops}.`,
        };
      }

      if (!parsed.items || parsed.items.length === 0) {
        return {
          kind: 'error',
          assistantMessage: `Sale items missing hain. Please specify product and quantity (e.g., "8 bread aur 3 cake").`,
        };
      }

      // Aggregate duplicate SKUs deterministically
      const aggregated = new Map<string, { product: Product; quantity: number }>();
      for (const rawItem of parsed.items) {
        const qty = Math.floor(Number(rawItem.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          return {
            kind: 'error',
            assistantMessage: `Invalid quantity (${rawItem.quantity}) for "${rawItem.productQuery}". Quantity must be at least 1.`,
          };
        }
        const product = resolveProduct(state.products, rawItem.productQuery);
        if (!product) {
          const knownSkus = state.products.map((p) => `${p.name} (${p.sku})`).join(', ');
          return {
            kind: 'error',
            assistantMessage: `Product "${rawItem.productQuery}" van catalog mein nahi mila. Available SKUs: ${knownSkus}.`,
          };
        }
        const existing = aggregated.get(product.id);
        if (existing) {
          existing.quantity += qty;
        } else {
          aggregated.set(product.id, { product, quantity: qty });
        }
      }

      const items: LineItem[] = [];
      const stockChanges: StockChangeSnapshot[] = [];
      let totalAmountPkr = 0;

      for (const { product, quantity } of aggregated.values()) {
        if (product.vanStock < quantity) {
          return {
            kind: 'error',
            assistantMessage: `Van stock kam hai: ${product.name} (${product.sku}) ke sirf ${product.vanStock} units van mein baqi hain, ${quantity} units nahi utar sakte.`,
          };
        }
        const lineTotalPkr = product.ratePkr * quantity;
        totalAmountPkr += lineTotalPkr;
        items.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity,
          ratePkr: product.ratePkr,
          lineTotalPkr,
        });
        stockChanges.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          before: product.vanStock,
          after: product.vanStock - quantity,
        });
      }

      const paidAmountPkr = Math.max(0, Math.min(totalAmountPkr, Math.round(parsed.paymentReceivedPkr ?? 0)));
      const creditDelta = totalAmountPkr - paidAmountPkr;
      const creditChange: CreditChangeSnapshot = {
        shopId: shop.id,
        shopName: shop.name,
        before: shop.creditBalancePkr,
        after: shop.creditBalancePkr + creditDelta,
      };

      const itemSummary = items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'SALE',
          shop,
          items,
          totalAmountPkr,
          paidAmountPkr,
          stockChanges,
          creditChange,
          sourceCommand,
          notes: parsed.notes,
        },
        assistantMessage: `${shop.name} ke liye ${itemSummary} (${formatPkr(totalAmountPkr)}) ka bill tayar hai. Confirm karne par van stock aur khata update ho jayega.`,
      };
    }

    case 'record_payment': {
      const shop = resolveShop(state.shops, parsed.shopQuery);
      if (!shop) {
        const knownShops = state.shops.map((s) => s.name).join(', ');
        return {
          kind: 'error',
          assistantMessage: `Dukan "${parsed.shopQuery || 'unknown'}" route list mein nahi mili. Available shops: ${knownShops}.`,
        };
      }
      const amountPkr = Math.round(Number(parsed.amountPkr));
      if (!Number.isFinite(amountPkr) || amountPkr <= 0) {
        return {
          kind: 'error',
          assistantMessage: `Payment amount valid nahi hai. Please specify an amount greater than Rs. 0.`,
        };
      }

      const creditChange: CreditChangeSnapshot = {
        shopId: shop.id,
        shopName: shop.name,
        before: shop.creditBalancePkr,
        after: shop.creditBalancePkr - amountPkr,
      };

      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'PAYMENT',
          shop,
          items: [],
          totalAmountPkr: amountPkr,
          paidAmountPkr: amountPkr,
          stockChanges: [],
          creditChange,
          sourceCommand,
          notes: parsed.notes,
        },
        assistantMessage: `${shop.name} se ${formatPkr(amountPkr)} ki recovery entry tayar hai. Confirm karne par balance ${formatPkr(creditChange.before)} se ${formatPkr(creditChange.after)} ho jayega.`,
      };
    }

    case 'record_return': {
      const shop = resolveShop(state.shops, parsed.shopQuery);
      if (!shop) {
        const knownShops = state.shops.map((s) => s.name).join(', ');
        return {
          kind: 'error',
          assistantMessage: `Dukan "${parsed.shopQuery || 'unknown'}" route list mein nahi mili. Available shops: ${knownShops}.`,
        };
      }
      if (!parsed.items || parsed.items.length === 0) {
        return {
          kind: 'error',
          assistantMessage: `Return items missing hain. Please specify product and quantity (e.g., "5 cake wapis kiye").`,
        };
      }

      const aggregated = new Map<string, { product: Product; quantity: number }>();
      for (const rawItem of parsed.items) {
        const qty = Math.floor(Number(rawItem.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          return {
            kind: 'error',
            assistantMessage: `Invalid return quantity (${rawItem.quantity}) for "${rawItem.productQuery}".`,
          };
        }
        const product = resolveProduct(state.products, rawItem.productQuery);
        if (!product) {
          return {
            kind: 'error',
            assistantMessage: `Product "${rawItem.productQuery}" catalog mein nahi mila.`,
          };
        }
        const existing = aggregated.get(product.id);
        if (existing) {
          existing.quantity += qty;
        } else {
          aggregated.set(product.id, { product, quantity: qty });
        }
      }

      const items: LineItem[] = [];
      const stockChanges: StockChangeSnapshot[] = [];
      let totalAmountPkr = 0;

      for (const { product, quantity } of aggregated.values()) {
        const lineTotalPkr = product.ratePkr * quantity;
        totalAmountPkr += lineTotalPkr;
        items.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity,
          ratePkr: product.ratePkr,
          lineTotalPkr,
        });
        stockChanges.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          before: product.vanStock,
          after: product.vanStock + quantity,
        });
      }

      const creditChange: CreditChangeSnapshot = {
        shopId: shop.id,
        shopName: shop.name,
        before: shop.creditBalancePkr,
        after: shop.creditBalancePkr - totalAmountPkr,
      };

      const itemSummary = items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'RETURN',
          shop,
          items,
          totalAmountPkr,
          paidAmountPkr: 0,
          stockChanges,
          creditChange,
          sourceCommand,
          notes: parsed.notes,
        },
        assistantMessage: `${shop.name} se ${itemSummary} wapis lene ki entry (${formatPkr(totalAmountPkr)}) tayar hai. Confirm karne par van stock wapis barh jayega aur khata kam hoga.`,
      };
    }

    case 'reverse_transaction': {
      const activeTxList = state.transactions.filter(
        (tx) => tx.status === 'COMMITTED' && tx.type !== 'REVERSAL'
      );
      if (activeTxList.length === 0) {
        return {
          kind: 'error',
          assistantMessage: `Abhi ledger mein koi active transaction nahi hai jisko reverse kiya ja sake.`,
        };
      }

      let targetTx: LedgerTransaction | undefined;
      if (parsed.transactionId) {
        const q = parsed.transactionId.toLowerCase();
        targetTx = activeTxList.find(
          (tx) => tx.id.toLowerCase() === q || tx.invoiceId?.toLowerCase() === q
        );
      } else {
        targetTx = activeTxList[0]; // newest first
      }

      if (!targetTx) {
        return {
          kind: 'error',
          assistantMessage: `Transaction "${parsed.transactionId}" nahi mili ya pehle hi reverse ho chuki hai.`,
        };
      }

      const shop = state.shops.find((s) => s.id === targetTx.shopId) ?? {
        id: targetTx.shopId,
        name: targetTx.shopName,
        area: '',
        phone: '',
        creditBalancePkr: targetTx.creditChange.after,
        aliases: [],
      };

      // Exact delta restoration: delta = before - after
      const stockChanges: StockChangeSnapshot[] = targetTx.stockChanges.map((sc) => {
        const currentProduct = state.products.find((p) => p.id === sc.productId);
        const currentStock = currentProduct ? currentProduct.vanStock : sc.after;
        const delta = sc.before - sc.after;
        return {
          productId: sc.productId,
          productName: sc.productName,
          sku: sc.sku,
          before: currentStock,
          after: currentStock + delta,
        };
      });

      const creditDelta = targetTx.creditChange.before - targetTx.creditChange.after;
      const creditChange: CreditChangeSnapshot = {
        shopId: shop.id,
        shopName: shop.name,
        before: shop.creditBalancePkr,
        after: shop.creditBalancePkr + creditDelta,
      };

      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'REVERSAL',
          shop,
          items: targetTx.items,
          totalAmountPkr: targetTx.totalAmountPkr,
          paidAmountPkr: targetTx.paidAmountPkr,
          stockChanges,
          creditChange,
          reversesTx: targetTx,
          sourceCommand,
          notes: `Reversal of ${targetTx.id}`,
        },
        assistantMessage: `Transaction ${targetTx.id} (${targetTx.shopName}, ${formatPkr(targetTx.totalAmountPkr)}) ko reverse karne ka preview tayar hai. Confirm karne par stock aur khata wapis restore ho jayenge.`,
      };
    }

    case 'check_stock': {
      const targetProducts = parsed.productQuery
        ? state.products.filter((p) => resolveProduct([p], parsed.productQuery!) !== null)
        : state.products;
      const list = targetProducts.length > 0 ? targetProducts : state.products;

      const summaryParts = list.map(
        (p) => `${p.name} ke ${p.vanStock} units (rate ${formatPkr(p.ratePkr)})`
      );
      const totalValue = list.reduce((acc, p) => acc + p.vanStock * p.ratePkr, 0);

      return {
        kind: 'read_only',
        title: 'Live Van Stock Snapshot',
        assistantMessage: `Van mein is waqt ${summaryParts.join(' aur ')} maujood hain. Kul stock value ${formatPkr(totalValue)} hai.`,
        ttsPromptText: `Van mein is waqt ${summaryParts.join(' aur ')} baqi hain.`,
        rows: [
          ...list.map((p) => ({
            label: `${p.name} (${p.sku})`,
            value: `${p.vanStock} / ${p.startingStock} units · ${formatPkr(p.vanStock * p.ratePkr)}`,
            highlight: p.vanStock <= p.lowStockThreshold,
          })),
          {
            label: 'Total Van Stock Value',
            value: formatPkr(totalValue),
            highlight: true,
          },
        ],
      };
    }

    case 'check_shop_balance': {
      const targetShop = parsed.shopQuery ? resolveShop(state.shops, parsed.shopQuery) : null;
      const list = targetShop ? [targetShop] : state.shops;

      const summaryParts = list.map((s) => `${s.name} ka balance ${formatPkr(s.creditBalancePkr)}`);
      const totalPending = state.shops.reduce((acc, s) => acc + Math.max(0, s.creditBalancePkr), 0);

      return {
        kind: 'read_only',
        title: targetShop ? `${targetShop.name} Khata Balance` : 'All Route Shop Balances',
        assistantMessage: `${summaryParts.join(', ')}. Kul market udhar ${formatPkr(totalPending)} hai.`,
        ttsPromptText: `${summaryParts.join(' aur ')} hai.`,
        rows: [
          ...list.map((s) => ({
            label: `${s.name} (${s.area})`,
            value: formatPkr(s.creditBalancePkr),
            highlight: s.creditBalancePkr > 0,
          })),
          {
            label: 'Total Pending Khata',
            value: formatPkr(totalPending),
          },
        ],
      };
    }

    case 'daily_summary': {
      const metrics = computeMetrics(state);
      return {
        kind: 'read_only',
        title: 'Today Distribution Hisab',
        assistantMessage: `Aaj ki kul sales ${formatPkr(metrics.todayRevenue)} hain (${metrics.activeInvoicesCount} invoices). Cash recovery ${formatPkr(metrics.todayPayments)} hui aur market mein kul udhar ${formatPkr(metrics.pendingCreditPkr)} baqi hai. Van mein ${state.products.map((p) => `${p.vanStock} ${p.name}`).join(' aur ')} baqi hain.`,
        ttsPromptText: `Aaj ki total sales ${metrics.todayRevenue} rupay hain, recovery ${metrics.todayPayments} rupay hui aur kul pending udhar ${metrics.pendingCreditPkr} rupay hai.`,
        rows: [
          { label: "Today's Gross Sales", value: formatPkr(metrics.todayRevenue), highlight: true },
          { label: 'Returns Deducted', value: formatPkr(metrics.todayReturns) },
          { label: 'Cash Payments Collected', value: formatPkr(metrics.todayPayments) },
          { label: 'Pending Shop Credit (Khata)', value: formatPkr(metrics.pendingCreditPkr), highlight: true },
          { label: 'Active Invoices Issued', value: String(metrics.activeInvoicesCount) },
          ...state.products.map((p) => ({
            label: `Remaining ${p.name}`,
            value: `${p.vanStock} units`,
          })),
        ],
      };
    }

    default:
      return {
        kind: 'error',
        assistantMessage:
          parsed.reason ||
          'Command samajh nahi aayi. Misal ke tor par bolein: "Saleem Dukanwala ne 8 bread aur 3 cake utarey" ya "Van mein kitna stock baqi hai?"',
      };
  }
}

export function commitTransactionPreview(
  state: DistributionState,
  preview: TransactionPreview
): {
  nextState: DistributionState;
  transaction: LedgerTransaction;
  invoice?: Invoice;
  confirmationMessage: string;
  ttsText: string;
} {
  // Re-verify stock safety deterministically at commit time
  if (preview.actionType === 'SALE') {
    for (const item of preview.items) {
      const prod = state.products.find((p) => p.id === item.productId);
      if (!prod || prod.vanStock < item.quantity) {
        throw new Error(
          `Stock check failed at commit: ${item.productName} only has ${prod?.vanStock ?? 0} units.`
        );
      }
    }
  }

  const now = new Date().toISOString();
  const txId = `TX-${String(state.nextTxNum).padStart(4, '0')}`;
  let invoice: Invoice | undefined;
  let nextInvoiceNum = state.nextInvoiceNum;

  if (preview.actionType === 'SALE') {
    const invoiceNumber = `INV-${nextInvoiceNum}`;
    const balanceDue = preview.totalAmountPkr - preview.paidAmountPkr;
    invoice = {
      id: `inv_${nextInvoiceNum}`,
      invoiceNumber,
      transactionId: txId,
      timestamp: now,
      shopId: preview.shop.id,
      shopName: preview.shop.name,
      shopArea: preview.shop.area,
      items: preview.items,
      subtotalPkr: preview.totalAmountPkr,
      paidPkr: preview.paidAmountPkr,
      balanceDuePkr: balanceDue,
      previousShopBalancePkr: preview.creditChange.before,
      newShopBalancePkr: preview.creditChange.after,
      status:
        preview.paidAmountPkr >= preview.totalAmountPkr
          ? 'PAID'
          : preview.paidAmountPkr > 0
          ? 'PARTIAL'
          : 'UNPAID',
    };
    nextInvoiceNum += 1;
  }

  // Apply stock deltas deterministically
  const nextProducts = state.products.map((prod) => {
    const sc = preview.stockChanges.find((c) => c.productId === prod.id);
    if (!sc) return prod;
    const delta = sc.after - sc.before;
    return {
      ...prod,
      vanStock: Math.max(0, prod.vanStock + delta),
    };
  });

  // Apply shop credit delta deterministically
  const creditDelta = preview.creditChange.after - preview.creditChange.before;
  const nextShops = state.shops.map((shop) => {
    if (shop.id !== preview.shop.id) return shop;
    return {
      ...shop,
      creditBalancePkr: shop.creditBalancePkr + creditDelta,
    };
  });

  // Mark reversed transaction & void linked invoice if this is a REVERSAL
  let nextTransactions = state.transactions;
  let nextInvoices = state.invoices;

  if (preview.actionType === 'REVERSAL' && preview.reversesTx) {
    const targetId = preview.reversesTx.id;
    nextTransactions = nextTransactions.map((t) =>
      t.id === targetId
        ? { ...t, status: 'REVERSED', reversedByTxId: txId }
        : t
    );
    if (preview.reversesTx.invoiceId) {
      nextInvoices = nextInvoices.map((inv) =>
        inv.id === preview.reversesTx!.invoiceId
          ? { ...inv, status: 'VOID' }
          : inv
      );
    }
  }

  const transaction: LedgerTransaction = {
    id: txId,
    type: preview.actionType,
    status: 'COMMITTED',
    timestamp: now,
    shopId: preview.shop.id,
    shopName: preview.shop.name,
    items: preview.items,
    totalAmountPkr: preview.totalAmountPkr,
    paidAmountPkr: preview.paidAmountPkr,
    stockChanges: preview.stockChanges,
    creditChange: preview.creditChange,
    invoiceId: invoice?.id,
    reversesTxId: preview.reversesTx?.id,
    sourceCommand: preview.sourceCommand,
    notes: preview.notes,
  };

  if (invoice) {
    nextInvoices = [invoice, ...nextInvoices];
  }

  const nextState: DistributionState = {
    ...state,
    products: nextProducts,
    shops: nextShops,
    transactions: [transaction, ...nextTransactions],
    invoices: nextInvoices,
    nextInvoiceNum,
    nextTxNum: state.nextTxNum + 1,
    lastUpdated: now,
  };

  let confirmationMessage = '';
  let ttsText = '';

  if (preview.actionType === 'SALE' && invoice) {
    const itemDesc = preview.items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
    confirmationMessage = `Confirm ho gaya! ${preview.shop.name} ke liye ${invoice.invoiceNumber} (${formatPkr(preview.totalAmountPkr)}) generate ho gaya. Naya khata balance: ${formatPkr(preview.creditChange.after)}.`;
    ttsText = `${preview.shop.name} ke liye ${itemDesc} ka bill ${preview.totalAmountPkr} rupay confirm ho gaya. Invoice number ${invoice.invoiceNumber} tayar hai.`;
  } else if (preview.actionType === 'PAYMENT') {
    confirmationMessage = `Payment record ho gayi! ${preview.shop.name} se ${formatPkr(preview.totalAmountPkr)} wasool. Naya balance: ${formatPkr(preview.creditChange.after)}.`;
    ttsText = `${preview.shop.name} se ${preview.totalAmountPkr} rupay payment receive ho gayi. Naya balance ${preview.creditChange.after} rupay hai.`;
  } else if (preview.actionType === 'RETURN') {
    const itemDesc = preview.items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
    confirmationMessage = `Return record ho gaya! ${preview.shop.name} se ${itemDesc} (${formatPkr(preview.totalAmountPkr)}) van stock mein wapis aa gaye. Naya balance: ${formatPkr(preview.creditChange.after)}.`;
    ttsText = `${preview.shop.name} se ${itemDesc} wapis van stock mein shamil ho gaye aur ${preview.totalAmountPkr} rupay khata kam ho gaya.`;
  } else {
    confirmationMessage = `Reversal ${txId} commit ho gaya! ${preview.reversesTx?.id} reverse kar diya gaya aur stock/khata restore ho gaye.`;
    ttsText = `Transaction ${preview.reversesTx?.id} reverse kar diya gaya hai aur hisab restore ho gaya hai.`;
  }

  return {
    nextState,
    transaction,
    invoice,
    confirmationMessage,
    ttsText,
  };
}

export function computeMetrics(state: DistributionState) {
  const activeTxs = state.transactions.filter(
    (t) => t.status === 'COMMITTED' && t.type !== 'REVERSAL'
  );
  const grossSales = activeTxs
    .filter((t) => t.type === 'SALE')
    .reduce((sum, t) => sum + t.totalAmountPkr, 0);
  const returnsPkr = activeTxs
    .filter((t) => t.type === 'RETURN')
    .reduce((sum, t) => sum + t.totalAmountPkr, 0);
  const paymentsPkr = activeTxs
    .filter((t) => t.type === 'PAYMENT')
    .reduce((sum, t) => sum + t.totalAmountPkr, 0);
  const upfrontPaidSales = activeTxs
    .filter((t) => t.type === 'SALE')
    .reduce((sum, t) => sum + t.paidAmountPkr, 0);

  // Net Revenue = Gross Sales - Returns
  const todayRevenue = Math.max(0, grossSales - returnsPkr);
  const todayProfit = activeTxs.reduce((profit, tx) => {
    if (tx.type === 'SALE') {
      const txProfit = tx.items.reduce((pSum, item) => {
        const prod = state.products.find((p) => p.id === item.productId);
        const margin = prod ? prod.ratePkr - prod.costPkr : item.ratePkr * 0.18;
        return pSum + margin * item.quantity;
      }, 0);
      return profit + txProfit;
    }
    if (tx.type === 'RETURN') {
      const txLoss = tx.items.reduce((pSum, item) => {
        const prod = state.products.find((p) => p.id === item.productId);
        const margin = prod ? prod.ratePkr - prod.costPkr : item.ratePkr * 0.18;
        return pSum + margin * item.quantity;
      }, 0);
      return profit - txLoss;
    }
    return profit;
  }, 0);

  const pendingCreditPkr = state.shops.reduce(
    (sum, s) => sum + Math.max(0, s.creditBalancePkr),
    0
  );
  const activeInvoicesCount = state.invoices.filter((i) => i.status !== 'VOID').length;

  const breadSoldUnits = activeTxs.reduce((sum, tx) => {
    const qty = tx.items
      .filter((i) => i.productId === 'prod_bread')
      .reduce((q, i) => q + i.quantity, 0);
    return tx.type === 'SALE' ? sum + qty : tx.type === 'RETURN' ? sum - qty : sum;
  }, 0);

  const cakeSoldUnits = activeTxs.reduce((sum, tx) => {
    const qty = tx.items
      .filter((i) => i.productId === 'prod_cake')
      .reduce((q, i) => q + i.quantity, 0);
    return tx.type === 'SALE' ? sum + qty : tx.type === 'RETURN' ? sum - qty : sum;
  }, 0);

  return {
    grossSales,
    todayReturns: returnsPkr,
    todayRevenue,
    todayProfit: Math.max(0, Math.round(todayProfit)),
    todayPayments: paymentsPkr + upfrontPaidSales,
    pendingCreditPkr,
    activeInvoicesCount,
    breadSoldUnits: Math.max(0, breadSoldUnits),
    cakeSoldUnits: Math.max(0, cakeSoldUnits),
  };
}
