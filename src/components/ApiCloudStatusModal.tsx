import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, KeyRound, ShieldCheck, Trash2, Volume2, Mic, Cpu, X } from 'lucide-react';
import { GeminiPipelineStatus } from '../types';
import { getStoredGeminiKey, saveStoredGeminiKey } from '../services/geminiPipeline';

interface ApiCloudStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: GeminiPipelineStatus;
  onRefreshStatus: () => Promise<void>;
}

export const ApiCloudStatusModal: React.FC<ApiCloudStatusModalProps> = ({
  isOpen,
  onClose,
  status,
  onRefreshStatus,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setApiKeyInput(getStoredGeminiKey());
      setSavedNotice('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsRefreshing(true);
    saveStoredGeminiKey(apiKeyInput);
    await onRefreshStatus();
    setIsRefreshing(false);
    setSavedNotice(
      apiKeyInput.trim()
        ? 'Runtime Gemini API key saved locally. Live pipeline active.'
        : 'Key cleared. Switched to Zero-Key Bilingual Demo Mode.'
    );
  };

  const handleClear = async () => {
    setIsRefreshing(true);
    setApiKeyInput('');
    saveStoredGeminiKey('');
    await onRefreshStatus();
    setIsRefreshing(false);
    setSavedNotice('Runtime key removed. Running in Zero-Key Demo Mode.');
  };

  const pipelineCards = [
    {
      icon: Mic,
      model: status.models.transcribe.id,
      title: 'Speech-to-Text (Bilingual)',
      detail: 'mode="smart" · Roman Urdu, Urdu & English with live Shop/SKU vocabulary hints',
      ready: status.models.transcribe.ready,
    },
    {
      icon: Cpu,
      model: status.models.nlu.id,
      title: 'NLU Entity & Intent Parser',
      detail:
        'JSON Schema function calling for record_sale, record_payment, record_return, check_stock, check_shop_balance, daily_summary, reverse_transaction',
      ready: status.models.nlu.ready,
    },
    {
      icon: Volume2,
      model: status.models.tts.id,
      title: 'Spoken Bill Confirmation (TTS)',
      detail: 'Bilingual Urdu / Roman Urdu spoken bill and khata confirmations',
      ready: status.models.tts.ready,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl bg-[#0E1626] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#16C79A]/15 text-[#16C79A]">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 id="api-modal-title" className="text-base font-semibold text-white">
                API &amp; Cloud Status
              </h2>
              <p className="text-xs text-slate-400">
                Gemini AI Pipeline · Deterministic Arithmetic Guardrail
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="flex items-center justify-between rounded-lg bg-[#131C2E] border border-white/[0.08] px-4 py-3">
            <div>
              <p className="text-sm font-medium text-white">
                Active Execution Mode:{' '}
                <span className={status.mode === 'live' ? 'text-[#16C79A]' : 'text-amber-400'}>
                  {status.mode === 'live' ? 'Live Gemini Pipeline' : 'Zero-Key Demo NLU Mode'}
                </span>
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {status.hasServerKey
                  ? 'Server environment GEMINI_API_KEY detected.'
                  : status.hasRuntimeKey
                  ? 'Using runtime Gemini key from browser storage.'
                  : 'No API key set — smart Roman Urdu/English Demo NLU + SpeechSynthesis active.'}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                status.mode === 'live'
                  ? 'bg-[#16C79A]/15 text-[#16C79A]'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {status.mode === 'live' ? 'Live Ready' : 'Demo Ready'}
            </span>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-400">Pipeline Models</h3>
            {pipelineCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.model}
                  className="flex items-start justify-between gap-4 rounded-lg bg-[#131C2E] border border-white/[0.08] p-3.5"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-[#16C79A]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-white">{card.title}</span>
                        <span className="font-mono text-xs text-[#16C79A]">{card.model}</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{card.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded ${
                      card.ready
                        ? 'bg-[#16C79A]/15 text-[#16C79A]'
                        : 'bg-slate-700/60 text-slate-300'
                    }`}
                  >
                    {card.ready ? 'Live' : 'Fallback'}
                  </span>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSave} className="space-y-3 pt-1">
            <label htmlFor="gemini-runtime-key" className="block text-xs font-medium text-slate-300">
              Runtime Google Gemini API Key (Optional — stored in localStorage)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="gemini-runtime-key"
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIzaSy... (leave blank for Demo Mode)"
                  className="w-full rounded-lg bg-[#131C2E] border border-white/10 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isRefreshing}
                className="px-4 py-2.5 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {isRefreshing ? 'Saving...' : 'Save Key'}
              </button>
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={isRefreshing}
                  className="p-2.5 rounded-lg bg-white/5 hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border border-white/10 transition-colors"
                  title="Clear runtime key"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {savedNotice && (
              <p className="text-xs text-[#16C79A] flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {savedNotice}
              </p>
            )}
          </form>

          <div className="rounded-lg bg-[#131C2E]/70 border border-white/[0.06] px-4 py-3 text-xs text-slate-400 leading-relaxed">
            <strong className="text-slate-200">Deterministic Safety:</strong> Gemini parses natural
            language entities only. All PKR totals, van stock checks, khata balances, and invoice
            numbers are computed deterministically in TypeScript and require your confirmation before
            committing.
          </div>
        </div>
      </div>
    </div>
  );
};
