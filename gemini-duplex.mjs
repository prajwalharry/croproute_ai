// netlify/functions/gemini-duplex.mjs
// Live Duplex Voice Studio Backend powered by Google Gemini API (GEMINI_API_KEY)
// Handles BOTH audio understanding (speech transcription) + stateful multi-turn reasoning.
// Completely independent of Gnani AI (no Gnani STT or TTS calls happen here).

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const CANDIDATE_MODELS = [PRIMARY_MODEL, 'gemini-3.8-flash', 'gemini-flash-latest'];

const VALID_CROPS = new Set(['tomato', 'leafy_vegetables', 'mango', 'banana', 'potato']);
const VALID_ORIGINS = new Set(['davangere_a', 'harihar_b', 'channagiri_c', 'jagalur_d']);
const VALID_DESTINATIONS = new Set(['central_processing', 'regional_collection', 'wholesale_market']);
const VALID_VEHICLES = new Set(['auto_rickshaw', 'mini_truck', 'refrigerated_van']);
const VALID_WEATHER = new Set(['Dry', 'Light rain', 'Heavy rain']);
const VALID_DEPARTURES = new Set([
  '4:00 AM', '5:00 AM', '6:00 AM', '7:00 AM', '8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM', '6:00 PM', '7:00 PM', '8:00 PM'
]);

const DIALECT_INSTRUCTIONS = {
  kn: 'Respond naturally in warm, simple, spoken Davangere/Karnataka Kannada script (ಕನ್ನಡ). Keep numbers friendly for speech. Do NOT use stiff literary Kannada.',
  kanglish: 'Respond naturally in friendly conversational Kannada-English mix written cleanly in Roman/English letters (Kanglish), e.g., "Nodi sir, Express Bypass 0.8 hour nalli reach agutte."',
  hi: 'Respond clearly and warmly in everyday conversational Hindi (Devanagari script, हिंदी) suitable for Indian farmers.',
  en: 'Respond in clear, friendly, concise Indian English.'
};

function buildSystemPrompt(dialect, context) {
  const ctxSummary = JSON.stringify(context || {}, null, 2);
  const dialectRule = DIALECT_INSTRUCTIONS[dialect] || DIALECT_INSTRUCTIONS.en;

  return `You are the live conversational AI assistant inside CropRoute AI Live Duplex Voice Studio for Indian farmers and produce transporters.

CRITICAL RULES:
1. Answer the user's ACTUAL question or statement specifically and directly using the live context below.
2. READ THE CONVERSATION HISTORY CAREFULLY. NEVER repeat the same generic sentence, greeting, or canned response from earlier turns. Each turn must move the conversation forward and address what was just asked.
3. If the request includes audio, FIRST transcribe the farmer's speech accurately (English, Kannada, Hindi, or code-mixed) into "userTranscript".
4. If the audio is ONLY silence, breathing, clicks, or completely unintelligible noise with no human speech, return strictly:
   { "userTranscript": "", "replyText": "", "actionSummary": "NO_SPEECH", "thoughtProcess": [], "suggestedFollowUps": [] }
5. Keep "replyText" concise (2 to 3 natural sentences, under ~300 characters) so voice synthesis plays back quickly in duplex conversation.
6. DIALECT REQUIREMENT: ${dialectRule}
7. Only populate "updatedShipment" or "updatedWhatIf" fields when the user asks to change shipment parameters or simulate weather/heat/traffic scenarios. Valid IDs:
   - cropId: tomato | leafy_vegetables | mango | banana | potato
   - originId: davangere_a | harihar_b | channagiri_c | jagalur_d
   - destinationId: central_processing | regional_collection | wholesale_market
   - vehicleId: auto_rickshaw | mini_truck | refrigerated_van
   - departureTime: "4:00 AM" through "8:00 PM" (hourly, no leading zero like "6:00 AM")
   - maxDeliveryHours: number 1.0 to 12.0 (step 0.5)
   - weather: "Dry" | "Light rain" | "Heavy rain"
   - temperatureAdjustment: number -5 to 10
   - trafficAdjustment: number -0.2 to 1.5

LIVE SHIPMENT & ROUTE CONTEXT:
${ctxSummary}

OUTPUT STRICTLY VALID JSON with keys:
{
  "userTranscript": "string",
  "replyText": "string",
  "actionSummary": "short 3-8 word summary of what you answered or updated",
  "thoughtProcess": ["3 concise reasoning bullets referencing live physics/metrics"],
  "updatedShipment": {},
  "updatedWhatIf": {},
  "suggestedFollowUps": ["3 short next-step questions in the active dialect"]
}`;
}

function sanitizeParsedResponse(raw) {
  const result = {
    userTranscript: typeof raw?.userTranscript === 'string' ? raw.userTranscript.trim() : '',
    replyText: typeof raw?.replyText === 'string' ? raw.replyText.trim() : '',
    actionSummary: typeof raw?.actionSummary === 'string' ? raw.actionSummary.trim() : 'Gemini Duplex Response',
    thoughtProcess: Array.isArray(raw?.thoughtProcess)
      ? raw.thoughtProcess.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5)
      : [],
    updatedShipment: {},
    updatedWhatIf: {},
    suggestedFollowUps: Array.isArray(raw?.suggestedFollowUps)
      ? raw.suggestedFollowUps.filter((x) => typeof x === 'string' && x.trim()).slice(0, 4)
      : []
  };

  const s = raw?.updatedShipment;
  if (s && typeof s === 'object') {
    if (typeof s.cropId === 'string' && VALID_CROPS.has(s.cropId)) result.updatedShipment.cropId = s.cropId;
    if (typeof s.quantityKg === 'number' && isFinite(s.quantityKg) && s.quantityKg >= 1) {
      result.updatedShipment.quantityKg = Math.round(s.quantityKg);
    }
    if (typeof s.originId === 'string' && VALID_ORIGINS.has(s.originId)) result.updatedShipment.originId = s.originId;
    if (typeof s.destinationId === 'string' && VALID_DESTINATIONS.has(s.destinationId)) {
      result.updatedShipment.destinationId = s.destinationId;
    }
    if (typeof s.maxDeliveryHours === 'number' && isFinite(s.maxDeliveryHours)) {
      const clamped = Math.min(12, Math.max(1, Math.round(s.maxDeliveryHours * 2) / 2));
      result.updatedShipment.maxDeliveryHours = clamped;
    }
    if (typeof s.vehicleId === 'string' && VALID_VEHICLES.has(s.vehicleId)) {
      result.updatedShipment.vehicleId = s.vehicleId;
    }
    if (typeof s.departureTime === 'string') {
      const normalized = s.departureTime.trim().replace(/^0(\d:)/, '$1').toUpperCase();
      if (VALID_DEPARTURES.has(normalized)) {
        result.updatedShipment.departureTime = normalized;
      }
    }
  }

  const w = raw?.updatedWhatIf;
  if (w && typeof w === 'object') {
    if (typeof w.temperatureAdjustment === 'number' && isFinite(w.temperatureAdjustment)) {
      result.updatedWhatIf.temperatureAdjustment = Math.min(10, Math.max(-5, Math.round(w.temperatureAdjustment)));
    }
    if (typeof w.trafficAdjustment === 'number' && isFinite(w.trafficAdjustment)) {
      result.updatedWhatIf.trafficAdjustment = Math.min(1.5, Math.max(-0.2, Number(w.trafficAdjustment.toFixed(1))));
    }
    if (typeof w.weather === 'string' && VALID_WEATHER.has(w.weather)) {
      result.updatedWhatIf.weather = w.weather;
    }
  }

  return result;
}

function parseGeminiJsonText(text) {
  const cleaned = (text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGeminiModel(model, apiKey, payload) {
  return await fetch(`${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export default async function (req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, X-Gemini-API-Key',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
      }
    });
  }

  if (req.method === 'GET') {
    const hasServerKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
    return new Response(
      JSON.stringify({
        configured: hasServerKey,
        model: PRIMARY_MODEL,
        ttsModel: 'gemini-3.8-flash-lite-tts'
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      }
    );
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed. Use POST.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }

  const headerKey = req.headers.get('x-gemini-api-key')?.trim();
  const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: 'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to environment variables or enter it in Live Studio settings.',
        needsKey: true
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      }
    );
  }

  try {
    const body = await req.json();
    const {
      audioBase64,
      audioMimeType = 'audio/wav',
      userText,
      dialect = 'kn',
      history = [],
      context = {}
    } = body || {};

    if (!audioBase64 && (!userText || !String(userText).trim())) {
      return new Response(JSON.stringify({ error: 'Either audioBase64 or userText is required.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    // Build alternating Gemini conversation history (up to last 10 messages)
    const contents = [];
    const recentHistory = Array.isArray(history) ? history.slice(-10) : [];
    for (const item of recentHistory) {
      if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
      const role = item.role === 'assistant' || item.role === 'model' ? 'model' : 'user';
      const last = contents[contents.length - 1];
      if (last && last.role === role) {
        last.parts[0].text += '\n' + item.text.trim();
      } else {
        contents.push({ role, parts: [{ text: item.text.trim() }] });
      }
    }

    // Ensure history doesn't end on 'user' before appending our new 'user' turn
    if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      contents.pop();
    }

    const currentParts = [];
    if (audioBase64) {
      currentParts.push({
        text: `Listen to this farmer audio, transcribe it cleanly into "userTranscript", and give a direct, context-aware answer in "replyText" (dialect: ${dialect}). Do not repeat previous answers.`
      });
      currentParts.push({
        inlineData: {
          mimeType: audioMimeType,
          data: audioBase64
        }
      });
    } else {
      currentParts.push({
        text: String(userText).trim()
      });
    }

    contents.push({ role: 'user', parts: currentParts });

    const payload = {
      systemInstruction: {
        parts: [{ text: buildSystemPrompt(dialect, context) }]
      },
      contents,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.45,
        maxOutputTokens: 900
      }
    };

    const startTime = Date.now();
    let activeModel = PRIMARY_MODEL;
    let geminiRes;

    for (const candidate of CANDIDATE_MODELS) {
      activeModel = candidate;
      geminiRes = await callGeminiModel(candidate, apiKey, payload);
      if (geminiRes.ok || (geminiRes.status !== 404 && geminiRes.status !== 503)) {
        break;
      }
    }

    const latencyMs = Date.now() - startTime;

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => geminiRes.statusText);
      return new Response(
        JSON.stringify({
          error: `Gemini API returned ${geminiRes.status}: ${errText}`,
          needsKey: geminiRes.status === 401 || geminiRes.status === 403
        }),
        {
          status: geminiRes.status,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    let parsed;
    try {
      parsed = parseGeminiJsonText(rawText);
    } catch {
      parsed = {
        userTranscript: userText || '',
        replyText: rawText || 'I processed your shipment request.',
        actionSummary: 'Gemini Voice Reply',
        thoughtProcess: ['Processed query via Gemini multimodal reasoning engine.'],
        suggestedFollowUps: []
      };
    }

    const sanitized = sanitizeParsedResponse(parsed);
    if (!sanitized.userTranscript && userText) {
      sanitized.userTranscript = String(userText).trim();
    }

    return new Response(
      JSON.stringify({
        success: true,
        model: activeModel,
        latencyMs,
        ...sanitized
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      }
    );
  } catch (err) {
    console.error('[Gemini Duplex Error]:', err);
    return new Response(
      JSON.stringify({ error: `Gemini Duplex server error: ${err.message}` }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      }
    );
  }
}
