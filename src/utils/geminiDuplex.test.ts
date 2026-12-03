import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildGeminiDuplexContext,
  sendGeminiDuplexTurn,
  stopGeminiAudio
} from './geminiDuplex';
import { ShipmentInputs, WhatIfAdjustments } from '../types';

const SAMPLE_SHIPMENT: ShipmentInputs = {
  cropId: 'tomato',
  quantityKg: 500,
  originId: 'davangere_a',
  destinationId: 'central_processing',
  maxDeliveryHours: 4.0,
  departureTime: '10:00 AM',
  pricePerKg: 25,
  vehicleId: 'mini_truck'
};

const SAMPLE_WHAT_IF: WhatIfAdjustments = {
  temperatureAdjustment: 0,
  trafficAdjustment: 0,
  weather: 'Dry'
};

describe('Gemini Live Duplex Client Service', () => {
  beforeEach(() => {
    stopGeminiAudio();
    vi.restoreAllMocks();
  });

  it('builds complete live route, crop, and impact context for Gemini reasoning', () => {
    const ctx = buildGeminiDuplexContext(SAMPLE_SHIPMENT, SAMPLE_WHAT_IF);

    expect(ctx.activeCrop.id).toBe('tomato');
    expect(ctx.activeCrop.preferredTempC).toBe(24);
    expect(ctx.evaluatedRoutes).toHaveLength(3);
    expect(ctx.evaluatedRoutes.some((r) => r.isRecommended)).toBe(true);
    expect(ctx.headlineImpact?.spoilageLossAvoidedRs).toBeGreaterThan(0);
    expect(ctx.optimalDeparture?.bestTime).toBeDefined();
    expect(ctx.availableOptions.crops.length).toBe(5);
  });

  it('sends multi-turn conversation history strictly to /.netlify/functions/gemini-duplex (never Gnani)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        userTranscript: 'What about potato instead?',
        replyText: 'Potatoes handle up to 38°C easily with lower spoilage loss.',
        actionSummary: 'Switched to Potato',
        thoughtProcess: ['Compared Tomato Q10 vs Potato thermal resilience'],
        updatedShipment: { cropId: 'potato' },
        updatedWhatIf: {},
        suggestedFollowUps: ['Switch to 6 AM?', 'Simulate heatwave?'],
        model: 'gemini-2.5-flash',
        latencyMs: 320
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiDuplexTurn({
      userText: 'What about potato instead?',
      dialect: 'en',
      history: [
        { role: 'user', text: 'How is tomato looking?' },
        { role: 'assistant', text: 'Tomato needs Shaded Canal Road under normal heat.' }
      ],
      shipment: SAMPLE_SHIPMENT,
      whatIf: SAMPLE_WHAT_IF
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/.netlify/functions/gemini-duplex');
    expect(calledUrl).not.toContain('stt');

    const sentBody = JSON.parse(calledInit.body as string);
    expect(sentBody.history).toHaveLength(2);
    expect(sentBody.dialect).toBe('en');
    expect(sentBody.context.activeCrop.id).toBe('tomato');

    expect(res.success).toBe(true);
    expect(res.updatedShipment?.cropId).toBe('potato');
    expect(res.replyText).toContain('Potatoes');
  });

  it('surfaces needsKey error gracefully when Gemini API key is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: 'GEMINI_API_KEY is not configured.',
          needsKey: true
        })
      })
    );

    const res = await sendGeminiDuplexTurn({
      userText: 'Hello',
      dialect: 'kn',
      history: [],
      shipment: SAMPLE_SHIPMENT,
      whatIf: SAMPLE_WHAT_IF
    });

    expect(res.success).toBe(false);
    expect(res.needsKey).toBe(true);
    expect(res.error).toContain('GEMINI_API_KEY');
  });
});
