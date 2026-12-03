import { describe, it, expect } from 'vitest';
import { evaluateRoutes, calculateDepartureComparison } from './calculations';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';
import { ShipmentInputs, WhatIfAdjustments, CandidateRoute } from '../types';

describe('CropRoute AI Calculation Engine', () => {
  const tomatoCrop = CROPS.find((c) => c.id === 'tomato')!;
  const leafyCrop = CROPS.find((c) => c.id === 'leafy_vegetables')!;

  const defaultShipment: ShipmentInputs = {
    cropId: 'tomato',
    quantityKg: 500,
    originId: 'davangere_a',
    destinationId: 'central_processing',
    maxDeliveryHours: 2.0
  };

  const defaultWhatIf: WhatIfAdjustments = {
    temperatureAdjustment: 0,
    trafficAdjustment: 0,
    weather: 'Dry'
  };

  it('TEST 1: Default tomato scenario (Tomato, 500kg, max 2.0h, 0 adjustments)', () => {
    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);

    expect(outcome.evaluatedRoutes.length).toBe(3);
    const validRoutes = outcome.evaluatedRoutes.filter((r) => r.isValid);
    expect(validRoutes.length).toBeGreaterThanOrEqual(1);
    expect(outcome.recommendedRoute).not.toBeNull();
    expect(outcome.noValidRouteMessage).toBeNull();

    // Verify all totalRisk scores are bounded between 0 and 100
    outcome.evaluatedRoutes.forEach((r) => {
      expect(r.totalRisk).toBeGreaterThanOrEqual(0);
      expect(r.totalRisk).toBeLessThanOrEqual(100);
      expect(r.estimatedQuality).toBeGreaterThanOrEqual(0);
      expect(r.estimatedQuality).toBeLessThanOrEqual(100);
      expect(Number.isNaN(r.totalRisk)).toBe(false);
      expect(Number.isNaN(r.thermalExposure)).toBe(false);
    });

    // Exactly one route must be flagged as recommended
    const recommendedCount = outcome.evaluatedRoutes.filter((r) => r.isRecommended).length;
    expect(recommendedCount).toBe(1);
    expect(outcome.explanation).not.toBeNull();
  });

  it('TEST 2: High temperature scenario (+8°C)', () => {
    const normalOutcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);
    const highTempWhatIf: WhatIfAdjustments = {
      ...defaultWhatIf,
      temperatureAdjustment: 8
    };
    const highTempOutcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, highTempWhatIf);

    expect(highTempOutcome.recommendedRoute).not.toBeNull();

    // Check that thermal exposures and adjusted temperatures rose across all routes
    highTempOutcome.evaluatedRoutes.forEach((htRoute) => {
      const normalRoute = normalOutcome.evaluatedRoutes.find((r) => r.route.id === htRoute.route.id)!;
      expect(htRoute.adjustedTemp).toBe(normalRoute.adjustedTemp + 8);
      expect(htRoute.thermalExposure).toBeGreaterThan(normalRoute.thermalExposure);
    });

    // At least one route risk rises
    const normalRiskSum = normalOutcome.evaluatedRoutes.reduce((acc, r) => acc + r.unroundedRisk, 0);
    const highRiskSum = highTempOutcome.evaluatedRoutes.reduce((acc, r) => acc + r.unroundedRisk, 0);
    expect(highRiskSum).toBeGreaterThan(normalRiskSum);
  });

  it('TEST 3: Tight limit (max 1.0 hour with delays exceeding threshold)', () => {
    const tightShipment: ShipmentInputs = {
      ...defaultShipment,
      maxDeliveryHours: 1.0
    };
    const delayedWhatIf: WhatIfAdjustments = {
      ...defaultWhatIf,
      trafficAdjustment: 0.5 // Makes Route A: 0.8+0.7=1.5h, Route B: 0.7+0.6=1.3h, Route C: 1.1+0.6=1.7h (> 1.0h)
    };
    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, tightShipment, delayedWhatIf);

    expect(outcome.recommendedRoute).toBeNull();
    expect(outcome.noValidRouteMessage).toBe(
      'No route currently satisfies the delivery-time limit. Increase the limit or reduce delay.'
    );
    expect(outcome.evaluatedRoutes.every((r) => !r.isValid)).toBe(true);
  });

  it('TEST 4: Invalid quantity (0 kg)', () => {
    const invalidShipment: ShipmentInputs = {
      ...defaultShipment,
      quantityKg: 0
    };
    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, invalidShipment, defaultWhatIf);

    expect(outcome.recommendedRoute).toBeNull();
    expect(outcome.noValidRouteMessage).toBe('Quantity must be at least 1 kg.');
  });

  it('TEST 5: Leafy vegetables (higher sensitivity)', () => {
    const tomatoOutcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);
    const leafyShipment: ShipmentInputs = { ...defaultShipment, cropId: 'leafy_vegetables' };
    const leafyOutcome = evaluateRoutes(CANDIDATE_ROUTES, leafyCrop, leafyShipment, defaultWhatIf);

    expect(leafyOutcome.recommendedRoute).not.toBeNull();
    // Produce risk for each route should be higher for leafy vegetables (sensitivity 100 vs 80)
    leafyOutcome.evaluatedRoutes.forEach((lRoute) => {
      const tRoute = tomatoOutcome.evaluatedRoutes.find((r) => r.route.id === lRoute.route.id)!;
      expect(lRoute.produceRisk).toBeGreaterThanOrEqual(tRoute.produceRisk);
    });

    expect(leafyOutcome.explanation?.whyRankedFirst).toContain('Leafy vegetables');
  });

  it('TEST 6: Equal values (all routes identical) - no division by zero or NaN', () => {
    const identicalRoutes: CandidateRoute[] = [
      { id: 'r1', name: 'Route 1', distanceKm: 30, travelTimeHours: 1.0, avgTempC: 30, trafficDelayHours: 0.1, roadCondition: 'Good' },
      { id: 'r2', name: 'Route 2', distanceKm: 30, travelTimeHours: 1.0, avgTempC: 30, trafficDelayHours: 0.1, roadCondition: 'Good' },
      { id: 'r3', name: 'Route 3', distanceKm: 30, travelTimeHours: 1.0, avgTempC: 30, trafficDelayHours: 0.1, roadCondition: 'Good' }
    ];

    const outcome = evaluateRoutes(identicalRoutes, tomatoCrop, defaultShipment, defaultWhatIf);

    expect(outcome.evaluatedRoutes.length).toBe(3);
    outcome.evaluatedRoutes.forEach((r) => {
      expect(Number.isNaN(r.totalRisk)).toBe(false);
      expect(Number.isNaN(r.distanceScore)).toBe(false);
      expect(Number.isNaN(r.timeScore)).toBe(false);
      expect(Number.isNaN(r.trafficScore)).toBe(false);
      expect(Number.isNaN(r.normalizedThermal)).toBe(false);
      expect(r.distanceScore).toBe(0);
      expect(r.timeScore).toBe(0);
      expect(r.trafficScore).toBe(0);
      expect(r.normalizedThermal).toBe(0);
    });
    expect(outcome.recommendedRoute).not.toBeNull();
  });

  it('TEST 7: Rain multiplier increases effective time on all routes', () => {
    const dryOutcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, {
      ...defaultWhatIf,
      weather: 'Dry'
    });
    const rainOutcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, {
      ...defaultWhatIf,
      weather: 'Heavy rain'
    });

    rainOutcome.evaluatedRoutes.forEach((rRoute) => {
      const dRoute = dryOutcome.evaluatedRoutes.find((r) => r.route.id === rRoute.route.id)!;
      expect(rRoute.effectiveTime).toBeGreaterThan(dRoute.effectiveTime);
      expect(rRoute.adjustedDelay).toBeCloseTo(dRoute.adjustedDelay * 1.4, 5);
    });
  });

  it('TEST 8: Explanation contains all required trade-off factors', () => {
    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);
    expect(outcome.explanation).not.toBeNull();
    expect(outcome.explanation?.summary).toBeDefined();
    expect(outcome.explanation?.whyRankedFirst).toBeDefined();
    expect(outcome.explanation?.temperatureComparison).toBeDefined();
    expect(outcome.explanation?.timeComparison).toBeDefined();
    expect(outcome.explanation?.distanceTradeoff).toBeDefined();
    expect(outcome.explanation?.practicalAction).toBeDefined();
    expect(outcome.explanation?.caution).toBeDefined();
  });

  it('TEST 9: Departure Time Comparison computes hourly risk variation', () => {
    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);
    const recId = outcome.recommendedRoute!.route.id;

    const depResult = calculateDepartureComparison(
      CANDIDATE_ROUTES,
      tomatoCrop,
      defaultShipment,
      defaultWhatIf,
      recId
    );

    expect(depResult).not.toBeNull();
    expect(depResult?.hourlyRisks.length).toBe(5);
    expect(depResult?.optimalDeparture.timeLabel).toBe('6:00 AM');
    expect(depResult?.summaryText).toContain('reduces estimated risk');
  });
});
