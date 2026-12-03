// Gnani Text Normalization Utility for CropRoute AI
// Complies with Gnani "Text Normalization Guide" for Indian Languages
// Converts numbers, currency, weights, temperatures, percentages, and times
// into natural spoken words in English (en-IN) and Kannada (kn-IN) before sending to Timbre TTS.

export type TTSLanguage = 'kn-IN' | 'en-IN' | 'hi-IN';

// English number to spoken words mapping
const ONES_EN = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function integerToEnglishWords(num: number): string {
  if (num === 0) return 'zero';
  if (num < 0) return 'minus ' + integerToEnglishWords(Math.abs(num));

  let words = '';

  if (Math.floor(num / 10000000) > 0) {
    words += integerToEnglishWords(Math.floor(num / 10000000)) + ' crore ';
    num %= 10000000;
  }

  if (Math.floor(num / 100000) > 0) {
    words += integerToEnglishWords(Math.floor(num / 100000)) + ' lakh ';
    num %= 100000;
  }

  if (Math.floor(num / 1000) > 0) {
    words += integerToEnglishWords(Math.floor(num / 1000)) + ' thousand ';
    num %= 1000;
  }

  if (Math.floor(num / 100) > 0) {
    words += integerToEnglishWords(Math.floor(num / 100)) + ' hundred ';
    num %= 100;
  }

  if (num > 0) {
    if (words !== '') words += 'and ';
    if (num < 20) {
      words += ONES_EN[num];
    } else {
      words += TENS_EN[Math.floor(num / 10)];
      if (num % 10 > 0) {
        words += '-' + ONES_EN[num % 10];
      }
    }
  }

  return words.trim();
}

// Kannada number to spoken words mapping
const ONES_KN = ['', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು',
  'ಹತ್ತು', 'ಹನ್ನೊಂದು', 'ಹನ್ನೆರಡು', 'ಹದಿಮೂರು', 'ಹದಿನಾಲ್ಕು', 'ಹದಿನೈದು', 'ಹದಿನಾರು', 'ಹದಿನೇಳು', 'ಹದಿನೆಂಟು', 'ಹತ್ತೊಂಬತ್ತು'];
const TENS_KN = ['', '', 'ಇಪ್ಪತ್ತು', 'ಮೂವತ್ತು', 'ನಲವತ್ತು', 'ಐವತ್ತು', 'ಅರವತ್ತು', 'ಎಪ್ಪತ್ತು', 'ಎಂಬತ್ತು', 'ತೊಂಬತ್ತು'];
const HUNDREDS_KN = ['', 'ನೂರು', 'ಇನ್ನೂರು', 'ಮುನ್ನೂರು', 'ನಾನ್ನೂರು', 'ಐನೂರು', 'ಆರುನೂರು', 'ಎಳುನೂರು', 'ಎಂಟುನೂರು', 'ಒಂಬೈನೂರು'];
const HUNDREDS_KN_COMPOUND = ['', 'ನೂರ', 'ಇನ್ನೂರ', 'ಮುನ್ನೂರ', 'ನಾನ್ನೂರ', 'ಐನೂರ', 'ಆರುನೂರ', 'ಎಳುನೂರ', 'ಎಂಟುನೂರ', 'ಒಂಬೈನೂರ'];

function integerToKannadaWords(num: number): string {
  if (num === 0) return 'ಸೊನ್ನೆ';
  if (num < 0) return 'ಮೈನಸ್ ' + integerToKannadaWords(Math.abs(num));

  if (num >= 100000) {
    const lakhs = Math.floor(num / 100000);
    const rem = num % 100000;
    return `${integerToKannadaWords(lakhs)} ಲಕ್ಷ ${rem > 0 ? integerToKannadaWords(rem) : ''}`.trim();
  }

  if (num >= 1000) {
    const thousands = Math.floor(num / 1000);
    const rem = num % 1000;
    const thPrefix = thousands === 1 ? 'ಒಂದು ಸಾವಿರ' : `${integerToKannadaWords(thousands)} ಸಾವಿರ`;
    return `${thPrefix} ${rem > 0 ? integerToKannadaWords(rem) : ''}`.trim();
  }

  if (num >= 100) {
    const hundreds = Math.floor(num / 100);
    const rem = num % 100;
    if (rem === 0) {
      return HUNDREDS_KN[hundreds] || 'ನೂರು';
    }
    const hWord = HUNDREDS_KN_COMPOUND[hundreds] || 'ನೂರ';
    return `${hWord} ${integerToKannadaWords(rem)}`.trim();
  }

  if (num < 20) {
    return ONES_KN[num];
  }

  const tens = Math.floor(num / 10);
  const ones = num % 10;
  if (ones === 0) {
    return TENS_KN[tens];
  }

  // Compound tens with Sandhi rules (e.g., 38 = ಮೂವತ್ತ + ಎಂಟು -> ಮೂವತ್ತೆಂಟು)
  const compoundPrefix: Record<number, string> = {
    2: 'ಇಪ್ಪತ್ತ',
    3: 'ಮೂವತ್ತ',
    4: 'ನಲವತ್ತ',
    5: 'ಐವತ್ತ',
    6: 'ಅರವತ್ತ',
    7: 'ಎಪ್ಪತ್ತ',
    8: 'ಎಂಬತ್ತ',
    9: 'ತೊಂಬತ್ತ'
  };

  const p = compoundPrefix[tens] || '';
  switch (ones) {
    case 1: return `${p}ೊಂದು`;
    case 2: return `${p}ೆರಡು`;
    case 3: return `${p}ಮೂರು`;
    case 4: return `${p}ನಾಲ್ಕು`;
    case 5: return `${p}ೈದು`;
    case 6: return `${p}ಾರು`;
    case 7: return `${p}ೇಳು`;
    case 8: return `${p}ೆಂಟು`;
    case 9: return `${p}ೊಂಬತ್ತು`;
    default: return `${p}${ONES_KN[ones]}`;
  }
}

/**
 * Normalizes text for English TTS (en-IN)
 */
export function normalizeEnglishForTTS(text: string): string {
  let res = text;

  // 1. Currency: ₹438 or Rs 438 or Rs. 438
  res = res.replace(/(?:₹|Rs\.?\s?)([0-9]+(?:\.[0-9]+)?)/gi, (_, num) => {
    const n = Math.round(parseFloat(num));
    return `${integerToEnglishWords(n)} rupees`;
  });

  // 2. Temperatures: e.g. 38°C or 28.5 °C
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?°C/gi, (_, num) => {
    const parts = num.split('.');
    const whole = integerToEnglishWords(parseInt(parts[0], 10));
    if (parts.length > 1) {
      return `${whole} point ${integerToEnglishWords(parseInt(parts[1], 10))} degrees Celsius`;
    }
    return `${whole} degrees Celsius`;
  });

  // 3. Units: kg, km, h/hours
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?kg\b/gi, (_, num) => {
    return `${num} kilograms`;
  });
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?km\b/gi, (_, num) => {
    return `${num} kilometers`;
  });
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?h\b/gi, (_, num) => {
    return `${num} hours`;
  });

  // 4. Fractions / Scales: 48/100
  res = res.replace(/([0-9]+)\/100/g, (_, num) => {
    return `${integerToEnglishWords(parseInt(num, 10))} out of one hundred`;
  });

  // 5. Percentages: 95%
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?%/g, (_, num) => {
    return `${num} percent`;
  });

  // 6. Time of day: 6:00 AM, 10:30 AM
  res = res.replace(/\b([0-9]{1,2}):([0-9]{2})\s?(AM|PM)\b/gi, (_, hr, min, ampm) => {
    const h = parseInt(hr, 10);
    const m = parseInt(min, 10);
    const period = ampm.toUpperCase().split('').join(' ');
    if (m === 0) {
      return `${integerToEnglishWords(h)} ${period}`;
    }
    return `${integerToEnglishWords(h)} ${integerToEnglishWords(m)} ${period}`;
  });

  // 7. CO2e
  res = res.replace(/CO2e/g, 'C O two equivalent');

  return res.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes text for Kannada TTS (kn-IN)
 */
export function normalizeKannadaForTTS(text: string): string {
  let res = text;

  // 1. Currency: ₹438 or 438 ರೂಪಾಯಿ
  res = res.replace(/(?:₹|Rs\.?\s?)([0-9]+)/gi, (_, num) => {
    const n = parseInt(num, 10);
    return `${integerToKannadaWords(n)} ರೂಪಾಯಿ`;
  });

  // 2. Temperatures: e.g. 38°C or 38 ಡಿಗ್ರಿ
  res = res.replace(/([0-9]+)\s?°C/gi, (_, num) => {
    const n = parseInt(num, 10);
    return `${integerToKannadaWords(n)} ಡಿಗ್ರಿ ಸೆಲ್ಸಿಯಸ್`;
  });

  // 3. Units: kg / ಕೆಜಿ
  res = res.replace(/([0-9]+(?:\.[0-9]+)?)\s?(?:kg|ಕೆಜಿ)\b/gi, (_, num) => {
    if (num.includes('.')) {
      const parts = num.split('.');
      return `${integerToKannadaWords(parseInt(parts[0], 10))} ಬಿಂದು ${integerToKannadaWords(parseInt(parts[1], 10))} ಕಿಲೋಗ್ರಾಂ`;
    }
    return `${integerToKannadaWords(parseInt(num, 10))} ಕಿಲೋಗ್ರಾಂ`;
  });

  // 4. Fractions / Scales: 48/100 or 48 ನೂರರಲ್ಲಿ
  res = res.replace(/([0-9]+)\/100/g, (_, num) => {
    return `ನೂರರಲ್ಲಿ ${integerToKannadaWords(parseInt(num, 10))}`;
  });

  // 5. Percentages: 95%
  res = res.replace(/([0-9]+)\s?%/g, (_, num) => {
    return `ಶೇಕಡಾ ${integerToKannadaWords(parseInt(num, 10))}`;
  });

  // 6. Time of day: e.g. 6:00 AM, 10:00 AM
  res = res.replace(/\b([0-9]{1,2}):([0-9]{2})\s?(AM|PM)\b/gi, (_, hr, _min, ampm) => {
    const h = parseInt(hr, 10);
    const isAm = ampm.toUpperCase() === 'AM';
    const period = isAm ? (h < 12 ? 'ಬೆಳಗ್ಗೆ' : 'ರಾತ್ರಿ') : (h < 5 ? 'ಮಧ್ಯಾಹ್ನ' : 'ಸಂಜೆ');
    return `${period} ${integerToKannadaWords(h)} ಗಂಟೆ`;
  });

  // 7. General standalone numbers in Kannada text
  res = res.replace(/\b([0-9]+)\b/g, (_, num) => {
    const n = parseInt(num, 10);
    if (!isNaN(n) && n <= 100000) {
      return integerToKannadaWords(n);
    }
    return num;
  });

  return res.replace(/\s+/g, ' ').trim();
}

/**
 * Main normalization entry point
 */
export function normalizeForTTS(text: string, language: TTSLanguage = 'kn-IN'): string {
  if (!text) return '';
  if (language === 'kn-IN' || language === ('kn' as any)) {
    return normalizeKannadaForTTS(text);
  }
  return normalizeEnglishForTTS(text);
}
