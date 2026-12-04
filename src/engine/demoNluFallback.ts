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

function replaceSpokenNumbers(input: string): string {
  // Handle Urdu digits if any
  const urduDigits: Record<string, string> = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };
  let out = input.replace(/[۰-۹]/g, (d) => urduDigits[d] ?? d);

  // Handle compound like "paanch sau" -> 500
  out = out.replace(/\b(ek|aik|do|teen|char|chaar|paanch|panch|che|saat|aath|nau)\s+(sau|hazar)\b/gi, (_, a, b) => {
    const left = NUMBER_WORDS[a.toLowerCase()] ?? 1;
    const right = NUMBER_WORDS[b.toLowerCase()] ?? 1;
    return String(left * right);
  });

  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'gi'), `$1${num}`);
  }
  return out;
}

function findShopInText(text: string, state: DistributionState): string {
  const lower = text.toLowerCase();
  for (const shop of state.shops) {
    if (lower.includes(shop.name.toLowerCase())) return shop.name;
    for (const alias of shop.aliases) {
      if (lower.includes(alias.toLowerCase())) return shop.name;
    }
  }
  return '';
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
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Pattern 1: "8 bread" or "8 x bread"
      const reBefore = new RegExp(`(\\d+)\\s*(?:x|pcs|units|packets|pkt)?\\s*${escaped}(?:s)?`, 'gi');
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
  const shopName = findShopInText(normalized, state);

  // 1. Reversal intent
  if (/(reverse|void|undo|cancel|wapis\s+karo\s+entry|ghalat\s+entry|tx-\d+)/i.test(lower)) {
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
      (Boolean(shopName) && /\b\d{2,7}\b/.test(normalized)))
  ) {
    const amountMatch = normalized.replace(/,/g, '').match(/(\d{2,7})/);
    const amountPkr = amountMatch ? parseInt(amountMatch[1], 10) : 0;
    return {
      intent: 'record_payment',
      shopQuery: shopName,
      amountPkr,
    };
  }

  // 7. Sale intent ("Saleem Dukanwala ne 8 bread aur 3 cake utarey")
  if (saleItems.length > 0) {
    // Check if upfront cash was mentioned alongside sale
    let paymentReceivedPkr = 0;
    const cashMatch = normalized.match(/(?:cash|paid|diya)\s*(?:rs\.?|pkr)?\s*(\d+)/i);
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
      'Command clear nahi hui. Try: "Saleem Dukanwala ne 8 bread aur 3 cake utarey", "Saleem ne 500 rupay payment di", ya "Van mein kitna stock baqi hai?"',
  };
}
