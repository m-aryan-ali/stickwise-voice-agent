import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  Square,
  MessageSquare,
  AlertCircle,
} from 'lucide-react';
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
  'Add product Milk rate 200 stock 50',
  'Restock 20 bread and 10 cake',
  'Add shop Malik Store area Gulberg balance 500',
  'Saleem Dukanwala ne 8 bread aur 3 cake utarey',
  'Saleem ne 500 rupay payment di',
  'Ali Store ne 5 cake wapis kiye',
  'Van mein kitna stock baqi hai?',
  'Aaj ki total sales aur hisab batao',
];

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (e: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (e: { error?: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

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
  const [recordingSec, setRecordingSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [audioLabel, setAudioLabel] = useState<string>('');
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const stopAudioRef = useRef<(() => void) | null>(null);
  const speechRecRef = useRef<SpeechRecInstance | null>(null);
  const liveTranscriptRef = useRef<string>('');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const cleanupRecordingResources = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    setAudioLevel(0);
    setRecordingSec(0);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isProcessing]);

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
      stopAudioRef.current?.();
    };
  }, [cleanupRecordingResources]);

  const playSpeech = async (msgId: string, text: string) => {
    stopAudioRef.current?.();
    setSpeakingId(msgId);
    const { engineLabel, stop } = await synthesizeAndPlaySpeech(
      text,
      () => setSpeakingId(msgId),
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

    setVoiceError('');
    const userMsg: CopilotMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLiveTranscript('');
    setIsProcessing(true);

    try {
      const { parsed, engineLabel } = await parseVoiceOrChatCommand(trimmed, state);
      const resolution = evaluateIntent(state, parsed, trimmed);
      const assistantId = `msg_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      if (resolution.kind === 'preview') {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: resolution.assistantMessage,
            timestamp: new Date().toISOString(),
            engineLabel,
            preview: resolution.preview,
            previewStatus: 'pending',
          },
        ]);
      } else if (resolution.kind === 'read_only') {
        setMessages((prev) => [
          ...prev,
          {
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
          },
        ]);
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
    try {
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
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : 'Transaction commit failed.';
      onCancelPreview(msgId);
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_err_${Date.now()}`,
          role: 'assistant',
          text: `Entry commit nahi ho saki: ${errText}`,
          timestamp: new Date().toISOString(),
          engineLabel: 'Deterministic Guardrail',
        },
      ]);
    }
  };

  const stopVoiceRecording = () => {
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      // No MediaRecorder active (only SpeechRecognition was running)
      const fallbackText = liveTranscriptRef.current.trim();
      cleanupRecordingResources();
      if (fallbackText) {
        void handleSubmitCommand(fallbackText);
      } else {
        setVoiceError('Koi awaz record nahi hui. Dobara mic click karein aur clearly bolein.');
      }
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording) {
      stopVoiceRecording();
      return;
    }

    setVoiceError('');
    setLiveTranscript('');
    liveTranscriptRef.current = '';

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        'Browser microphone API is unavailable in this window. Please open in a standard browser tab or type/use Quick-Test Commands.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Live audio amplitude meter using Web Audio API
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteTimeDomainData(dataArray);
          let peak = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const amp = Math.abs(dataArray[i] - 128) / 128;
            if (amp > peak) peak = amp;
          }
          setAudioLevel(Math.min(100, Math.round(peak * 220)));
          rafRef.current = requestAnimationFrame(updateMeter);
        };
        updateMeter();
      } catch {
        // meter optional
      }

      // Parallel Web Speech Recognition for live interim preview & Demo fallback
      const Win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecInstance;
        webkitSpeechRecognition?: new () => SpeechRecInstance;
      };
      const SpeechRecCtor = Win.SpeechRecognition || Win.webkitSpeechRecognition;
      if (SpeechRecCtor) {
        try {
          const rec = new SpeechRecCtor();
          rec.lang = 'en-PK';
          rec.continuous = true;
          rec.interimResults = true;
          rec.maxAlternatives = 1;
          rec.onresult = (event) => {
            let full = '';
            for (let i = 0; i < event.results.length; i++) {
              full += event.results[i][0].transcript + ' ';
            }
            const clean = full.trim();
            liveTranscriptRef.current = clean;
            setLiveTranscript(clean);
          };
          rec.onerror = () => {
            // MediaRecorder still captures audio for Gemini STT!
          };
          rec.onend = () => {
            // handled when user stops
          };
          speechRecRef.current = rec;
          rec.start();
        } catch {
          // ignore if SpeechRecognition fails to start
        }
      }

      // Start MediaRecorder for reliable audio blob capture
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const capturedFallback = liveTranscriptRef.current.trim();
        const blobMime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobMime });
        cleanupRecordingResources();

        if (pipelineStatus.mode === 'live' && blob.size > 300) {
          setIsProcessing(true);
          try {
            const base64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                resolve(dataUrl.split(',')[1] ?? '');
              };
              reader.onerror = () => reject(new Error('Failed to read recorded audio'));
              reader.readAsDataURL(blob);
            });

            if (base64) {
              const { transcript } = await transcribeAudioCommand(base64, blobMime, state);
              setIsProcessing(false);
              const finalCmd = transcript.trim() || capturedFallback;
              if (finalCmd) {
                void handleSubmitCommand(finalCmd);
                return;
              }
              setVoiceError('Audio captured, lekin speech detect nahi hui. Dobara clearly bolein.');
              return;
            }
          } catch (err: unknown) {
            setIsProcessing(false);
            if (capturedFallback) {
              void handleSubmitCommand(capturedFallback);
              return;
            }
            const msg = err instanceof Error ? err.message : 'Transcription error';
            setVoiceError(`Audio transcription failed: ${msg}`);
            return;
          }
        }

        setIsProcessing(false);
        if (capturedFallback) {
          void handleSubmitCommand(capturedFallback);
        } else {
          setVoiceError(
            pipelineStatus.mode === 'live'
              ? 'Recording too short or empty. Click mic, speak clearly, then click Stop.'
              : 'Live SpeechRecognition browser mein available nahi ya silence thi. API & Cloud Status mein Gemini key lagayein ya neeche commands click/type karein.'
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err: unknown) {
      cleanupRecordingResources();
      setIsRecording(false);
      const msg = err instanceof Error ? err.message : 'Permission denied';
      setVoiceError(
        `Microphone access failed (${msg}). Browser address bar mein Microphone "Allow" karein ya neeche command type karein.`
      );
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#131C2E] rounded-xl border border-white/[0.08] overflow-hidden">
      {/* Header Bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-[#0E1626]">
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
              {pipelineStatus.mode === 'live' ? 'Gemini STT + NLU Active' : 'Demo NLU Active'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void toggleVoiceRecording()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              isRecording
                ? 'bg-rose-500 text-white'
                : 'bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E]'
            }`}
          >
            {isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            <span>{isRecording ? 'Stop' : 'Speak'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              autoSpeak
                ? 'bg-[#16C79A]/15 text-[#16C79A]'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
            title="Toggle spoken voice replies"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{autoSpeak ? 'Voice On' : 'Muted'}</span>
          </button>
        </div>
      </div>

      {/* Active Recording Meter Banner */}
      {isRecording && (
        <div className="shrink-0 px-4 py-3 bg-rose-500/10 border-b border-rose-500/25 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-xs font-semibold text-rose-200">
                Listening... Speak in Roman Urdu / Urdu / English ({recordingSec}s)
              </span>
            </div>
            <button
              type="button"
              onClick={stopVoiceRecording}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold transition-colors shrink-0"
            >
              <Square className="h-3 w-3" />
              Stop &amp; Send
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#16C79A] transition-all duration-75"
              style={{ width: `${Math.max(8, audioLevel)}%` }}
            />
          </div>

          {liveTranscript && (
            <div className="text-xs text-slate-200 italic truncate">
              Heard: &ldquo;{liveTranscript}&rdquo;
            </div>
          )}
        </div>
      )}

      {/* Voice Error Notice */}
      {voiceError && (
        <div className="shrink-0 flex items-start justify-between gap-2 px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/25 text-xs text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{voiceError}</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceError('')}
            className="text-amber-300 hover:text-white shrink-0 font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Audio Playback Bar */}
      {speakingId && (
        <div className="shrink-0 flex items-center justify-between px-4 py-2 bg-[#16C79A]/10 border-b border-[#16C79A]/20 text-xs">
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
        className={`flex-1 min-h-0 overflow-y-auto p-4 space-y-4 ${
          compact ? 'max-h-[380px]' : ''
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
            <span>Transcribing &amp; parsing Roman Urdu / English entities...</span>
          </div>
        )}
      </div>

      {/* Quick Test Chips */}
      <div className="shrink-0 px-4 py-2 border-t border-white/[0.06] bg-[#0E1626]/60">
        <div className="text-[11px] text-slate-400 mb-1.5">Quick-Test Commands</div>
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
        className="shrink-0 flex items-center gap-2 p-3 border-t border-white/[0.08] bg-[#0E1626]"
      >
        <button
          type="button"
          onClick={() => void toggleVoiceRecording()}
          className={`flex h-10 px-3 shrink-0 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
            isRecording
              ? 'bg-rose-500/20 border-rose-500 text-rose-200'
              : 'bg-[#131C2E] border-white/10 text-[#16C79A] hover:bg-[#16C79A]/15'
          }`}
          title={isRecording ? 'Stop & Send Voice' : 'Click to Speak Voice Command'}
          aria-label={isRecording ? 'Stop Voice Recording' : 'Start Voice Recording'}
        >
          {isRecording ? (
            <>
              <MicOff className="h-4 w-4" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Speak</span>
            </>
          )}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Type message ("Add product Milk rate 200 stock 50", "Restock 20 bread", or sale)...'
          className="flex-1 min-w-0 rounded-lg bg-[#131C2E] border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#16C79A] focus:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || isProcessing}
          className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg bg-[#16C79A] hover:bg-[#14B8A6] text-[#0B111E] text-sm font-semibold transition-colors shrink-0 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
};
