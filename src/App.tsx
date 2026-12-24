import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Mic,
  Store,
  FileText,
  TrendingUp,
  Package,
  Cloud,
  Menu,
  X,
  Truck,
  Download,
  FileSpreadsheet,
  ChevronDown,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import {
  CopilotMessage,
  DistributionState,
  GeminiPipelineStatus,
  NavPage,
  TransactionPreview,
} from './types';
import { createSeedState, STORAGE_KEY } from './engine/seedData';
import { commitTransactionPreview } from './engine/transactionEngine';
import { fetchPipelineStatus } from './services/geminiPipeline';
import { exportStateToExcel, exportStateToPdf } from './utils/exportReports';
import { ApiCloudStatusModal } from './components/ApiCloudStatusModal';
import { InvoiceModal } from './components/InvoiceModal';
import { SplashScreen } from './components/SplashScreen';
import { VoiceCopilotPanel } from './components/VoiceCopilotPanel';
import { DashboardPage } from './pages/DashboardPage';
import { SalesAgentPage } from './pages/SalesAgentPage';
import { ShopsLedgersPage } from './pages/ShopsLedgersPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { InventoryCheckPage } from './pages/InventoryCheckPage';
import { LearnPage } from './pages/LearnPage';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'sales-agent', label: 'Sales Agent (Voice/Chat)', icon: Mic },
  { id: 'shops-ledgers', label: 'Shops & Ledgers', icon: Store },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'recommendations', label: 'Recommendations', icon: TrendingUp },
  { id: 'inventory', label: 'Inventory Check', icon: Package },
  { id: 'learn', label: 'Learn & Guide', icon: BookOpen },
];

const INITIAL_MESSAGES: CopilotMessage[] = [
  {
    id: 'msg_welcome',
    role: 'assistant',
    text: 'Assalam-o-Alaikum! Main StockWise hoon. Aap Roman Urdu, Urdu ya English mein nayi dukan add karne, naya product / van stock load karne, delivery, payment, return ya stock check bol sakte hain. Har entry commit karne se pehle confirmation card dikhaya jayega.',
    timestamp: new Date().toISOString(),
    engineLabel: 'StockWise Deterministic Copilot',
  },
];

function loadInitialState(): DistributionState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DistributionState;
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.shops)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted storage and fall back to seed
  }
  const seed = createSeedState();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // ignore storage errors
  }
  return seed;
}

export default function App() {
  const [state, setState] = useState<DistributionState>(() => loadInitialState());
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<CopilotMessage[]>(INITIAL_MESSAGES);

  const [pipelineStatus, setPipelineStatus] = useState<GeminiPipelineStatus>({
    hasServerKey: false,
    hasRuntimeKey: false,
    mode: 'demo',
    models: {
      transcribe: { id: 'gemini-3.5-transcribe', ready: false, label: 'STT' },
      nlu: { id: 'gemini-3.8-flash', ready: false, label: 'NLU' },
      tts: { id: 'gemini-3.8-flash-tts', ready: false, label: 'TTS' },
    },
  });

  const refreshPipelineStatus = useCallback(async () => {
    const next = await fetchPipelineStatus();
    setPipelineStatus(next);
  }, []);

  useEffect(() => {
    void refreshPipelineStatus();
  }, [refreshPipelineStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [exportMenuOpen]);

  const showExportToast = (message: string) => {
    setExportToast(message);
    window.setTimeout(() => {
      setExportToast((prev) => (prev === message ? null : prev));
    }, 3200);
  };

  const handleExportExcel = () => {
    const file = exportStateToExcel(state);
    setExportMenuOpen(false);
    showExportToast(`Downloaded ${file}`);
  };

  const handleExportPdf = () => {
    const file = exportStateToPdf(state);
    setExportMenuOpen(false);
    showExportToast(`Downloaded ${file}`);
  };

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleTryCommandFromLearn = useCallback((cmd: string) => {
    void navigator.clipboard?.writeText(cmd).catch(() => {});
    setActivePage('sales-agent');
    showExportToast(`Copied command — paste or speak it in Sales Agent`);
  }, []);

  const handleCommitFromCopilot = (messageId: string, adjustedPreview: TransactionPreview) => {
    const committed = commitTransactionPreview(state, adjustedPreview);
    const reconciledPreview: TransactionPreview = {
      ...adjustedPreview,
      stockChanges: committed.transaction.stockChanges,
      creditChange: committed.transaction.creditChange,
    };
    setState(committed.nextState);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? {
              ...m,
              preview: reconciledPreview,
              previewStatus: 'confirmed',
              committedTxId: committed.transaction.id,
              committedInvoiceId: committed.invoice?.id,
            }
          : m
      )
    );
    return {
      confirmationMessage: committed.confirmationMessage,
      ttsText: committed.ttsText,
      invoiceId: committed.invoice?.id,
      txId: committed.transaction.id,
    };
  };

  const handleCancelFromCopilot = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, previewStatus: 'cancelled' } : m))
    );
  };

  const handleDirectCommit = (preview: TransactionPreview) => {
    const committed = commitTransactionPreview(state, preview);
    setState(committed.nextState);
    return { confirmationMessage: committed.confirmationMessage };
  };

  const handleResetDemoData = () => {
    const seed = createSeedState();
    setState(seed);
    setMessages(INITIAL_MESSAGES);
    setActiveInvoiceId(null);
  };

  const activeInvoice = activeInvoiceId
    ? state.invoices.find((inv) => inv.id === activeInvoiceId) ?? null
    : null;

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100 flex">
      <AnimatePresence>
        {showSplash && <SplashScreen onComplete={handleFinishSplash} />}
      </AnimatePresence>

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0E1626] border-r border-white/[0.08] flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex items-center justify-between px-5 py-5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#16C79A] text-[#0B111E]">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display text-base font-bold tracking-tight text-white">
                  StockWise
                </div>
                <div className="text-[11px] text-slate-400">Van &amp; Khata Copilot</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Nav */}
          <nav className="p-3 space-y-1" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileMenuOpen(false);
                    if (item.id === 'sales-agent') setVoiceDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#16C79A] text-[#0B111E] font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: API & Cloud Status */}
        <div className="p-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => setApiModalOpen(true)}
            className="w-full flex items-center justify-between gap-2 rounded-lg bg-[#131C2E] hover:bg-white/[0.06] border border-white/[0.08] px-3.5 py-2.5 text-left transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Cloud className="h-4 w-4 text-[#16C79A] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">API &amp; Cloud Status</div>
                <div className="text-[11px] text-slate-400 truncate">
                  {pipelineStatus.mode === 'live' ? 'Gemini 3.8 Live' : 'Demo NLU Mode'}
                </div>
              </div>
            </div>
            <span
              className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded ${
                pipelineStatus.mode === 'live'
                  ? 'bg-[#16C79A]/15 text-[#16C79A]'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {pipelineStatus.mode === 'live' ? 'Live' : 'Demo'}
            </span>
          </button>
          <div className="mt-2 px-1 text-center text-[11px] text-slate-500">
            Created by <span className="text-slate-300 font-medium">Muhammad Aryan Ali</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 py-3.5 bg-[#0B111E]/95 backdrop-blur border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#131C2E] border border-white/10 text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                {activeNavMeta.label}
              </h1>
              <p className="text-xs text-slate-400 hidden sm:block truncate">
                Distribution Route · PKR Ledger · Deterministic TypeScript Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131C2E] hover:bg-white/[0.07] border border-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-[#16C79A]" />
                <span className="hidden sm:inline">Export</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0E1626] border border-white/15 shadow-2xl overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 border-b border-white/[0.08] text-[11px] text-slate-400">
                    Download full route data (Shops, Khata, Stock, Invoices &amp; Ledger)
                  </div>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs text-slate-100 hover:bg-white/[0.06] transition-colors"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-[#16C79A] shrink-0" />
                    <div>
                      <div className="font-semibold">Download Excel (.xlsx)</div>
                      <div className="text-[11px] text-slate-400">5 structured sheets</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs text-slate-100 hover:bg-white/[0.06] border-t border-white/[0.06] transition-colors"
                  >
                    <FileText className="h-4 w-4 text-sky-400 shrink-0" />
                    <div>
                      <div className="font-semibold">Download PDF (.pdf)</div>
                      <div className="text-[11px] text-slate-400">Formatted printable report</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#131C2E] hover:bg-white/[0.07] border border-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Cloud className="h-3.5 w-3.5 text-[#16C79A]" />
              <span className="hidden md:inline">API &amp; Cloud Status</span>
            </button>

            {activePage !== 'sales-agent' && (
              <button
                type="button"
                onClick={() => setVoiceDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Voice Copilot</span>
              </button>
            )}
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-5 sm:p-6 pb-10 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              state={state}
              onNavigate={setActivePage}
              onOpenInvoice={(id) => setActiveInvoiceId(id)}
              onOpenVoiceDrawer={() => setVoiceDrawerOpen(true)}
            />
          )}

          {activePage === 'sales-agent' && (
            <SalesAgentPage
              state={state}
              pipelineStatus={pipelineStatus}
              messages={messages}
              setMessages={setMessages}
              onCommitPreview={handleCommitFromCopilot}
              onCancelPreview={handleCancelFromCopilot}
              onOpenInvoice={(id) => setActiveInvoiceId(id)}
            />
          )}

          {activePage === 'shops-ledgers' && (
            <ShopsLedgersPage
              state={state}
              onDirectCommit={handleDirectCommit}
              onOpenInvoice={(id) => setActiveInvoiceId(id)}
              onResetDemoData={handleResetDemoData}
            />
          )}

          {activePage === 'invoices' && (
            <InvoicesPage
              state={state}
              onOpenInvoice={(id) => setActiveInvoiceId(id)}
            />
          )}

          {activePage === 'recommendations' && <RecommendationsPage state={state} />}

          {activePage === 'inventory' && (
            <InventoryCheckPage
              state={state}
              onDirectCommit={handleDirectCommit}
              onOpenVoiceDrawer={() => setVoiceDrawerOpen(true)}
            />
          )}

          {activePage === 'learn' && (
            <LearnPage
              onNavigate={setActivePage}
              onTryCommand={handleTryCommandFromLearn}
            />
          )}
        </main>
      </div>

      {/* Floating Voice Copilot Drawer */}
      {voiceDrawerOpen && activePage !== 'sales-agent' && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-[1px]"
          onClick={() => setVoiceDrawerOpen(false)}
        >
          <div
            className="w-full max-w-lg h-full bg-[#0E1626] border-l border-white/10 flex flex-col min-h-0 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
              <span className="text-sm font-semibold text-white">Voice Copilot Drawer</span>
              <button
                type="button"
                onClick={() => setVoiceDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
                aria-label="Close voice drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 p-3 flex flex-col">
              <VoiceCopilotPanel
                state={state}
                pipelineStatus={pipelineStatus}
                messages={messages}
                setMessages={setMessages}
                onCommitPreview={handleCommitFromCopilot}
                onCancelPreview={handleCancelFromCopilot}
                onOpenInvoice={(id) => setActiveInvoiceId(id)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <ApiCloudStatusModal
        isOpen={apiModalOpen}
        onClose={() => setApiModalOpen(false)}
        status={pipelineStatus}
        onRefreshStatus={refreshPipelineStatus}
      />

      <InvoiceModal
        invoice={activeInvoice}
        onClose={() => setActiveInvoiceId(null)}
      />

      {exportToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#0E1626] border border-[#16C79A]/40 px-4 py-3 text-xs font-medium text-[#16C79A] shadow-2xl">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{exportToast}</span>
        </div>
      )}
    </div>
  );
}
