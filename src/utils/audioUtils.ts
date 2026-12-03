// Audio Format Converter, Rural Noise-Cancelling DSP & PCM WAV Encoder
// Converts browser microphone audio into standard 16-bit 16kHz mono WAV for Gnani Prisma STT v3.
// Includes digital signal processing (DSP) filters, silence trimming, and gain normalization
// to improve Speech-to-Text accuracy in noisy rural / farm environments.

export interface AudioFilterOptions {
  enableRuralNoiseFilter?: boolean;
}

/**
 * Converts any browser-supported audio Blob (WebM, OGG, MP4, AAC) into a 16-bit PCM WAV Blob at 16,000 Hz mono.
 * Optionally applies rural acoustic pre-filters (tractor rumble highpass + speech clarity peaking EQ + compressor).
 */
export async function convertBlobToWav(
  audioBlob: Blob,
  options: AudioFilterOptions = { enableRuralNoiseFilter: true }
): Promise<Blob> {
  const arrayBuffer = await audioBlob.arrayBuffer();

  // If already a valid WAV and noise filter not requested, return directly
  if (!options.enableRuralNoiseFilter && (audioBlob.type === 'audio/wav' || audioBlob.type === 'audio/x-wav')) {
    const header = await audioBlob.slice(0, 4).text();
    if (header === 'RIFF') {
      return audioBlob;
    }
  }

  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass({ sampleRate: 16000 });

  try {
    const rawAudioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    if (options.enableRuralNoiseFilter && typeof OfflineAudioContext !== 'undefined') {
      try {
        const filteredBuffer = await applyRuralDSPFilters(rawAudioBuffer);
        return encodeWav(filteredBuffer);
      } catch (dspErr) {
        console.warn('[Audio DSP] Filter pipeline bypassed, using clean decode:', dspErr);
        return encodeWav(rawAudioBuffer);
      }
    }

    return encodeWav(rawAudioBuffer);
  } finally {
    if (audioCtx.state !== 'closed') {
      await audioCtx.close();
    }
  }
}

/**
 * Applies rural acoustic DSP filters at exact 16,000 Hz sample rate:
 * 1. High-Pass Filter (85 Hz) - cuts low-frequency tractor rumble, road vibration, and wind buffet
 * 2. Peaking Speech Filter (1,800 Hz, +4 dB) - boosts Indic & English consonant clarity
 * 3. Low-Pass Filter (7,200 Hz) - cuts high-frequency electronic hiss
 * 4. Dynamics Compressor - levels soft/distant farmer voices before Prisma STT
 */
async function applyRuralDSPFilters(buffer: AudioBuffer): Promise<AudioBuffer> {
  const targetRate = 16000;
  const targetLength = Math.max(1, Math.ceil(buffer.duration * targetRate));
  const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);

  const source = offlineCtx.createBufferSource();
  source.buffer = buffer;

  // 1. Tractor rumble cut (Highpass @ 85Hz)
  const highpass = offlineCtx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 85;
  highpass.Q.value = 0.707;

  // 2. Indic speech formant booster (Peaking @ 1800Hz)
  const speechBoost = offlineCtx.createBiquadFilter();
  speechBoost.type = 'peaking';
  speechBoost.frequency.value = 1800;
  speechBoost.gain.value = 4.0;
  speechBoost.Q.value = 1.05;

  // 3. High hiss cut (Lowpass @ 7200Hz)
  const lowpass = offlineCtx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 7200;
  lowpass.Q.value = 0.707;

  // 4. Gentle dynamics leveling for uneven mic distance
  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 12;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.15;

  // Chain: Source -> Highpass -> SpeechBoost -> Lowpass -> Compressor -> Destination
  source.connect(highpass);
  highpass.connect(speechBoost);
  speechBoost.connect(lowpass);
  lowpass.connect(compressor);
  compressor.connect(offlineCtx.destination);

  source.start(0);
  return await offlineCtx.startRendering();
}

/**
 * Trims excessive leading/trailing dead silence while preserving 160ms natural breath padding,
 * then applies clean peak gain normalization (capped at 6x) for crisp STT recognition.
 */
function preprocessSpeechSamples(raw: Float32Array, sampleRate: number): Float32Array {
  if (raw.length === 0) return raw;

  const silenceThreshold = 0.008;
  const padSamples = Math.round(sampleRate * 0.16);

  let firstActive = -1;
  let lastActive = -1;
  let peak = 0;

  for (let i = 0; i < raw.length; i++) {
    const abs = Math.abs(raw[i]);
    if (abs > peak) peak = abs;
    if (abs >= silenceThreshold) {
      if (firstActive === -1) firstActive = i;
      lastActive = i;
    }
  }

  let sliced = raw;
  // Trim only if meaningful active speech exists (>= 150ms)
  if (firstActive !== -1 && lastActive - firstActive >= sampleRate * 0.15) {
    const start = Math.max(0, firstActive - padSamples);
    const end = Math.min(raw.length, lastActive + padSamples);
    sliced = raw.slice(start, end);
  }

  // Normalize quiet speech gently toward 0.85 peak without amplifying pure noise floor
  if (peak > 0.005 && peak < 0.85) {
    const gain = Math.min(6.0, 0.85 / peak);
    const out = new Float32Array(sliced.length);
    for (let i = 0; i < sliced.length; i++) {
      out[i] = Math.max(-1, Math.min(1, sliced[i] * gain));
    }
    return out;
  }

  return sliced;
}

/**
 * Encodes an AudioBuffer into standard 16-bit mono PCM WAV
 */
export function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate || 16000;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;

  // Downmix to mono if multi-channel
  let monoData: Float32Array;
  if (buffer.numberOfChannels === 1) {
    monoData = buffer.getChannelData(0);
  } else {
    const ch0 = buffer.getChannelData(0);
    const ch1 = buffer.getChannelData(1);
    monoData = new Float32Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) {
      monoData[i] = (ch0[i] + ch1[i]) / 2;
    }
  }

  const channelData = preprocessSpeechSamples(monoData, sampleRate);

  const dataSize = channelData.length * bytesPerSample;
  const bufferLength = 44 + dataSize;
  const outBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(outBuffer);

  // 1. RIFF chunk descriptor
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true); // ChunkSize
  writeString(view, 8, 'WAVE');

  // 2. "fmt " sub-chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true);  // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true); // ByteRate
  view.setUint16(32, numChannels * bytesPerSample, true);               // BlockAlign
  view.setUint16(34, bitDepth, true);                                  // BitsPerSample

  // 3. "data" sub-chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // 4. Write 16-bit PCM samples
  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    const intSample = s < 0 ? s * 0x8000 : s * 0x7fff;
    view.setInt16(offset, intSample, true);
    offset += 2;
  }

  return new Blob([outBuffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
