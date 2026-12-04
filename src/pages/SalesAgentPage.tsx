import React from 'react';
import { Package, Store, ShieldCheck } from 'lucide-react';
import {
  CopilotMessage,
  DistributionState,
  GeminiPipelineStatus,
  TransactionPreview,
} from '../types';
import { VoiceCopilotPanel } from '../components/VoiceCopilotPanel';
import { formatPkr } from '../utils/formatters';

interface SalesAgentPageProps {
  state: DistributionState;
  pipelineStatus: GeminiPipelineStatus;
  messages: CopilotMessage[];
  setMessages: React.Dispatch<React.SetStateAction<CopilotMessage[]>>;
  onCommitPreview: (
    messageId: string,
    preview: TransactionPreview
  ) => { confirmationMessage: string; ttsText: string; invoiceId?: string; txId: string };
  onCancelPreview: (messageId: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
}

export const SalesAgentPage: React.FC<SalesAgentPageProps> = ({
  state,
  pipelineStatus,
  messages,
  setMessages,
  onCommitPreview,
  onCancelPreview,
  onOpenInvoice,
}) => {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Voice & Chat Copilot Workspace */}
      <div className="xl:col-span-8 flex flex-col h-[calc(100vh-8.5rem)] min-h-[460px] max-h-[760px]">
        <VoiceCopilotPanel
          state={state}
          pipelineStatus={pipelineStatus}
          messages={messages}
          setMessages={setMessages}
          onCommitPreview={onCommitPreview}
          onCancelPreview={onCancelPreview}
          onOpenInvoice={onOpenInvoice}
        />
      </div>

      {/* Live Context Side Panels */}
      <div className="xl:col-span-4 space-y-5">
        {/* Live Van Catalog */}
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#16C79A]" />
              <h3 className="text-sm font-semibold text-white">Live Van Catalog</h3>
            </div>
            <span className="text-xs text-slate-400">{state.products.length} SKUs</span>
          </div>

          <div className="space-y-3">
            {state.products.map((prod) => {
              const pct = Math.min(100, Math.round((prod.vanStock / prod.startingStock) * 100));
              const low = prod.vanStock <= prod.lowStockThreshold;
              return (
                <div
                  key={prod.id}
                  className="rounded-lg bg-[#0E1626] border border-white/[0.06] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-white">{prod.name}</div>
                      <div className="text-xs text-slate-400 font-mono">
                        {prod.sku} · {formatPkr(prod.ratePkr)}/unit
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className={`text-base font-bold ${low ? 'text-amber-300' : 'text-[#16C79A]'}`}>
                        {prod.vanStock}
                      </div>
                      <div className="text-[11px] text-slate-400">of {prod.startingStock}</div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        low ? 'bg-amber-400' : 'bg-[#16C79A]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Route Shop Balances */}
        <div className="rounded-xl bg-[#131C2E] border border-white/[0.08] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-[#16C79A]" />
              <h3 className="text-sm font-semibold text-white">Route Shop Balances</h3>
            </div>
            <span className="text-xs text-slate-400">{state.shops.length} Shops</span>
          </div>

          <div className="space-y-2.5">
            {state.shops.map((shop) => (
              <div
                key={shop.id}
                className="flex items-center justify-between rounded-lg bg-[#0E1626] border border-white/[0.06] px-3.5 py-3"
              >
                <div>
                  <div className="text-sm font-medium text-white">{shop.name}</div>
                  <div className="text-xs text-slate-400">{shop.area}</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-sm font-semibold ${
                      shop.creditBalancePkr > 0 ? 'text-amber-300' : 'text-[#16C79A]'
                    }`}
                  >
                    {formatPkr(shop.creditBalancePkr)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {shop.creditBalancePkr > 0
                      ? 'Receivable'
                      : shop.creditBalancePkr < 0
                      ? 'Advance'
                      : 'Settled'}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-[#0E1626]/70 border border-white/[0.05] p-3 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-[#16C79A] shrink-0 mt-0.5" />
            <span>
              All voice commands open an interactive confirmation card with exact PKR rates before
              modifying van stock or khata.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
