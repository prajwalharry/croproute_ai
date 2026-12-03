import { describe, it, expect } from 'vitest';
import {
  buildKannadaRecommendation,
  buildWhatsAppSummary,
  KannadaRecParams,
  WhatsAppSummaryParams
} from './kannada';
import { TRANSLATIONS, CROP_NAMES_KN, VEHICLE_NAMES_KN, TranslationsDictionary } from '../data/translations';
import { CROPS } from '../data/crops';
import { VEHICLE_OPTIONS } from '../data/vehicles';

describe('CropRoute AI: Kannada & WhatsApp Accessibility Engine (Stage 4)', () => {
  const sampleParams: KannadaRecParams = {
    cropNameKn: 'ಟೊಮೆಟೊ (Tomato)',
    routeName: 'Route C, Shaded Canal Road',
    vehicleNameKn: 'ಮಿನಿ ಟ್ರಕ್ (Mini Truck)',
    departureTime: '6:00 AM',
    rsSaved: 438,
    foodSavedKg: 17.5,
    tempC: 32,
    riskScore: 48
  };

  it('TEST 1: Builds deterministic Kannada recommendation without NaN or undefined', () => {
    const text = buildKannadaRecommendation(sampleParams);

    expect(text).toContain('ಟೊಮೆಟೊ');
    expect(text).toContain('Route C, Shaded Canal Road');
    expect(text).toContain('ಮಿನಿ ಟ್ರಕ್');
    expect(text).toContain('6:00 AM');
    expect(text).toContain('438 ರೂಪಾಯಿ');
    expect(text).toContain('17.5 ಕೆಜಿ');
    expect(text).toContain('48');
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('null');
    expect(text).not.toContain('NaN');
  });

  it('TEST 2: Triggers heat warning in Kannada narrative when temperature exceeds 38°C', () => {
    const normalText = buildKannadaRecommendation({ ...sampleParams, tempC: 32 });
    expect(normalText).toContain('ಸುರಕ್ಷಿತವಾಗಿದೆ');
    expect(normalText).not.toContain('38 ಡಿಗ್ರಿಗಿಂತ ಹೆಚ್ಚಿನ ಶಾಖವಿದೆ');

    const heatwaveText = buildKannadaRecommendation({ ...sampleParams, tempC: 41 });
    expect(heatwaveText).toContain('38 ಡಿಗ್ರಿಗಿಂತ ಹೆಚ್ಚಿನ ಶಾಖವಿದೆ');
    expect(heatwaveText).toContain('ಮಧ್ಯಾಹ್ನದ ಬಿಸಿಲಿನ ಮೊದಲು');
  });

  it('TEST 3: Generates complete WhatsApp summary in both English and Kannada', () => {
    const waParams: WhatsAppSummaryParams = {
      lang: 'en',
      cropName: 'Tomato',
      quantityKg: 500,
      routeName: 'Route C, Shaded Canal Road',
      vehicleName: 'Mini Truck',
      departureTime: '6:00 AM',
      totalRisk: 48,
      riskBadgeLabel: 'Low Risk',
      rsSaved: 438,
      foodSavedKg: 17.5,
      co2eSavedKg: 15.8,
      tempC: 32
    };

    const enSummary = buildWhatsAppSummary(waParams);
    expect(enSummary).toContain('CropRoute AI - Cold-Chain Route Recommendation');
    expect(enSummary).toContain('Tomato (500 kg)');
    expect(enSummary).toContain('Mini Truck');
    expect(enSummary).toContain('Route C, Shaded Canal Road');
    expect(enSummary).toContain('₹438');
    expect(enSummary).toContain('17.5 kg');
    expect(enSummary).toContain('15.8 kg');
    expect(enSummary).not.toContain('NaN');

    const knSummary = buildWhatsAppSummary({
      ...waParams,
      lang: 'kn',
      cropName: 'ಟೊಮೆಟೊ (Tomato)',
      vehicleName: 'ಮಿನಿ ಟ್ರಕ್ (Mini Truck)',
      riskBadgeLabel: 'ಕಡಿಮೆ ಅಪಾಯ'
    });
    expect(knSummary).toContain('CropRoute AI - ಸಾಗಣೆ ಶಿಫಾರಸು');
    expect(knSummary).toContain('ಟೊಮೆಟೊ (Tomato)');
    expect(knSummary).toContain('₹438');
    expect(knSummary).toContain('17.5 kg');
    expect(knSummary).toContain('15.8 kg');
    expect(knSummary).not.toContain('NaN');
  });

  it('TEST 4: Translation dictionary has parity across all English and Kannada keys', () => {
    const enKeys = Object.keys(TRANSLATIONS.en) as (keyof TranslationsDictionary)[];
    const knKeys = Object.keys(TRANSLATIONS.kn) as (keyof TranslationsDictionary)[];

    expect(enKeys.length).toBe(knKeys.length);

    enKeys.forEach((key) => {
      expect(TRANSLATIONS.en[key]).toBeDefined();
      expect(TRANSLATIONS.en[key].length).toBeGreaterThan(0);
      expect(TRANSLATIONS.kn[key]).toBeDefined();
      expect(TRANSLATIONS.kn[key].length).toBeGreaterThan(0);
    });

    // All crops have Kannada names
    CROPS.forEach((crop) => {
      expect(CROP_NAMES_KN[crop.id]).toBeDefined();
    });

    // All vehicles have Kannada names
    VEHICLE_OPTIONS.forEach((veh) => {
      expect(VEHICLE_NAMES_KN[veh.id]).toBeDefined();
    });
  });
});
