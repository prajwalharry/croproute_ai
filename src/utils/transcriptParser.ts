// Gnani Prisma Speech Transcript Parser
// Converts code-mixed Kannada, English, Kanglish, and Hindi agricultural voice transcripts
// into structured CropRoute AI shipment parameters across all 7 Shipment Setup fields.

import { ShipmentInputs } from '../types';

export type ShipmentFieldKey =
  | 'cropId'
  | 'quantityKg'
  | 'originId'
  | 'destinationId'
  | 'maxDeliveryHours'
  | 'vehicleId'
  | 'departureTime';

export interface ParsedShipmentIntent {
  cropId?: string;
  cropName?: string;
  quantityKg?: number;
  originId?: string;
  originName?: string;
  destinationId?: string;
  destinationName?: string;
  maxDeliveryHours?: number;
  vehicleId?: 'auto_rickshaw' | 'mini_truck' | 'refrigerated_van';
  vehicleName?: string;
  departureTime?: string;
  rawTranscript: string;
  confidence: number;
  matchedTokens: string[];
}

export interface ParseTranscriptOptions {
  fieldHint?: ShipmentFieldKey;
}

export const DEPARTURE_TIME_SLOTS: string[] = [
  '4:00 AM',
  '5:00 AM',
  '6:00 AM',
  '7:00 AM',
  '8:00 AM',
  '9:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
  '6:00 PM',
  '7:00 PM',
  '8:00 PM'
];

const KANNADA_DIGITS = '೦೧೨೩೪೫೬೭೮೯';
const DEVANAGARI_DIGITS = '०१२३४५६७८९';

/**
 * Converts Kannada/Devanagari numerals, comma-formatted thousands, and "a.m./p.m." dots
 * into clean ASCII text suitable for deterministic parsing.
 */
function normalizeNumeralsAndPunctuation(input: string): string {
  let out = input
    .replace(/[೦-೯]/g, (ch) => String(KANNADA_DIGITS.indexOf(ch)))
    .replace(/[०-९]/g, (ch) => String(DEVANAGARI_DIGITS.indexOf(ch)));

  // Normalize "1,500" -> "1500"
  out = out.replace(/(\d),(\d{3})\b/g, '$1$2');

  // Normalize "a.m." / "p.m." -> "am" / "pm"
  out = out
    .replace(/\ba\s*\.\s*m\s*\.?/gi, 'am')
    .replace(/\bp\s*\.\s*m\s*\.?/gi, 'pm');

  return out;
}

/**
 * Converts common spoken number phrases (English, Kannada, Kanglish, Hindi) into numeric tokens
 * while preserving surrounding unit/context words.
 */
function expandSpokenNumbers(input: string): string {
  let text = input
    .toLowerCase()
    .replace(/(\d+(?:\.\d+)?)\s*(?:and\s+a\s+half|and\s+half)/gi, (_, n: string) => ` ${parseFloat(n) + 0.5} `);

  // Direct half/decimal compound words in Kannada & Hindi
  const compoundReplacements: Array<[RegExp, string]> = [
    [/ಒಂದೂವರೆ|ಒಂದು\s*ವರೆ|onduvare|ondu\s*vare|ಡೆಡ್|डेढ़|dedh/gi, ' 1.5 '],
    [/ಎರಡೂವರೆ|ಎರಡು\s*ವರೆ|eraduvare|eradu\s*vare|ढाई|अढ़ाई|dhai|adhai/gi, ' 2.5 '],
    [/ಮೂರೂವರೆ|ಮೂರು\s*ವರೆ|mooruvare|muruvare|साढ़े\s*तीन|sadhe\s*teen/gi, ' 3.5 '],
    [/ನಾಲ್ಕೂವರೆ|ನಾಲ್ಕು\s*ವರೆ|nalkuvare|साढ़े\s*चार|sadhe\s*char/gi, ' 4.5 '],
    [/ಐದೂವರೆ|ಐದು\s*ವರೆ|aiduvare|साढ़े\s*पांच|साढ़े\s*पाँच|sadhe\s*panch/gi, ' 5.5 '],
    [/ಆರೂವರೆ|ಆರು\s*ವರೆ|aaruvare|साढ़े\s*छह|sadhe\s*chhah/gi, ' 6.5 '],
    [/ಏಳೂವರೆ|ಏಳು\s*ವರೆ|eluvare|साढ़े\s*सात|sadhe\s*saat/gi, ' 7.5 '],
    [/ಎಂಟೂವರೆ|ಎಂಟು\s*ವರೆ|entuvare|साढ़े\s*आठ|sadhe\s*aath/gi, ' 8.5 '],
    [/ಅರ್ಧ\s*ಟನ್|ardha\s*ton|half\s*(?:a\s*)?ton(?:ne)?|आधा\s*टन/gi, ' 0.5 ton '],
    [/\b(?:one|ondu|एक|ek)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 1.5 '],
    [/\b(?:two|eradu|दो|do)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 2.5 '],
    [/\b(?:three|mooru|तीन|teen)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 3.5 '],
    [/\b(?:four|nalku|चार|char)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 4.5 '],
    [/\b(?:five|aidu|पाँच|पांच|panch)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 5.5 '],
    [/\b(?:six|aaru|छह|chhah)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 6.5 '],
    [/\b(?:seven|elu|सात|saat)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 7.5 '],
    [/\b(?:eight|entu|आठ|aath)\s*(?:and\s+a\s+half|and\s+half)/gi, ' 8.5 '],
    [/\bhalf\s*(?:an?\s*)?(?:hour|hr)/gi, ' 0.5 hour '],
    [/(\d+)\s*point\s*(\d+)/gi, '$1.$2'],

    // Kannada multi-digit hundreds + compound forms (longest match first)
    [/ಮುನ್ನೂರಾ\s*ಐವತ್ತು|ಮುನ್ನೂರ\s*ಐವತ್ತು|munnura\s*aivattu/gi, ' 350 '],
    [/ಇನ್ನೂರಾ\s*ಐವತ್ತು|ಇನ್ನೂರ\s*ಐವತ್ತು|innura\s*aivattu/gi, ' 250 '],
    [/ನಾನ್ನೂರಾ\s*ಐವತ್ತು|ನಾನ್ನೂರ\s*ಐವತ್ತು|ನಾಲ್ಕು\s*ನೂರಾ\s*ಐವತ್ತು|nannura\s*aivattu/gi, ' 450 '],
    [/ಐನೂರಾ\s*ಐವತ್ತು|ಐನೂರ\s*ಐವತ್ತು|ainura\s*aivattu/gi, ' 550 '],
    [/ನೂರಾ\s*ಐವತ್ತು|ನೂರ\s*ಐವತ್ತು|nura\s*aivattu/gi, ' 150 '],
    [/ಎರಡು\s*ಸಾವಿರ|eradu\s*savira|दो\s*हज़ार|दो\s*हजार/gi, ' 2000 '],
    [/ಒಂದು\s*ಸಾವಿರ|ondu\s*savira|एक\s*हज़ार|एक\s*हजार/gi, ' 1000 '],
    [/ಸಾವಿರ\s*ಕೆಜಿ|savira\s*kg/gi, ' 1000 kg '],
    [/ಒಂಬೈನೂರು|ಒಂಬತ್ತು\s*ನೂರು|ombainuru/gi, ' 900 '],
    [/ಎಂಟುನೂರು|ಎಂಟು\s*ನೂರು|entunuru/gi, ' 800 '],
    [/ಏಳುನೂರು|ಎಳುನೂರು|ಏಳು\s*ನೂರು|elunuru/gi, ' 700 '],
    [/ಆರುನೂರು|ಆರು\s*ನೂರು|arunuru/gi, ' 600 '],
    [/ಐನೂರು|ಐದು\s*ನೂರು|ainuru|ainooru|पाँच\s*सौ|पांच\s*सौ|paanch\s*sau|panch\s*sau/gi, ' 500 '],
    [/ನಾನ್ನೂರು|ನಾಲ್ಕು\s*ನೂರು|nannuru|nannooru|चार\s*सौ|char\s*sau/gi, ' 400 '],
    [/ಮುನ್ನೂರು|ಮೂರು\s*ನೂರು|munnuru|munnooru|तीन\s*सौ|teen\s*sau/gi, ' 300 '],
    [/ಇನ್ನೂರು|ಎರಡು\s*ನೂರು|innuru|innooru|दो\s*सौ|do\s*sau/gi, ' 200 '],
    [/ನೂರು|ಒಂದು\s*ನೂರು|एक\s*सौ|ek\s*sau/gi, ' 100 '],

    // Kannada tens & units
    [/ತೊಂಬತ್ತು/gi, ' 90 '],
    [/ಎಂಬತ್ತು/gi, ' 80 '],
    [/ಎಪ್ಪತ್ತು/gi, ' 70 '],
    [/ಅರವತ್ತು/gi, ' 60 '],
    [/ಐವತ್ತು|पचास/gi, ' 50 '],
    [/ನಲವತ್ತು|चालीस/gi, ' 40 '],
    [/ಮೂವತ್ತು|तीस/gi, ' 30 '],
    [/ಇಪ್ಪತ್ತೈದು|पच्चीस/gi, ' 25 '],
    [/ಇಪ್ಪತ್ತು|बीस/gi, ' 20 '],
    [/ಹದಿನೈದು|पंद्रह/gi, ' 15 '],
    [/ಹನ್ನೆರಡು|बारह/gi, ' 12 '],
    [/ಹನ್ನೊಂದು|ग्यारह/gi, ' 11 '],
    [/ಹತ್ತು|दस/gi, ' 10 '],
    [/ಒಂಬತ್ತು|नौ/gi, ' 9 '],
    [/ಎಂಟು|आठ/gi, ' 8 '],
    [/ಏಳು|ಎಳು|सात/gi, ' 7 '],
    [/ಆರು|छह/gi, ' 6 '],
    [/ಐದು|पाँच|पांच/gi, ' 5 '],
    [/ನಾಲ್ಕು|चार/gi, ' 4 '],
    [/ಮೂರು|तीन/gi, ' 3 '],
    [/ಎರಡು|दो/gi, ' 2 '],
    [/ಒಂದು|एक/gi, ' 1 ']
  ];

  for (const [pattern, replacement] of compoundReplacements) {
    text = text.replace(pattern, replacement);
  }

  // English compound numbers: e.g. "two thousand five hundred", "three hundred fifty", "twenty five"
  const smallWordToNum: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    ondu: 1, eradu: 2, mooru: 3, muru: 3, nalku: 4, aidu: 5,
    aaru: 6, elu: 7, entu: 8, ombattu: 9, hattu: 10,
    ek: 1, teen: 3, char: 4, panch: 5, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10
  };

  const numberWordAlternation =
    '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|ondu|eradu|mooru|muru|nalku|aidu|aaru|elu|entu|ombattu|hattu|ek|teen|char|panch|chhah|saat|aath|nau|das)';

  const engPhraseRegex = new RegExp(`\\b(${numberWordAlternation}(?:[\\s-]+(?:and\\s+)?${numberWordAlternation})*)\\b`, 'gi');
  text = text.replace(engPhraseRegex, (full) => {
    const tokens = full.toLowerCase().split(/[\s-]+/).filter((w) => w && w !== 'and');
    let total = 0;
    let current = 0;
    let matchedAny = false;

    for (const tok of tokens) {
      if (tok === 'hundred') {
        current = (current === 0 ? 1 : current) * 100;
        matchedAny = true;
      } else if (tok === 'thousand') {
        total += (current === 0 ? 1 : current) * 1000;
        current = 0;
        matchedAny = true;
      } else if (tok in smallWordToNum) {
        current += smallWordToNum[tok];
        matchedAny = true;
      }
    }

    if (!matchedAny) return full;
    return String(total + current);
  });

  // Collapse excess spaces
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Snaps any 24-hour (hours, minutes) pair to the exact dropdown slot string in ShipmentForm ('4:00 AM' .. '8:00 PM').
 */
export function snapToDepartureTimeSlot(hour24: number, minute: number = 0): string {
  let rounded = minute >= 30 ? hour24 + 1 : hour24;
  if (rounded < 4) rounded = 4;
  if (rounded > 20) rounded = 20;

  if (rounded === 12) return '12:00 PM';
  if (rounded > 12) return `${rounded - 12}:00 PM`;
  return `${rounded}:00 AM`;
}

/**
 * Normalizes a legacy or spoken time label (e.g. "06:00 AM") to an exact ShipmentForm option ("6:00 AM").
 */
export function normalizeSelectDepartureTime(timeLabel?: string): string | undefined {
  if (!timeLabel) return undefined;
  const trimmed = timeLabel.trim().toUpperCase();
  if (DEPARTURE_TIME_SLOTS.includes(trimmed)) return trimmed;

  const m = trimmed.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/);
  if (!m) return undefined;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ap = m[3];
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return snapToDepartureTimeSlot(h, min);
}

/**
 * Extracts Scheduled Departure Time and returns both normalized slot and text with matched span blanked out
 * so time digits cannot be misread as kg quantities or delivery-hour limits.
 */
function extractDepartureTime(
  normalizedText: string,
  fieldHint?: ShipmentFieldKey
): { departureTime?: string; matchedLabel?: string; remainingText: string } {
  let working = normalizedText;

  const blankSpan = (start: number, length: number): string =>
    working.slice(0, start) + ' ' + working.slice(start + length);

  // Guard: If the phrase is clearly a duration constraint (e.g. "within 4 hours", "6 ಗಂಟೆ ಒಳಗೆ"), do NOT match as departure time.
  // 1. Explicit HH(:MM)? am/pm (e.g., "6 am", "10:00 am", "2:30 pm", "at 6 pm")
  const explicitAmPm = working.match(
    /(?:(?:depart(?:ing|ure)?|leave|leaving|start(?:ing)?|dispatch(?:ing)?|scheduled?|at|by|around|@|ಹೊರಡುವ|ಹೊರಡು|ಪ್ರಸ್ಥಾನ|रवाना)?\s*)(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i
  );
  if (explicitAmPm && explicitAmPm.index !== undefined) {
    const rawHour = parseInt(explicitAmPm[1], 10);
    const min = explicitAmPm[2] ? parseInt(explicitAmPm[2], 10) : 0;
    const ampm = explicitAmPm[3].toLowerCase();
    if (rawHour >= 1 && rawHour <= 12 && min >= 0 && min < 60) {
      let hour24 = rawHour;
      if (ampm === 'pm' && hour24 < 12) hour24 += 12;
      if (ampm === 'am' && hour24 === 12) hour24 = 0;
      const slot = snapToDepartureTimeSlot(hour24, min);
      return {
        departureTime: slot,
        matchedLabel: slot,
        remainingText: blankSpan(explicitAmPm.index, explicitAmPm[0].length)
      };
    }
  }

  // 2. 24-hour HH:MM notation (e.g. "14:00", "06:00", "17:30")
  const hhmm24 = working.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (hhmm24 && hhmm24.index !== undefined) {
    const h = parseInt(hhmm24[1], 10);
    const min = parseInt(hhmm24[2], 10);
    const slot = snapToDepartureTimeSlot(h, min);
    return {
      departureTime: slot,
      matchedLabel: slot,
      remainingText: blankSpan(hhmm24.index, hhmm24[0].length)
    };
  }

  // 3. Period + number in EN/KN/HI (e.g., "morning 6", "ಬೆಳಗ್ಗೆ 6 ಗಂಟೆಗೆ", "ಮಧ್ಯಾಹ್ನ 2", "ಸಂಜೆ 5 ಗಂಟೆ", "सुबह 6 बजे", "शाम 5")
  const periodBeforeRegex =
    /(early\s*morning|pre-?dawn|dawn|morning|noon|midday|afternoon|evening|dusk|sunset|night|ಮುಂಜಾನೆ|ಬೆಳಗ್ಗೆ|ಬೆಳಿಗ್ಗೆ|belagge|beligge|ಮಧ್ಯಾಹ್ನ|madhyahna|ಸಂಜೆ|sanje|ರಾತ್ರಿ|ratri|सुबह|subah|दोपहर|dopahar|शाम|shaam|रात)\s*(?:at|around|by|@)?\s*(\d{1,2})(?:\s*(?:o'?clock|ಗಂಟೆಗೆ?|gantege?|ಬಜೆ|बजे|baje))?(?!\s*(?:hours?|hrs?|hr|ಗಂಟೆ\s*ಒಳಗೆ|ಒಳಗೆ|olage|ghant|घंट))/i;
  const periodBefore = working.match(periodBeforeRegex);
  if (periodBefore && periodBefore.index !== undefined) {
    const period = periodBefore[1].toLowerCase();
    let hour = parseInt(periodBefore[2], 10);
    if (hour >= 1 && hour <= 20) {
      const isPmPeriod = /noon|midday|afternoon|evening|dusk|sunset|night|ಮಧ್ಯಾಹ್ನ|madhyahna|ಸಂಜೆ|sanje|ರಾತ್ರಿ|ratri|दोपहर|dopahar|शाम|shaam|रात/.test(
        period
      );
      if (isPmPeriod && hour < 12) hour += 12;
      const slot = snapToDepartureTimeSlot(hour, 0);
      return {
        departureTime: slot,
        matchedLabel: slot,
        remainingText: blankSpan(periodBefore.index, periodBefore[0].length)
      };
    }
  }

  // 4. Number + period/clock marker (e.g., "6 in the morning", "2 in afternoon", "5 o'clock evening", "6 ಗಂಟೆಗೆ", "10 o'clock")
  const numberBeforePeriodRegex =
    /(\d{1,2})\s*(?:o'?clock|in\s+the|at|ಗಂಟೆಗೆ|gantege|ಬಜೆ|बजे|baje)?\s*(early\s*morning|morning|noon|afternoon|evening|night|ಬೆಳಗ್ಗೆ|ಬೆಳಿಗ್ಗೆ|belagge|ಮಧ್ಯಾಹ್ನ|madhyahna|ಸಂಜೆ|sanje|ರಾತ್ರಿ|सुबह|दोपहर|शाम|रात)/i;
  const numBefore = working.match(numberBeforePeriodRegex);
  if (numBefore && numBefore.index !== undefined) {
    let hour = parseInt(numBefore[1], 10);
    const period = numBefore[2].toLowerCase();
    if (hour >= 1 && hour <= 20) {
      const isPmPeriod = /noon|afternoon|evening|night|ಮಧ್ಯಾಹ್ನ|madhyahna|ಸಂಜೆ|sanje|ರಾತ್ರಿ|दोपहर|शाम|रात/.test(period);
      if (isPmPeriod && hour < 12) hour += 12;
      const slot = snapToDepartureTimeSlot(hour, 0);
      return {
        departureTime: slot,
        matchedLabel: slot,
        remainingText: blankSpan(numBefore.index, numBefore[0].length)
      };
    }
  }

  // 5. Explicit departure verb + hour or o'clock / ಗಂಟೆಗೆ / बजे (e.g. "departing at 6", "leave at 10", "ಹೊರಡುವುದು 6 ಗಂಟೆಗೆ", "6 ಗಂಟೆಗೆ ಹೊರಡು")
  const depVerbHour = working.match(
    /(?:depart(?:ing|ure)?|leave|leaving|start(?:ing)?|dispatch(?:ing)?|scheduled?|ಹೊರಡುವ(?:ುದು)?|ಹೊರಡು|ಪ್ರಸ್ಥಾನ|रवाना|निकलना)\s*(?:time)?\s*(?:at|by|around|is|@)?\s*(\d{1,2})(?:\s*(?:o'?clock|ಗಂಟೆಗೆ?|gantege?|बजे|baje))?(?!\s*(?:hours?|hrs?|hr|kg|kilos?|tons?|quintals?|ಕೆಜಿ|ಟನ್|ಕ್ವಿಂಟಾಲ್|ಒಳಗೆ))/i
  );
  if (depVerbHour && depVerbHour.index !== undefined) {
    let h = parseInt(depVerbHour[1], 10);
    if (h >= 1 && h <= 20) {
      if (h >= 1 && h <= 3) h += 12; // 1-3 outside 4 AM - 8 PM AM range -> afternoon PM
      const slot = snapToDepartureTimeSlot(h, 0);
      return {
        departureTime: slot,
        matchedLabel: slot,
        remainingText: blankSpan(depVerbHour.index, depVerbHour[0].length)
      };
    }
  }

  // 5b. Kannada dative "6 ಗಂಟೆಗೆ" / Hindi "6 बजे" / English "6 o'clock" even without period word
  const clockOnly = working.match(/(\d{1,2})\s*(?:o'?clock|ಗಂಟೆಗೆ|gantege|ಬಜೆ|बजे|baje)(?!\s*(?:ಒಳಗೆ|olage))/i);
  if (clockOnly && clockOnly.index !== undefined) {
    let h = parseInt(clockOnly[1], 10);
    if (h >= 1 && h <= 20) {
      if (h >= 1 && h <= 3) h += 12;
      const slot = snapToDepartureTimeSlot(h, 0);
      return {
        departureTime: slot,
        matchedLabel: slot,
        remainingText: blankSpan(clockOnly.index, clockOnly[0].length)
      };
    }
  }

  // 6. Field-specific fallback when user explicitly clicked mic on Scheduled Departure Time
  if (fieldHint === 'departureTime') {
    if (/pre-?dawn|early\s*morning|ಮುಂಜಾನೆ/i.test(working)) {
      return { departureTime: '5:00 AM', matchedLabel: '5:00 AM', remainingText: '' };
    }
    if (/morning|dawn|ಬೆಳಗ್ಗೆ|ಬೆಳಿಗ್ಗೆ|belagge|सुबह|subah/i.test(working)) {
      return { departureTime: '6:00 AM', matchedLabel: '6:00 AM', remainingText: '' };
    }
    if (/noon|midday/i.test(working)) {
      return { departureTime: '12:00 PM', matchedLabel: '12:00 PM', remainingText: '' };
    }
    if (/afternoon|ಮಧ್ಯಾಹ್ನ|madhyahna|दोपहर|dopahar/i.test(working)) {
      return { departureTime: '2:00 PM', matchedLabel: '2:00 PM', remainingText: '' };
    }
    if (/evening|sunset|dusk|ಸಂಜೆ|sanje|शाम|shaam/i.test(working)) {
      return { departureTime: '6:00 PM', matchedLabel: '6:00 PM', remainingText: '' };
    }
    if (/night|ರಾತ್ರಿ|ratri|रात/i.test(working)) {
      return { departureTime: '8:00 PM', matchedLabel: '8:00 PM', remainingText: '' };
    }

    const bareHour = working.match(/(\d{1,2})/);
    if (bareHour) {
      let h = parseInt(bareHour[1], 10);
      if (h >= 1 && h <= 20) {
        if (h >= 1 && h <= 3) h += 12;
        const slot = snapToDepartureTimeSlot(h, 0);
        return { departureTime: slot, matchedLabel: slot, remainingText: '' };
      }
    }
  } else {
    // Full-sentence mode: match period-only departure ONLY with explicit departure verb (avoid false positives on "afternoon heat")
    if (/(?:depart|leave|leaving|start|dispatch|ಹೊರಡು|रवाना)/i.test(working)) {
      if (/early\s*morning|ಮುಂಜಾನೆ/i.test(working)) {
        return { departureTime: '5:00 AM', matchedLabel: '5:00 AM', remainingText: working };
      }
      if (/noon|12\s*pm/i.test(working)) {
        return { departureTime: '12:00 PM', matchedLabel: '12:00 PM', remainingText: working };
      }
    }
  }

  return { remainingText: working };
}

/**
 * Extracts Max Acceptable Delivery Time (Hours) and removes its consumed text span.
 * Valid form range: 1.0 to 12.0 hours (step 0.5).
 */
function extractMaxDeliveryHours(
  remainingText: string,
  fieldHint?: ShipmentFieldKey
): { maxDeliveryHours?: number; remainingText: string } {
  let working = remainingText;

  const clampHours = (val: number): number => {
    const stepped = Math.round(val * 2) / 2;
    return Math.min(12, Math.max(1, stepped));
  };

  const blankSpan = (start: number, length: number): string =>
    working.slice(0, start) + ' ' + working.slice(start + length);

  // 1. Hours + minutes combo (e.g. "2 hours 30 minutes", "3 hr 30 min", "2h 30m")
  const hrMinMatch = working.match(
    /(?:(?:max(?:imum)?|within|under|limit|acceptable|acceptability|delivery\s*time)\s*)?(\d{1,2})\s*(?:hours?|hrs?|hr|h)\s*(\d{1,2})\s*(?:minutes?|mins?|min|m)\b/i
  );
  if (hrMinMatch && hrMinMatch.index !== undefined) {
    const hrs = parseInt(hrMinMatch[1], 10);
    const mins = parseInt(hrMinMatch[2], 10);
    const total = clampHours(hrs + mins / 60);
    return {
      maxDeliveryHours: total,
      remainingText: blankSpan(hrMinMatch.index, hrMinMatch[0].length)
    };
  }

  // 2. Explicit number + hours unit (e.g., "within 4 hours", "3.5 hrs", "max 5 hour", "4 ಗಂಟೆ ಒಳಗೆ", "3 घंटे में")
  const hrMatch = working.match(
    /(?:(?:max(?:imum)?|within|under|limit|acceptable|acceptability|delivery\s*(?:time)?|deadline)\s*(?:of|is|in|:)?\s*)?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|ಗಂಟೆ(?:\s*ಒಳಗೆ|ಯೊಳಗೆ)?|ತಾಸು|gante(?:\s*olage)?|ghant[ae]|घंटे|घंटा|घण्टे)(?:\s*(?:limit|max|within|deadline|ಒಳಗೆ|olage|अंदर|तक|में))?/i
  );
  if (hrMatch && hrMatch.index !== undefined) {
    const val = parseFloat(hrMatch[1]);
    if (!isNaN(val) && val > 0 && val <= 24) {
      return {
        maxDeliveryHours: clampHours(val),
        remainingText: blankSpan(hrMatch.index, hrMatch[0].length)
      };
    }
  }

  // 3. Explicit deadline keyword before number even without "hours" (e.g., "max acceptability 4", "delivery time limit 3.5")
  const keywordOnlyMatch = working.match(
    /(?:max(?:imum)?\s*(?:acceptable|acceptability)?\s*(?:delivery)?\s*(?:time)?|delivery\s*time(?:\s*limit)?|deadline)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\b/i
  );
  if (keywordOnlyMatch && keywordOnlyMatch.index !== undefined) {
    const val = parseFloat(keywordOnlyMatch[1]);
    if (!isNaN(val) && val >= 0.5 && val <= 12) {
      return {
        maxDeliveryHours: clampHours(val),
        remainingText: blankSpan(keywordOnlyMatch.index, keywordOnlyMatch[0].length)
      };
    }
  }

  // 4. Minutes only (e.g. "90 minutes within", "120 mins")
  const minsMatch = working.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|ನಿಮಿಷ|निमिश|मिनट)/i);
  if (minsMatch && minsMatch.index !== undefined) {
    const mins = parseFloat(minsMatch[1]);
    if (!isNaN(mins) && mins >= 30 && mins <= 720) {
      return {
        maxDeliveryHours: clampHours(mins / 60),
        remainingText: blankSpan(minsMatch.index, minsMatch[0].length)
      };
    }
  }

  // 5. Per-field dictation fallback ("4", "3.5", "ನಾಲ್ಕು")
  if (fieldHint === 'maxDeliveryHours') {
    const bare = working.match(/(\d+(?:\.\d+)?)/);
    if (bare) {
      const val = parseFloat(bare[1]);
      if (!isNaN(val) && val > 0) {
        return {
          maxDeliveryHours: clampHours(val),
          remainingText: ''
        };
      }
    }
  }

  return { remainingText: working };
}

/**
 * Extracts Quantity in kilograms from unconsumed text.
 */
function extractQuantityKg(
  remainingText: string,
  fieldHint?: ShipmentFieldKey
): { quantityKg?: number; label?: string } {
  // Strip price and temperature numbers so "₹25/kg" or "38°C" never masquerade as quantity
  const cleaned = remainingText
    .replace(/(?:₹|rs\.?|rupees?)\s*\d+(?:\.\d+)?(?:\s*\/\s*kg)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:°\s*c|degrees?\s*(?:celsius)?|ಡಿಗ್ರಿ)/gi, ' ');

  // 1. Tons / Tonnes
  const tonMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:tons?|tonnes?|ಟನ್|टन)/i);
  if (tonMatch) {
    const kg = Math.max(1, Math.round(parseFloat(tonMatch[1]) * 1000));
    return { quantityKg: kg, label: `${tonMatch[1]} Ton (${kg} kg)` };
  }

  // 2. Quintals
  const quintalMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:quintals?|ಕ್ವಿಂಟಾಲ್|ಕ್ವಿಂಟಲ್|क्विंटल)/i);
  if (quintalMatch) {
    const kg = Math.max(1, Math.round(parseFloat(quintalMatch[1]) * 100));
    return { quantityKg: kg, label: `${quintalMatch[1]} Quintal (${kg} kg)` };
  }

  // 3. Kilograms / Kg / Kilos
  const kgMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:kgs?|kilos?|kilograms?|ಕೆ\.?ಜಿ|ಕಿಲೋ(?:ಗ್ರಾಂ)?|किलो(?:ग्राम)?|किग्रा)/i);
  if (kgMatch) {
    const kg = Math.max(1, Math.round(parseFloat(kgMatch[1])));
    return { quantityKg: kg, label: `${kg} kg` };
  }

  // 4. Quantity keyword before number (e.g. "quantity 650", "weight 300")
  const qtyKeywordMatch = cleaned.match(/(?:quantity|qty|weight|load|ತೂಕ|ಪ್ರಮಾಣ|वजन|मात्रा)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\b/i);
  if (qtyKeywordMatch) {
    const kg = Math.max(1, Math.round(parseFloat(qtyKeywordMatch[1])));
    return { quantityKg: kg, label: `${kg} kg` };
  }

  // 5. Field-specific fallback ("500", "25", "ಐನೂರು")
  if (fieldHint === 'quantityKg') {
    const bare = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (bare) {
      const kg = Math.max(1, Math.round(parseFloat(bare[1])));
      return { quantityKg: kg, label: `${kg} kg` };
    }
  }

  // 6. Full-sentence standalone number >= 10 not paired with non-weight symbols
  const standalone = cleaned.match(/\b([1-9][0-9]{1,4})\b/);
  if (standalone) {
    const kg = parseInt(standalone[1], 10);
    return { quantityKg: kg, label: `${kg} kg` };
  }

  return {};
}

export function parseShipmentTranscript(
  transcript: string,
  options: ParseTranscriptOptions = {}
): ParsedShipmentIntent {
  if (!transcript || typeof transcript !== 'string') {
    return {
      rawTranscript: '',
      confidence: 0,
      matchedTokens: []
    };
  }

  const { fieldHint } = options;
  const asciiText = normalizeNumeralsAndPunctuation(transcript);
  const text = expandSpokenNumbers(asciiText);
  const matchedTokens: string[] = [];
  let matchedPoints = 0;

  let cropId: string | undefined;
  let cropName: string | undefined;
  let quantityKg: number | undefined;
  let originId: string | undefined;
  let originName: string | undefined;
  let destinationId: string | undefined;
  let destinationName: string | undefined;
  let maxDeliveryHours: number | undefined;
  let vehicleId: 'auto_rickshaw' | 'mini_truck' | 'refrigerated_van' | undefined;
  let vehicleName: string | undefined;
  let departureTime: string | undefined;

  // 1. Parse Crop Type
  if (/tomat|tamota|tamatar|ಟೊಮೆಟೊ|ಟೊಮೇಟೊ|ಟೊಮ್ಯಾಟೋ|टमाटर/i.test(text)) {
    cropId = 'tomato';
    cropName = 'Tomato';
    matchedTokens.push('Tomato (ಟೊಮೆಟೊ)');
    matchedPoints += 1;
  } else if (
    /leafy|greens?|spinach|palak|methi|coriander|soppu|soppugalu|ಸೊಪ್ಪು|ಪಾಲಕ್|ತೊಪ್ಪಲು|ಹಸಿರು\s*ತರಕಾರಿ|पत्तेदार|पालक|साग|हरी\s*सब्जी/i.test(
      text
    )
  ) {
    cropId = 'leafy_vegetables';
    cropName = 'Leafy vegetables';
    matchedTokens.push('Leafy vegetables (ಸೊಪ್ಪು)');
    matchedPoints += 1;
  } else if (/mango|mavu|mavina|aam|ಮಾವು|ಮಾವಿನ|आम/i.test(text)) {
    cropId = 'mango';
    cropName = 'Mango';
    matchedTokens.push('Mango (ಮಾವು)');
    matchedPoints += 1;
  } else if (/banana|baale|balehannu|kela|ಬಾಳೆ|ಬಾಳೆಹಣ್ಣು|केला|केले/i.test(text)) {
    cropId = 'banana';
    cropName = 'Banana';
    matchedTokens.push('Banana (ಬಾಳೆ)');
    matchedPoints += 1;
  } else if (/potato|aloo|alu|alugadde|aalugadde|batata|ಆಲೂ|ಆಲೂಗಡ್ಡೆ|आलू/i.test(text)) {
    cropId = 'potato';
    cropName = 'Potato';
    matchedTokens.push('Potato (ಆಲೂಗಡ್ಡೆ)');
    matchedPoints += 1;
  }

  // 2. Parse Scheduled Departure Time FIRST (protects hours/clock numbers from quantity/delivery extraction)
  const depExtracted = extractDepartureTime(text, fieldHint);
  if (depExtracted.departureTime) {
    departureTime = depExtracted.departureTime;
    matchedTokens.push(`Departure: ${departureTime}`);
    matchedPoints += 1;
  }

  // 3. Parse Max Acceptable Delivery Time (Hours) NEXT
  const maxHrsExtracted = extractMaxDeliveryHours(depExtracted.remainingText, fieldHint);
  if (maxHrsExtracted.maxDeliveryHours !== undefined) {
    maxDeliveryHours = maxHrsExtracted.maxDeliveryHours;
    matchedTokens.push(`Max Delivery: ${maxDeliveryHours} h`);
    matchedPoints += 1;
  }

  // 4. Parse Quantity (kg) from remaining unconsumed text
  const qtyExtracted = extractQuantityKg(maxHrsExtracted.remainingText, fieldHint);
  if (qtyExtracted.quantityKg !== undefined) {
    quantityKg = qtyExtracted.quantityKg;
    matchedTokens.push(qtyExtracted.label || `${quantityKg} kg`);
    matchedPoints += 1;
  }

  // 5. Parse Origin Farm
  if (/harihar|ಹರಿಹರ|हरिहर|\bfarm\s*b\b|ಫಾರ್ಮ್\s*ಬಿ/i.test(text)) {
    originId = 'harihar_b';
    originName = 'Harihar Farm B';
    matchedTokens.push('Origin: Harihar Farm B');
    matchedPoints += 1;
  } else if (/channagiri|chanagiri|chennagiri|channageri|ಚನ್ನಗಿರಿ|चन्नगिरी|\bfarm\s*c\b|ಫಾರ್ಮ್\s*ಸಿ/i.test(text)) {
    originId = 'channagiri_c';
    originName = 'Channagiri Farm C';
    matchedTokens.push('Origin: Channagiri Farm C');
    matchedPoints += 1;
  } else if (/jagalur|jaglur|jagaloor|ಜಗಳೂರು|जगलूर|\bfarm\s*d\b|ಫಾರ್ಮ್\s*ಡಿ/i.test(text)) {
    originId = 'jagalur_d';
    originName = 'Jagalur Farm D';
    matchedTokens.push('Origin: Jagalur Farm D');
    matchedPoints += 1;
  } else if (/davangere|davanagere|davangiri|dawangere|\bdvg\b|ದಾವಣಗೆರೆ|दावणगेरे|\bfarm\s*a\b|ಫಾರ್ಮ್\s*ಎ/i.test(text)) {
    originId = 'davangere_a';
    originName = 'Davangere Farm A';
    matchedTokens.push('Origin: Davangere Farm A');
    matchedPoints += 1;
  }

  // 6. Parse Destination Facility
  if (/regional\s*collection|collection\s*(?:center|centre|hub)|\brcc\b|r\.?\s*c\.?\s*c\.?|ಸಂಗ್ರಹ|संग्रह/i.test(text)) {
    destinationId = 'regional_collection';
    destinationName = 'Regional Collection Center';
    matchedTokens.push('Destination: Regional Collection Center');
    matchedPoints += 1;
  } else if (/wholesale|market|mandi|\bapmc\b|bengaluru|bangalore|\bblr\b|ಬೆಂಗಳೂರು|ಮಾರುಕಟ್ಟೆ|ಮಾರ್ಕೆಟ್|ಮಂಡಿ|मंडी|बाजार/i.test(text)) {
    destinationId = 'wholesale_market';
    destinationName = 'Wholesale Market Hub';
    matchedTokens.push('Destination: Wholesale Market Hub');
    matchedPoints += 1;
  } else if (
    /central\s*processing|processing\s*(?:facility|center|centre|plant|unit)|\bcpf\b|c\.?\s*p\.?\s*f\.?|ಸಂಸ್ಕರಣಾ|ಪ್ರೊಸೆಸಿಂಗ್|प्रसंस्करण/i.test(
      text
    )
  ) {
    destinationId = 'central_processing';
    destinationName = 'Central Processing Facility';
    matchedTokens.push('Destination: Central Processing Facility');
    matchedPoints += 1;
  }

  // 7. Parse Transport Vehicle (refrigerated checked BEFORE generic truck/van)
  if (/auto|rickshaw|three[\s-]*wheeler|3[\s-]*wheeler|ಆಟೋ|ರಿಕ್ಷಾ|ऑटो/i.test(text)) {
    vehicleId = 'auto_rickshaw';
    vehicleName = 'Auto-rickshaw cargo';
    matchedTokens.push('Vehicle: Auto-rickshaw');
    matchedPoints += 1;
  } else if (/refrigerat|\breefer\b|chiller|cold\s*(?:van|truck|storage)|ac\s*van|freezer|ಫ್ರಿಡ್ಜ್|ಶೀತಲೀಕೃತ|ರೆಫ್ರಿಜರೇಟೆಡ್|कोल्ड\s*वैन|रेफ्रिजरेटेड/i.test(text)) {
    vehicleId = 'refrigerated_van';
    vehicleName = 'Refrigerated van';
    matchedTokens.push('Vehicle: Refrigerated van');
    matchedPoints += 1;
  } else if (/mini[\s-]*truck|tata\s*ace|\bace\b|pickup|bolero|dost|tempo|ಟ್ರಕ್|ಮಿನಿ\s*ಟ್ರಕ್|ट्रक|\btruck\b|\bvan\b/i.test(text)) {
    vehicleId = 'mini_truck';
    vehicleName = 'Mini truck';
    matchedTokens.push('Vehicle: Mini truck');
    matchedPoints += 1;
  }

  // Heuristic confidence (0 to 1, maintaining >= 0.75 when 3+ core fields match)
  const confidence = Math.min(1.0, Number((matchedPoints / 4).toFixed(2)));

  return {
    cropId,
    cropName,
    quantityKg,
    originId,
    originName,
    destinationId,
    destinationName,
    maxDeliveryHours,
    vehicleId,
    vehicleName,
    departureTime,
    rawTranscript: transcript.trim(),
    confidence,
    matchedTokens
  };
}

/**
 * Pure helper that merges any recognized fields from a ParsedShipmentIntent into existing ShipmentInputs,
 * preserving all unmentioned fields untouched.
 */
export function mergeParsedIntentIntoShipment(
  current: ShipmentInputs,
  intent: ParsedShipmentIntent
): ShipmentInputs {
  const safeDeparture = normalizeSelectDepartureTime(intent.departureTime);
  return {
    ...current,
    ...(intent.cropId ? { cropId: intent.cropId } : {}),
    ...(intent.quantityKg && intent.quantityKg > 0 ? { quantityKg: intent.quantityKg } : {}),
    ...(intent.originId ? { originId: intent.originId } : {}),
    ...(intent.destinationId ? { destinationId: intent.destinationId } : {}),
    ...(intent.maxDeliveryHours && intent.maxDeliveryHours >= 1
      ? { maxDeliveryHours: intent.maxDeliveryHours }
      : {}),
    ...(intent.vehicleId ? { vehicleId: intent.vehicleId } : {}),
    ...(safeDeparture ? { departureTime: safeDeparture } : {})
  };
}
