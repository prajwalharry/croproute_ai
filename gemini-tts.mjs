// netlify/functions/gemini-tts.mjs
// Live Duplex Studio Voice Synthesis powered exclusively by Gemini API (GEMINI_API_KEY)
// Uses gemini-2.5-flash-preview-tts and wraps raw L16 PCM output in a standard 44-byte RIFF WAV header.
// Zero calls to Gnani AI happen here.

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const CANDIDATE_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts'
];

function addWavHeader(pcmBuffer, sampleRate = 24000, channels = 1, bitDepth = 16) {
  const headerBuffer = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;
  const dataSize = pcmBuffer.length;
  const chunkSize = 36 + dataSize;

  headerBuffer.write('RIFF', 0);
  headerBuffer.writeInt32LE(chunkSize, 4);
  headerBuffer.write('WAVE', 8);

  headerBuffer.write('fmt ', 12);
  headerBuffer.writeInt32LE(16, 16);
  headerBuffer.writeInt16LE(1, 20); // 1 = PCM
  headerBuffer.writeInt16LE(channels, 22);
  headerBuffer.writeInt32LE(sampleRate, 24);
  headerBuffer.writeInt32LE(byteRate, 28);
  headerBuffer.writeInt16LE(blockAlign, 32);
  headerBuffer.writeInt16LE(bitDepth, 34);

  headerBuffer.write('data', 36);
  headerBuffer.writeInt32LE(dataSize, 40);

  return Buffer.concat([headerBuffer, pcmBuffer]);
}

function parseSampleRateFromMime(mimeType) {
  const match = String(mimeType || '').match(/rate=(\d+)/i);
  return match ? parseInt(match[1], 10) : 24000;
}

export default async function (req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, X-Gemini-API-Key',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      }
    });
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
        error: 'GEMINI_API_KEY is not configured for Gemini TTS.',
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
    const { text, voiceName = 'Kore' } = body || {};

    if (!text || typeof text !== 'string' || !text.trim()) {
      return new Response(JSON.stringify({ error: 'Valid text parameter is required.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    const startTime = Date.now();
    const ttsPayload = JSON.stringify({
      contents: [
        {
          parts: [{ text: text.trim().slice(0, 1200) }]
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName
            }
          }
        }
      }
    });

    let activeTtsModel = CANDIDATE_TTS_MODELS[0];
    let res;
    for (const candidateModel of CANDIDATE_TTS_MODELS) {
      activeTtsModel = candidateModel;
      res = await fetch(`${GEMINI_API_BASE}/${candidateModel}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: ttsPayload
      });
      if (res.ok || (res.status !== 404 && res.status !== 503)) {
        break;
      }
    }

    const latencyMs = Date.now() - startTime;

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      return new Response(
        JSON.stringify({ error: `Gemini TTS returned ${res.status}: ${errText}` }),
        {
          status: res.status,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        }
      );
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p?.inlineData?.data);

    if (!audioPart?.inlineData?.data) {
      return new Response(
        JSON.stringify({ error: 'Gemini TTS returned no inline audio payload.' }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        }
      );
    }

    const mimeType = (audioPart.inlineData.mimeType || 'audio/L16;rate=24000').toLowerCase();
    const rawBuffer = Buffer.from(audioPart.inlineData.data, 'base64');

    let finalBuffer = rawBuffer;
    let outMime = 'audio/wav';

    const alreadyWav =
      rawBuffer.length >= 12 && rawBuffer.toString('ascii', 0, 4) === 'RIFF';

    if (!alreadyWav && (mimeType.includes('l16') || mimeType.includes('pcm') || !mimeType.includes('mp3'))) {
      const sampleRate = parseSampleRateFromMime(mimeType);
      finalBuffer = addWavHeader(rawBuffer, sampleRate, 1, 16);
      outMime = 'audio/wav';
    } else if (mimeType.includes('mp3') || mimeType.includes('mpeg')) {
      outMime = 'audio/mpeg';
    }

    return new Response(finalBuffer, {
      status: 200,
      headers: {
        'Content-Type': outMime,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
        'x-gemini-tts-model': activeTtsModel,
        'x-gemini-tts-voice': voiceName,
        'x-gemini-latency-ms': String(latencyMs)
      }
    });
  } catch (err) {
    console.error('[Gemini TTS Error]:', err);
    return new Response(
      JSON.stringify({ error: `Gemini TTS server error: ${err.message}` }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      }
    );
  }
}
