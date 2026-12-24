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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const re = new RegExp(`(^|[^a-z0-9\\u0600-\\u06FF])${escapeRegex(needle)}(?=$|[^a-z0-9\\u0600-\\u06FF])`, 'i');
  return re.test(haystack);
}

export function buildShopAliases(name: string, extraAliases?: string[]): string[] {
  const cleaned = name.trim();
  const base = cleaned.toLowerCase();
  const set = new Set<string>();
  if (base) set.add(base);

  const words = base.split(/\s+/).filter(Boolean);
  const genericWords = new Set(['store', 'dukan', 'dukanwala', 'shop', 'mart', 'general', 'super', 'bakery', 'traders', 'bazaar', 'bhai', 'and', 'the']);
  const firstWord = words[0];
  if (firstWord && firstWord.length >= 3 && !genericWords.has(firstWord)) {
    set.add(firstWord);
  }
  const meaningfulWords = words.filter((w) => !genericWords.has(w));
  if (meaningfulWords.length > 0) {
    set.add(meaningfulWords.join(' '));
  }

  for (const alias of extraAliases ?? []) {
    const a = alias.trim().toLowerCase();
    if (a) set.add(a);
  }

  return Array.from(set);
}

export function buildProductAliases(name: string, extraAliases?: string[]): string[] {
  const cleaned = name.trim();
  const base = cleaned.toLowerCase();
  const set = new Set<string>();
  if (base) {
    set.add(base);
    if (!base.endsWith('s') && base.length >= 3) {
      set.add(`${base}s`);
    }
  }
  for (const word of base.split(/\s+/)) {
    if (word.length >= 3 && !set.has(word)) {
      set.add(word);
    }
  }
  for (const alias of extraAliases ?? []) {
    const a = alias.trim().toLowerCase();
    if (a) set.add(a);
  }
  return Array.from(set);
}

function generateProductSku(name: string, products: Product[]): string {
  const letters = name.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 3) || 'PRD';
  const nextNum = products.length + 1;
  let candidate = `${letters}-${String(nextNum).padStart(3, '0')}`;
  let bump = nextNum;
  while (products.some((p) => p.sku.toLowerCase() === candidate.toLowerCase())) {
    bump += 1;
    candidate = `${letters}-${String(bump).padStart(3, '0')}`;
  }
  return candidate;
}

const VAN_SYSTEM_SHOP: Shop = {
  id: 'van_inventory',
  name: 'Van Inventory',
  area: 'Stock Load',
  phone: '',
  creditBalancePkr: 0,
  aliases: [],
};

export function resolveShop(shops: Shop[], query: string): Shop | null {
  const q = normalizeText(query);
  if (!q) return null;

  // 1. Exact name or alias match
  for (const shop of shops) {
    if (normalizeText(shop.name) === q) return shop;
    if (shop.aliases.some((alias) => normalizeText(alias) === q)) return shop;
  }

  // 2. Whole-phrase match (longest first to prevent "ali" matching inside "malik")
  const candidates: Array<{ shop: Shop; term: string }> = [];
  for (const shop of shops) {
    candidates.push({ shop, term: normalizeText(shop.name) });
    for (const alias of shop.aliases) {
      candidates.push({ shop, term: normalizeText(alias) });
    }
  }
  candidates.sort((a, b) => b.term.length - a.term.length);

  for (const { shop, term } of candidates) {
    if (term.length >= 2 && (hasWholePhrase(q, term) || hasWholePhrase(term, q))) {
      return shop;
    }
  }

  // 3. Exact token overlap (skip generic shop words)
  const generic = new Set(['store', 'dukan', 'dukanwala', 'shop', 'mart', 'general', 'super', 'bakery']);
  const tokens = q.split(' ').filter((t) => t.length >= 3 && !generic.has(t));
  for (const shop of shops) {
    const shopTokens = new Set(
      [shop.name, ...shop.aliases]
        .map(normalizeText)
        .join(' ')
        .split(' ')
        .filter((t) => t.length >= 3 && !generic.has(t))
    );
    if (tokens.some((tok) => shopTokens.has(tok))) return shop;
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
    if (hasWholePhrase(q, nName) || hasWholePhrase(nName, q)) return prod;
    for (const alias of prod.aliases) {
      const nAlias = normalizeText(alias);
      if (hasWholePhrase(q, nAlias) || hasWholePhrase(nAlias, q)) return prod;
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
    case 'add_shop': {
      const rawName = (parsed.name ?? '').trim().replace(/\s+/g, ' ');
      if (!rawName || rawName.length < 2) {
        return {
          kind: 'error',
          assistantMessage:
            'Shop ka naam missing hai. Misal ke tor par likhein: "Add shop Malik Store area Gulberg balance 0" ya "Nayi dukan add karo Imran Bakery Station Road".',
        };
      }

      const normName = normalizeText(rawName);
      const duplicate = state.shops.find(
        (s) => normalizeText(s.name) === normName
      );
      if (duplicate) {
        return {
          kind: 'error',
          assistantMessage: `Shop "${duplicate.name}" (${duplicate.area || 'Route'}) pehle se register hai. Current khata balance: ${formatPkr(duplicate.creditBalancePkr)}.`,
        };
      }

      const openingBalancePkr = Math.round(Number(parsed.openingBalancePkr ?? 0));
      if (!Number.isFinite(openingBalancePkr) || openingBalancePkr < 0) {
        return {
          kind: 'error',
          assistantMessage: 'Opening balance invalid hai. Please enter Rs. 0 or a positive amount.',
        };
      }

      const area = (parsed.area ?? '').trim() || 'Main Route';
      const phone = (parsed.phone ?? '').trim() || 'Not provided';
      const slug = normName.replace(/\s+/g, '_').slice(0, 24) || 'shop';
      const shopId = `shop_${slug}_${Date.now().toString(36).slice(-4)}`;

      const newShop: Shop = {
        id: shopId,
        name: rawName,
        area,
        phone,
        creditBalancePkr: openingBalancePkr,
        aliases: buildShopAliases(rawName, parsed.aliases),
      };

      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'ADD_SHOP',
          shop: newShop,
          items: [],
          totalAmountPkr: openingBalancePkr,
          paidAmountPkr: 0,
          stockChanges: [],
          creditChange: {
            shopId: newShop.id,
            shopName: newShop.name,
            before: 0,
            after: openingBalancePkr,
          },
          sourceCommand,
          notes: parsed.notes || `New shop registered (${area})`,
        },
        assistantMessage: `Nayi dukan "${newShop.name}" (${area}) add karne ka preview tayar hai${
          openingBalancePkr > 0 ? ` — opening khata balance ${formatPkr(openingBalancePkr)}` : ''
        }. Confirm karne par shop route list mein save ho jayegi.`,
      };
    }

    case 'add_product': {
      const rawName = (parsed.name ?? '').trim().replace(/\s+/g, ' ');
      if (!rawName || rawName.length < 2) {
        return {
          kind: 'error',
          assistantMessage:
            'Product ka naam missing hai. Misal ke tor par likhein: "Add product Milk rate 200 stock 50" ya Inventory Check page par form use karein.',
        };
      }

      const normName = normalizeText(rawName);
      const duplicateByName = state.products.find((p) => normalizeText(p.name) === normName);
      if (duplicateByName) {
        return {
          kind: 'error',
          assistantMessage: `Product "${duplicateByName.name}" (${duplicateByName.sku}) catalog mein pehle se mojood hai (${duplicateByName.vanStock} units on van). Stock barhane ke liye bolein: "Add 20 ${duplicateByName.name} to van".`,
        };
      }

      const ratePkr = Math.round(Number(parsed.ratePkr ?? 0));
      if (!Number.isFinite(ratePkr) || ratePkr <= 0) {
        return {
          kind: 'error',
          assistantMessage: `Product "${rawName}" ka valid sale rate (PKR) batayein — misal: "Add product ${rawName} rate 150 stock 40".`,
        };
      }

      const rawCost = parsed.costPkr !== undefined ? Number(parsed.costPkr) : NaN;
      const costPkr =
        Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost) : Math.round(ratePkr * 0.8);

      const openingQty = Math.floor(Number(parsed.quantity ?? 0));
      if (!Number.isFinite(openingQty) || openingQty < 0) {
        return {
          kind: 'error',
          assistantMessage: 'Opening stock quantity 0 ya positive integer honi chahiye.',
        };
      }

      const lowStockThreshold = Math.max(
        1,
        Math.floor(Number(parsed.lowStockThreshold ?? 10)) || 10
      );

      const requestedSku = (parsed.sku ?? '').trim().toUpperCase();
      if (
        requestedSku &&
        state.products.some((p) => p.sku.toLowerCase() === requestedSku.toLowerCase())
      ) {
        return {
          kind: 'error',
          assistantMessage: `SKU "${requestedSku}" pehle se kisi product ke paas hai. Koi aur SKU likhein ya khaali chhor dein.`,
        };
      }

      const sku = requestedSku || generateProductSku(rawName, state.products);
      const slug = normName.replace(/\s+/g, '_').slice(0, 20) || 'item';
      const productId = `prod_${slug}_${Date.now().toString(36).slice(-4)}`;
      const category = (parsed.category ?? '').trim() || 'General Inventory';

      const newProduct: Product = {
        id: productId,
        name: rawName,
        sku,
        category,
        ratePkr,
        costPkr,
        startingStock: openingQty,
        vanStock: openingQty,
        lowStockThreshold,
        aliases: buildProductAliases(rawName, parsed.aliases),
      };

      const totalValuePkr = openingQty * ratePkr;

      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'ADD_PRODUCT',
          shop: VAN_SYSTEM_SHOP,
          items: openingQty > 0
            ? [
                {
                  productId: newProduct.id,
                  productName: newProduct.name,
                  sku: newProduct.sku,
                  quantity: openingQty,
                  ratePkr,
                  lineTotalPkr: totalValuePkr,
                },
              ]
            : [],
          totalAmountPkr: totalValuePkr,
          paidAmountPkr: 0,
          stockChanges: [
            {
              productId: newProduct.id,
              productName: newProduct.name,
              sku: newProduct.sku,
              before: 0,
              after: openingQty,
            },
          ],
          creditChange: {
            shopId: VAN_SYSTEM_SHOP.id,
            shopName: VAN_SYSTEM_SHOP.name,
            before: 0,
            after: 0,
          },
          newProduct,
          sourceCommand,
          notes:
            parsed.notes ||
            `New SKU ${sku} (${category}) · Rate ${formatPkr(ratePkr)}, Opening ${openingQty}u`,
        },
        assistantMessage: `Naya product "${newProduct.name}" (${sku}, ${formatPkr(ratePkr)}/unit) add karne ka preview tayar hai — opening stock ${openingQty} units.`,
      };
    }

    case 'restock_inventory': {
      if (!parsed.items || parsed.items.length === 0) {
        const knownSkus = state.products.map((p) => p.name).join(', ');
        return {
          kind: 'error',
          assistantMessage: `Restock product aur quantity missing hain. Available products: ${knownSkus}. Misal: "Add 20 bread to van".`,
        };
      }

      const aggregated = new Map<string, { product: Product; quantity: number }>();
      for (const rawItem of parsed.items) {
        const qty = Math.floor(Number(rawItem.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          return {
            kind: 'error',
            assistantMessage: `Invalid restock quantity (${rawItem.quantity}) for "${rawItem.productQuery}".`,
          };
        }
        const product = resolveProduct(state.products, rawItem.productQuery);
        if (!product) {
          const knownSkus = state.products.map((p) => `${p.name} (${p.sku})`).join(', ');
          return {
            kind: 'error',
            assistantMessage: `Product "${rawItem.productQuery}" catalog mein nahi mila. Available: ${knownSkus}. Naya product add karne ke liye bolein: "Add product ${rawItem.productQuery} rate 100 stock ${qty}".`,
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
      let totalValuePkr = 0;

      for (const { product, quantity } of aggregated.values()) {
        const lineTotalPkr = product.ratePkr * quantity;
        totalValuePkr += lineTotalPkr;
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

      const summary = items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
      return {
        kind: 'preview',
        preview: {
          previewId: makePreviewId(),
          actionType: 'RESTOCK',
          shop: VAN_SYSTEM_SHOP,
          items,
          totalAmountPkr: totalValuePkr,
          paidAmountPkr: 0,
          stockChanges,
          creditChange: {
            shopId: VAN_SYSTEM_SHOP.id,
            shopName: VAN_SYSTEM_SHOP.name,
            before: 0,
            after: 0,
          },
          sourceCommand,
          notes: parsed.notes || `Van restock: ${summary}`,
        },
        assistantMessage: `Van mein ${summary} load karne ka preview tayar hai (stock value ${formatPkr(totalValuePkr)}). Confirm karne par van stock update ho jayega.`,
      };
    }

    case 'record_sale': {
      const shop = resolveShop(state.shops, parsed.shopQuery);
      if (!shop) {
        const knownShops = state.shops.map((s) => s.name).join(', ');
        return {
          kind: 'error',
          assistantMessage: `Dukan "${parsed.shopQuery || 'unknown'}" route list mein nahi mili. Available shops: ${knownShops}. Nayi dukan add karne ke liye bolein: "Add shop ${parsed.shopQuery || 'Shop Name'}".`,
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
      const allActiveTxs = state.transactions.filter(
        (tx) => tx.status === 'COMMITTED' && tx.type !== 'REVERSAL'
      );
      const reversibleTxList = allActiveTxs.filter(
        (tx) => tx.type !== 'ADD_SHOP' && tx.type !== 'ADD_PRODUCT'
      );
      if (allActiveTxs.length === 0) {
        return {
          kind: 'error',
          assistantMessage: `Abhi ledger mein koi active transaction nahi hai jisko reverse kiya ja sake.`,
        };
      }

      let targetTx: LedgerTransaction | undefined;
      if (parsed.transactionId) {
        const q = parsed.transactionId.trim().toLowerCase();
        const linkedInvoiceTxId = state.invoices.find(
          (inv) => inv.invoiceNumber.toLowerCase() === q || inv.id.toLowerCase() === q
        )?.transactionId;
        targetTx = allActiveTxs.find(
          (tx) =>
            tx.id.toLowerCase() === q ||
            tx.invoiceId?.toLowerCase() === q ||
            (linkedInvoiceTxId ? tx.id === linkedInvoiceTxId : false)
        );
      } else {
        targetTx = reversibleTxList[0]; // newest reversible first
      }

      if (!targetTx) {
        return {
          kind: 'error',
          assistantMessage: parsed.transactionId
            ? `Transaction "${parsed.transactionId}" nahi mili ya pehle hi reverse ho chuki hai.`
            : `Abhi ledger mein koi reversible transaction (Sale / Payment / Return / Restock) nahi hai.`,
        };
      }

      if (targetTx.type === 'ADD_SHOP' || targetTx.type === 'ADD_PRODUCT') {
        const label = targetTx.type === 'ADD_SHOP' ? 'Shop registration' : 'Product registration';
        return {
          kind: 'error',
          assistantMessage: `${label} entry (${targetTx.id} · ${targetTx.shopName}) ko ledger se void/reverse nahi kiya ja sakta.`,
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
      const stockChanges: StockChangeSnapshot[] = [];
      for (const sc of targetTx.stockChanges) {
        const currentProduct = state.products.find((p) => p.id === sc.productId);
        const currentStock = currentProduct ? currentProduct.vanStock : sc.after;
        const delta = sc.before - sc.after;
        const nextStock = currentStock + delta;
        if (nextStock < 0) {
          return {
            kind: 'error',
            assistantMessage: `${targetTx.id} reverse nahi ho sakti kyunki van mein ${sc.productName} sirf ${currentStock} units baqi hain (reversal ke liye ${Math.abs(delta)} units darkar hain).`,
          };
        }
        stockChanges.push({
          productId: sc.productId,
          productName: sc.productName,
          sku: sc.sku,
          before: currentStock,
          after: nextStock,
        });
      }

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
          'Command samajh nahi aayi. Misal ke tor par bolein: "Add shop Malik Store area Gulberg", "Saleem Dukanwala ne 8 bread aur 3 cake utarey", ya "Van mein kitna stock baqi hai?"',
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
  const now = new Date().toISOString();
  const txId = `TX-${String(state.nextTxNum).padStart(4, '0')}`;

  // Handle adding a new shop deterministically
  if (preview.actionType === 'ADD_SHOP') {
    const cleanName = preview.shop.name.trim().replace(/\s+/g, ' ');
    const normName = normalizeText(cleanName);
    if (!normName) {
      throw new Error('Shop name is required.');
    }
    const existing = state.shops.find((s) => normalizeText(s.name) === normName);
    if (existing) {
      throw new Error(`Shop "${existing.name}" already exists in the route list.`);
    }

    const openingBalancePkr = Math.round(Number(preview.shop.creditBalancePkr ?? 0));
    if (!Number.isFinite(openingBalancePkr) || openingBalancePkr < 0) {
      throw new Error('Opening balance must be Rs. 0 or a positive amount.');
    }

    const newShop: Shop = {
      ...preview.shop,
      name: cleanName,
      area: preview.shop.area.trim() || 'Main Route',
      phone: preview.shop.phone.trim() || 'Not provided',
      creditBalancePkr: openingBalancePkr,
      aliases: buildShopAliases(cleanName, preview.shop.aliases),
    };

    const creditChange: CreditChangeSnapshot = {
      shopId: newShop.id,
      shopName: newShop.name,
      before: 0,
      after: openingBalancePkr,
    };

    const transaction: LedgerTransaction = {
      id: txId,
      type: 'ADD_SHOP',
      status: 'COMMITTED',
      timestamp: now,
      shopId: newShop.id,
      shopName: newShop.name,
      items: [],
      totalAmountPkr: openingBalancePkr,
      paidAmountPkr: 0,
      stockChanges: [],
      creditChange,
      sourceCommand: preview.sourceCommand,
      notes: preview.notes || `New shop registered (${newShop.area})`,
    };

    const nextState: DistributionState = {
      ...state,
      shops: [...state.shops, newShop],
      transactions: [transaction, ...state.transactions],
      nextTxNum: state.nextTxNum + 1,
      lastUpdated: now,
    };

    const balNote = openingBalancePkr > 0 ? ` Opening khata: ${formatPkr(openingBalancePkr)}.` : '';
    const confirmationMessage = `Nayi dukan "${newShop.name}" (${newShop.area}) add ho gayi!${balNote} Ab aap is dukan par sales aur payments record kar sakte hain.`;
    const ttsText = `Nayi dukan ${newShop.name} route list mein shamil ho gayi hai.`;

    return {
      nextState,
      transaction,
      confirmationMessage,
      ttsText,
    };
  }

  // Handle adding a new product deterministically
  if (preview.actionType === 'ADD_PRODUCT' && preview.newProduct) {
    const cleanName = preview.newProduct.name.trim().replace(/\s+/g, ' ');
    const normName = normalizeText(cleanName);
    if (!normName) {
      throw new Error('Product name is required.');
    }
    const existingByName = state.products.find((p) => normalizeText(p.name) === normName);
    if (existingByName) {
      throw new Error(`Product "${existingByName.name}" already exists in the catalog.`);
    }
    const existingBySku = state.products.find(
      (p) => p.sku.toLowerCase() === preview.newProduct!.sku.toLowerCase()
    );
    if (existingBySku) {
      throw new Error(`SKU "${existingBySku.sku}" is already assigned to ${existingBySku.name}.`);
    }

    const openingQty = Math.max(0, Math.floor(Number(preview.newProduct.vanStock ?? 0)));
    const newProduct: Product = {
      ...preview.newProduct,
      name: cleanName,
      startingStock: openingQty,
      vanStock: openingQty,
      aliases: buildProductAliases(cleanName, preview.newProduct.aliases),
    };

    const stockChanges: StockChangeSnapshot[] = [
      {
        productId: newProduct.id,
        productName: newProduct.name,
        sku: newProduct.sku,
        before: 0,
        after: openingQty,
      },
    ];

    const totalValuePkr = openingQty * newProduct.ratePkr;
    const transaction: LedgerTransaction = {
      id: txId,
      type: 'ADD_PRODUCT',
      status: 'COMMITTED',
      timestamp: now,
      shopId: VAN_SYSTEM_SHOP.id,
      shopName: `${newProduct.name} (${newProduct.sku})`,
      items:
        openingQty > 0
          ? [
              {
                productId: newProduct.id,
                productName: newProduct.name,
                sku: newProduct.sku,
                quantity: openingQty,
                ratePkr: newProduct.ratePkr,
                lineTotalPkr: totalValuePkr,
              },
            ]
          : [],
      totalAmountPkr: totalValuePkr,
      paidAmountPkr: 0,
      stockChanges,
      creditChange: {
        shopId: VAN_SYSTEM_SHOP.id,
        shopName: VAN_SYSTEM_SHOP.name,
        before: 0,
        after: 0,
      },
      sourceCommand: preview.sourceCommand,
      notes:
        preview.notes ||
        `New product ${newProduct.name} (${newProduct.sku}) @ ${formatPkr(newProduct.ratePkr)}`,
    };

    const nextState: DistributionState = {
      ...state,
      products: [...state.products, newProduct],
      transactions: [transaction, ...state.transactions],
      nextTxNum: state.nextTxNum + 1,
      lastUpdated: now,
    };

    const confirmationMessage = `Naya product "${newProduct.name}" (${newProduct.sku}) catalog mein add ho gaya! Rate: ${formatPkr(newProduct.ratePkr)} · Van stock: ${openingQty} units.`;
    const ttsText = `Naya product ${newProduct.name} ${openingQty} units ke sath van inventory mein add ho gaya hai.`;

    return {
      nextState,
      transaction,
      confirmationMessage,
      ttsText,
    };
  }

  // Ensure target reversal has not already been reversed
  if (preview.actionType === 'REVERSAL' && preview.reversesTx) {
    const liveTarget = state.transactions.find((t) => t.id === preview.reversesTx!.id);
    if (!liveTarget || liveTarget.status !== 'COMMITTED') {
      throw new Error(
        `Transaction ${preview.reversesTx.id} is already reversed or no longer active.`
      );
    }
    if (liveTarget.type === 'ADD_SHOP' || liveTarget.type === 'ADD_PRODUCT') {
      throw new Error(`Registration entry ${liveTarget.id} cannot be reversed.`);
    }
  }

  // Ensure shop still exists in live state (skip for system van restocks & reversals)
  const isVanAction = preview.actionType === 'RESTOCK';
  const liveShop = isVanAction
    ? VAN_SYSTEM_SHOP
    : state.shops.find((s) => s.id === preview.shop.id);
  if (!liveShop && preview.actionType !== 'REVERSAL' && !isVanAction) {
    throw new Error(`Shop "${preview.shop.name}" was not found in the current route list.`);
  }

  // Recompute live stock changes using deltas and verify stock safety
  const stockDeltaByProduct = new Map<string, number>();
  for (const sc of preview.stockChanges) {
    stockDeltaByProduct.set(sc.productId, sc.after - sc.before);
  }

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

  const liveStockChanges: StockChangeSnapshot[] = preview.stockChanges.map((sc) => {
    const prod = state.products.find((p) => p.id === sc.productId);
    const delta = sc.after - sc.before;
    const before = prod ? prod.vanStock : sc.before;
    const after = before + delta;
    if (after < 0) {
      throw new Error(
        `Insufficient van stock for ${sc.productName}: available ${before}, required ${Math.abs(delta)}.`
      );
    }
    return {
      productId: sc.productId,
      productName: sc.productName,
      sku: sc.sku,
      before,
      after,
    };
  });

  // Apply stock deltas deterministically (also update startingStock on restock / restock reversal)
  const adjustStartingStock =
    preview.actionType === 'RESTOCK' ||
    (preview.actionType === 'REVERSAL' && preview.reversesTx?.type === 'RESTOCK');
  const nextProducts = state.products.map((prod) => {
    const delta = stockDeltaByProduct.get(prod.id);
    if (delta === undefined) return prod;
    return {
      ...prod,
      vanStock: prod.vanStock + delta,
      startingStock: adjustStartingStock ? Math.max(0, prod.startingStock + delta) : prod.startingStock,
    };
  });

  // Recompute live shop credit snapshot using delta (safe for queued sequential previews)
  const creditDelta = preview.creditChange.after - preview.creditChange.before;
  const liveCreditBefore = liveShop ? liveShop.creditBalancePkr : preview.creditChange.before;
  const liveCreditAfter = liveCreditBefore + creditDelta;
  const liveCreditChange: CreditChangeSnapshot = {
    shopId: preview.shop.id,
    shopName: liveShop ? liveShop.name : preview.shop.name,
    before: liveCreditBefore,
    after: liveCreditAfter,
  };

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
      shopName: liveShop ? liveShop.name : preview.shop.name,
      shopArea: liveShop ? liveShop.area : preview.shop.area,
      items: preview.items,
      subtotalPkr: preview.totalAmountPkr,
      paidPkr: preview.paidAmountPkr,
      balanceDuePkr: balanceDue,
      previousShopBalancePkr: liveCreditBefore,
      newShopBalancePkr: liveCreditAfter,
      status:
        preview.paidAmountPkr >= preview.totalAmountPkr
          ? 'PAID'
          : preview.paidAmountPkr > 0
          ? 'PARTIAL'
          : 'UNPAID',
    };
    nextInvoiceNum += 1;
  }

  // Apply shop credit delta deterministically
  const nextShops = state.shops.map((shop) => {
    if (shop.id !== preview.shop.id) return shop;
    return {
      ...shop,
      creditBalancePkr: liveCreditAfter,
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
    shopName: liveShop ? liveShop.name : preview.shop.name,
    items: preview.items,
    totalAmountPkr: preview.totalAmountPkr,
    paidAmountPkr: preview.paidAmountPkr,
    stockChanges: liveStockChanges,
    creditChange: liveCreditChange,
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
    confirmationMessage = `Confirm ho gaya! ${liveCreditChange.shopName} ke liye ${invoice.invoiceNumber} (${formatPkr(preview.totalAmountPkr)}) generate ho gaya. Naya khata balance: ${formatPkr(liveCreditAfter)}.`;
    ttsText = `${liveCreditChange.shopName} ke liye ${itemDesc} ka bill ${preview.totalAmountPkr} rupay confirm ho gaya. Invoice number ${invoice.invoiceNumber} tayar hai.`;
  } else if (preview.actionType === 'PAYMENT') {
    confirmationMessage = `Payment record ho gayi! ${liveCreditChange.shopName} se ${formatPkr(preview.totalAmountPkr)} wasool. Naya balance: ${formatPkr(liveCreditAfter)}.`;
    ttsText = `${liveCreditChange.shopName} se ${preview.totalAmountPkr} rupay payment receive ho gayi. Naya balance ${liveCreditAfter} rupay hai.`;
  } else if (preview.actionType === 'RETURN') {
    const itemDesc = preview.items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
    confirmationMessage = `Return record ho gaya! ${liveCreditChange.shopName} se ${itemDesc} (${formatPkr(preview.totalAmountPkr)}) van stock mein wapis aa gaye. Naya balance: ${formatPkr(liveCreditAfter)}.`;
    ttsText = `${liveCreditChange.shopName} se ${itemDesc} wapis van stock mein shamil ho gaye aur ${preview.totalAmountPkr} rupay khata kam ho gaya.`;
  } else if (preview.actionType === 'RESTOCK') {
    const itemDesc = preview.items.map((i) => `${i.quantity} ${i.productName}`).join(' aur ');
    confirmationMessage = `Restock confirm ho gaya! Van mein ${itemDesc} load ho gaye (value ${formatPkr(preview.totalAmountPkr)}).`;
    ttsText = `Van inventory mein ${itemDesc} shamil ho gaye hain.`;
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
