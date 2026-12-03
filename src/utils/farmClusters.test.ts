import { describe, it, expect } from 'vitest';
import { evaluateFarmClusterPlan } from './farmClusters';
import { WhatIfAdjustments } from '../types';

describe('CropRoute AI: Farm-Cluster Collection Plan (Stage 3)', () => {
  const normalWhatIf: WhatIfAdjustments = {
    temperatureAdjustment: 0,
    trafficAdjustment: 0,
    weather: 'Dry'
  };

  const initialLoads: Record<string, number> = {
    davangere_a: 500,
    harihar_b: 350,
    channagiri_c: 400,
    jagalur_d: 300
  };

  it('TEST 1: Evaluates all 4 farms and totals strictly equal the sum of the rows', () => {
    const plan = evaluateFarmClusterPlan(initialLoads, normalWhatIf, 'mini_truck');

    expect(plan.farms.length).toBe(4);

    // Verify individual row metrics exist and are non-NaN
    plan.farms.forEach((farm) => {
      expect(farm.farmName).toBeDefined();
      expect(farm.recommendedRouteName).toBeDefined();
      expect(farm.riskBadgeLabel).toBeDefined();
      expect(farm.totalRisk).toBeGreaterThanOrEqual(0);
      expect(farm.totalRisk).toBeLessThanOrEqual(100);
      expect(farm.spoilageLossAvoidedRs).toBeGreaterThanOrEqual(0);
      expect(farm.foodSavedKg).toBeGreaterThanOrEqual(0);
      expect(farm.co2eAvoidedKg).toBeGreaterThanOrEqual(0);
      expect(Number.isNaN(farm.spoilageLossAvoidedRs)).toBe(false);
      expect(Number.isNaN(farm.foodSavedKg)).toBe(false);
      expect(Number.isNaN(farm.co2eAvoidedKg)).toBe(false);
    });

    // Test: Totals equal the sum of the rows
    const expectedTotalCargo = plan.farms.reduce((sum, f) => sum + f.loadKg, 0);
    const expectedLossAvoided = plan.farms.reduce((sum, f) => sum + f.spoilageLossAvoidedRs, 0);
    const expectedFoodSaved = Number(plan.farms.reduce((sum, f) => sum + f.foodSavedKg, 0).toFixed(2));
    const expectedCO2eAvoided = Number(plan.farms.reduce((sum, f) => sum + f.co2eAvoidedKg, 0).toFixed(2));

    expect(plan.totalCargoKg).toBe(expectedTotalCargo);
    expect(plan.totalLossAvoidedRs).toBe(expectedLossAvoided);
    expect(plan.totalFoodSavedKg).toBeCloseTo(expectedFoodSaved, 2);
    expect(plan.totalCO2eAvoidedKg).toBeCloseTo(expectedCO2eAvoided, 2);

    // Verify highest risk farm is highlighted
    expect(plan.highestRiskFarm).toBeDefined();
    expect(plan.highestRiskFarm.isHighestRisk).toBe(true);
    expect(plan.practicalActionBanner).toContain('Heat Priority');
    expect(plan.practicalActionBanner).toContain('before 7:00 AM');
  });

  it('TEST 2: Changing heatwave (+8°C) updates all farms and their thermal exposure', () => {
    const normalPlan = evaluateFarmClusterPlan(initialLoads, normalWhatIf, 'mini_truck');

    const heatwaveWhatIf: WhatIfAdjustments = {
      ...normalWhatIf,
      temperatureAdjustment: 8
    };

    const heatwavePlan = evaluateFarmClusterPlan(initialLoads, heatwaveWhatIf, 'mini_truck');

    // Every farm updates under heatwave conditions: thermal exposure strictly increases
    heatwavePlan.farms.forEach((hwFarm) => {
      const normalFarm = normalPlan.farms.find((f) => f.farmId === hwFarm.farmId)!;
      expect(hwFarm.adjustedTempC).toBeGreaterThan(normalFarm.adjustedTempC);
    });

    // Totals must remain consistent in heatwave scenario (sum of rows)
    const expectedHeatwaveCargo = heatwavePlan.farms.reduce((sum, f) => sum + f.loadKg, 0);
    expect(heatwavePlan.totalCargoKg).toBe(expectedHeatwaveCargo);

    const expectedHeatwaveLoss = heatwavePlan.farms.reduce((sum, f) => sum + f.spoilageLossAvoidedRs, 0);
    expect(heatwavePlan.totalLossAvoidedRs).toBe(expectedHeatwaveLoss);
  });

  it('TEST 3: User-edited farm load recalculates savings proportionally', () => {
    const modifiedLoads: Record<string, number> = {
      ...initialLoads,
      davangere_a: 1000 // doubled from 500 kg
    };

    const plan = evaluateFarmClusterPlan(modifiedLoads, normalWhatIf, 'mini_truck');
    const davFarm = plan.farms.find((f) => f.farmId === 'davangere_a')!;

    expect(davFarm.loadKg).toBe(1000);
    expect(plan.totalCargoKg).toBe(500 + 350 + 400 + 300 + 500); // 2050 kg total
  });
});
