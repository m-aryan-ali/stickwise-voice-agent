import { DistributionState, ParsedIntent } from '../types';

const NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  aik: 1,
  one: 1,
  ایک: 1,
  do: 2,
  two: 2,
  دو: 2,
  teen: 3,
  three: 3,
  تین: 3,
  char: 4,
  chaar: 4,
  four: 4,
  چار: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  پانچ: 5,
  che: 6,
  chhe: 6,
  six: 6,
  چھ: 6,
  saat: 7,
  seven: 7,
  سات: 7,
  aath: 8,
  ath: 8,
  eight: 8,
  آٹھ: 8,
  nau: 9,
  nine: 9,
  نو: 9,
  das: 10,
  ten: 10,
  دس: 10,
  gyarah: 11,
  barah: 12,
  dozen: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  chalis: 40,
  pachas: 50,
  sau: 100,
  hazar: 1000,
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const re = new RegExp(
    `(^|[^a-z0-9\\u0600-\\u06FF])${escapeRegex(needle)}(?=$|[^a-z0-9\\u0600-\\u06FF])`,
    'i'
  );
  return re.test(haystack);
}

function replaceSpokenNumbers(input: string): string {
  // Handle Urdu digits if any
  const urduDigits: Record<string, string> = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };
  let out = input.replace(/[۰-۹]/g, (d) => urduDigits[d] ?? d);

  // Handle compound multipliers like "paanch sau" -> 500, "ek hazar" -> 1000
  out = out.replace(
    /(^|[^a-z0-9\u0600-\u06FF])(ek|aik|do|teen|char|chaar|paanch|panch|che|chhe|saat|aath|ath|nau|das)\s+(sau|hazar)(?=$|[^a-z0-9\u0600-\u06FF])/gi,
    (_, prefix, a, b) => {
      const left = NUMBER_WORDS[a.toLowerCase()] ?? 1;
      const right = NUMBER_WORDS[b.toLowerCase()] ?? 1;
      return `${prefix}${left * right}`;
    }
  );

  // Sum adjacent thousands + hundreds like "1000 500" -> "1500"
  out = out.replace(/\b(\d*000)\s+([1-9]00)\b/g, (_, th, hu) => String(Number(th) + Number(hu)));

  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    const escaped = escapeRegex(word);
    out = out.replace(
      new RegExp(`(^|[^a-z0-9\\u0600-\\u06FF])${escaped}(?=$|[^a-z0-9\\u0600-\\u06FF])`, 'gi'),
      `$1${num}`
    );
  }
  return out;
}

function findShopInText(text: string, state: DistributionState): string {
  const candidates: Array<{ name: string; term: string }> = [];
  for (const shop of state.shops) {
    candidates.push({ name: shop.name, term: shop.name.toLowerCase().trim() });
    for (const alias of shop.aliases) {
      const term = alias.toLowerCase().trim();
      if (term) candidates.push({ name: shop.name, term });
    }
  }
  // Match longest whole phrase first so "ali" never matches inside "malik" or "khaliq"
  candidates.sort((a, b) => b.term.length - a.term.length);

  for (const { name, term } of candidates) {
    if (term.length >= 2 && hasWholePhrase(text, term)) {
      return name;
    }
  }
  return '';
}

function parseAddShopIntent(rawText: string, normalizedText: string): ParsedIntent | null {
  const lower = rawText.toLowerCase();
  const isAddShop =
    /(?:\b(?:add|create|register|new|nayi|nai|naya)\s+(?:a\s+|new\s+|nayi\s+|ek\s+)?(?:shop|dukan|dukaan|store|customer|account|khata)\b|\b(?:shop|dukan|dukaan|store)\s+(?:add|create|register|banana|banao|kholo)\b|\bko\s+add\s+karo\b|نئی\s*دکان|دکان\s*شامل)/i.test(
      lower
    );

  if (!isAddShop) return null;

  let working = rawText.trim();

  // Extract phone number (Pakistan mobile/landline formats)
  let phone: string | undefined;
  const phoneMatch = working.match(/(?:phone|ph|tel|mobile|number|no\.?|rabta)?\s*[:#-]?\s*(\+?92[\s-]?3\d{2}[\s-]?\d{7}|03\d{2}[\s-]?\d{7}|\d{4}-\d{7})/i);
  if (phoneMatch) {
    phone = phoneMatch[1].replace(/\s+/g, '');
    working = working.replace(phoneMatch[0], ' ');
  }

  // Extract opening balance / credit (normalize spoken numbers just for balance check)
  let openingBalancePkr = 0;
  const balanceSource = replaceSpokenNumbers(working).replace(/,/g, '');
  const balMatch = balanceSource.match(
    /(?:opening\s+balance|opening\s+credit|initial\s+balance|balance|credit|udhar|udhaar|khata|baqi)\s*(?:is|of|:|=|rs\.?|pkr)?\s*(\d+)/i
  );
  if (balMatch) {
    openingBalancePkr = parseInt(balMatch[1], 10);
  } else {
    const rsMatch = balanceSource.match(/(?:rs\.?|pkr)\s*(\d+)|(\d+)\s*(?:rupay|rupees|rs\.?|pkr)/i);
    if (rsMatch) {
      openingBalancePkr = parseInt(rsMatch[1] || rsMatch[2], 10);
    }
  }

  // Strip balance clause from working text (using rawText-friendly pattern)
  working = working
    .replace(
      /(?:,?\s*(?:with\s+)?(?:opening\s+balance|opening\s+credit|initial\s+balance|balance|credit|udhar|udhaar|baqi)\s*(?:is|of|:|=|rs\.?|pkr)?\s*(?:[\d,]+|(?:ek|aik|do|teen|char|chaar|paanch|panch|sau|hazar)\s*)*\s*(?:rupay|rupees|rs\.?|pkr)?)/gi,
      ' '
    )
    .replace(/,?\s*(?:rs\.?|pkr)\s*[\d,]+/gi, ' ')
    .replace(/,?\s*[\d,]+\s*(?:rupay|rupees|rs\.?|pkr)\b/gi, ' ');

  // Extract area / address if labeled
  let area: string | undefined;
  const areaMatch = working.match(
    /(?:,?\s*\b(?:area|location|address|mohalla|road|bazaar|colony|sector|town|at|in|mein)\b\s*[:=-]?\s*)([a-z0-9\u0600-\u06FF][a-z0-9\u0600-\u06FF\s.-]{1,40})/i
  );
  if (areaMatch) {
    area = areaMatch[1].replace(/[.,;]+$/, '').trim();
    working = working.replace(areaMatch[0], ' ');
  }

  // Strip trigger verbs/nouns to isolate shop name
  let nameCandidate = working
    .replace(
      /\b(?:please|plz|add|create|register|new|nayi|nai|naya|ek|a|shop|dukan|dukaan|customer|account|khata|karo|kar|do|kardo|ko|ki|ka|name|named|called|hai|banao|banana|kholo|with|from|shamil)\b/gi,
      ' '
    )
    .replace(/[:"'“”‘’]/g, ' ')
    .replace(/[,;|]+/g, ',')
    .trim();

  // If user wrote "Malik Store, Gulberg" use comma to split name and area
  if (!area && nameCandidate.includes(',')) {
    const parts = nameCandidate
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    nameCandidate = parts[0] ?? '';
    if (parts[1]) area = parts[1];
  } else {
    nameCandidate = nameCandidate.replace(/,/g, ' ');
  }

  const cleanName = nameCandidate.replace(/\s+/g, ' ').trim();
  if (!cleanName || cleanName.length < 2) {
    return {
      intent: 'add_shop',
      name: '',
      area,
      phone,
      openingBalancePkr,
    };
  }

  // Check if normalizedText kept a trailing "store" / "bakery" / "mart" word we shouldn't lose
  const properWords = rawText
    .match(/[a-zA-Z\u0600-\u06FF0-9'&-]+/g) ?? [];
  const lowerProper = properWords.map((w) => w.toLowerCase());
  const startIdx = lowerProper.findIndex((w) => w === cleanName.split(' ')[0].toLowerCase());
  let finalName = cleanName;
  if (startIdx >= 0) {
    const stopWords = new Set(['area', 'location', 'address', 'phone', 'ph', 'tel', 'mobile', 'number', 'no', 'balance', 'credit', 'udhar', 'udhaar', 'opening', 'initial', 'with', 'rs', 'pkr', 'rupay', 'at', 'in', 'add', 'karo', 'ko', 'rabta']);
    const collected: string[] = [];
    for (let i = startIdx; i < properWords.length; i++) {
      const lw = lowerProper[i];
      if (stopWords.has(lw) || /^03\d{2}/.test(lw) || /^\+?923\d{2}/.test(lw) || /^\d{3,}$/.test(lw)) break;
      collected.push(properWords[i]);
      if (collected.length >= 4) break;
    }
    if (collected.length > 0 && collected.join(' ').toLowerCase().includes(cleanName.split(' ')[0].toLowerCase())) {
      finalName = collected.join(' ');
    }
  }

  // Title case ASCII names if user typed all lowercase
  if (finalName === finalName.toLowerCase()) {
    finalName = finalName.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  }

  // Ensure area falls back nicely from normalizedText check if still empty
  void normalizedText;

  return {
    intent: 'add_shop',
    name: finalName,
    area: area ? area.replace(/\s+/g, ' ').trim() : undefined,
    phone,
    openingBalancePkr: Number.isFinite(openingBalancePkr) && openingBalancePkr >= 0 ? openingBalancePkr : 0,
  };
}

function parseAddProductIntent(rawText: string): ParsedIntent | null {
  const lower = rawText.toLowerCase();
  const isAddProduct =
    /(?:\b(?:add|create|register|new|nayi|naya|nai)\s+(?:a\s+|new\s+|naya\s+|nayi\s+|ek\s+)?(?:product|item|sku|stock\s+item|maal)\b|\b(?:product|item|sku)\s+(?:add|create|register|banao|banana|shamil)\b|نیا\s*پروڈکٹ|پروڈکٹ\s*شامل)/i.test(
      lower
    );

  if (!isAddProduct) return null;

  let working = replaceSpokenNumbers(rawText.trim()).replace(/,/g, '');

  // Extract SKU
  let sku: string | undefined;
  const skuMatch = working.match(/\bsku\s*[:=-]?\s*([a-z0-9-]{3,16})/i);
  if (skuMatch) {
    sku = skuMatch[1].toUpperCase();
    working = working.replace(skuMatch[0], ' ');
  }

  // Extract category
  let category: string | undefined;
  const catMatch = working.match(/\bcategory\s*[:=-]?\s*([a-z][a-z\s&-]{1,28})/i);
  if (catMatch) {
    category = catMatch[1]
      .replace(/\b(?:rate|price|cost|stock|qty|quantity|units?|pcs|opening|threshold|low|rs|pkr|rupay|rupees)\b.*$/i, '')
      .trim();
    if (category) {
      working = working.replace(catMatch[0], ' ');
    }
  }

  // Extract low stock threshold
  let lowStockThreshold: number | undefined;
  const lowMatch = working.match(/\b(?:threshold|min|alert|low\s*stock)\s*[:=-]?\s*(\d+)/i);
  if (lowMatch) {
    lowStockThreshold = parseInt(lowMatch[1], 10);
    working = working.replace(lowMatch[0], ' ');
  }

  // Extract cost price
  let costPkr: number | undefined;
  const costMatch = working.match(/\bcost(?:\s+price)?\s*[:=-]?\s*(?:rs\.?|pkr)?\s*(\d+)/i);
  if (costMatch) {
    costPkr = parseInt(costMatch[1], 10);
    working = working.replace(costMatch[0], ' ');
  }

  // Extract sale rate / price
  let ratePkr = 0;
  const rateMatch = working.match(
    /(?:rate|price|qeemat|sale\s*price|mrp)\s*[:=-]?\s*(?:rs\.?|pkr)?\s*(\d+)|(?:rs\.?|pkr)\s*(\d+)|(\d+)\s*(?:rupay|rupees|rs\.?|pkr)\b/i
  );
  if (rateMatch) {
    ratePkr = parseInt(rateMatch[1] || rateMatch[2] || rateMatch[3], 10);
    working = working.replace(rateMatch[0], ' ');
  }

  // Extract opening quantity / stock
  let quantity = 0;
  const qtyMatch = working.match(
    /(?:opening\s+stock|stock|qty|quantity|load|maal)\s*[:=-]?\s*(\d+)|(\d+)\s*(?:units?|pcs|packets?|pkt|pieces|items?)\b/i
  );
  if (qtyMatch) {
    quantity = parseInt(qtyMatch[1] || qtyMatch[2], 10);
    working = working.replace(qtyMatch[0], ' ');
  }

  // Strip trigger words and isolate product name
  let nameCandidate = working
    .replace(
      /\b(?:please|plz|add|create|register|new|naya|nayi|nai|ek|a|product|item|sku|stock|karo|kar|do|kardo|ko|ki|ka|name|named|called|hai|banao|banana|shamil|with|and|aur|per|unit|each|mein|van|inventory|rupay|rupees|rs|pkr|rate|price|cost|qty|quantity|opening|category)\b/gi,
      ' '
    )
    .replace(/\b\d+\b/g, ' ')
    .replace(/[:;"'“”‘’|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (nameCandidate && nameCandidate === nameCandidate.toLowerCase()) {
    nameCandidate = nameCandidate.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  }

  return {
    intent: 'add_product',
    name: nameCandidate,
    sku,
    category: category || undefined,
    ratePkr,
    costPkr,
    quantity,
    lowStockThreshold,
  };
}

function parseRestockIntent(
  rawText: string,
  normalized: string,
  state: DistributionState
): ParsedIntent | null {
  const lower = normalized.toLowerCase();
  const hasRestockVerb =
    /(?:\brestock\b|\bload\b|\brefill\b|\breplenish\b|\bincrease\s+(?:van\s+)?stock\b|\badd\s+stock\b|\bstock\s+add\b|\bvan\s+mein\b.*\b(?:add|load|daal|dal|bhar|rakh|shamil)\b|\b(?:add|load|daal|dal|bhar|shamil)\b.*\b(?:to|in|into|mein)\s*(?:the\s+)?(?:van|inventory|stock)\b|\b(?:stock|inventory)\s+(?:mein|to)\b|اسٹاک\s*شامل|وین\s*میں)/i.test(
      lower
    );

  if (!hasRestockVerb) return null;

  // Exclude read-only stock queries like "Van mein kitna stock baqi hai?"
  if (/(kitna|baqi\s+hai|check|status|remaining|how\s+much)/i.test(lower)) {
    return null;
  }

  const items = extractProductQuantities(normalized, state);
  if (items.length === 0) {
    // Only claim restock intent when explicit restock/load keywords were used
    if (/(restock|refill|replenish|load\s+karo|add\s+stock|stock\s+add)/i.test(lower)) {
      return { intent: 'restock_inventory', items: [] };
    }
    return null;
  }

  void rawText;
  return {
    intent: 'restock_inventory',
    items,
  };
}

function extractPaymentAmount(normalized: string): number {
  const clean = normalized.replace(/,/g, '');
  // Priority 1: Number directly paired with currency/payment keyword
  const currencyMatch = clean.match(
    /(?:rs\.?|pkr|rupay|rupees|payment|paid|pay|cash|wasool|vasool|jama)\s*[:=-]?\s*(\d{1,7})\b|\b(\d{1,7})\s*(?:rs\.?|pkr|rupay|rupees|payment|paid|cash|wasool|vasool|jama)\b/i
  );
  if (currencyMatch) {
    return parseInt(currencyMatch[1] || currencyMatch[2], 10);
  }
  // Priority 2: Last standalone positive integer (avoids grabbing "2" from "Shop 2")
  const matches = clean.match(/\b(\d{1,7})\b/g);
  if (matches && matches.length > 0) {
    return parseInt(matches[matches.length - 1], 10);
  }
  return 0;
}

function extractProductQuantities(
  text: string,
  state: DistributionState
): Array<{ productQuery: string; quantity: number }> {
  const normalized = replaceSpokenNumbers(text).replace(/,/g, '');
  const found: Array<{ productQuery: string; quantity: number }> = [];

  for (const prod of state.products) {
    const aliases = [prod.name, prod.sku, ...prod.aliases]
      .map((a) => a.toLowerCase())
      .sort((a, b) => b.length - a.length);

    let totalQty = 0;
    for (const alias of aliases) {
      const escaped = escapeRegex(alias);
      // Pattern 1: "8 bread", "8 x bread", or STT pause "2, bread" / "3. cake"
      const reBefore = new RegExp(`(\\d+)\\s*(?:[,.]\\s*)?(?:x|pcs|units|packets|pkt)?\\s*${escaped}(?:s)?(?=$|[^a-z0-9\\u0600-\\u06FF])`, 'gi');
      let m: RegExpExecArray | null;
      while ((m = reBefore.exec(normalized)) !== null) {
        totalQty += parseInt(m[1], 10);
      }
      if (totalQty > 0) break;

      // Pattern 2: "bread 8"
      const reAfter = new RegExp(`${escaped}(?:s)?\\s*[:\\-x]?\\s*(\\d+)`, 'gi');
      while ((m = reAfter.exec(normalized)) !== null) {
        totalQty += parseInt(m[1], 10);
      }
      if (totalQty > 0) break;
    }

    if (totalQty > 0) {
      found.push({ productQuery: prod.name, quantity: totalQty });
    }
  }

  return found;
}

export function parseWithDemoFallback(rawInput: string, state: DistributionState): ParsedIntent {
  const text = rawInput.trim();
  if (!text) {
    return { intent: 'unknown', reason: 'Empty command.' };
  }

  const normalized = replaceSpokenNumbers(text);
  const lower = normalized.toLowerCase();

  // 0a. Add shop intent (check FIRST so "balance 500" or "dukan" doesn't misroute)
  const addShopIntent = parseAddShopIntent(text, normalized);
  if (addShopIntent) {
    return addShopIntent;
  }

  // 0b. Add new product intent ("Add product Milk rate 200 stock 50")
  const addProductIntent = parseAddProductIntent(text);
  if (addProductIntent) {
    return addProductIntent;
  }

  // 0c. Restock van inventory intent ("Add 20 bread to van" / "Restock 30 cake")
  const restockIntent = parseRestockIntent(text, normalized, state);
  if (restockIntent) {
    return restockIntent;
  }

  const shopName = findShopInText(normalized, state);

  // 1. Reversal intent
  if (/(reverse|void|undo|cancel|wapis\s+karo\s+entry|ghalat\s+entry|tx-\d+|inv-\d+)/i.test(lower)) {
    const txMatch = normalized.match(/\b(TX-\d+|INV-\d+)\b/i);
    return {
      intent: 'reverse_transaction',
      transactionId: txMatch ? txMatch[1].toUpperCase() : undefined,
      query: text,
    };
  }

  // 2. Daily summary intent
  if (
    /(summary|hisab|hisaab|total\s+sales|aaj\s+ki\s+sale|aaj\s+ka\s+hisab|daily\s+report|kitni\s+sale|آج\s*کی\s*سیل)/i.test(
      lower
    )
  ) {
    return { intent: 'daily_summary' };
  }

  // 3. Stock query intent (read-only)
  if (
    /(stock|baqi\s+hai|kitna\s+maal|van\s+mein|inventory|remaining|available|اسٹاک)/i.test(lower) &&
    !/(utarey|utary|uthaye|de\s+do|diye|bech|sold|wapis|return)/i.test(lower)
  ) {
    return { intent: 'check_stock' };
  }

  // 4. Shop balance query intent (read-only)
  if (
    /(khata|balance|udhar|udhaar|kitne\s+paise|kitna\s+baqi|baki\s+hain|receivable|کھاتہ)/i.test(lower) &&
    !/(payment|diya|diye|di\b|paid|vasool|wasool|rupay\s+di)/i.test(lower)
  ) {
    return {
      intent: 'check_shop_balance',
      shopQuery: shopName || undefined,
    };
  }

  // 5. Return intent ("Ali Store ne 5 cake wapis kiye")
  if (/(wapis|wapas|return|returned|back|واپس)/i.test(lower)) {
    const items = extractProductQuantities(normalized, state);
    return {
      intent: 'record_return',
      shopQuery: shopName,
      items,
    };
  }

  // 6. Payment intent ("Saleem ne 500 rupay payment di" or shorthand "Saleem 500")
  const saleItems = extractProductQuantities(normalized, state);
  if (
    saleItems.length === 0 &&
    (/(payment|paid|pay|cash|rupay|rs\.?|pkr|diya|diye|di\b|wasool|vasool|jama|ادائیگی|وصول)/i.test(
      lower
    ) ||
      (Boolean(shopName) && /\b\d{1,7}\b/.test(normalized)))
  ) {
    const amountPkr = extractPaymentAmount(normalized);
    return {
      intent: 'record_payment',
      shopQuery: shopName,
      amountPkr,
    };
  }

  // 7. Sale intent ("Saleem Dukanwala ne 8 bread aur 3 cake utarey")
  if (saleItems.length > 0) {
    let paymentReceivedPkr = 0;
    const cashMatch = normalized.replace(/,/g, '').match(/(?:cash|paid|diya)\s*(?:rs\.?|pkr)?\s*(\d+)/i);
    if (cashMatch) {
      paymentReceivedPkr = parseInt(cashMatch[1], 10);
    }
    return {
      intent: 'record_sale',
      shopQuery: shopName,
      items: saleItems,
      paymentReceivedPkr,
    };
  }

  // 8. Rate / price query
  if (/(rate|price|qeemat|kitne\s+ka|bread|cake)/i.test(lower) && !shopName) {
    return { intent: 'check_stock' };
  }

  return {
    intent: 'unknown',
    reason:
      'Command clear nahi hui. Try: "Add product Milk rate 200 stock 50", "Restock 20 bread", "Add shop Malik Store area Gulberg", "Saleem Dukanwala ne 8 bread aur 3 cake utarey", ya "Van mein kitna stock baqi hai?"',
  };
}
