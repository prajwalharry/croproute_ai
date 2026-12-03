import {
  Crop,
  CandidateRoute,
  WhatIfAdjustments,
  ShipmentInputs,
  EvaluatedRoute,
  RecommendationOutcome,
  RiskBandLabel,
  WeatherType,
  DepartureComparisonResult,
  HourlyDepartureRisk
} from '../types';
import { generateExplanation } from './explanation';
import { toFreshnessScore } from './valueProtection';

export const WEATHER_MULTIPLIERS: Record<WeatherType, number> = {
  'Dry': 1.0,
  'Light rain': 1.15,
  'Heavy rain': 1.4
};

function getBandScore(adjustedTemp: number): number {
  if (adjustedTemp <= 20) {
    return 10;
  } else if (adjustedTemp <= 28) {
    return 35;
  } else if (adjustedTemp <= 34) {
    return 65;
  } else {
    return 90;
  }
}

function getRiskBadgeLabel(riskScore: number): RiskBandLabel {
  if (riskScore <= 30) {
    return 'Low risk';
  } else if (riskScore <= 60) {
    return 'Moderate risk';
  } else {
    return 'High risk';
  }
}

function minMaxNormalize(value: number, min: number, max: number): number {
  if (max === min || isNaN(max) || isNaN(min)) {
    return 0;
  }
  return ((value - min) / (max - min)) * 100;
}

export function evaluateRoutes(
  routes: CandidateRoute[],
  crop: Crop,
  shipment: ShipmentInputs,
  whatIf: WhatIfAdjustments
): RecommendationOutcome {
  // 1. Validation of inputs
  if (shipment.quantityKg < 1 || shipment.maxDeliveryHours < 1 || isNaN(shipment.quantityKg) || isNaN(shipment.maxDeliveryHours)) {
    return {
      evaluatedRoutes: [],
      recommendedRoute: null,
      noValidRouteMessage: shipment.quantityKg < 1 || isNaN(shipment.quantityKg) 
        ? 'Quantity must be at least 1 kg.' 
        : 'Maximum delivery time must be at least 1.0 hour.',
      explanation: null
    };
  }

  const rainMultiplier = WEATHER_MULTIPLIERS[whatIf.weather] ?? 1.0;

  // 2. First pass: calculate route parameters (adjusted temp, delay, effective time, thermal exposure)
  const initialEvaluations = routes.map((route) => {
    const adjustedTemp = route.avgTempC + whatIf.temperatureAdjustment;
    const rawDelay = Math.max(0, route.trafficDelayHours + whatIf.trafficAdjustment);
    const adjustedDelay = rawDelay * rainMultiplier;
    const effectiveTime = route.travelTimeHours + adjustedDelay;
    const isValid = effectiveTime <= shipment.maxDeliveryHours;
    const thermalExposure = Math.max(0, adjustedTemp - crop.preferredTemp) * effectiveTime;

    return {
      route,
      adjustedTemp,
      adjustedDelay,
      effectiveTime,
      isValid,
      thermalExposure
    };
  });

  // Extract min/max across all candidate routes for 0-100 normalization
  const distances = initialEvaluations.map((r) => r.route.distanceKm);
  const minDistance = Math.min(...distances);
  const maxDistance = Math.max(...distances);

  const times = initialEvaluations.map((r) => r.effectiveTime);
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);

  const delays = initialEvaluations.map((r) => r.adjustedDelay);
  const minDelay = Math.min(...delays);
  const maxDelay = Math.max(...delays);

  const thermals = initialEvaluations.map((r) => r.thermalExposure);
  const minThermal = Math.min(...thermals);
  const maxThermal = Math.max(...thermals);

  // 3. Second pass: Calculate normalized scores, produce risk, and total risk
  const evaluatedRoutes: EvaluatedRoute[] = initialEvaluations.map((item) => {
    const distanceScore = minMaxNormalize(item.route.distanceKm, minDistance, maxDistance);
    const timeScore = minMaxNormalize(item.effectiveTime, minTime, maxTime);
    const trafficScore = minMaxNormalize(item.adjustedDelay, minDelay, maxDelay);
    const normalizedThermal = minMaxNormalize(item.thermalExposure, minThermal, maxThermal);

    const bandScore = getBandScore(item.adjustedTemp);
    const temperatureScore = 0.5 * bandScore + 0.5 * normalizedThermal;
    const produceRisk = (temperatureScore * crop.sensitivity) / 100;

    const unroundedRisk = 
      0.15 * distanceScore +
      0.25 * timeScore +
      0.35 * temperatureScore +
      0.15 * trafficScore +
      0.10 * produceRisk;

    const clampedRisk = Math.min(100, Math.max(0, unroundedRisk));
    const totalRisk = Math.round(clampedRisk);
    const estimatedQuality = toFreshnessScore(totalRisk);
    const riskBadgeLabel = getRiskBadgeLabel(totalRisk);

    return {
      route: item.route,
      adjustedTemp: item.adjustedTemp,
      adjustedDelay: item.adjustedDelay,
      effectiveTime: item.effectiveTime,
      isValid: item.isValid,
      thermalExposure: item.thermalExposure,
      distanceScore,
      timeScore,
      trafficScore,
      normalizedThermal,
      bandScore,
      temperatureScore,
      produceRisk,
      unroundedRisk,
      totalRisk,
      estimatedQuality,
      riskBadgeLabel,
      isRecommended: false // will be set next
    };
  });

  // 4. Determine recommended route among valid routes
  const validRoutes = evaluatedRoutes.filter((r) => r.isValid);

  let recommendedRoute: EvaluatedRoute | null = null;

  if (validRoutes.length > 0) {
    // Sort valid routes by lowest unroundedRisk, then lower thermalExposure, then lower effectiveTime, then shorter distance
    const sortedValid = [...validRoutes].sort((a, b) => {
      if (Math.abs(a.unroundedRisk - b.unroundedRisk) > 1e-6) {
        return a.unroundedRisk - b.unroundedRisk;
      }
      if (Math.abs(a.thermalExposure - b.thermalExposure) > 1e-6) {
        return a.thermalExposure - b.thermalExposure;
      }
      if (Math.abs(a.effectiveTime - b.effectiveTime) > 1e-6) {
        return a.effectiveTime - b.effectiveTime;
      }
      return a.route.distanceKm - b.route.distanceKm;
    });

    recommendedRoute = sortedValid[0];
    
    // Mark the recommended route in evaluatedRoutes
    evaluatedRoutes.forEach((r) => {
      if (r.route.id === recommendedRoute!.route.id) {
        r.isRecommended = true;
      }
    });
  }

  // Sort overall evaluated routes for UI display:
  // Valid routes first (sorted by risk ascending), then invalid routes
  evaluatedRoutes.sort((a, b) => {
    if (a.isValid && !b.isValid) return -1;
    if (!a.isValid && b.isValid) return 1;
    return a.unroundedRisk - b.unroundedRisk;
  });

  const noValidRouteMessage = validRoutes.length === 0
    ? 'No route currently satisfies the delivery-time limit. Increase the limit or reduce delay.'
    : null;

  const explanation = recommendedRoute
    ? generateExplanation(recommendedRoute, evaluatedRoutes, crop, whatIf)
    : null;

  return {
    evaluatedRoutes,
    recommendedRoute,
    noValidRouteMessage,
    explanation
  };
}

export function calculateDepartureComparison(
  routes: CandidateRoute[],
  crop: Crop,
  shipment: ShipmentInputs,
  whatIf: WhatIfAdjustments,
  recommendedRouteId: string
): DepartureComparisonResult | null {
  const departures = [
    { timeLabel: '6:00 AM', hour: 6, offset: -4 },
    { timeLabel: '8:00 AM', hour: 8, offset: -2 },
    { timeLabel: '10:00 AM', hour: 10, offset: 0 },
    { timeLabel: '12:00 PM', hour: 12, offset: 3 },
    { timeLabel: '2:00 PM', hour: 14, offset: 4 }
  ];

  const recRoute = routes.find((r) => r.id === recommendedRouteId);
  if (!recRoute) return null;

  // Baseline evaluation for recommended route at current conditions (10:00 AM base)
  const baselineOutcome = evaluateRoutes(routes, crop, shipment, whatIf);
  const baselineRoute = baselineOutcome.evaluatedRoutes.find((r) => r.route.id === recommendedRouteId);
  const baseRisk = baselineRoute ? baselineRoute.totalRisk : 30;
  const baseThermal = baselineRoute ? baselineRoute.thermalExposure : 15;

  const hourlyRisks: HourlyDepartureRisk[] = departures.map((dep) => {
    const adjTemp = recRoute.avgTempC + whatIf.temperatureAdjustment + dep.offset;
    const weatherMult = whatIf.weather === 'Heavy rain' ? 1.4 : 1.0;
    const effTime = recRoute.travelTimeHours + recRoute.trafficDelayHours * weatherMult + whatIf.trafficAdjustment;
    const tempAboveOpt = Math.max(0, adjTemp - crop.preferredTemp);
    const hourlyThermal = tempAboveOpt * effTime * (crop.sensitivity / 100);

    // Dynamic physical risk variation relative to baseline
    const thermalDiff = hourlyThermal - baseThermal;
    // Calibrated risk delta from degree-hour shift
    const riskDelta = Math.round(thermalDiff * 2.8);
    const clampedRisk = Math.min(95, Math.max(5, baseRisk + riskDelta));
    const qualityIndex = toFreshnessScore(clampedRisk);

    return {
      timeLabel: dep.timeLabel,
      hour: dep.hour,
      tempOffset: dep.offset,
      adjustedTemp: adjTemp,
      effectiveTime: effTime,
      thermalExposure: hourlyThermal,
      riskScore: clampedRisk,
      qualityIndex: qualityIndex,
      isOptimal: false
    };
  });

  if (hourlyRisks.length === 0) return null;

  // Find lowest risk departure (earliest morning is coolest)
  let minRisk = Infinity;
  let optimalIdx = 0;
  hourlyRisks.forEach((hr, idx) => {
    if (hr.riskScore < minRisk) {
      minRisk = hr.riskScore;
      optimalIdx = idx;
    }
  });

  hourlyRisks[optimalIdx].isOptimal = true;
  const optimalDeparture = hourlyRisks[optimalIdx];

  // Current departure matching shipment or 10:00 AM baseline
  const currentDeparture = hourlyRisks.find((h) => h.timeLabel === shipment.departureTime) || hourlyRisks[2];
  const peakDeparture = hourlyRisks[hourlyRisks.length - 1]; // 2 PM peak

  const pointsSaved = Math.max(0, currentDeparture.riskScore - optimalDeparture.riskScore);
  const diffFromPeak = Math.max(0, peakDeparture.riskScore - optimalDeparture.riskScore);

  let summaryText = `Leaving at ${optimalDeparture.timeLabel} is the coolest transit window and reduces estimated risk by ${diffFromPeak} points compared to midday peak.`;
  if (pointsSaved > 0) {
    summaryText = `Leaving at ${optimalDeparture.timeLabel} instead of ${currentDeparture.timeLabel} reduces estimated risk by ${pointsSaved} points (simulated estimate).`;
  }

  return {
    recommendedRouteName: recRoute.name,
    hourlyRisks,
    optimalDeparture,
    currentDeparture,
    pointsSaved: pointsSaved > 0 ? pointsSaved : diffFromPeak,
    summaryText
  };
}
