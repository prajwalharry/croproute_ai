import { describe, expect, it } from 'vitest';
import {
  computeEconomicProtectionSummary,
  computeValueProtectedInr,
  getFreshnessStatus,
  toFreshnessScore
} from './valueProtection';
import { evaluateVehicleRoutes, calculateHeadlineImpact } from './climate';
import { calculateBestDepartureWindow, calculateTripTimeline } from './resilience';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';
import { getVehicleById } from '../data/vehicles';
import { parseTimeToDecimalHour } from '../data/temperatureCurve';
import { ShipmentInputs, WhatIfAdjustments } from '../types';

describe('valueProtection helpers & cross-card mathematical consistency', () => {
  it('maps lower transit thermal risk monotonically to higher produce freshness score', () => {
    const recFreshness = toFreshnessScore(44);
    const shortestFreshness = toFreshnessScore(50);

    expect(toFreshnessScore(0)).toBe(100);
    expect(recFreshness).toBe(82);
    expect(shortestFreshness).toBe(79);
    expect(recFreshness).toBeGreaterThan(shortestFreshness);
  });

  it('returns clear Grade-A status buckets aligned with freshness scores', () => {
    expect(getFreshnessStatus(85, 'en').label).toContain('Excellent');
    expect(getFreshnessStatus(80, 'en').label).toContain('Good');
    expect(getFreshnessStatus(76, 'en').label).toContain('Good');
  });

  it('computes impactful spoilage + Grade-A market value protection on Rs 50,000 cargo', () => {
    const res = computeValueProtectedInr({
      totalCargoValueInr: 50000,
      recommendedRisk: 44,
      shortestRisk: 50,
      worstRisk: 62
    });

    expect(res.valueProtectedInr).toBeGreaterThanOrEqual(10500);
    expect(res.valueProtectedInr).toBeLessThanOrEqual(16000);
    expect(res.protectionPct).toBeGreaterThanOrEqual(20);
  });

  it('guarantees exact additive identity corridor + gradeA === valueProtectedInr', () => {
    const summary = computeEconomicProtectionSummary({
      totalCargoValueInr: 12500,
      recommendedRisk: 48,
      shortestRisk: 57,
      worstRisk: 57,
      corridorSpoilageSavedRs: 394
    });

    expect(summary.corridorSpoilageSavedRs + summary.gradeATierSavedRs).toBe(summary.valueProtectedInr);
    expect(summary.valueProtectedInr).toBeGreaterThanOrEqual(summary.corridorSpoilageSavedRs);
  });

  it('keeps RecommendationCard, Hourly Strip, and Trip Timeline 100% consistent at 6 AM and 10 AM', () => {
    const tomato = CROPS.find((c) => c.id === 'tomato')!;
    const miniTruck = getVehicleById('mini_truck');
    const whatIf: WhatIfAdjustments = { temperatureAdjustment: -2, trafficAdjustment: 0, weather: 'Dry' };

    for (const timeStr of ['6:00 AM', '10:00 AM', '2:00 PM']) {
      const shipment: ShipmentInputs = {
        cropId: 'tomato',
        quantityKg: 500,
        originId: 'davangere_a',
        destinationId: 'central_processing',
        maxDeliveryHours: 4.0,
        departureTime: timeStr,
        pricePerKg: 25
      };

      const { outcome, impacts } = evaluateVehicleRoutes(CANDIDATE_ROUTES, tomato, shipment, whatIf, miniTruck);
      const rec = outcome.recommendedRoute!;
      const canonical = CANDIDATE_ROUTES.find((r) => r.id === rec.route.id)!;
      const depHour = parseTimeToDecimalHour(timeStr);

      // Freshness / quality across route evaluation uses the exact shared scale
      expect(rec.estimatedQuality).toBe(toFreshnessScore(rec.totalRisk));

      // Hourly strip at selected hour matches recommendedRoute.totalRisk and qualityIndex exactly
      const depWindow = calculateBestDepartureWindow(canonical, tomato, miniTruck, shipment, whatIf, {
        referenceHour: depHour,
        referenceRisk: rec.totalRisk
      });
      const selectedHourPoint = depWindow.hourlyRisks.find((h) => h.hour === Math.round(depHour))!;
      expect(selectedHourPoint.riskScore).toBe(rec.totalRisk);
      expect(selectedHourPoint.qualityIndex).toBe(rec.estimatedQuality);

      // Trip timeline progresses smoothly and Arrival equals exact final route risk
      const timeline = calculateTripTimeline(canonical, tomato, miniTruck, depHour, whatIf, rec.totalRisk);
      const [start, mid, arrival] = timeline.checkpoints;
      expect(start.checkpointRisk).toBeLessThanOrEqual(mid.checkpointRisk);
      expect(mid.checkpointRisk).toBeLessThanOrEqual(arrival.checkpointRisk);
      expect(arrival.checkpointRisk).toBe(rec.totalRisk);

      // Economic summary identity holds
      const headline = calculateHeadlineImpact(impacts, rec.route.id, 3)!;
      const shortest = [...outcome.evaluatedRoutes].sort((a, b) => a.route.distanceKm - b.route.distanceKm)[0];
      const worst = [...outcome.evaluatedRoutes].sort((a, b) => b.totalRisk - a.totalRisk)[0];
      const econ = computeEconomicProtectionSummary({
        totalCargoValueInr: shipment.quantityKg * (shipment.pricePerKg || 25),
        recommendedRisk: rec.totalRisk,
        shortestRisk: shortest.totalRisk,
        worstRisk: worst.totalRisk,
        corridorSpoilageSavedRs: headline.spoilageLossAvoidedRs
      });
      expect(econ.corridorSpoilageSavedRs + econ.gradeATierSavedRs).toBe(econ.valueProtectedInr);
    }
  });
});
