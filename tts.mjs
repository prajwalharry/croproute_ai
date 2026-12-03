// netlify/functions/tts.mjs
// Gnani Timbre Text-to-Speech (timbre-v2.5) Proxy Function
// Endpoint: POST https://api.vachana.ai/api/v1/tts/inference
// Secure: API Key is read ONLY from process.env.GNANI_API_KEY and never exposed to the client.

const MAX_TEXT_LENGTH = 1500;
const GNANI_TTS_ENDPOINT = 'https://api.vachana.ai/api/v1/tts/inference';

// In-memory rate limiting per session (server instance)
const sessionCallCounts = new Map();
const MAX_TTS_PER_SESSION = 25;

function checkRateLimit(sessionId) {
  if (!sessionId) return true;
  const count = sessionCallCounts.get(sessionId) || 0;
  if (count >= MAX_TTS_PER_SESSION) {
    return false;
  }
  sessionCallCounts.set(sessionId, count + 1);
  return true;
}

export default async function (req, context) {
  // Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, X-Session-ID',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      }
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed. Use POST.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const apiKey = process.env.GNANI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: 'GNANI_API_KEY environment variable is not configured on the server.',
        fallback: true
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const body = await req.json();
    const { text, language = 'kn-IN', speed = 1.0, sessionId } = body;

    if (!text || typeof text !== 'string') {
      return new Response(JSON.stringify({ error: 'Valid text parameter is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (text.length > MAX_TEXT_LENGTH) {
      return new Response(
        JSON.stringify({ error: `Text exceeds maximum allowed length of ${MAX_TEXT_LENGTH} characters.` }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!checkRateLimit(sessionId)) {
      return new Response(
        JSON.stringify({
          error: 'Rate limit reached for this session (max 20 calls to preserve credits).',
          fallback: true
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Determine voice and language code
    const voice = process.env.GNANI_VOICE || 'Nalini';
    let langCode = language;
    if (langCode === 'kn' || langCode === 'kn-IN') {
      langCode = 'kn-IN';
    } else if (langCode === 'en' || langCode === 'en-IN') {
      langCode = 'en-IN';
    } else if (langCode === 'hi' || langCode === 'hi-IN') {
      langCode = 'hi-IN';
    } else {
      langCode = 'kn-IN';
    }

    const payload = {
      text: text.trim(),
      model: 'timbre-v2.5',
      voice: voice,
      language: langCode,
      speed: Math.max(0.85, Math.min(1.15, Number(speed) || 1.0)),
      audio_config: {
        sample_rate: 24000,
        encoding: 'linear_pcm',
        container: 'wav',
        num_channels: 1,
        sample_width: 2
      }
    };

    const startTime = Date.now();
    const gnaniRes = await fetch(GNANI_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        'X-API-Key-ID': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const latencyMs = Date.now() - startTime;

    if (!gnaniRes.ok) {
      let errText = '';
      try {
        errText = await gnaniRes.text();
      } catch (e) {
        errText = gnaniRes.statusText;
      }
      console.warn(`[Gnani TTS] API error ${gnaniRes.status}:`, errText);
      return new Response(
        JSON.stringify({
          error: `Gnani TTS API returned status ${gnaniRes.status}: ${errText}`,
          fallback: true
        }),
        { status: gnaniRes.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const audioArrayBuffer = await gnaniRes.arrayBuffer();

    return new Response(audioArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
        'x-gnani-model': 'timbre-v2.5',
        'x-gnani-voice': voice,
        'x-gnani-language': langCode,
        'x-gnani-latency-ms': String(latencyMs)
      }
    });
  } catch (err) {
    console.error('[Gnani TTS] Unexpected error:', err);
    return new Response(
      JSON.stringify({
        error: `Server error while calling Gnani TTS: ${err.message}`,
        fallback: true
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
