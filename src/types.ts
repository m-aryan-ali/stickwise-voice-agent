export type NavPage =
  | 'dashboard'
  | 'sales-agent'
  | 'shops-ledgers'
  | 'invoices'
  | 'recommendations'
  | 'inventory'
  | 'learn';

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  ratePkr: number;
  costPkr: number;
  startingStock: number;
  vanStock: number;
  lowStockThreshold: number;
  aliases: string[];
}

export interface Shop {
  id: string;
  name: string;
  area: string;
  phone: string;
  creditBalancePkr: number;
  aliases: string[];
}

export type TransactionType =
  | 'SALE'
  | 'PAYMENT'
  | 'RETURN'
  | 'REVERSAL'
  | 'ADD_SHOP'
  | 'ADD_PRODUCT'
  | 'RESTOCK';
export type TransactionStatus = 'COMMITTED' | 'REVERSED';

export interface LineItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  ratePkr: number;
  lineTotalPkr: number;
}

export interface StockChangeSnapshot {
  productId: string;
  productName: string;
  sku: string;
  before: number;
  after: number;
}

export interface CreditChangeSnapshot {
  shopId: string;
  shopName: string;
  before: number;
  after: number;
}

export interface LedgerTransaction {
  id: string;
  type: TransactionType;
  status: TransactionStatus;
  timestamp: string;
  shopId: string;
  shopName: string;
  items: LineItem[];
  totalAmountPkr: number;
  paidAmountPkr: number;
  stockChanges: StockChangeSnapshot[];
  creditChange: CreditChangeSnapshot;
  invoiceId?: string;
  reversesTxId?: string;
  reversedByTxId?: string;
  sourceCommand?: string;
  notes?: string;
}

export type InvoiceStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'VOID';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  transactionId: string;
  timestamp: string;
  shopId: string;
  shopName: string;
  shopArea: string;
  items: LineItem[];
  subtotalPkr: number;
  paidPkr: number;
  balanceDuePkr: number;
  previousShopBalancePkr: number;
  newShopBalancePkr: number;
  status: InvoiceStatus;
}

export interface DistributionState {
  version: number;
  products: Product[];
  shops: Shop[];
  transactions: LedgerTransaction[];
  invoices: Invoice[];
  nextInvoiceNum: number;
  nextTxNum: number;
  lastUpdated: string;
}

export type ParsedIntent =
  | {
      intent: 'add_shop';
      name: string;
      area?: string;
      phone?: string;
      openingBalancePkr?: number;
      aliases?: string[];
      notes?: string;
    }
  | {
      intent: 'add_product';
      name: string;
      sku?: string;
      category?: string;
      ratePkr: number;
      costPkr?: number;
      quantity?: number;
      lowStockThreshold?: number;
      aliases?: string[];
      notes?: string;
    }
  | {
      intent: 'restock_inventory';
      items: Array<{ productQuery: string; quantity: number }>;
      notes?: string;
    }
  | {
      intent: 'record_sale';
      shopQuery: string;
      items: Array<{ productQuery: string; quantity: number }>;
      paymentReceivedPkr?: number;
      notes?: string;
    }
  | {
      intent: 'record_payment';
      shopQuery: string;
      amountPkr: number;
      notes?: string;
    }
  | {
      intent: 'record_return';
      shopQuery: string;
      items: Array<{ productQuery: string; quantity: number }>;
      notes?: string;
    }
  | {
      intent: 'reverse_transaction';
      transactionId?: string;
      query?: string;
    }
  | {
      intent: 'check_stock';
      productQuery?: string;
    }
  | {
      intent: 'check_shop_balance';
      shopQuery?: string;
    }
  | {
      intent: 'daily_summary';
    }
  | {
      intent: 'unknown';
      reason: string;
    };

export interface TransactionPreview {
  previewId: string;
  actionType: TransactionType;
  shop: Shop;
  items: LineItem[];
  totalAmountPkr: number;
  paidAmountPkr: number;
  stockChanges: StockChangeSnapshot[];
  creditChange: CreditChangeSnapshot;
  reversesTx?: LedgerTransaction;
  newProduct?: Product;
  sourceCommand: string;
  notes?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  engineLabel?: string;
  preview?: TransactionPreview;
  previewStatus?: 'pending' | 'confirmed' | 'cancelled';
  committedTxId?: string;
  committedInvoiceId?: string;
  ttsPromptText?: string;
  readOnlyCard?: {
    title: string;
    rows: Array<{ label: string; value: string; highlight?: boolean }>;
  };
}

export interface GeminiPipelineStatus {
  hasServerKey: boolean;
  hasRuntimeKey: boolean;
  mode: 'live' | 'demo';
  models: {
    transcribe: { id: string; ready: boolean; label: string };
    nlu: { id: string; ready: boolean; label: string };
    tts: { id: string; ready: boolean; label: string };
  };
}
