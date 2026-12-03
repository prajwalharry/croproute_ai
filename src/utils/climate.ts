// Climate Impact Engine for CropRoute AI
// Calculates transport emissions, embodied food waste emissions, spoilage economics, and annualized climate benefits.
// All formulas use deterministic prototype assumptions and keep existing route calculations untouched.

import { CandidateRoute, Crop, ShipmentInputs, WhatIfAdjustments, EvaluatedRoute, RecommendationOutcome } from '../types';
import { evaluateRoutes } from './calculations';
import { VehicleOption, VEHICLE_OPTIONS } from '../data/vehicles';
import { CropEconomicData, getCropEconomics } from '../data/cropEconomics';
import { getDiurnalOffset, parseTimeToDecimalHour } from '../data/temperatureCurve';

export const MAX_SPOILAGE_FRACTION_ASSUMPTION = 0.35; // Prototype assumption: maximum 35% physical spoilage on non-refrigerated short hauls
export const DEFAULT_TRIPS_PER_WEEK = 3;
export const WEEKS_PER_YEAR = 52;

export interface RouteVehicleImpact {
  routeId: string;
  routeName: string;
  vehicleId: string;
  vehicleName: string;
  distanceKm: number;
  effectiveTimeHours: number;
  totalRisk: number;              // 0 - 100
  isValid: boolean;
  spoiledFraction: number;        // 0.0 - 0.35 (prototype assumption: totalRisk / 100 * 0.35)
  spoiledKg: number;              // quantity * spoiledFraction
  marketPricePerKg: number;       // Rs / kg
  spoilageLossRs: number;         // spoiledKg * price
  transportCostRs: number;        // distance * vehicle cost per km
  totalCostRs: number;            // transportCostRs + spoilageLossRs
  transportCO2eKg: number;        // distance * emission factor
  wasteCO2eKg: number;            // spoiledKg * embodied emissions
  totalCO2eKg: number;            // transportCO2e + wasteCO2e
}

export interface HeadlineClimateImpact {
  recommendedOption: RouteVehicleImpact;
  worstOption: RouteVehicleImpact;
  spoilageLossAvoidedRs: number;  // worst.spoilageLossRs - recommended.spoilageLossRs
  foodSavedKg: number;            // worst.spoiledKg - recommended.spoiledKg
  co2eAvoidedKg: number;          // worst.totalCO2e - recommended.totalCO2e
  tripsPerWeek: number;
  annualWeeks: number;
  annualLossAvoidedRs: number;    // spoilageLossAvoidedRs * tripsPerWeek * 52
  annualFoodSavedKg: number;      // foodSavedKg * tripsPerWeek * 52
  annualCO2eAvoidedKg: number;    // co2eAvoidedKg * tripsPerWeek * 52
}

/**
 * Adjusts candidate route temperatures if the vehicle has active cooling.
 * Cooling reduces the thermal gap above the crop's preferred temperature by coolingFactor (e.g. 0.6 = 60% reduction).
 */
export function getVehicleCooledRoutes(
  routes: CandidateRoute[],
  crop: Crop,
  vehicle: VehicleOption,
  whatIf: WhatIfAdjustments
): CandidateRoute[] {
  if (!vehicle.hasCooling || vehicle.coolingFactor <= 0) {
    return routes;
  }

  return routes.map((r) => {
    const rawAdjustedTemp = r.avgTempC + whatIf.temperatureAdjustment;
    const tempGapAbovePreferred = Math.max(0, rawAdjustedTemp - crop.preferredTemp);
    const cooledTemp = rawAdjustedTemp - vehicle.coolingFactor * tempGapAbovePreferred;
    // Set avgTempC such that when whatIf.temperatureAdjustment is added, it equals cooledTemp
    const cooledAvgTempC = cooledTemp - whatIf.temperatureAdjustment;

    return {
      ...r,
      avgTempC: cooledAvgTempC
    };
  });
}

/**
 * Computes the climate impact metrics for a single evaluated route and vehicle option.
 */
export function computeRouteVehicleImpact(
  evaluatedRoute: EvaluatedRoute,
  vehicle: VehicleOption,
  cropEconomics: CropEconomicData,
  quantityKg: number
): RouteVehicleImpact {
  const safeQuantity = Math.max(0, isNaN(quantityKg) ? 0 : quantityKg);
  const safeDistance = Math.max(0, isNaN(evaluatedRoute.route.distanceKm) ? 0 : evaluatedRoute.route.distanceKm);
  const safeRisk = Math.max(0, Math.min(100, isNaN(evaluatedRoute.totalRisk) ? 0 : evaluatedRoute.totalRisk));

  // spoiledFraction = (totalRisk / 100) * 0.35, clamped between 0 and 0.35
  const rawFraction = (safeRisk / 100) * MAX_SPOILAGE_FRACTION_ASSUMPTION;
  const spoiledFraction = Math.max(0, Math.min(MAX_SPOILAGE_FRACTION_ASSUMPTION, isNaN(rawFraction) ? 0 : rawFraction));

  const spoiledKg = safeQuantity * spoiledFraction;
  const spoilageLossRs = spoiledKg * cropEconomics.marketPricePerKg;
  const transportCostRs = safeDistance * vehicle.baseCostRsPerKm;
  const totalCostRs = transportCostRs + spoilageLossRs;

  const transportCO2eKg = safeDistance * vehicle.emissionFactorKgCO2ePerKm;
  const wasteCO2eKg = spoiledKg * cropEconomics.embodiedEmissionPerKg;
  const totalCO2eKg = transportCO2eKg + wasteCO2eKg;

  return {
    routeId: evaluatedRoute.route.id,
    routeName: evaluatedRoute.route.name,
    vehicleId: vehicle.id,
    vehicleName: vehicle.name,
    distanceKm: safeDistance,
    effectiveTimeHours: evaluatedRoute.effectiveTime,
    totalRisk: safeRisk,
    isValid: evaluatedRoute.isValid,
    spoiledFraction: Number(spoiledFraction.toFixed(4)),
    spoiledKg: Number(spoiledKg.toFixed(2)),
    marketPricePerKg: cropEconomics.marketPricePerKg,
    spoilageLossRs: Math.round(spoilageLossRs),
    transportCostRs: Math.round(transportCostRs),
    totalCostRs: Math.round(totalCostRs),
    transportCO2eKg: Number(transportCO2eKg.toFixed(2)),
    wasteCO2eKg: Number(wasteCO2eKg.toFixed(2)),
    totalCO2eKg: Number(totalCO2eKg.toFixed(2))
  };
}

/**
 * Evaluates all candidate routes for a given vehicle option, returning evaluated routes and impact metrics.
 */
export function evaluateVehicleRoutes(
  routes: CandidateRoute[],
  crop: Crop,
  shipment: ShipmentInputs,
  whatIf: WhatIfAdjustments,
  vehicle: VehicleOption
): {
  outcome: RecommendationOutcome;
  impacts: RouteVehicleImpact[];
} {
  const depHour = parseTimeToDecimalHour(shipment.departureTime);
  const diurnalShiftC = shipment.departureTime ? getDiurnalOffset(depHour) : 0;
  const diurnalRoutes =
    diurnalShiftC !== 0
      ? routes.map((r) => ({ ...r, avgTempC: Number((r.avgTempC + diurnalShiftC).toFixed(2)) }))
      : routes;

  const cooledRoutes = getVehicleCooledRoutes(diurnalRoutes, crop, vehicle, whatIf);
  const outcome = evaluateRoutes(cooledRoutes, crop, shipment, whatIf);
  const baseEconomics = getCropEconomics(crop.id);
  const cropEconomics =
    shipment.pricePerKg && shipment.pricePerKg > 0
      ? { ...baseEconomics, marketPricePerKg: shipment.pricePerKg }
      : baseEconomics;

  const impacts = outcome.evaluatedRoutes.map((er) =>
    computeRouteVehicleImpact(er, vehicle, cropEconomics, shipment.quantityKg)
  );

  return { outcome, impacts };
}

/**
 * Computes headline climate impact comparing the recommended option against the worst candidate option.
 */
export function calculateHeadlineImpact(
  impacts: RouteVehicleImpact[],
  recommendedRouteId: string,
  tripsPerWeek: number = DEFAULT_TRIPS_PER_WEEK
): HeadlineClimateImpact | null {
  if (!impacts || impacts.length === 0) return null;

  // Find recommended option
  let recommended = impacts.find((i) => i.routeId === recommendedRouteId && i.isValid);
  if (!recommended) {
    recommended = impacts.filter((i) => i.isValid).sort((a, b) => a.totalCostRs - b.totalCostRs)[0] || impacts[0];
  }

  // Find worst option among candidates (highest total risk / highest spoilage loss)
  const sortedByWorst = [...impacts].sort((a, b) => {
    if (b.totalRisk !== a.totalRisk) return b.totalRisk - a.totalRisk;
    return b.totalCO2eKg - a.totalCO2eKg;
  });
  const worst = sortedByWorst[0];

  const spoilageLossAvoidedRs = Math.max(0, worst.spoilageLossRs - recommended.spoilageLossRs);
  const foodSavedKg = Number(Math.max(0, worst.spoiledKg - recommended.spoiledKg).toFixed(2));
  const co2eAvoidedKg = Number(Math.max(0, worst.totalCO2eKg - recommended.totalCO2eKg).toFixed(2));

  const safeTripsPerWeek = Math.max(1, isNaN(tripsPerWeek) ? DEFAULT_TRIPS_PER_WEEK : tripsPerWeek);
  const annualFactor = safeTripsPerWeek * WEEKS_PER_YEAR;

  const annualLossAvoidedRs = Math.round(spoilageLossAvoidedRs * annualFactor);
  const annualFoodSavedKg = Number((foodSavedKg * annualFactor).toFixed(1));
  const annualCO2eAvoidedKg = Number((co2eAvoidedKg * annualFactor).toFixed(1));

  return {
    recommendedOption: recommended,
    worstOption: worst,
    spoilageLossAvoidedRs,
    foodSavedKg,
    co2eAvoidedKg,
    tripsPerWeek: safeTripsPerWeek,
    annualWeeks: WEEKS_PER_YEAR,
    annualLossAvoidedRs,
    annualFoodSavedKg,
    annualCO2eAvoidedKg
  };
}

/**
 * Generates an evaluation across all 3 vehicles for the given shipment and candidate routes.
 */
export function evaluateAllVehicles(
  routes: CandidateRoute[],
  crop: Crop,
  shipment: ShipmentInputs,
  whatIf: WhatIfAdjustments,
  vehicles: VehicleOption[] = VEHICLE_OPTIONS
): {
  vehicleId: string;
  vehicle: VehicleOption;
  outcome: RecommendationOutcome;
  impacts: RouteVehicleImpact[];
  recommendedImpact: RouteVehicleImpact | null;
}[] {
  return vehicles.map((v) => {
    const { outcome, impacts } = evaluateVehicleRoutes(routes, crop, shipment, whatIf, v);
    const recId = outcome.recommendedRoute?.route.id;
    const recommendedImpact = impacts.find((i) => i.routeId === recId) || null;
    return {
      vehicleId: v.id,
      vehicle: v,
      outcome,
      impacts,
      recommendedImpact
    };
  });
}
