import { describe, it, expect } from 'vitest';
import {
  parseShipmentTranscript,
  mergeParsedIntentIntoShipment
} from './transcriptParser';
import { ShipmentInputs } from '../types';

describe('Gnani Prisma Transcript Parser', () => {
  it('TEST 1: Parses mixed Kannada-English sentence with tomato and Davangere', () => {
    const raw = 'Tomato 500 kg, ದಾವಣಗೆರೆಯಿಂದ ಬೆಂಗಳೂರು.';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.cropId).toBe('tomato');
    expect(parsed.quantityKg).toBe(500);
    expect(parsed.originId).toBe('davangere_a');
    expect(parsed.destinationId).toBe('wholesale_market');
    expect(parsed.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it('TEST 2: Parses ton quantities ("tomato 2 ton Davangere inda Bengaluru")', () => {
    const raw = 'tomato 2 ton Davangere inda Bengaluru';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.cropId).toBe('tomato');
    expect(parsed.quantityKg).toBe(2000);
    expect(parsed.originId).toBe('davangere_a');
    expect(parsed.destinationId).toBe('wholesale_market');
  });

  it('TEST 3: Parses Harihar origin, Banana, and Auto-rickshaw vehicle', () => {
    const raw = 'Harihar farm B ninda 350 kg banana auto rickshaw';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.originId).toBe('harihar_b');
    expect(parsed.cropId).toBe('banana');
    expect(parsed.quantityKg).toBe(350);
    expect(parsed.vehicleId).toBe('auto_rickshaw');
  });

  it('TEST 4: Parses Channagiri origin, Leafy greens, and spoken Kannada numbers', () => {
    const raw = 'ಚನ್ನಗಿರಿ ಫಾರ್ಮ್ ನಿಂದ ನಾನ್ನೂರು ಕೆಜಿ ಸೊಪ್ಪು';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.originId).toBe('channagiri_c');
    expect(parsed.cropId).toBe('leafy_vegetables');
    expect(parsed.quantityKg).toBe(400);
  });

  it('TEST 5: Handles empty or unrecognized transcript gracefully without throwing', () => {
    const parsed = parseShipmentTranscript('');
    expect(parsed.confidence).toBe(0);
    expect(parsed.cropId).toBeUndefined();
    expect(parsed.quantityKg).toBeUndefined();
  });

  it('TEST 6: Parses ALL 7 Shipment Setup fields accurately in English without number bleeding', () => {
    const raw =
      'Mango 850 kg from Harihar Farm B to Central Processing Facility max acceptable delivery time 3.5 hours using Refrigerated van departing at 5 AM';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.cropId).toBe('mango');
    expect(parsed.quantityKg).toBe(850);
    expect(parsed.originId).toBe('harihar_b');
    expect(parsed.destinationId).toBe('central_processing');
    expect(parsed.maxDeliveryHours).toBe(3.5);
    expect(parsed.vehicleId).toBe('refrigerated_van');
    expect(parsed.departureTime).toBe('5:00 AM');
  });

  it('TEST 7: Does not misread departure time or delivery hours as kg quantity', () => {
    const raw = 'Banana Davangere to Regional Collection within 4 hours leaving at 10:00 AM';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.cropId).toBe('banana');
    expect(parsed.originId).toBe('davangere_a');
    expect(parsed.destinationId).toBe('regional_collection');
    expect(parsed.maxDeliveryHours).toBe(4);
    expect(parsed.departureTime).toBe('10:00 AM');
    expect(parsed.quantityKg).toBeUndefined();
  });

  it('TEST 8: Parses code-mixed Kannada all-field shipment with Kannada clock & duration expressions', () => {
    const raw =
      'ಜಗಳೂರು ಫಾರ್ಮ್ ನಿಂದ ೬೦೦ ಕೆಜಿ ಆಲೂಗಡ್ಡೆ ಸಂಸ್ಕರಣಾ ಕೇಂದ್ರಕ್ಕೆ ನಾಲ್ಕೂವರೆ ಗಂಟೆ ಒಳಗೆ ಮಿನಿ ಟ್ರಕ್ ಬೆಳಗ್ಗೆ 6 ಗಂಟೆಗೆ';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.originId).toBe('jagalur_d');
    expect(parsed.quantityKg).toBe(600);
    expect(parsed.cropId).toBe('potato');
    expect(parsed.destinationId).toBe('central_processing');
    expect(parsed.maxDeliveryHours).toBe(4.5);
    expect(parsed.vehicleId).toBe('mini_truck');
    expect(parsed.departureTime).toBe('6:00 AM');
  });

  it('TEST 9: Parses Hindi crop, spoken quantity, hours limit, and afternoon time', () => {
    const raw = 'टमाटर पाँच सौ किलो हरिहर से मंडी तीन घंटे में दोपहर 2 बजे मिनी ट्रक';
    const parsed = parseShipmentTranscript(raw);

    expect(parsed.cropId).toBe('tomato');
    expect(parsed.quantityKg).toBe(500);
    expect(parsed.originId).toBe('harihar_b');
    expect(parsed.destinationId).toBe('wholesale_market');
    expect(parsed.maxDeliveryHours).toBe(3);
    expect(parsed.departureTime).toBe('2:00 PM');
    expect(parsed.vehicleId).toBe('mini_truck');
  });

  it('TEST 10: Handles targeted fieldHint dictation cleanly for bare spoken values', () => {
    expect(parseShipmentTranscript('4', { fieldHint: 'maxDeliveryHours' }).maxDeliveryHours).toBe(4);
    expect(parseShipmentTranscript('two and a half', { fieldHint: 'maxDeliveryHours' }).maxDeliveryHours).toBe(2.5);
    expect(parseShipmentTranscript('2', { fieldHint: 'departureTime' }).departureTime).toBe('2:00 PM');
    expect(parseShipmentTranscript('evening 5', { fieldHint: 'departureTime' }).departureTime).toBe('5:00 PM');
    expect(parseShipmentTranscript('750', { fieldHint: 'quantityKg' }).quantityKg).toBe(750);
    expect(parseShipmentTranscript('two quintals', { fieldHint: 'quantityKg' }).quantityKg).toBe(200);
  });

  it('TEST 11: Merges recognized fields while preserving existing untouched shipment fields', () => {
    const base: ShipmentInputs = {
      cropId: 'tomato',
      quantityKg: 500,
      originId: 'davangere_a',
      destinationId: 'central_processing',
      maxDeliveryHours: 4.0,
      departureTime: '10:00 AM',
      pricePerKg: 25,
      vehicleId: 'mini_truck'
    };

    const intent = parseShipmentTranscript('within 2.5 hours departing at 6 AM in refrigerated van');
    const merged = mergeParsedIntentIntoShipment(base, intent);

    expect(merged.cropId).toBe('tomato');
    expect(merged.quantityKg).toBe(500);
    expect(merged.originId).toBe('davangere_a');
    expect(merged.destinationId).toBe('central_processing');
    expect(merged.pricePerKg).toBe(25);
    expect(merged.maxDeliveryHours).toBe(2.5);
    expect(merged.vehicleId).toBe('refrigerated_van');
    expect(merged.departureTime).toBe('6:00 AM');
  });
});
