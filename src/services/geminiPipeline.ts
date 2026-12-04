import { GEMINI_KEY_STORAGE } from '../engine/seedData';
import { parseWithDemoFallback } from '../engine/demoNluFallback';
import { DistributionState, GeminiPipelineStatus, ParsedIntent } from '../types';

export function getStoredGeminiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveStoredGeminiKey(key: string): void {
  try {
    if (key.trim()) {
      localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const runtimeKey = getStoredGeminiKey();
  if (runtimeKey) {
    headers['x-gemini-api-key'] = runtimeKey;
  }
  return headers;
}

export async function fetchPipelineStatus(): Promise<GeminiPipelineStatus> {
  try {
    const res = await fetch('/api/gemini/status', {
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      return (await res.json()) as GeminiPipelineStatus;
    }
  } catch {
    // fallback offline status
  }
  const hasRuntimeKey = Boolean(getStoredGeminiKey());
  return {
    hasServerKey: false,
    hasRuntimeKey,
    mode: hasRuntimeKey ? 'live' : 'demo',
    models: {
      transcribe: {
        id: 'gemini-3.5-transcribe',
        ready: hasRuntimeKey,
        label: 'Bilingual Urdu/English STT (mode="smart")',
      },
      nlu: {
        id: 'gemini-3.8-flash',
        ready: hasRuntimeKey,
        label: 'Structured Function Calling Entity Parser',
      },
      tts: {
        id: 'gemini-3.8-flash-tts',
        ready: hasRuntimeKey,
        label: 'Bilingual Roman Urdu Spoken Confirmations',
      },
    },
  };
}

export async function transcribeAudioCommand(
  audioBase64: string,
  mimeType: string,
  state: DistributionState
): Promise<{ transcript: string; engine: string }> {
  const vocabularyHints = [
    ...state.shops.flatMap((s) => [s.name, s.area, ...s.aliases]),
    ...state.products.flatMap((p) => [p.name, p.sku, ...p.aliases]),
    'utarey',
    'rupay',
    'payment',
    'wapis',
    'baqi',
    'hisab',
  ];

  const res = await fetch('/api/gemini/transcribe', {
    method: 'POST',
    headers: buildAuthHeaders(),
    body: JSON.stringify({ audioBase64, mimeType, vocabularyHints }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
    throw new Error(data.code === 'NO_KEY' ? 'NO_KEY' : data.error || 'Transcription error');
  }

  const data = (await res.json()) as { transcript: string; modelUsed: string };
  return {
    transcript: data.transcript,
    engine: data.modelUsed,
  };
}

export async function parseVoiceOrChatCommand(
  utterance: string,
  state: DistributionState
): Promise<{ parsed: ParsedIntent; engineLabel: string }> {
  // Check if live key is present either in runtime storage or server
  try {
    const res = await fetch('/api/gemini/parse', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        utterance,
        shops: state.shops.map((s) => ({
          name: s.name,
          area: s.area,
          aliases: s.aliases,
        })),
        products: state.products.map((p) => ({
          name: p.name,
          sku: p.sku,
          aliases: p.aliases,
        })),
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { parsed: ParsedIntent; modelUsed: string };
      return {
        parsed: data.parsed,
        engineLabel: `Gemini (${data.modelUsed})`,
      };
    }
  } catch {
    // Fall back seamlessly to local deterministic bilingual parser
  }

  const fallbackParsed = parseWithDemoFallback(utterance, state);
  return {
    parsed: fallbackParsed,
    engineLabel: 'Demo NLU (Bilingual Fallback)',
  };
}

export async function synthesizeAndPlaySpeech(
  text: string,
  onStart?: () => void,
  onEnd?: () => void
): Promise<{ engineLabel: string; stop: () => void }> {
  // Try Gemini 3.8 Flash TTS via server first if key exists
  try {
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ text }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        audioBase64: string;
        mimeType: string;
        modelUsed: string;
      };
      const audio = new Audio(`data:${data.mimeType};base64,${data.audioBase64}`);
      onStart?.();
      audio.onended = () => onEnd?.();
      audio.onerror = () => onEnd?.();
      await audio.play();
      return {
        engineLabel: data.modelUsed,
        stop: () => {
          audio.pause();
          audio.currentTime = 0;
          onEnd?.();
        },
      };
    }
  } catch {
    // Fall back seamlessly to Web Speech API
  }

  // Zero-key browser SpeechSynthesis fallback
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /ur|hi|en-IN|en-GB/i.test(v.lang)) ?? voices[0];
    if (preferred) utterance.voice = preferred;
    utterance.rate = 1.0;
    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    onStart?.();
    window.speechSynthesis.speak(utterance);

    return {
      engineLabel: 'Browser SpeechSynthesis',
      stop: () => {
        window.speechSynthesis.cancel();
        onEnd?.();
      },
    };
  }

  onEnd?.();
  return {
    engineLabel: 'Text Only',
    stop: () => onEnd?.(),
  };
}
