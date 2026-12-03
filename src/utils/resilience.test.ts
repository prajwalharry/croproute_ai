import { describe, it, expect } from 'vitest';
import { calculateBestDepartureWindow, calculateTripTimeline } from './resilience';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';
import { getVehicleById } from '../data/vehicles';
import { HEATWAVE_SCENARIOS, getDiurnalOffset } from '../data/temperatureCurve';
import { evaluateRoutes } from './calculations';
import { ShipmentInputs, WhatIfAdjustments } from '../types';

describe('CropRoute AI: Climate Resilience Engine (Stage 2)', () => {
  const tomatoCrop = CROPS.find((c) => c.id === 'tomato')!;
  const miniTruck = getVehicleById('mini_truck');
  const routeB = CANDIDATE_ROUTES.find((r) => r.id === 'route_b')!;

  const baseShipment: ShipmentInputs = {
    cropId: 'tomato',
    quantityKg: 500,
    originId: 'davangere_a',
    destinationId: 'central_processing',
    maxDeliveryHours: 4.0,
    departureTime: '10:00 AM',
    pricePerKg: 25
  };

  const normalWhatIf: WhatIfAdjustments = {
    temperatureAdjustment: 0,
    trafficAdjustment: 0,
    weather: 'Dry'
  };

  it('TEST 1: Departure at 5 AM risk <= departure at 1 PM for the same input', () => {
    const result = calculateBestDepartureWindow(routeB, tomatoCrop, miniTruck, baseShipment, normalWhatIf);

    expect(result.hourlyRisks.length).toBe(17); // 4 AM to 8 PM
    const point5AM = result.hourlyRisks.find((h) => h.hour === 5)!;
    const point1PM = result.hourlyRisks.find((h) => h.hour === 13)!;

    expect(point5AM).toBeDefined();
    expect(point1PM).toBeDefined();

    // 5 AM must have lower or equal risk compared to 1 PM
    expect(point5AM.riskScore).toBeLessThanOrEqual(point1PM.riskScore);
    expect(point5AM.tripAvgTempC).toBeLessThan(point1PM.tripAvgTempC);

    // Verify savings and recommendation sentence
    expect(result.riskReductionPoints).toBeGreaterThanOrEqual(0);
    expect(result.spoilageSavingsRs).toBeGreaterThanOrEqual(0);
    expect(result.recommendationSentence).toContain('Leaving at');
    expect(result.recommendationSentence).toContain('instead of 1 PM reduces estimated risk by');
  });

  it('TEST 2: Heatwave never lowers risk for the same route and input (Normal <= Hot day <= Heatwave <= Extreme heat)', () => {
    const adjustments = [0, 4, 8, 10];

    // Verify across candidate routes: thermal exposure and deterministic resilience risk never lower with heatwave
    CANDIDATE_ROUTES.forEach((route) => {
      let prevThermal = -1;
      let prevRisk = -1;

      adjustments.forEach((adj) => {
        const whatIf: WhatIfAdjustments = { ...normalWhatIf, temperatureAdjustment: adj };
        const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, baseShipment, whatIf);
        const routeEval = outcome.evaluatedRoutes.find((r) => r.route.id === route.id)!;

        // Physical thermal exposure must strictly increase or stay equal
        expect(routeEval.thermalExposure).toBeGreaterThanOrEqual(prevThermal);
        prevThermal = routeEval.thermalExposure;

        // Resilience departure risk at 10 AM must never decrease with heatwave
        const depResult = calculateBestDepartureWindow(route, tomatoCrop, miniTruck, baseShipment, whatIf);
        const point10AM = depResult.hourlyRisks.find((h) => h.hour === 10)!;
        expect(point10AM.riskScore).toBeGreaterThanOrEqual(prevRisk);
        prevRisk = point10AM.riskScore;
      });
    });
  });

  it('TEST 3: Timeline values are within 0-100 and checkpoints are valid', () => {
    const timeline = calculateTripTimeline(routeB, tomatoCrop, miniTruck, 10.0, normalWhatIf);

    expect(timeline.checkpoints.length).toBe(3);
    const [start, mid, arrival] = timeline.checkpoints;

    expect(start.checkpoint).toBe('Start');
    expect(mid.checkpoint).toBe('Mid-journey');
    expect(arrival.checkpoint).toBe('Arrival');

    timeline.checkpoints.forEach((cp) => {
      expect(cp.checkpointRisk).toBeGreaterThanOrEqual(0);
      expect(cp.checkpointRisk).toBeLessThanOrEqual(100);
      expect(cp.progressPercent).toBeGreaterThanOrEqual(0);
      expect(cp.progressPercent).toBeLessThanOrEqual(100);
      expect(Number.isNaN(cp.ambientTempC)).toBe(false);
      expect(Number.isNaN(cp.effectiveTempC)).toBe(false);
    });

    // Under normal 10 AM on Route B (37°C base + 0°C adj + 0°C diurnal), max temp is ~37-41°C
    expect(timeline.maxTempC).toBeGreaterThan(0);
  });

  it('TEST 4: Smooth diurnal curve anchors are respected', () => {
    const offset5AM = getDiurnalOffset(5.0);
    const offset2PM = getDiurnalOffset(14.0);
    const offset10AM = getDiurnalOffset(10.0);

    expect(offset5AM).toBeCloseTo(-6.0, 1); // coolest trough
    expect(offset2PM).toBeCloseTo(4.0, 1);  // hottest peak
    expect(offset10AM).toBeCloseTo(0.0, 1); // baseline reference
    expect(offset5AM).toBeLessThan(offset10AM);
    expect(offset10AM).toBeLessThan(offset2PM);
  });

  it('TEST 5: SWEEP: Recommended option across Normal, Hot, Heatwave, Extreme Heat', () => {
    console.log('\n================================================================================================');
    console.log('HEATWAVE RESILIENCE SWEEP: Tomato 500 kg, Davangere Farm A -> CPF');
    console.log('Checking recommendation flip between Speed (Route B) and Thermal Shelter (Route C)');
    console.log('================================================================================================');
    console.log('Scenario          | Temp Adj | Route A Risk | Route B Risk | Route C Risk | Winner Route       | Heat Alert');
    console.log('------------------------------------------------------------------------------------------------');

    const sweepResults: { scenario: string; winner: string; risk: number }[] = [];

    HEATWAVE_SCENARIOS.forEach((scen) => {
      const whatIf: WhatIfAdjustments = { ...normalWhatIf, temperatureAdjustment: scen.temperatureAdjustment };
      const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, baseShipment, whatIf);

      const rA = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_a')!;
      const rB = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_b')!;
      const rC = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_c')!;
      const winner = outcome.recommendedRoute!;

      const isAlert = winner.adjustedTemp >= 38.0 ? '🚨 >38°C ALERT' : 'Normal';

      console.log(
        `${scen.name.padEnd(18, ' ')}| ` +
        `+${scen.temperatureAdjustment}°C`.padEnd(9, ' ') + '| ' +
        `${rA.totalRisk}/100`.padEnd(13, ' ') + '| ' +
        `${rB.totalRisk}/100`.padEnd(13, ' ') + '| ' +
        `${rC.totalRisk}/100`.padEnd(13, ' ') + '| ' +
        `${winner.route.name.slice(0, 18)}`.padEnd(19, ' ') + '| ' +
        `${isAlert}`
      );

      sweepResults.push({
        scenario: scen.id,
        winner: winner.route.id,
        risk: winner.totalRisk
      });
    });

    console.log('================================================================================================\n');

    // Verify that all 4 scenarios evaluated cleanly
    expect(sweepResults.length).toBe(4);
    sweepResults.forEach((r) => {
      expect(r.winner).toBeDefined();
      expect(r.risk).toBeGreaterThanOrEqual(0);
    });
  });
});
