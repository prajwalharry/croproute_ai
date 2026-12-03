import { describe, it, expect } from 'vitest';
import {
  computeRouteVehicleImpact,
  calculateHeadlineImpact,
  evaluateVehicleRoutes,
  evaluateAllVehicles,
  MAX_SPOILAGE_FRACTION_ASSUMPTION
} from './climate';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';
import { getVehicleById } from '../data/vehicles';
import { getCropEconomics } from '../data/cropEconomics';
import { ShipmentInputs, WhatIfAdjustments, EvaluatedRoute, CandidateRoute } from '../types';

describe('CropRoute AI: Climate Impact Engine (Stage 1)', () => {
  const tomatoCrop = CROPS.find((c) => c.id === 'tomato')!;
  const tomatoEcon = getCropEconomics('tomato');

  const defaultShipment: ShipmentInputs = {
    cropId: 'tomato',
    quantityKg: 500,
    originId: 'davangere_a',
    destinationId: 'central_processing',
    maxDeliveryHours: 4.0,
    departureTime: '10:00 AM',
    pricePerKg: 25
  };

  const defaultWhatIf: WhatIfAdjustments = {
    temperatureAdjustment: 0,
    trafficAdjustment: 0,
    weather: 'Dry'
  };

  it('TEST 1: Evaluates Tomato 500 kg across all 3 vehicle options', () => {
    const allEvaluations = evaluateAllVehicles(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);

    expect(allEvaluations.length).toBe(3);

    allEvaluations.forEach(({ vehicle, outcome, impacts, recommendedImpact }) => {
      expect(vehicle.id).toBeDefined();
      expect(outcome.recommendedRoute).not.toBeNull();
      expect(recommendedImpact).not.toBeNull();
      expect(impacts.length).toBe(3);

      impacts.forEach((imp) => {
        // No NaN in any metric
        expect(Number.isNaN(imp.distanceKm)).toBe(false);
        expect(Number.isNaN(imp.totalRisk)).toBe(false);
        expect(Number.isNaN(imp.spoiledKg)).toBe(false);
        expect(Number.isNaN(imp.spoilageLossRs)).toBe(false);
        expect(Number.isNaN(imp.transportCostRs)).toBe(false);
        expect(Number.isNaN(imp.totalCostRs)).toBe(false);
        expect(Number.isNaN(imp.transportCO2eKg)).toBe(false);
        expect(Number.isNaN(imp.wasteCO2eKg)).toBe(false);
        expect(Number.isNaN(imp.totalCO2eKg)).toBe(false);

        // Consistency check: totalCost = transportCost + spoilageLoss
        expect(imp.totalCostRs).toBe(imp.transportCostRs + imp.spoilageLossRs);
        // Consistency check: totalCO2e = transportCO2e + wasteCO2e
        expect(imp.totalCO2eKg).toBeCloseTo(imp.transportCO2eKg + imp.wasteCO2eKg, 1);

        // Bounds check
        expect(imp.spoiledFraction).toBeGreaterThanOrEqual(0);
        expect(imp.spoiledFraction).toBeLessThanOrEqual(MAX_SPOILAGE_FRACTION_ASSUMPTION);
      });
    });

    // Check vehicle-specific properties:
    const autoRickshaw = allEvaluations.find((e) => e.vehicleId === 'auto_rickshaw')!;
    const miniTruck = allEvaluations.find((e) => e.vehicleId === 'mini_truck')!;
    const refrigVan = allEvaluations.find((e) => e.vehicleId === 'refrigerated_van')!;

    // Auto-rickshaw has lowest transport cost per km
    expect(autoRickshaw.vehicle.baseCostRsPerKm).toBe(8);
    expect(miniTruck.vehicle.baseCostRsPerKm).toBe(14);
    expect(refrigVan.vehicle.baseCostRsPerKm).toBe(22);

    // Refrigerated van reduces thermal risk due to cooling factor 0.6
    const miniTruckRecRisk = miniTruck.recommendedImpact!.totalRisk;
    const refrigVanRecRisk = refrigVan.recommendedImpact!.totalRisk;
    expect(refrigVanRecRisk).toBeLessThanOrEqual(miniTruckRecRisk);

    // Refrigerated van has higher transport emissions (0.42 kg CO2e/km vs 0.25 kg CO2e/km)
    expect(refrigVan.recommendedImpact!.transportCO2eKg).toBeGreaterThan(miniTruck.recommendedImpact!.transportCO2eKg);
  });

  it('TEST 2: Zero spoilage edge-case (0 kg cargo or 0 risk) produces no NaN', () => {
    const mockRoute: EvaluatedRoute = {
      route: CANDIDATE_ROUTES[0],
      adjustedTemp: 24,
      adjustedDelay: 0,
      effectiveTime: 1.0,
      isValid: true,
      thermalExposure: 0,
      distanceScore: 0,
      timeScore: 0,
      trafficScore: 0,
      normalizedThermal: 0,
      bandScore: 10,
      temperatureScore: 10,
      produceRisk: 5,
      unroundedRisk: 0,
      totalRisk: 0,
      estimatedQuality: 100,
      riskBadgeLabel: 'Low risk',
      isRecommended: true
    };

    const autoRickshaw = getVehicleById('auto_rickshaw');
    const impactZeroKg = computeRouteVehicleImpact(mockRoute, autoRickshaw, tomatoEcon, 0);

    expect(impactZeroKg.spoiledFraction).toBe(0);
    expect(impactZeroKg.spoiledKg).toBe(0);
    expect(impactZeroKg.spoilageLossRs).toBe(0);
    expect(impactZeroKg.wasteCO2eKg).toBe(0);
    expect(impactZeroKg.totalCostRs).toBe(impactZeroKg.transportCostRs);
    expect(impactZeroKg.totalCO2eKg).toBe(impactZeroKg.transportCO2eKg);
    expect(Number.isNaN(impactZeroKg.totalCostRs)).toBe(false);
  });

  it('TEST 3: All-equal candidate routes handle gracefully without division by zero', () => {
    const identicalRoutes: CandidateRoute[] = [
      { id: 'r1', name: 'Route 1', distanceKm: 30, travelTimeHours: 1.0, avgTempC: 30, trafficDelayHours: 0.1, roadCondition: 'Good' },
      { id: 'r2', name: 'Route 2', distanceKm: 30, travelTimeHours: 1.0, avgTempC: 30, trafficDelayHours: 0.1, roadCondition: 'Good' }
    ];

    const miniTruck = getVehicleById('mini_truck');
    const { impacts } = evaluateVehicleRoutes(identicalRoutes, tomatoCrop, defaultShipment, defaultWhatIf, miniTruck);

    expect(impacts.length).toBe(2);
    impacts.forEach((imp) => {
      expect(Number.isNaN(imp.totalRisk)).toBe(false);
      expect(Number.isNaN(imp.totalCostRs)).toBe(false);
      expect(Number.isNaN(imp.totalCO2eKg)).toBe(false);
    });

    const headline = calculateHeadlineImpact(impacts, 'r1', 3);
    expect(headline).not.toBeNull();
    expect(headline?.foodSavedKg).toBe(0);
    expect(headline?.spoilageLossAvoidedRs).toBe(0);
  });

  it('TEST 4: Headline climate impact computes avoided losses and annualized view correctly', () => {
    const miniTruck = getVehicleById('mini_truck');
    const { outcome, impacts } = evaluateVehicleRoutes(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf, miniTruck);
    const recId = outcome.recommendedRoute!.route.id;

    const headline = calculateHeadlineImpact(impacts, recId, 4);
    expect(headline).not.toBeNull();

    expect(headline?.spoilageLossAvoidedRs).toBeGreaterThanOrEqual(0);
    expect(headline?.foodSavedKg).toBeGreaterThanOrEqual(0);
    expect(headline?.annualWeeks).toBe(52);
    expect(headline?.tripsPerWeek).toBe(4);

    // Verify annual math: 4 trips/week * 52 weeks = 208 trips
    expect(headline?.annualLossAvoidedRs).toBe(headline!.spoilageLossAvoidedRs * 208);
    expect(headline?.annualFoodSavedKg).toBeCloseTo(headline!.foodSavedKg * 208, 1);
  });

  it('TEST 5: Prints sample table for Tomato 500kg across all three vehicles', () => {
    const allEvaluations = evaluateAllVehicles(CANDIDATE_ROUTES, tomatoCrop, defaultShipment, defaultWhatIf);

    console.log('\n================================================================================================');
    console.log('SAMPLE CLIMATE & ECONOMIC IMPACT TABLE: Tomato 500 kg, Davangere Farm A -> CPF');
    console.log('Assumption: Mandi Price Rs 25/kg | Embodied Waste Emissions 1.1 kg CO2e/kg | Max Spoilage 35%');
    console.log('================================================================================================');

    allEvaluations.forEach(({ vehicle, outcome, impacts }) => {
      console.log(`\nVEHICLE: ${vehicle.name.toUpperCase()} (Base: Rs ${vehicle.baseCostRsPerKm}/km | Emis: ${vehicle.emissionFactorKgCO2ePerKm} kg CO2e/km | Cooling: ${vehicle.hasCooling ? '60% Active' : 'None'})`);
      console.log('------------------------------------------------------------------------------------------------');
      console.log('Route Name                | Dist  | Time | Risk | Spoilage | Loss (Rs) | Transport Rs | Total Rs | Transp CO2e | Waste CO2e | Total CO2e');
      console.log('------------------------------------------------------------------------------------------------');

      impacts.forEach((imp) => {
        const isRec = imp.routeId === outcome.recommendedRoute?.route.id ? '★ REC' : '     ';
        const namePadded = (imp.routeName.slice(0, 24) + ' ' + isRec).padEnd(26, ' ');
        const distPadded = `${imp.distanceKm} km`.padEnd(6, ' ');
        const timePadded = `${imp.effectiveTimeHours.toFixed(1)} h`.padEnd(5, ' ');
        const riskPadded = `${imp.totalRisk}/100`.padEnd(5, ' ');
        const spoilPadded = `${imp.spoiledKg} kg (${(imp.spoiledFraction * 100).toFixed(1)}%)`.padEnd(16, ' ');
        const lossPadded = `Rs ${imp.spoilageLossRs}`.padEnd(10, ' ');
        const costPadded = `Rs ${imp.transportCostRs}`.padEnd(13, ' ');
        const totCostPadded = `Rs ${imp.totalCostRs}`.padEnd(9, ' ');
        const tCO2Padded = `${imp.transportCO2eKg} kg`.padEnd(12, ' ');
        const wCO2Padded = `${imp.wasteCO2eKg} kg`.padEnd(11, ' ');
        const totCO2Padded = `${imp.totalCO2eKg} kg`;

        console.log(`${namePadded}| ${distPadded}| ${timePadded}| ${riskPadded}| ${spoilPadded}| ${lossPadded}| ${costPadded}| ${totCostPadded}| ${tCO2Padded}| ${wCO2Padded}| ${totCO2Padded}`);
      });

      const headline = calculateHeadlineImpact(impacts, outcome.recommendedRoute!.route.id, 3);
      if (headline) {
        console.log(`>> HEADLINE AVOIDED IMPACT vs WORST ROUTE: Save ${headline.foodSavedKg} kg tomatoes, Rs ${headline.spoilageLossAvoidedRs} loss, avoid ${headline.co2eAvoidedKg} kg CO2e per trip.`);
        console.log(`>> ANNUALIZED (3 trips/week x 52 weeks): Rs ${headline.annualLossAvoidedRs.toLocaleString('en-IN')} loss avoided, ${headline.annualFoodSavedKg.toLocaleString('en-IN')} kg food saved, ${headline.annualCO2eAvoidedKg.toLocaleString('en-IN')} kg CO2e avoided.`);
      }
    });

    console.log('================================================================================================\n');
  });
});
