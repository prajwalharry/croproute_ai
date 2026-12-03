// netlify/functions/stt.mjs
// Gnani Prisma Speech-to-Text (prisma-v3.0) Proxy Function
// Endpoint: POST https://api.vachana.ai/stt/v3
// Secure: API Key is read ONLY from process.env.GNANI_API_KEY and never exposed to the client.

const GNANI_STT_ENDPOINT = 'https://api.vachana.ai/stt/v3';

// In-memory rate limiting per session (server instance)
const sessionCallCounts = new Map();
const MAX_STT_PER_SESSION = 60;

function checkRateLimit(sessionId) {
  if (!sessionId) return true;
  const count = sessionCallCounts.get(sessionId) || 0;
  if (count >= MAX_STT_PER_SESSION) {
    return false;
  }
  sessionCallCounts.set(sessionId, count + 1);
  return true;
}

const VALID_LANGUAGE_CODES = new Set(['indic-auto', 'kn-IN', 'en-IN', 'hi-IN']);

// Field-specific domain vocabularies & topics for targeted Gnani Prisma v3.0 biasing (max 200 terms total)
const FIELD_KEYTERMS = {
  cropId: [
    'Tomato', 'ಟೊಮೆಟೊ', 'ಟೊಮ್ಯಾಟೋ', 'Tamatar', 'टमाटर',
    'Leafy vegetables', 'Leafy greens', 'ಸೊಪ್ಪು', 'ಪಾಲಕ್', 'Palak', 'Spinach', 'Soppu',
    'Banana', 'ಬಾಳೆಹಣ್ಣು', 'ಬಾಳೆ', 'Kela', 'केला', 'Baale',
    'Mango', 'ಮಾವು', 'ಮಾವಿನ ಹಣ್ಣು', 'Aam', 'आम', 'Mavu',
    'Potato', 'ಆಲೂಗಡ್ಡೆ', 'Aloo', 'आलू', 'Alugadde'
  ],
  quantityKg: [
    'kg', 'kilo', 'kilogram', 'ಕೆಜಿ', 'ಕಿಲೋ', 'किलो',
    'quintal', 'ಕ್ವಿಂಟಾಲ್', 'क्विंटल',
    'ton', 'tonne', 'ಟನ್', 'टन',
    'hundred', 'five hundred', 'ನೂರು', 'ಇನ್ನೂರು', 'ಮುನ್ನೂರು', 'ನಾನ್ನೂರು', 'ಐನೂರು', 'ಸಾವಿರ'
  ],
  originId: [
    'Davangere Farm A', 'Davangere', 'Davanagere', 'ದಾವಣಗೆರೆ', 'Farm A',
    'Harihar Farm B', 'Harihar', 'ಹರಿಹರ', 'Farm B',
    'Channagiri Farm C', 'Channagiri', 'ಚನ್ನಗಿರಿ', 'Farm C',
    'Jagalur Farm D', 'Jagalur', 'ಜಗಳೂರು', 'Farm D'
  ],
  destinationId: [
    'Central Processing Facility', 'CPF', 'ಸಂಸ್ಕರಣಾ ಕೇಂದ್ರ',
    'Regional Collection Center', 'RCC', 'ಸಂಗ್ರಹ ಕೇಂದ್ರ',
    'Wholesale Market Hub', 'Bengaluru', 'Bangalore', 'Mandi', 'APMC', 'ಬೆಂಗಳೂರು', 'ಮಾರುಕಟ್ಟೆ', 'ಮಂಡಿ', 'मंडी'
  ],
  maxDeliveryHours: [
    'hours', 'hour', 'hrs', 'within', 'max delivery time', 'acceptable', 'limit', 'deadline',
    'ಗಂಟೆ', 'ಗಂಟೆ ಒಳಗೆ', 'ಒಳಗೆ', 'ತಾಸು', 'ಒಂದೂವರೆ', 'ಎರಡೂವರೆ', 'ಮೂರೂವರೆ', 'ನಾಲ್ಕೂವರೆ',
    'घंटे', 'घंटा', 'अंदर', 'तक'
  ],
  vehicleId: [
    'Auto-rickshaw cargo', 'Auto rickshaw', 'Auto', 'ಆಟೋ', 'ಆಟೋ ರಿಕ್ಷಾ', 'ऑटो रिक्शा',
    'Mini truck', 'Tata Ace', 'Pickup truck', 'ಮಿನಿ ಟ್ರಕ್', 'ಟ್ರಕ್', 'मिनी ट्रक',
    'Refrigerated van', 'Reefer van', 'Cold van', 'Chiller van', 'ಶೀತಲೀಕೃತ ವ್ಯಾನ್', 'ಫ್ರಿಡ್ಜ್ ವ್ಯಾನ್', 'कोल्ड वैन'
  ],
  departureTime: [
    'AM', 'PM', 'o clock', 'early morning', 'morning', 'noon', 'afternoon', 'evening',
    '4:00 AM', '5:00 AM', '6:00 AM', '7:00 AM', '8:00 AM', '10:00 AM', '12:00 PM', '2:00 PM', '5:00 PM', '6:00 PM', '8:00 PM',
    'ಬೆಳಗ್ಗೆ', 'ಮುಂಜಾನೆ', 'ಮಧ್ಯಾಹ್ನ', 'ಸಂಜೆ', 'ರಾತ್ರಿ', 'ಗಂಟೆಗೆ',
    'सुबह', 'दोपहर', 'शाम', 'बजे'
  ]
};

const FIELD_TOPICS = {
  cropId: 'Selection of agricultural produce crop type: Tomato, Leafy vegetables, Banana, Mango, Potato in English, Kannada, and Hindi',
  quantityKg: 'Agricultural shipment weight and quantity in kg, kilograms, quintals, or tons in English, Kannada, and Hindi',
  originId: 'Karnataka farm origin selection: Davangere Farm A, Harihar Farm B, Channagiri Farm C, Jagalur Farm D',
  destinationId: 'Agricultural destination facility selection: Central Processing Facility CPF, Regional Collection Center RCC, Wholesale Market Hub Bengaluru Mandi',
  maxDeliveryHours: 'Maximum acceptable delivery time limit in hours, e.g., 2 hours, 3.5 hours, 4 hours, within 6 hours',
  vehicleId: 'Agricultural transport vehicle type: Auto-rickshaw cargo, Mini truck, Refrigerated van',
  departureTime: 'Scheduled shipment departure time from 4:00 AM to 8:00 PM, morning, afternoon, or evening'
};

// Comprehensive combined keyterm list (strictly <= 200 items per Prisma API requirement)
const ALL_AGRI_KEYTERMS = Array.from(
  new Set([
    ...FIELD_KEYTERMS.cropId,
    ...FIELD_KEYTERMS.originId,
    ...FIELD_KEYTERMS.destinationId,
    ...FIELD_KEYTERMS.vehicleId,
    ...FIELD_KEYTERMS.quantityKg,
    ...FIELD_KEYTERMS.maxDeliveryHours,
    ...FIELD_KEYTERMS.departureTime
  ])
).slice(0, 190);

function buildKeytermsForRequest(fieldHint) {
  if (fieldHint && FIELD_KEYTERMS[fieldHint]) {
    const prioritized = [...FIELD_KEYTERMS[fieldHint], ...ALL_AGRI_KEYTERMS];
    return Array.from(new Set(prioritized)).slice(0, 190);
  }
  return ALL_AGRI_KEYTERMS;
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
    const contentType = req.headers.get('content-type') || '';
    let audioBlob = null;
    let sessionId = null;
    let languageCode = 'indic-auto';
    let fieldHint = null;
    let filename = 'audio.wav';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      audioBlob = formData.get('audio') || formData.get('audio_file');
      sessionId = formData.get('sessionId');
      const requestedLang = formData.get('languageCode');
      if (typeof requestedLang === 'string' && VALID_LANGUAGE_CODES.has(requestedLang)) {
        languageCode = requestedLang;
      }
      const requestedField = formData.get('fieldHint');
      if (typeof requestedField === 'string' && FIELD_KEYTERMS[requestedField]) {
        fieldHint = requestedField;
      }
      if (audioBlob && typeof audioBlob.name === 'string') {
        filename = audioBlob.name;
      }
    } else {
      // Direct raw audio upload
      const arrayBuffer = await req.arrayBuffer();
      if (arrayBuffer.byteLength > 0) {
        audioBlob = new Blob([arrayBuffer], { type: contentType || 'audio/wav' });
      }
      sessionId = req.headers.get('x-session-id');
    }

    if (!audioBlob || (audioBlob.size && audioBlob.size === 0)) {
      return new Response(
        JSON.stringify({ error: 'No audio data received in request.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Safety check: 30 seconds max audio length limit
    if (audioBlob.size > 5 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Audio file exceeds 30-second size limit. Please keep voice recordings short.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!checkRateLimit(sessionId)) {
      return new Response(
        JSON.stringify({
          error: 'Rate limit reached for this session (max 60 STT calls to preserve credits).',
          fallback: true
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Inspect container magic bytes to prevent ffmpeg demuxer format mismatches
    let safeFilename = 'audio.wav';
    try {
      const headerBytes = new Uint8Array(await audioBlob.slice(0, 12).arrayBuffer());
      if (headerBytes[0] === 0x52 && headerBytes[1] === 0x49 && headerBytes[2] === 0x46 && headerBytes[3] === 0x46) {
        safeFilename = 'audio.wav';
      } else if (headerBytes[0] === 0x1A && headerBytes[1] === 0x45 && headerBytes[2] === 0xDF && headerBytes[3] === 0xA3) {
        safeFilename = 'audio.webm';
      } else if (headerBytes[0] === 0x4F && headerBytes[1] === 0x67 && headerBytes[2] === 0x67 && headerBytes[3] === 0x53) {
        safeFilename = 'audio.ogg';
      } else if (headerBytes[4] === 0x66 && headerBytes[5] === 0x74 && headerBytes[6] === 0x79 && headerBytes[7] === 0x70) {
        safeFilename = 'audio.mp4';
      } else if (filename && filename.includes('.')) {
        safeFilename = filename;
      }
    } catch (e) {
      safeFilename = 'audio.wav';
    }

    const activeKeyterms = buildKeytermsForRequest(fieldHint);
    const activeTopic =
      (fieldHint && FIELD_TOPICS[fieldHint]) ||
      'Agricultural produce shipment setup: crop type, quantity in kg/quintal/ton, origin farm, destination facility, max acceptable delivery time in hours, transport vehicle, and scheduled departure time across Karnataka farm corridors';

    // Prepare multipart payload for Gnani Prisma STT v3
    const gnaniFormData = new FormData();
    gnaniFormData.append('audio_file', audioBlob, safeFilename);
    gnaniFormData.append('model', 'prisma-v3.0');
    gnaniFormData.append('language_code', languageCode);
    gnaniFormData.append('format', 'transcribe');
    gnaniFormData.append('keyterms', JSON.stringify(activeKeyterms));
    gnaniFormData.append('topic', activeTopic);

    const startTime = Date.now();
    const gnaniRes = await fetch(GNANI_STT_ENDPOINT, {
      method: 'POST',
      headers: {
        'X-API-Key-ID': apiKey
      },
      body: gnaniFormData
    });
    const latencyMs = Date.now() - startTime;

    if (!gnaniRes.ok) {
      let errText = '';
      try {
        errText = await gnaniRes.text();
      } catch (e) {
        errText = gnaniRes.statusText;
      }
      console.warn(`[Gnani STT] API error ${gnaniRes.status}:`, errText);
      return new Response(
        JSON.stringify({
          error: `Gnani STT API returned status ${gnaniRes.status}: ${errText}`,
          fallback: true
        }),
        { status: gnaniRes.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const data = await gnaniRes.json();
    const transcript =
      data.transcript ||
      data.text ||
      data.result?.transcript ||
      data.results?.[0]?.transcript ||
      data.data?.transcript ||
      '';

    return new Response(
      JSON.stringify({
        success: true,
        transcript: typeof transcript === 'string' ? transcript : '',
        detectedLanguage: data.detected_language_code || data.language_code || languageCode || 'kn-IN',
        model: data.model || 'prisma-v3.0',
        processingTime: data.processing_time || 0,
        latencyMs: latencyMs,
        requestId: data.request_id || ''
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
    console.error('[Gnani STT] Unexpected error:', err);
    return new Response(
      JSON.stringify({
        error: `Server error while calling Gnani STT: ${err.message}`,
        fallback: true
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
