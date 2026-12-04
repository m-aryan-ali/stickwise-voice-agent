import { DistributionState } from '../types';

export const STORAGE_KEY = 'stockwise_distribution_state_v1';
export const GEMINI_KEY_STORAGE = 'stockwise_gemini_api_key';

export function createSeedState(): DistributionState {
  return {
    version: 1,
    products: [
      {
        id: 'prod_bread',
        name: 'Bread',
        sku: 'BRD-001',
        category: 'Bakery Staples',
        ratePkr: 100,
        costPkr: 82,
        startingStock: 100,
        vanStock: 100,
        lowStockThreshold: 15,
        aliases: ['bread', 'double roti', 'roti', 'double-roti', 'بریڈ', 'ڈبل روٹی'],
      },
      {
        id: 'prod_cake',
        name: 'Cake',
        sku: 'CAK-002',
        category: 'Confectionery',
        ratePkr: 50,
        costPkr: 40,
        startingStock: 100,
        vanStock: 100,
        lowStockThreshold: 15,
        aliases: ['cake', 'cakes', 'plain cake', 'کیک'],
      },
    ],
    shops: [
      {
        id: 'shop_saleem',
        name: 'Saleem Dukanwala',
        area: 'Main Bazaar',
        phone: '+92 300 4128890',
        creditBalancePkr: 0,
        aliases: ['saleem', 'saleem dukanwala', 'salim', 'saleem bhai', 'سلیم', 'سلیم دکانوالا'],
      },
      {
        id: 'shop_ali',
        name: 'Ali Store',
        area: 'Station Road',
        phone: '+92 321 7745120',
        creditBalancePkr: 500,
        aliases: ['ali', 'ali store', 'ali general store', 'علی', 'علی سٹور'],
      },
    ],
    transactions: [],
    invoices: [],
    nextInvoiceNum: 1001,
    nextTxNum: 1,
    lastUpdated: new Date().toISOString(),
  };
}

export const HISTORICAL_WEEKLY_TREND = [
  { day: 'Mon', revenue: 11200, profit: 2016, breadSold: 74, cakeSold: 76 },
  { day: 'Tue', revenue: 12850, profit: 2313, breadSold: 85, cakeSold: 87 },
  { day: 'Wed', revenue: 10400, profit: 1872, breadSold: 68, cakeSold: 72 },
  { day: 'Thu', revenue: 13900, profit: 2502, breadSold: 92, cakeSold: 94 },
  { day: 'Fri', revenue: 15250, profit: 2745, breadSold: 104, cakeSold: 97 },
  { day: 'Sat', revenue: 14600, profit: 2628, breadSold: 96, cakeSold: 100 },
];
