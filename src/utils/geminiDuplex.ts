// Gemini Live Duplex Studio Client Service
// Connects Live Duplex Voice Studio EXCLUSIVELY to Google Gemini API proxies
// (/.netlify/functions/gemini-duplex and /.netlify/functions/gemini-tts).
// Zero Gnani AI calls happen in this module (Gnani stays strictly on the normal dashboard).

import { ShipmentInputs, WhatIfAdjustments } from '../types';
import { CROPS } from '../data/crops';
import { ORIGINS, DESTINATIONS } from '../data/locations';
import { VEHICLE_OPTIONS, getVehicleById } from '../data/vehicles';
import { CANDIDATE_ROUTES } from '../data/routes';
import { evaluateVehicleRoutes, calculateHeadlineImpact } from './climate';
import { calculateBestDepartureWindow } from './resilience';
import { convertBlobToWav } from './audioUtils';

export type DuplexDialect = 'kn' | 'kanglish' | 'hi' | 'en';

export interface DuplexHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface GeminiDuplexTurnResult {
  success: boolean;
  userTranscript: string;
  replyText: string;
  actionSummary: string;
  thoughtProcess: string[];
  updatedShipment?: Partial<ShipmentInputs>;
  updatedWhatIf?: Partial<WhatIfAdjustments>;
  suggestedFollowUps: string[];
  model?: string;
  latencyMs?: number;
  error?: string;
  needsKey?: boolean;
}

const GEMINI_KEY_STORAGE_KEY = 'croproute_custom_gemini_key';

export function getStoredGeminiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sessionStorage.getItem(GEMINI_KEY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredGeminiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = key.trim();
    if (trimmed) {
      sessionStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
    } else {
      sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

/**
 * Builds deterministic live agricultural context for Gemini reasoning
 * so spoken answers match the exact routes, risk scores, and ₹ metrics on screen.
 */
export function buildGeminiDuplexContext(shipment: ShipmentInputs, whatIf: WhatIfAdjustments) {
  const activeCrop = CROPS.find((c) => c.id === shipment.cropId) || CROPS[0];
  const activeVehicle = getVehicleById(shipment.vehicleId || 'mini_truck');
  const activeOrigin = ORIGINS.find((o) => o.id === shipment.originId) || ORIGINS[0];
  const activeDest = DESTINATIONS.find((d) => d.id === shipment.destinationId) || DESTINATIONS[0];

  const evalRes = evaluateVehicleRoutes(CANDIDATE_ROUTES, activeCrop, shipment, whatIf, activeVehicle);
  const recRoute = evalRes.outcome.recommendedRoute;
  const headlineImpact = recRoute
    ? calculateHeadlineImpact(evalRes.impacts, recRoute.route.id, 3)
    : null;
  const departureWindow = recRoute
    ? calculateBestDepartureWindow(recRoute.route, activeCrop, activeVehicle, shipment, whatIf)
    : null;

  return {
    shipment,
    whatIf,
    activeCrop: {
      id: activeCrop.id,
      name: activeCrop.name,
      preferredTempC: activeCrop.preferredTemp,
      sensitivity: activeCrop.sensitivity,
      sensitivityLabel: activeCrop.sensitivityLabel
    },
    activeOrigin: activeOrigin.name,
    activeDestination: activeDest.name,
    activeVehicle: {
      id: activeVehicle.id,
      name: activeVehicle.name,
      baseCostRsPerKm: activeVehicle.baseCostRsPerKm,
      emissionFactorKgCO2ePerKm: activeVehicle.emissionFactorKgCO2ePerKm,
      hasCooling: activeVehicle.hasCooling
    },
    evaluatedRoutes: evalRes.outcome.evaluatedRoutes.map((r) => ({
      id: r.route.id,
      name: r.route.name,
      distanceKm: r.route.distanceKm,
      effectiveTimeHours: Number(r.effectiveTime.toFixed(2)),
      adjustedTempC: Number(r.adjustedTemp.toFixed(1)),
      totalRisk: r.totalRisk,
      estimatedQualityPct: r.estimatedQuality,
      isValid: r.isValid,
      isRecommended: r.isRecommended
    })),
    headlineImpact: headlineImpact
      ? {
          spoilageLossAvoidedRs: headlineImpact.spoilageLossAvoidedRs,
          annualLossAvoidedRs: headlineImpact.annualLossAvoidedRs,
          foodSavedKg: headlineImpact.foodSavedKg,
          co2eAvoidedKg: headlineImpact.co2eAvoidedKg
        }
      : null,
    optimalDeparture: departureWindow
      ? {
          bestTime: departureWindow.optimalPoint.timeLabel,
          bestRiskScore: departureWindow.optimalPoint.riskScore,
          spoilageSavingsVs1PmRs: departureWindow.spoilageSavingsRs
        }
      : null,
    availableOptions: {
      crops: CROPS.map((c) => ({ id: c.id, name: c.name, preferredTempC: c.preferredTemp, sensitivity: c.sensitivity })),
      origins: ORIGINS,
      destinations: DESTINATIONS,
      vehicles: VEHICLE_OPTIONS.map((v) => ({ id: v.id, name: v.name, hasCooling: v.hasCooling, costPerKm: v.baseCostRsPerKm }))
    }
  };
}

export async function checkGeminiDuplexConfig(): Promise<{
  configured: boolean;
  model: string;
  ttsModel: string;
}> {
  const customKey = getStoredGeminiKey();
  try {
    const res = await fetch('/.netlify/functions/gemini-duplex', { method: 'GET' });
    if (res.ok) {
      const json = await res.json();
      return {
        configured: Boolean(json.configured || customKey),
        model: json.model || 'gemini-3.5-flash-lite',
        ttsModel: json.ttsModel || 'gemini-3.8-flash-lite-tts'
      };
    }
  } catch {
    // ignore network status check errors
  }
  return {
    configured: Boolean(customKey),
    model: 'gemini-3.5-flash-lite',
    ttsModel: 'gemini-3.8-flash-lite-tts'
  };
}

export async function sendGeminiDuplexTurn(params: {
  audioBlob?: Blob;
  enableRuralNoiseFilter?: boolean;
  userText?: string;
  dialect: DuplexDialect;
  history: DuplexHistoryItem[];
  shipment: ShipmentInputs;
  whatIf: WhatIfAdjustments;
}): Promise<GeminiDuplexTurnResult> {
  const customKey = getStoredGeminiKey();
  const context = buildGeminiDuplexContext(params.shipment, params.whatIf);

  let audioBase64: string | undefined;
  let audioMimeType: string | undefined;

  if (params.audioBlob) {
    let processedBlob = params.audioBlob;
    try {
      processedBlob = await convertBlobToWav(params.audioBlob, {
        enableRuralNoiseFilter: params.enableRuralNoiseFilter !== false
      });
    } catch (err) {
      console.warn('[Gemini Duplex] WAV preprocessing fallback to raw blob:', err);
    }
    audioBase64 = await blobToBase64(processedBlob);
    audioMimeType = processedBlob.type || 'audio/wav';
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (customKey) {
    headers['X-Gemini-API-Key'] = customKey;
  }

  try {
    const res = await fetch('/.netlify/functions/gemini-duplex', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        audioBase64,
        audioMimeType,
        userText: params.userText,
        dialect: params.dialect,
        history: params.history.slice(-10),
        context
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return {
        success: false,
        userTranscript: params.userText || '',
        replyText: '',
        actionSummary: 'Gemini Error',
        thoughtProcess: [],
        suggestedFollowUps: [],
        error: data.error || `Gemini API error (${res.status})`,
        needsKey: Boolean(data.needsKey)
      };
    }

    return {
      success: true,
      userTranscript: data.userTranscript || params.userText || '',
      replyText: data.replyText || '',
      actionSummary: data.actionSummary || 'Gemini Duplex Response',
      thoughtProcess: Array.isArray(data.thoughtProcess) ? data.thoughtProcess : [],
      updatedShipment: data.updatedShipment || {},
      updatedWhatIf: data.updatedWhatIf || {},
      suggestedFollowUps: Array.isArray(data.suggestedFollowUps) ? data.suggestedFollowUps : [],
      model: data.model || 'gemini-3.5-flash-lite',
      latencyMs: data.latencyMs
    };
  } catch (err) {
    return {
      success: false,
      userTranscript: params.userText || '',
      replyText: '',
      actionSummary: 'Network Error',
      thoughtProcess: [],
      suggestedFollowUps: [],
      error: (err as Error).message || 'Failed to connect to Gemini Duplex endpoint.'
    };
  }
}

// Isolated audio cache and playback controller for Gemini TTS only
const geminiAudioCache = new Map<string, string>();
let currentGeminiAudio: HTMLAudioElement | null = null;

export function stopGeminiAudio(): void {
  if (currentGeminiAudio) {
    try {
      currentGeminiAudio.pause();
      currentGeminiAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentGeminiAudio = null;
  }
}

function playWavUrl(
  url: string,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (err: string) => void
) {
  const audio = new Audio(url);
  currentGeminiAudio = audio;

  audio.onplay = () => {
    onStart?.();
  };

  audio.onended = () => {
    currentGeminiAudio = null;
    onEnd?.();
  };

  audio.onerror = () => {
    currentGeminiAudio = null;
    onError?.('Audio element playback failed.');
  };

  audio.play().catch((err) => {
    currentGeminiAudio = null;
    onError?.((err as Error).message || 'Audio playback blocked by browser autoplay policy.');
  });
}

export async function playGeminiTTS(options: {
  text: string;
  voiceName?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errorMsg: string) => void;
}): Promise<{ ok: boolean; error?: string; latencyMs?: number }> {
  stopGeminiAudio();

  const text = (options.text || '').trim();
  if (!text) {
    options.onEnd?.();
    return { ok: false, error: 'Empty TTS text' };
  }

  const voiceName = options.voiceName || 'Kore';
  const cacheKey = `${voiceName}:${text}`;

  if (geminiAudioCache.has(cacheKey)) {
    const cachedUrl = geminiAudioCache.get(cacheKey)!;
    playWavUrl(cachedUrl, options.onStart, options.onEnd, options.onError);
    return { ok: true };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  const customKey = getStoredGeminiKey();
  if (customKey) {
    headers['X-Gemini-API-Key'] = customKey;
  }

  try {
    const startTime = Date.now();
    const res = await fetch('/.netlify/functions/gemini-tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text, voiceName })
    });
    const latencyMs = Date.now() - startTime;

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg = errJson.error || `Gemini TTS status ${res.status}`;
      options.onError?.(msg);
      return { ok: false, error: msg };
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('audio')) {
      const msg = `Unexpected Gemini TTS response type: ${contentType}`;
      options.onError?.(msg);
      return { ok: false, error: msg };
    }

    const blob = await res.blob();
    const audioUrl = URL.createObjectURL(blob);
    geminiAudioCache.set(cacheKey, audioUrl);
    playWavUrl(audioUrl, options.onStart, options.onEnd, options.onError);

    return { ok: true, latencyMs };
  } catch (err) {
    const msg = (err as Error).message || 'Failed to synthesize Gemini voice.';
    options.onError?.(msg);
    return { ok: false, error: msg };
  }
}
