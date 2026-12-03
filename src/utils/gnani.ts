// Gnani Sovereign AI Service for CropRoute AI
// Connects frontend to Netlify Functions proxying Gnani Prisma v3.0 (STT) and Timbre v2.5 (TTS)
// Features: Client audio caching, rate limiting, and telemetry metrics for judges.

import { normalizeForTTS, TTSLanguage } from './textNormalization';
import { convertBlobToWav } from './audioUtils';

export interface GnaniTelemetry {
  ttsModel: string;
  ttsVoice: string;
  ttsLanguage: string;
  ttsLatencyMs: number | null;
  ttsStatus: 'idle' | 'calling' | 'playing' | 'fallback' | 'error';
  ttsCount: number;
  maxTtsCount: number;

  sttModel: string;
  sttLanguageHint: string;
  sttDetectedLanguage: string | null;
  sttLatencyMs: number | null;
  sttStatus: 'idle' | 'recording' | 'transcribing' | 'success' | 'error';
  sttCount: number;
  maxSttCount: number;
  lastTranscript: string | null;
  lastErrorMessage: string | null;
}

// Generate unique session identifier per browser session
function getSessionId(): string {
  if (typeof window === 'undefined') return 'session_default';
  let sid = sessionStorage.getItem('croproute_gnani_session');
  if (!sid) {
    sid = 'gnani_session_' + Math.random().toString(36).substring(2, 10);
    sessionStorage.setItem('croproute_gnani_session', sid);
  }
  return sid;
}

// Client-side telemetry state
const telemetryState: GnaniTelemetry = {
  ttsModel: 'timbre-v2.5',
  ttsVoice: 'Nalini',
  ttsLanguage: 'kn-IN',
  ttsLatencyMs: null,
  ttsStatus: 'idle',
  ttsCount: 0,
  maxTtsCount: 20,

  sttModel: 'prisma-v3.0',
  sttLanguageHint: 'indic-auto (with KA keyterms)',
  sttDetectedLanguage: null,
  sttLatencyMs: null,
  sttStatus: 'idle',
  sttCount: 0,
  maxSttCount: 50,
  lastTranscript: null,
  lastErrorMessage: null
};

// Subscriber listeners for UI updates
const telemetryListeners = new Set<(t: GnaniTelemetry) => void>();

function notifyListeners() {
  const snapshot = { ...telemetryState };
  telemetryListeners.forEach((l) => l(snapshot));
}

export function getGnaniTelemetry(): GnaniTelemetry {
  return { ...telemetryState };
}

export function subscribeGnaniTelemetry(listener: (t: GnaniTelemetry) => void): () => void {
  telemetryListeners.add(listener);
  listener({ ...telemetryState });
  return () => {
    telemetryListeners.delete(listener);
  };
}

// In-memory audio cache for identical sentences in current session
const audioCache = new Map<string, string>();
let currentAudioElement: HTMLAudioElement | null = null;

/**
 * Stops all audio playback (Gnani Timbre audio)
 */
export function stopGnaniAudio(): void {
  if (currentAudioElement) {
    currentAudioElement.pause();
    currentAudioElement.currentTime = 0;
    currentAudioElement = null;
  }
  telemetryState.ttsStatus = 'idle';
  notifyListeners();
}

/**
 * Synthesizes and plays speech using Gnani Timbre v2.5 (Nalini voice).
 * Automatically normalizes numbers, currencies, and temperatures.
 * Uses sovereign Gnani AI audio synthesis exclusively.
 */
export async function playGnaniTTS(options: {
  text: string;
  language?: TTSLanguage;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: unknown) => void;
}): Promise<{ isGnani: boolean; audioUrl?: string }> {
  stopGnaniAudio();

  const { text, language = 'kn-IN', onStart, onEnd, onError } = options;
  if (!text || text.trim() === '') {
    return { isGnani: false };
  }

  // 1. Text Normalization step (Gnani Text Normalization Guide)
  const normalizedText = normalizeForTTS(text, language);
  const cacheKey = `${language}:${normalizedText.trim()}`;

  telemetryState.ttsLanguage = language;
  telemetryState.ttsStatus = 'calling';
  notifyListeners();

  // Check client audio cache
  if (audioCache.has(cacheKey)) {
    const cachedUrl = audioCache.get(cacheKey)!;
    playAudioUrl(cachedUrl, onStart, onEnd, onError);
    telemetryState.ttsStatus = 'playing';
    notifyListeners();
    return { isGnani: true, audioUrl: cachedUrl };
  }

  // Check session rate limit (max 20 calls)
  if (telemetryState.ttsCount >= telemetryState.maxTtsCount) {
    console.warn('[Gnani TTS] Session limit reached (20 calls).');
    telemetryState.ttsStatus = 'error';
    telemetryState.lastErrorMessage = 'Session limit reached (20 calls).';
    notifyListeners();
    onError?.(new Error('Gnani TTS session limit reached'));
    return { isGnani: false };
  }

  try {
    const startTime = Date.now();
    const res = await fetch('/.netlify/functions/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-ID': getSessionId()
      },
      body: JSON.stringify({
        text: normalizedText,
        language: language,
        speed: 1.0,
        sessionId: getSessionId()
      })
    });

    const elapsed = Date.now() - startTime;
    telemetryState.ttsLatencyMs = elapsed;

    if (!res.ok) {
      throw new Error(`TTS server returned status ${res.status}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('audio')) {
      throw new Error(`Expected audio, received ${contentType}`);
    }

    const blob = await res.blob();
    const audioUrl = URL.createObjectURL(blob);
    audioCache.set(cacheKey, audioUrl);

    telemetryState.ttsCount += 1;
    telemetryState.ttsStatus = 'playing';
    notifyListeners();

    playAudioUrl(audioUrl, onStart, onEnd, onError);
    return { isGnani: true, audioUrl };
  } catch (err) {
    console.warn('[Gnani TTS] Error calling Timbre TTS:', err);
    telemetryState.ttsStatus = 'error';
    telemetryState.lastErrorMessage = `Timbre TTS unavailable: ${(err as Error).message}.`;
    notifyListeners();
    onError?.(err);
    return { isGnani: false };
  }
}

function playAudioUrl(
  url: string,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (err: unknown) => void
) {
  const audio = new Audio(url);
  currentAudioElement = audio;

  audio.onplay = () => {
    telemetryState.ttsStatus = 'playing';
    notifyListeners();
    onStart?.();
  };

  audio.onended = () => {
    telemetryState.ttsStatus = 'idle';
    notifyListeners();
    currentAudioElement = null;
    onEnd?.();
  };

  audio.onerror = (e) => {
    console.warn('Audio playback error:', e);
    telemetryState.ttsStatus = 'error';
    notifyListeners();
    currentAudioElement = null;
    onError?.(e);
  };

  audio.play().catch((err) => {
    console.warn('Audio play request failed (likely autoplay policy):', err);
    onError?.(err);
  });
}

export type STTLanguageHint = 'indic-auto' | 'kn-IN' | 'en-IN' | 'hi-IN';

export interface TranscribeGnaniOptions {
  languageHint?: STTLanguageHint;
  fieldHint?: string;
}

/**
 * Transcribes recorded audio using Gnani Prisma v3.0 (Automatic Language Detection + Agricultural Biasing)
 */
export async function transcribeWithGnani(
  audioBlob: Blob,
  options: TranscribeGnaniOptions = {}
): Promise<{
  success: boolean;
  transcript: string;
  detectedLanguage?: string;
  model?: string;
  latencyMs?: number;
  error?: string;
}> {
  if (!audioBlob || audioBlob.size === 0) {
    return { success: false, transcript: '', error: 'Audio recording is empty.' };
  }

  // Rate limit check (max 50 STT calls per session)
  if (telemetryState.sttCount >= telemetryState.maxSttCount) {
    telemetryState.sttStatus = 'error';
    telemetryState.lastErrorMessage = 'STT limit reached (50 calls per session to preserve credits).';
    notifyListeners();
    return {
      success: false,
      transcript: '',
      error: 'Session voice input limit reached (50 calls). Please use the form inputs.'
    };
  }

  const languageHint = options.languageHint || 'indic-auto';
  telemetryState.sttLanguageHint = options.fieldHint
    ? `${languageHint} (${options.fieldHint})`
    : `${languageHint} (with KA keyterms)`;
  telemetryState.sttStatus = 'transcribing';
  notifyListeners();

  try {
    // Convert recorded audio to standard 16-bit 16kHz mono WAV format for Gnani Prisma STT
    let wavBlob: Blob = audioBlob;
    try {
      wavBlob = await convertBlobToWav(audioBlob);
    } catch (convErr) {
      console.warn('[Gnani STT] Web Audio WAV conversion notice, using original blob:', convErr);
    }

    const formData = new FormData();
    formData.append('audio', wavBlob, 'speech.wav');
    formData.append('sessionId', getSessionId());
    formData.append('languageCode', languageHint);
    if (options.fieldHint) {
      formData.append('fieldHint', options.fieldHint);
    }

    const startTime = Date.now();
    const res = await fetch('/.netlify/functions/stt', {
      method: 'POST',
      headers: {
        'X-Session-ID': getSessionId()
      },
      body: formData
    });
    const elapsed = Date.now() - startTime;

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || `Server status ${res.status}`);
    }

    const data = await res.json();
    telemetryState.sttCount += 1;
    telemetryState.sttStatus = 'success';
    telemetryState.sttLatencyMs = data.latencyMs || elapsed;
    telemetryState.sttDetectedLanguage = data.detectedLanguage || 'kn-IN';
    telemetryState.lastTranscript = data.transcript || '';
    notifyListeners();

    return {
      success: true,
      transcript: data.transcript || '',
      detectedLanguage: data.detectedLanguage,
      model: data.model || 'prisma-v3.0',
      latencyMs: data.latencyMs || elapsed
    };
  } catch (err) {
    console.error('[Gnani STT] Transcription error:', err);
    telemetryState.sttStatus = 'error';
    telemetryState.lastErrorMessage = (err as Error).message;
    notifyListeners();
    return {
      success: false,
      transcript: '',
      error: (err as Error).message
    };
  }
}
