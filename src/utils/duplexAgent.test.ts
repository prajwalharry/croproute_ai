import { describe, it, expect } from 'vitest';
import { processDuplexVoiceTurn } from './duplexAgent';
import { ShipmentInputs, WhatIfAdjustments } from '../types';

const INITIAL_SHIPMENT: ShipmentInputs = {
  cropId: 'tomato',
  quantityKg: 500,
  originId: 'davangere_a',
  destinationId: 'central_processing',
  maxDeliveryHours: 4.0,
  departureTime: '10:00 AM',
  pricePerKg: 25,
  vehicleId: 'mini_truck'
};

const DEFAULT_WHAT_IF: WhatIfAdjustments = {
  temperatureAdjustment: 0,
  trafficAdjustment: 0,
  weather: 'Dry'
};

describe('Full Duplex Conversational Voice Agent', () => {
  it('handles standard shipment declaration and formulates Kannada advice', () => {
    const res = processDuplexVoiceTurn('Tomato 500 kg from Davangere to Bangalore', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.parsedIntent.cropId).toBe('tomato');
    expect(res.speechTextKn).toContain('ನಮಸ್ಕಾರ');
    expect(res.speechTextKn).toContain('ರೂಪಾಯಿ');
    expect(res.thoughtProcess.length).toBeGreaterThan(0);
  });

  it('understands farmer spoilage concerns and explains preservation', () => {
    const res = processDuplexVoiceTurn('ಟೊಮೆಟೊ ಹಾಳಾಗಲ್ವಾ ಬಿಸಿಲಿಗೆ?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.actionTaken).toContain('Perishability');
    expect(res.speechTextKn).toContain('ಕೊಳೆಯುತ್ತೆ');
    expect(res.speechTextKn).toContain('ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಬೈಪಾಸ್');
  });

  it('understands farmer profit and savings questions', () => {
    const res = processDuplexVoiceTurn('ಎಷ್ಟು ಹಣ ಉಳಿಯುತ್ತೆ ನನಗೆ?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.actionTaken).toContain('Financial');
    expect(res.speechTextKn).toContain('ರೂಪಾಯಿ');
    expect(res.speechTextKn).toContain('ಉಳಿತಾಯ');
  });

  it('handles traffic congestion hypotheticals', () => {
    const res = processDuplexVoiceTurn('What if there is a 1 hour traffic jam?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.updatedWhatIf?.trafficAdjustment).toBe(1.0);
    expect(res.actionTaken).toContain('Traffic Jam');
    expect(res.speechTextKn).toContain('ಟ್ರಾಫಿಕ್');
  });

  it('handles monsoon rain hypotheticals', () => {
    const res = processDuplexVoiceTurn('ಮಳೆ ಬಂದ್ರೆ ಏನು ಮಾಡ್ಬೇಕು?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.updatedWhatIf?.weather).toBe('Heavy rain');
    expect(res.actionTaken).toContain('Rain');
    expect(res.speechTextKn).toContain('ಮಳೆ');
  });

  it('handles cooperative farmer cluster questions', () => {
    const res = processDuplexVoiceTurn('Can I combine my harvest with another farmer?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.actionTaken).toContain('Cluster');
    expect(res.speechTextKn).toContain('ಹರಿಹರ');
  });

  it('handles heatwave scenario conversational inquiries', () => {
    const res = processDuplexVoiceTurn('What if there is an extreme heatwave?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.updatedWhatIf?.temperatureAdjustment).toBe(8);
    expect(res.actionTaken).toContain('Heatwave');
    expect(res.speechTextKn).toContain('ಬಿಸಿಲಿನ ಶಾಖ 8 ಡಿಗ್ರಿ ಹೆಚ್ಚಾದಾಗ');
  });

  it('handles vehicle switch requests', () => {
    const res = processDuplexVoiceTurn('Switch to refrigerated van please', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.updatedShipment?.vehicleId).toBe('refrigerated_van');
    expect(res.speechTextKn).toContain('ರೆಫ್ರಿಜರೇಟೆಡ್ ವ್ಯಾನ್');
  });

  it('handles departure time queries', () => {
    const res = processDuplexVoiceTurn('Can we leave in the early morning at 6 am?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.updatedShipment?.departureTime).toBe('06:00 AM');
    expect(res.speechTextKn).toContain('ಬೆಳಗ್ಗೆ 6 ಗಂಟೆಗೆ');
  });

  it('explains physics reasons when asked why', () => {
    const res = processDuplexVoiceTurn('Why did you choose this route?', {
      shipment: INITIAL_SHIPMENT,
      whatIf: DEFAULT_WHAT_IF
    });

    expect(res.actionTaken).toContain('Explained Corridor');
    expect(res.speechTextKn).toContain('ಮಾರ್ಗವನ್ನು ಆರಿಸಲು ಕಾರಣ');
  });
});
