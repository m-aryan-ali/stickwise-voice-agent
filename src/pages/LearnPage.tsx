import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Mic,
  Package,
  RotateCcw,
  ShieldCheck,
  Store,
  TrendingUp,
  User,
  ArrowRight,
  Cloud,
  Database,
} from 'lucide-react';
import { NavPage } from '../types';

interface LearnPageProps {
  onNavigate: (page: NavPage) => void;
  onTryCommand: (command: string) => void;
}

const COMMAND_GROUPS: Array<{
  title: string;
  description: string;
  commands: Array<{ text: string; result: string }>;
}> = [
  {
    title: 'Record Sales & Generate Invoices',
    description: 'Supports Roman Urdu, Urdu script, and English with spoken or numeric quantities.',
    commands: [
      {
        text: 'Saleem Dukanwala ne 8 bread aur 3 cake utarey',
        result: 'Creates Rs. 950 sale preview, deducts van stock, and generates an invoice on confirm.',
      },
      {
        text: 'Ali Store ne 2 bread cash liye',
        result: 'Logs sale with optional upfront cash or full khata selection before committing.',
      },
    ],
  },
  {
    title: 'Collect Payments & Check Khata',
    description: 'Track cash recoveries and receivables per shop accurately.',
    commands: [
      {
        text: 'Saleem ne 500 rupay payment di',
        result: 'Reduces shop credit balance by Rs. 500 and records an immutable payment entry.',
      },
      {
        text: 'Ali Store ka balance batao',
        result: 'Read-only snapshot showing Ali Store khata balance and total market pending credit.',
      },
    ],
  },
  {
    title: 'Handle Returns',
    description: 'Put returned goods straight back into van stock and credit the shop.',
    commands: [
      {
        text: 'Ali Store ne 5 cake wapis kiye',
        result: 'Restores 5 Cake to van stock and reduces Ali Store khata by Rs. 250.',
      },
    ],
  },
  {
    title: 'Add New Shops',
    description: 'Expand your delivery route in seconds without leaving the chat.',
    commands: [
      {
        text: 'Add shop Malik Store area Gulberg balance 500',
        result: 'Previews new shop with Rs. 500 opening khata and auto-generated voice aliases.',
      },
      {
        text: 'Nayi dukan add karo Imran Bakery Station Road phone 03001234567',
        result: 'Registers Imran Bakery with area and phone number using Roman Urdu.',
      },
    ],
  },
  {
    title: 'Add Products & Restock Van',
    description: 'Create new catalog SKUs or load extra units into your delivery van.',
    commands: [
      {
        text: 'Add product Milk rate 200 stock 50',
        result: 'Adds Milk SKU with Rs. 200 sale rate, auto cost estimate, and 50 opening units.',
      },
      {
        text: 'Restock 20 bread and 10 cake',
        result: 'Increases van stock and starting load for Bread and Cake after confirmation.',
      },
      {
        text: 'Van mein 15 milk load karo',
        result: 'Roman Urdu restock command updating live van inventory.',
      },
    ],
  },
  {
    title: 'Read-Only Reports & Reversals',
    description: 'Ask for live numbers or safely reverse a mistake by transaction or invoice number.',
    commands: [
      {
        text: 'Van mein kitna stock baqi hai?',
        result: 'Displays current unit counts and total stock value for every SKU on the van.',
      },
      {
        text: 'Aaj ki total sales aur hisab batao',
        result: 'Shows gross sales, returns, cash recovery, pending credit, and remaining stock.',
      },
      {
        text: 'Reverse INV-1001',
        result: 'Previews exact delta restoration for invoice INV-1001 and marks it VOID on confirm.',
      },
    ],
  },
];

const FEATURE_GUIDES: Array<{
  page: NavPage;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  highlights: string[];
}> = [
  {
    page: 'dashboard',
    title: 'Dashboard',
    icon: LayoutDashboard,
    summary: 'Real-time overview of your daily route performance and live activity feed.',
    highlights: [
      'Live KPI cards for Net Revenue, total Remaining Van Stock across all SKUs, Pending Shop Credit, and Active Invoices.',
      'Interactive 7-day Sales & Profit chart with Area Trend and Daily Bars views.',
      'Category Distribution donut comparing Bread vs. Cake sales or loaded value.',
      'Live Distribution Feed tracking sales, payments, returns, new shops, new SKUs, restocks, and reversals.',
    ],
  },
  {
    page: 'sales-agent',
    title: 'Sales Agent (Voice & Chat)',
    icon: Mic,
    summary: 'Hands-free bilingual copilot designed for fast van delivery operators.',
    highlights: [
      'Speak or type in Roman Urdu, Urdu script, or English using the Speak button.',
      'Live microphone amplitude meter plus parallel browser speech preview.',
      'Optional spoken Urdu/English confirmations with one-click Replay Voice.',
      'Quick-Test Commands strip for instant one-tap demonstrations.',
    ],
  },
  {
    page: 'shops-ledgers',
    title: 'Shops & Ledgers',
    icon: Store,
    summary: 'Manage route shops, record counter payments, and audit every transaction.',
    highlights: [
      'Add New Shop form (name, area, phone, opening khata balance).',
      'Manual Payment Entry form linked directly to the deterministic ledger.',
      'Immutable audit table with exact before/after khata snapshots and Void / Reverse controls.',
      'Safe Reset Demo Data button with inline confirmation.',
    ],
  },
  {
    page: 'invoices',
    title: 'Invoices',
    icon: FileText,
    summary: 'Searchable registry of every receipt auto-generated from committed sales.',
    highlights: [
      'Filter by status: ALL, UNPAID, PARTIAL, PAID, or VOID.',
      'Search by invoice number, shop name, transaction ID, or item.',
      'Open any receipt to Download PDF, download .txt, or Print.',
      'Export the complete invoice and route dataset to Excel or PDF.',
    ],
  },
  {
    page: 'recommendations',
    title: 'Recommendations',
    icon: TrendingUp,
    summary: 'Weekly demand forecasting with an adjustable safety buffer.',
    highlights: [
      'Slide Safety Buffer from 10% to 40% to recalculate recommended weekly stock.',
      'Signals products as Buy More, Normal Stock, or Low Demand.',
      'Sort by Weekly Demand, Recommended Stock, or Estimated Profit.',
      'One-click CSV export for procurement planning.',
    ],
  },
  {
    page: 'inventory',
    title: 'Inventory Check',
    icon: Package,
    summary: 'Add new products, load van stock, and verify physical counts.',
    highlights: [
      'Add New Product form with auto-generated SKU, cost price, low-stock threshold, and voice aliases.',
      'Restock Van Stock form to load extra units into existing SKUs.',
      'Shortcut button to launch the Voice & Text Agent for hands-free stock entry.',
      'Interactive physical stock comparison table highlighting excess or restock gaps.',
    ],
  },
];

const DAILY_WORKFLOW = [
  {
    step: '1',
    title: 'Load Your Morning Van Stock',
    detail:
      'Open Inventory Check to add any new products or restock existing SKUs (manually or by saying "Restock 20 bread and 10 cake").',
  },
  {
    step: '2',
    title: 'Register Shops on Your Route',
    detail:
      'Add new shops in Shops & Ledgers or right inside chat with "Add shop Malik Store area Gulberg balance 500".',
  },
  {
    step: '3',
    title: 'Record Deliveries by Voice or Text',
    detail:
      'Speak "Saleem Dukanwala ne 8 bread aur 3 cake utarey". Choose Full Khata, Full Cash, or partial cash on the confirmation card.',
  },
  {
    step: '4',
    title: 'Log Payments & Returns',
    detail:
      'Collect cash recoveries ("Saleem ne 500 rupay payment di") and process returns ("Ali Store ne 5 cake wapis kiye") with instant stock restoration.',
  },
  {
    step: '5',
    title: 'Audit or Reverse Mistakes Safely',
    detail:
      'Every entry is immutable. If a mistake happens, reverse it from Shops & Ledgers or say "Reverse INV-1001" to restore exact deltas.',
  },
  {
    step: '6',
    title: 'Export End-of-Day Excel or PDF Reports',
    detail:
      'Click Export in the top bar to download a 5-sheet Excel (.xlsx) workbook or a formatted PDF (.pdf) report, plus individual PDF receipts.',
  },
];

export const LearnPage: React.FC<LearnPageProps> = ({ onNavigate, onTryCommand }) => {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = (cmd: string) => {
    void navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedCmd(cmd);
    window.setTimeout(() => {
      setCopiedCmd((prev) => (prev === cmd ? null : prev));
    }, 1800);
  };

  return (
    <div className="space-y-6">
      {/* Hero Overview + Creator Attribution */}
      <div
        className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-6 sm:p-8"
        style={{
          backgroundImage:
            'radial-gradient(circle at top right, rgba(22, 199, 154, 0.14), transparent 55%)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#16C79A]">
              <BookOpen className="h-4 w-4" />
              <span>Complete Guide &amp; Documentation</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Everything About StockWise
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              StockWise is a voice-first distribution, van inventory, and shop credit (khata)
              copilot built for retail and van delivery operators in Pakistan. It combines bilingual
              Roman Urdu, Urdu, and English voice/chat control with a strict deterministic
              accounting engine—so every invoice, stock count, and khata balance stays 100% accurate
              and auditable.
            </p>
          </div>

          <div className="rounded-xl bg-[#0E1626] border border-[#16C79A]/30 px-5 py-4 min-w-[240px]">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <User className="h-3.5 w-3.5 text-[#16C79A]" />
              <span>Created By</span>
            </div>
            <div className="mt-1 font-display text-lg font-bold text-white">
              Muhammad Aryan Ali
            </div>
            <div className="mt-1 text-xs text-[#16C79A]">
              StockWise Van &amp; Khata Copilot
            </div>
          </div>
        </div>
      </div>

      {/* Core Safety & Accuracy Architecture */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#16C79A]/15 text-[#16C79A]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Zero-Hallucination Math Engine</h3>
          <p className="text-xs leading-relaxed text-slate-400">
            Language understanding only extracts entities (shop, product, quantity, amount). All
            totals, stock checks, profit margins, credit balances, and invoice numbers are computed
            deterministically in TypeScript.
          </p>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Check className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Pre-Commit Confirmation Cards</h3>
          <p className="text-xs leading-relaxed text-slate-400">
            Every voice or chat write action—sale, payment, return, new shop, new product, restock,
            or reversal—displays an interactive confirmation card with exact before/after stock and
            khata snapshots before modifying any data.
          </p>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
            <RotateCcw className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Immutable &amp; Reversible Ledger</h3>
          <p className="text-xs leading-relaxed text-slate-400">
            Transactions are never deleted silently. Active sales, payments, returns, and restocks
            can be voided via exact delta restoration, automatically voiding linked invoices and
            guarding against negative van stock.
          </p>
        </div>
      </div>

      {/* Step-by-Step Daily Route Workflow */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-white">How to Use StockWise (Daily Workflow)</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Follow these 6 steps to run a complete distribution day from start to finish
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {DAILY_WORKFLOW.map((item) => (
            <div
              key={item.step}
              className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-4 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#16C79A]/15 font-mono text-xs font-bold text-[#16C79A]">
                  {item.step}
                </span>
                <h4 className="text-xs font-semibold text-white">{item.title}</h4>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Feature-by-Feature Page Guide */}
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-white">Feature-by-Feature App Guide</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Click any section to jump directly into that screen
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {FEATURE_GUIDES.map((guide) => {
            const Icon = guide.icon;
            return (
              <div
                key={guide.page}
                className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0E1626] border border-white/[0.06] text-[#16C79A]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">{guide.title}</h4>
                      <p className="text-[11px] text-slate-400">{guide.summary}</p>
                    </div>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {guide.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#16C79A] shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(guide.page)}
                  className="inline-flex items-center justify-between w-full px-3.5 py-2 rounded-lg bg-[#0E1626] hover:bg-white/[0.06] border border-white/[0.07] text-xs font-medium text-slate-200 transition-colors"
                >
                  <span>Open {guide.title}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#16C79A]" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Voice & Chat Command Cheat Sheet */}
      <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              Voice &amp; Chat Command Cheat Sheet
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Speak or type any of these in Roman Urdu, Urdu, or English — or click &ldquo;Try&rdquo;
              to open the agent with the command pre-sent
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales-agent')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors"
          >
            <Mic className="h-3.5 w-3.5" />
            Open Sales Agent
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {COMMAND_GROUPS.map((group) => (
            <div
              key={group.title}
              className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-4 space-y-3"
            >
              <div>
                <h4 className="text-xs font-semibold text-[#16C79A]">{group.title}</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">{group.description}</p>
              </div>

              <div className="space-y-2.5">
                {group.commands.map((cmd) => {
                  const isCopied = copiedCmd === cmd.text;
                  return (
                    <div
                      key={cmd.text}
                      className="rounded-lg bg-[#131C2E] border border-white/[0.06] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <code className="font-mono text-xs text-white break-words">
                          &ldquo;{cmd.text}&rdquo;
                        </code>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopy(cmd.text)}
                            className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                            title="Copy command"
                            aria-label="Copy command"
                          >
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-[#16C79A]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onTryCommand(cmd.text)}
                            className="px-2.5 py-1 rounded bg-[#16C79A]/15 hover:bg-[#16C79A]/25 text-[#16C79A] text-[11px] font-semibold transition-colors"
                          >
                            Try
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400">{cmd.result}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Exports, Voice Mode & Data Storage */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <FileSpreadsheet className="h-4 w-4 text-[#16C79A]" />
            <span>Excel &amp; PDF Exports</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Click <strong className="text-slate-200">Export</strong> in the top header anytime to
            download a 5-sheet <strong className="text-slate-200">.xlsx</strong> workbook (Summary,
            Shops &amp; Khata, Van Inventory, Transactions, Invoices) or a formatted{' '}
            <strong className="text-slate-200">.pdf</strong> report. Individual customer receipts
            also export as standalone PDFs or printable slips.
          </p>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <Cloud className="h-4 w-4 text-sky-400" />
            <span>Live AI &amp; Demo Fallback</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            When a Gemini API key is configured on the server or in{' '}
            <strong className="text-slate-200">API &amp; Cloud Status</strong>, StockWise runs live
            bilingual speech transcription, structured tool calling, and natural spoken replies.
            Without a key, it automatically switches to a built-in bilingual fallback parser and
            browser speech so every workflow remains usable offline.
          </p>
        </div>

        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <Database className="h-4 w-4 text-amber-300" />
            <span>Local Persistence &amp; Privacy</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            All route shops, products, invoices, and ledger history are saved automatically inside
            your browser&apos;s <strong className="text-slate-200">localStorage</strong> so your data
            stays intact across refreshes. You can export backups anytime or restore the seed demo
            from <strong className="text-slate-200">Shops &amp; Ledgers</strong>.
          </p>
        </div>
      </div>

      {/* Creator Footer */}
      <div className="rounded-xl bg-[#0E1626] border border-white/[0.08] px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">Designed &amp; Developed By</div>
          <div className="font-display text-base font-bold text-white mt-0.5">
            Muhammad Aryan Ali
          </div>
        </div>
        <div className="text-xs text-slate-400">
          StockWise · Voice-First Distribution, Inventory &amp; Khata Copilot
        </div>
      </div>
    </div>
  );
};
