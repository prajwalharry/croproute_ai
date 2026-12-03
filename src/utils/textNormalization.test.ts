import { describe, it, expect } from 'vitest';
import {
  normalizeEnglishForTTS,
  normalizeKannadaForTTS,
  normalizeForTTS
} from './textNormalization';

describe('Gnani Text Normalization Engine', () => {
  it('TEST 1: Normalizes English currency, weights, temperatures, and scales', () => {
    const raw = 'Save ₹438 and 17.5 kg at 28.0°C with risk 48/100 at 6:00 AM';
    const normalized = normalizeEnglishForTTS(raw);

    expect(normalized).toContain('four hundred and thirty-eight rupees');
    expect(normalized).toContain('17.5 kilograms');
    expect(normalized).toContain('twenty-eight point zero degrees Celsius');
    expect(normalized).toContain('forty-eight out of one hundred');
    expect(normalized).toContain('six A M');
    expect(normalized).not.toContain('₹');
    expect(normalized).not.toContain('°C');
  });

  it('TEST 2: Normalizes Kannada currency, weights, and temperatures', () => {
    const raw = 'ಅಂದಾಜು ₹438 ಉಳಿಸಿ ಮತ್ತು 500 kg ಟೊಮೆಟೊ 38°C ಶಾಖದಲ್ಲಿ 6:00 AM ಗೆ ಕಳುಹಿಸಿ';
    const normalized = normalizeKannadaForTTS(raw);

    expect(normalized).toContain('ನಾನ್ನೂರ ಮೂವತ್ತೆಂಟು ರೂಪಾಯಿ');
    expect(normalized).toContain('ಐನೂರು ಕಿಲೋಗ್ರಾಂ');
    expect(normalized).toContain('ಮೂವತ್ತೆಂಟು ಡಿಗ್ರಿ ಸೆಲ್ಸಿಯಸ್');
    expect(normalized).toContain('ಬೆಳಗ್ಗೆ ಆರು ಗಂಟೆ');
    expect(normalized).not.toContain('₹');
    expect(normalized).not.toContain('°C');
    expect(normalized).not.toContain('kg');
  });

  it('TEST 3: normalizeForTTS automatically routes by language code', () => {
    const en = normalizeForTTS('₹500', 'en-IN');
    expect(en).toBe('five hundred rupees');

    const kn = normalizeForTTS('₹500', 'kn-IN');
    expect(kn).toBe('ಐನೂರು ರೂಪಾಯಿ');
  });
});
