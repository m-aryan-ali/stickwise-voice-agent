import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, Square, MessageSquare } from 'lucide-react';
import {
  CopilotMessage,
  DistributionState,
  GeminiPipelineStatus,
  TransactionPreview,
} from '../types';
import { evaluateIntent } from '../engine/transactionEngine';
import {
  parseVoiceOrChatCommand,
  synthesizeAndPlaySpeech,
  transcribeAudioCommand,
} from '../services/geminiPipeline';
import { TransactionConfirmCard } from './TransactionConfirmCard';

interface VoiceCopilotPanelProps {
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
  compact?: boolean;
}

const QUICK_PROMPTS = [
  'Saleem Dukanwala ne 8 bread aur 3 cake utarey',
  'Saleem ne 500 rupay payment di',
  'Ali Store ne 5 cake wapis kiye',
  'Van mein kitna stock baqi hai?',
  'Aaj ki total sales aur hisab batao',
];

export const VoiceCopilotPanel: React.FC<VoiceCopilotPanelProps> = ({
  state,
  pipelineStatus,
  messages,
  setMessages,
  onCommitPreview,
  onCancelPreview,
  onOpenInvoice,
  compact = false,
}) => {
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [audioLabel, setAudioLabel] = useState<string>('');
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const stopAudioRef = useRef<(() => void) | null>(null);
  const speechRecRef = useRef<unknown>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isProcessing]);

  const playSpeech = async (msgId: string, text: string) => {
    stopAudioRef.current?.();
    setSpeakingId(msgId);
    const { engineLabel, stop } = await synthesizeAndPlaySpeech(
      text,
      () => {
        setSpeakingId(msgId);
      },
      () => {
        setSpeakingId((prev) => (prev === msgId ? null : prev));
        setAudioLabel('');
      }
    );
    setAudioLabel(engineLabel);
    stopAudioRef.current = stop;
  };

  const stopSpeech = () => {
    stopAudioRef.current?.();
    setSpeakingId(null);
    setAudioLabel('');
  };

  const handleSubmitCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed || isProcessing) return;

    const userMsg: CopilotMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsProcessing(true);

    try {
      const { parsed, engineLabel } = await parseVoiceOrChatCommand(trimmed, state);
      const resolution = evaluateIntent(state, parsed, trimmed);

      const assistantId = `msg_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      if (resolution.kind === 'preview') {
        const assistantMsg: CopilotMessage = {
          id: assistantId,
          role: 'assistant',
          text: resolution.assistantMessage,
          timestamp: new Date().toISOString(),
          engineLabel,
          preview: resolution.preview,
          previewStatus: 'pending',
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else if (resolution.kind === 'read_only') {
        const assistantMsg: CopilotMessage = {
          id: assistantId,
          role: 'assistant',
          text: resolution.assistantMessage,
          timestamp: new Date().toISOString(),
          engineLabel,
          ttsPromptText: resolution.ttsPromptText,
          readOnlyCard: {
            title: resolution.title,
            rows: resolution.rows,
          },
        };
        setMessages((prev) => [...prev, assistantMsg]);
        if (autoSpeak) {
          void playSpeech(assistantId, resolution.ttsPromptText);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: resolution.assistantMessage,
            timestamp: new Date().toISOString(),
            engineLabel,
          },
        ]);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirm = (msgId: string, adjustedPreview: TransactionPreview) => {
    const result = onCommitPreview(msgId, adjustedPreview);
    const confirmMsgId = `msg_c_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: confirmMsgId,
        role: 'assistant',
        text: result.confirmationMessage,
        timestamp: new Date().toISOString(),
        ttsPromptText: result.ttsText,
        committedTxId: result.txId,
        committedInvoiceId: result.invoiceId,
      },
    ]);
    if (autoSpeak) {
      void playSpeech(confirmMsgId, result.ttsText);
    }
  };

  const startVoiceRecording = async () => {
    if (isRecording) {
      // Stop recording
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      const rec = speechRecRef.current as { stop?: () => void } | null;
      rec?.stop?.();
      setIsRecording(false);
      return;
    }

    // If Live Gemini STT is available, use MediaRecorder -> gemini-3.5-transcribe
    if (pipelineStatus.mode === 'live' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';
        const recorder = new MediaRecorder(stream, { mimeType });
        audioChunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, { type: mimeType });
          const reader = new FileReader();
          reader.onloadend = async () => {
            const dataUrl = reader.result as string;
            const base64 = dataUrl.split(',')[1];
            if (!base64) return;
            setIsProcessing(true);
            try {
              const { transcript } = await transcribeAudioCommand(base64, mimeType, state);
              if (transcript) {
                setIsProcessing(false);
                void handleSubmitCommand(transcript);
              } else {
                setIsProcessing(false);
              }
            } catch {
              setIsProcessing(false);
            }
          };
          reader.readAsDataURL(blob);
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
        return;
      } catch {
        // Fall through to Web Speech API if mic denied or unavailable
      }
    }

    // Browser Web Speech Recognition fallback for Zero-Key Demo Mode
    const Win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRecCtor = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (SpeechRecCtor) {
      const rec = new SpeechRecCtor();
      rec.lang = 'en-PK';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        setIsRecording(false);
        if (transcript.trim()) {
          void handleSubmitCommand(transcript);
        }
      };
      rec.onerror = () => setIsRecording(false);
      rec.onend = () => setIsRecording(false);
      speechRecRef.current = rec;
      setIsRecording(true);
      rec.start();
      return;
    }

    // Graceful message if browser blocks microphone inside iframe
    setMessages((prev) => [
      ...prev,
      {
        id: `msg_mic_${Date.now()}`,
        role: 'assistant',
        text: 'Microphone access browser/iframe mein available nahi hai. Neeche quick-test Roman Urdu chips click karein ya command type karein.',
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  return (
    <div className="flex flex-col h-full bg-[#131C2E] rounded-xl border border-white/[0.08] overflow-hidden">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-[#0E1626]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#16C79A]/15 text-[#16C79A]">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">
              Bilingual Voice &amp; Chat Copilot
            </h3>
            <p className="text-xs text-slate-400 truncate">
              Roman Urdu · Urdu · English ·{' '}
              {pipelineStatus.mode === 'live' ? 'Gemini 3.8 Active' : 'Demo NLU Active'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAutoSpeak((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 ${
            autoSpeak
              ? 'bg-[#16C79A]/15 text-[#16C79A]'
              : 'bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          <Volume2 className="h-3.5 w-3.5" />
          {autoSpeak ? 'Voice On' : 'Muted'}
        </button>
      </div>

      {/* Audio Playback Bar */}
      {speakingId && (
        <div className="flex items-center justify-between px-4 py-2 bg-[#16C79A]/10 border-b border-[#16C79A]/20 text-xs">
          <div className="flex items-center gap-2 text-[#16C79A] font-medium">
            <Volume2 className="h-3.5 w-3.5" />
            <span>Playing Confirmation Audio</span>
            {audioLabel && <span className="text-slate-400 font-mono">· {audioLabel}</span>}
          </div>
          <button
            type="button"
            onClick={stopSpeech}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <Square className="h-3 w-3" />
            Stop
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto p-4 space-y-4 ${
          compact ? 'max-h-[420px]' : 'min-h-[360px]'
        }`}
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[#16C79A] text-[#0B111E] font-medium'
                    : 'bg-[#0E1626] border border-white/[0.08] text-slate-100'
                }`}
              >
                <p>{msg.text}</p>

                {msg.readOnlyCard && (
                  <div className="mt-3 rounded-lg bg-[#131C2E] border border-white/[0.08] divide-y divide-white/[0.05]">
                    <div className="px-3 py-2 text-xs font-semibold text-[#16C79A]">
                      {msg.readOnlyCard.title}
                    </div>
                    {msg.readOnlyCard.rows.map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-4 px-3 py-2 text-xs"
                      >
                        <span className="text-slate-400">{row.label}</span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            row.highlight ? 'text-[#16C79A]' : 'text-white'
                          }`}
                        >
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.preview && (
                  <TransactionConfirmCard
                    preview={msg.preview}
                    status={msg.previewStatus ?? 'pending'}
                    committedTxId={msg.committedTxId}
                    committedInvoiceId={msg.committedInvoiceId}
                    onConfirm={(adj) => handleConfirm(msg.id, adj)}
                    onCancel={() => onCancelPreview(msg.id)}
                    onOpenInvoice={onOpenInvoice}
                  />
                )}

                {!isUser && (msg.ttsPromptText || msg.engineLabel) && (
                  <div className="mt-2.5 flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
                    <span>{msg.engineLabel ?? 'StockWise Engine'}</span>
                    {msg.ttsPromptText && (
                      <button
                        type="button"
                        onClick={() => playSpeech(msg.id, msg.ttsPromptText!)}
                        className="inline-flex items-center gap-1 text-[#16C79A] hover:text-[#14B8A6] font-medium"
                      >
                        <Volume2 className="h-3 w-3" />
                        Replay Voice
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isProcessing && (
          <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
            <Sparkles className="h-3.5 w-3.5 text-[#16C79A]" />
            <span>Parsing Roman Urdu / English entities...</span>
          </div>
        )}
      </div>

      {/* Quick Test Chips */}
      <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#0E1626]/60">
        <div className="text-[11px] text-slate-400 mb-2">Quick-Test Commands</div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void handleSubmitCommand(prompt)}
              disabled={isProcessing}
              className="whitespace-nowrap shrink-0 rounded-lg bg-[#131C2E] hover:bg-white/10 border border-white/[0.08] px-3 py-1.5 text-xs text-slate-200 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Input + Push-to-Talk Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmitCommand(input);
        }}
        className="flex items-center gap-2 p-3 border-t border-white/[0.08] bg-[#0E1626]"
      >
        <button
          type="button"
          onClick={() => void startVoiceRecording()}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            isRecording
              ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
              : 'bg-[#131C2E] border-white/10 text-[#16C79A] hover:bg-[#16C79A]/15'
          }`}
          title={isRecording ? 'Stop Recording' : 'Push-to-Talk Voice Command'}
          aria-label={isRecording ? 'Stop Recording' : 'Start Voice Recording'}
        >
          {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Bolein ya likhein: "Saleem Dukanwala ne 8 bread aur 3 cake utarey"'
          className="flex-1 rounded-lg bg-[#131C2E] border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || isProcessing}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-sm font-semibold transition-colors shrink-0 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
