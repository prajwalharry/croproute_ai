// Farm-Cluster Fleet Collection Engine
// Evaluates all 4 regional farms supplying the Central Processing Facility.
// Calculates per-farm recommended routing, vehicle assignments, savings, and fleet-wide totals.

import { FarmClusterDefinition, FARM_CLUSTERS, buildRoutesForFarm } from '../data/farmClusters';
import { CROPS } from '../data/crops';
import { getVehicleById, VehicleOption } from '../data/vehicles';
import { WhatIfAdjustments, ShipmentInputs } from '../types';
import { evaluateVehicleRoutes, calculateHeadlineImpact, RouteVehicleImpact } from './climate';

export interface FarmCollectionResult {
  farmId: string;
  farmName: string;
  taluk: string;
  loadKg: number;
  cropId: string;
  cropName: string;
  recommendedRouteName: string;
  vehicleName: string;
  vehicleId: string;
  totalRisk: number;
  riskBadgeLabel: string;
  effectiveTimeHours: number;
  distanceKm: number;
  adjustedTempC: number;
  spoilageLossAvoidedRs: number; // ₹ saved vs worst candidate route
  foodSavedKg: number;           // kg produce saved vs worst candidate route
  co2eAvoidedKg: number;         // kg CO2e avoided vs worst candidate route
  recommendedPickupTime: string;
  impact: RouteVehicleImpact;
  isHighestRisk: boolean;
}

export interface FleetCollectionPlan {
  farms: FarmCollectionResult[];
  totalCargoKg: number;
  totalLossAvoidedRs: number;
  totalFoodSavedKg: number;
  totalCO2eAvoidedKg: number;
  averageFleetRisk: number;
  highestRiskFarm: FarmCollectionResult;
  practicalActionBanner: string;
}

/**
 * Evaluates the 4-farm collection plan with user-editable loads and environmental conditions.
 */
export function evaluateFarmClusterPlan(
  farmLoads: Record<string, number>,
  whatIf: WhatIfAdjustments,
  farmVehicleId: string = 'mini_truck'
): FleetCollectionPlan {
  const vehicle: VehicleOption = getVehicleById(farmVehicleId);

  const results: FarmCollectionResult[] = FARM_CLUSTERS.map((farmDef: FarmClusterDefinition) => {
    const crop = CROPS.find((c) => c.id === farmDef.defaultCropId) || CROPS[0];
    const loadKg = Math.max(1, farmLoads[farmDef.farmId] ?? farmDef.defaultLoadKg);

    const routes = buildRoutesForFarm(farmDef);
    const shipment: ShipmentInputs = {
      cropId: crop.id,
      quantityKg: loadKg,
      originId: farmDef.farmId,
      destinationId: 'central_processing',
      maxDeliveryHours: 4.0,
      departureTime: farmDef.recommendedPickupTime,
      vehicleId: vehicle.id
    };

    const { outcome, impacts } = evaluateVehicleRoutes(routes, crop, shipment, whatIf, vehicle);
    const recRoute = outcome.recommendedRoute!;
    const recImpact = impacts.find((i) => i.routeId === recRoute.route.id) || impacts[0];

    const headline = calculateHeadlineImpact(impacts, recRoute.route.id, 3);
    const spoilageLossAvoidedRs = headline ? headline.spoilageLossAvoidedRs : 0;
    const foodSavedKg = headline ? headline.foodSavedKg : 0;
    const co2eAvoidedKg = headline ? headline.co2eAvoidedKg : 0;

    return {
      farmId: farmDef.farmId,
      farmName: farmDef.farmName,
      taluk: farmDef.taluk,
      loadKg,
      cropId: crop.id,
      cropName: crop.name,
      recommendedRouteName: recRoute.route.name,
      vehicleName: vehicle.name,
      vehicleId: vehicle.id,
      totalRisk: recRoute.totalRisk,
      riskBadgeLabel: recRoute.riskBadgeLabel,
      effectiveTimeHours: recRoute.effectiveTime,
      distanceKm: recRoute.route.distanceKm,
      adjustedTempC: recRoute.adjustedTemp,
      spoilageLossAvoidedRs,
      foodSavedKg,
      co2eAvoidedKg,
      recommendedPickupTime: farmDef.recommendedPickupTime,
      impact: recImpact,
      isHighestRisk: false
    };
  });

  // Identify farm with highest thermal risk
  let maxRisk = -1;
  let highestRiskIdx = 0;
  results.forEach((r, idx) => {
    if (r.totalRisk > maxRisk) {
      maxRisk = r.totalRisk;
      highestRiskIdx = idx;
    }
  });

  results[highestRiskIdx].isHighestRisk = true;
  const highestRiskFarm = results[highestRiskIdx];

  // Exact summation for fleet totals
  const totalCargoKg = results.reduce((sum, f) => sum + f.loadKg, 0);
  const totalLossAvoidedRs = results.reduce((sum, f) => sum + f.spoilageLossAvoidedRs, 0);
  const totalFoodSavedKg = Number(results.reduce((sum, f) => sum + f.foodSavedKg, 0).toFixed(2));
  const totalCO2eAvoidedKg = Number(results.reduce((sum, f) => sum + f.co2eAvoidedKg, 0).toFixed(2));
  const averageFleetRisk = Math.round(results.reduce((sum, f) => sum + f.totalRisk, 0) / results.length);

  const practicalActionBanner = `⚠️ Heat Priority: ${highestRiskFarm.farmName} (${highestRiskFarm.taluk}) faces highest thermal exposure (${highestRiskFarm.totalRisk}/100 Risk, ${highestRiskFarm.adjustedTempC}°C). Move this pickup before 7:00 AM (scheduled at ${highestRiskFarm.recommendedPickupTime}) to avoid midday asphalt heat!`;

  return {
    farms: results,
    totalCargoKg,
    totalLossAvoidedRs,
    totalFoodSavedKg,
    totalCO2eAvoidedKg,
    averageFleetRisk,
    highestRiskFarm,
    practicalActionBanner
  };
}
