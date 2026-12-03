// Climate Resilience Engine: Diurnal Temperature Modeling, Best Departure Window (4 AM to 8 PM),
// and Trip Risk Timeline (Start, Mid-Journey, Arrival).
// Deterministic calculations, fully offline, no live APIs.

import { CandidateRoute, Crop, ShipmentInputs, WhatIfAdjustments } from '../types';
import { VehicleOption } from '../data/vehicles';
import { getCropEconomics } from '../data/cropEconomics';
import {
  getDiurnalOffset,
  formatDecimalHourToLabel,
  HEAT_STRESS_THRESHOLD_C
} from '../data/temperatureCurve';
import { MAX_SPOILAGE_FRACTION_ASSUMPTION } from './climate';
import { WEATHER_MULTIPLIERS } from './calculations';
import { toFreshnessScore } from './valueProtection';

export interface DepartureRiskAnchor {
  referenceHour: number;
  referenceRisk: number;
}

export interface HourlyDepartureRiskPoint {
  hour: number;             // 4 to 20
  timeLabel: string;        // "5:00 AM", "1:00 PM"
  diurnalOffsetC: number;   // °C offset from diurnal curve
  tripAvgTempC: number;     // Average ambient temperature during the trip
  effectiveTempC: number;   // After vehicle cooling is applied
  riskScore: number;        // 0 to 100
  qualityIndex: number;     // 0 to 100
  spoilageLossRs: number;   // Spoilage loss in ₹ at this departure hour
  isOptimal: boolean;       // True for lowest risk window
  isHeatAlert: boolean;     // True if effective temp > 38°C
}

export interface BestDepartureWindowResult {
  hourlyRisks: HourlyDepartureRiskPoint[];
  optimalPoint: HourlyDepartureRiskPoint;
  comparisonPoint1PM: HourlyDepartureRiskPoint;
  riskReductionPoints: number;
  spoilageSavingsRs: number;
  recommendationSentence: string;
}

export interface TripTimelineCheckpoint {
  checkpoint: 'Start' | 'Mid-journey' | 'Arrival';
  timeLabel: string;
  hourDecimal: number;
  progressPercent: number; // 0, 50, 100
  ambientTempC: number;
  effectiveTempC: number;
  checkpointRisk: number;  // 0 to 100
  status: 'cool' | 'moderate' | 'elevated' | 'critical';
}

export interface TripRiskTimeline {
  checkpoints: TripTimelineCheckpoint[];
  maxTempC: number;
  hasHeatStressAlert: boolean;
}

/**
 * Computes deterministic risk score for a specific route, crop, vehicle, and ambient temperature.
 */
function computeDeterministicRisk(
  route: CandidateRoute,
  crop: Crop,
  effectiveTempC: number,
  effectiveTimeHours: number,
  trafficDelayHours: number
): number {
  // 1. Distance score (28 km to 42 km normalized 0-100)
  const distanceScore = Math.min(100, Math.max(0, ((route.distanceKm - 28) / (42 - 28 || 1)) * 100));

  // 2. Time score (0.7h to 1.3h normalized 0-100)
  const timeScore = Math.min(100, Math.max(0, ((effectiveTimeHours - 0.7) / (1.3 - 0.7 || 1)) * 100));

  // 3. Traffic score (0.1h to 0.5h normalized 0-100)
  const trafficScore = Math.min(100, Math.max(0, ((trafficDelayHours - 0.1) / (0.5 - 0.1 || 1)) * 100));

  // 4. Thermal degree-hours
  const tempGapAbovePreferred = Math.max(0, effectiveTempC - crop.preferredTemp);
  const thermalDegreeHours = tempGapAbovePreferred * effectiveTimeHours;
  const normalizedThermal = Math.min(100, (thermalDegreeHours / 30) * 100);

  // 5. Band score
  let bandScore = 10;
  if (effectiveTempC > 34) bandScore = 90;
  else if (effectiveTempC > 28) bandScore = 65;
  else if (effectiveTempC > 20) bandScore = 35;

  const temperatureScore = 0.5 * bandScore + 0.5 * normalizedThermal;
  const produceRisk = (temperatureScore * crop.sensitivity) / 100;

  const unroundedRisk =
    0.15 * distanceScore +
    0.25 * timeScore +
    0.35 * temperatureScore +
    0.15 * trafficScore +
    0.10 * produceRisk;

  return Math.min(100, Math.max(0, Math.round(unroundedRisk)));
}

/**
 * Computes the Best Departure Window (every hour from 4 AM to 8 PM) for the given route, crop, and vehicle.
 */
export function calculateBestDepartureWindow(
  route: CandidateRoute,
  crop: Crop,
  vehicle: VehicleOption,
  shipment: ShipmentInputs,
  whatIf: WhatIfAdjustments,
  anchor?: DepartureRiskAnchor
): BestDepartureWindowResult {
  const rainMultiplier = WEATHER_MULTIPLIERS[whatIf.weather] ?? 1.0;
  const rawDelay = Math.max(0, route.trafficDelayHours + whatIf.trafficAdjustment);
  const adjustedDelay = rawDelay * rainMultiplier;
  const effectiveTime = route.travelTimeHours + adjustedDelay;

  const cropEconomics = getCropEconomics(crop.id);
  const effectivePricePerKg =
    shipment.pricePerKg && shipment.pricePerKg > 0
      ? shipment.pricePerKg
      : cropEconomics.marketPricePerKg;
  const quantityKg = Math.max(1, shipment.quantityKg);

  const computeTempAndRawRisk = (hourVal: number) => {
    const diurnalOffset = getDiurnalOffset(hourVal);
    const ambientTemp = route.avgTempC + whatIf.temperatureAdjustment + diurnalOffset;
    let effectiveTemp = ambientTemp;
    if (vehicle.hasCooling && vehicle.coolingFactor > 0) {
      const gap = Math.max(0, ambientTemp - crop.preferredTemp);
      effectiveTemp = ambientTemp - vehicle.coolingFactor * gap;
    }
    const rawRisk = computeDeterministicRisk(route, crop, effectiveTemp, effectiveTime, adjustedDelay);
    return { diurnalOffset, ambientTemp, effectiveTemp, rawRisk };
  };

  let riskAnchorDelta = 0;
  if (anchor !== undefined) {
    const refData = computeTempAndRawRisk(anchor.referenceHour);
    riskAnchorDelta = anchor.referenceRisk - refData.rawRisk;
  }

  // Evaluate every hour from 4:00 (4 AM) to 20:00 (8 PM)
  const hourlyRisks: HourlyDepartureRiskPoint[] = [];

  for (let hour = 4; hour <= 20; hour++) {
    const { diurnalOffset, ambientTemp, effectiveTemp, rawRisk } = computeTempAndRawRisk(hour);

    const riskScore =
      anchor !== undefined && Math.round(anchor.referenceHour) === hour
        ? Math.min(100, Math.max(0, Math.round(anchor.referenceRisk)))
        : Math.min(100, Math.max(5, Math.round(rawRisk + riskAnchorDelta)));

    const qualityIndex = toFreshnessScore(riskScore);

    const spoiledFraction = Math.min(MAX_SPOILAGE_FRACTION_ASSUMPTION, (riskScore / 100) * MAX_SPOILAGE_FRACTION_ASSUMPTION);
    const spoiledKg = quantityKg * spoiledFraction;
    const spoilageLossRs = Math.round(spoiledKg * effectivePricePerKg);

    const isHeatAlert = ambientTemp >= HEAT_STRESS_THRESHOLD_C;

    hourlyRisks.push({
      hour,
      timeLabel: formatDecimalHourToLabel(hour),
      diurnalOffsetC: diurnalOffset,
      tripAvgTempC: Number(effectiveTemp.toFixed(1)),
      effectiveTempC: Number(effectiveTemp.toFixed(1)),
      riskScore,
      qualityIndex,
      spoilageLossRs,
      isOptimal: false,
      isHeatAlert
    });
  }

  // Find lowest risk departure (earliest morning / coolest window)
  let minRisk = Infinity;
  let optimalIdx = 0;
  hourlyRisks.forEach((hr, idx) => {
    if (hr.riskScore < minRisk) {
      minRisk = hr.riskScore;
      optimalIdx = idx;
    }
  });

  hourlyRisks[optimalIdx].isOptimal = true;
  const optimalPoint = hourlyRisks[optimalIdx];

  // 1:00 PM (13:00) comparison point (midday peak)
  const comparisonPoint1PM = hourlyRisks.find((h) => h.hour === 13) || hourlyRisks[hourlyRisks.length - 1];

  const riskReductionPoints = Math.max(0, comparisonPoint1PM.riskScore - optimalPoint.riskScore);
  const spoilageSavingsRs = Math.max(0, comparisonPoint1PM.spoilageLossRs - optimalPoint.spoilageLossRs);

  const optLabel = optimalPoint.hour === 5 ? '5 AM' : optimalPoint.timeLabel;
  const recommendationSentence = `Leaving at ${optLabel} instead of 1 PM reduces estimated risk by ${riskReductionPoints} points and saves about Rs ${spoilageSavingsRs.toLocaleString('en-IN')}.`;

  return {
    hourlyRisks,
    optimalPoint,
    comparisonPoint1PM,
    riskReductionPoints,
    spoilageSavingsRs,
    recommendationSentence
  };
}

/**
 * Computes a 3-point trip risk timeline: Start, Mid-journey, Arrival.
 */
export function calculateTripTimeline(
  route: CandidateRoute,
  crop: Crop,
  vehicle: VehicleOption,
  departureHourDecimal: number,
  whatIf: WhatIfAdjustments,
  referenceArrivalRisk?: number
): TripRiskTimeline {
  const rainMultiplier = WEATHER_MULTIPLIERS[whatIf.weather] ?? 1.0;
  const rawDelay = Math.max(0, route.trafficDelayHours + whatIf.trafficAdjustment);
  const adjustedDelay = rawDelay * rainMultiplier;
  const effectiveTime = route.travelTimeHours + adjustedDelay;

  const points: { label: 'Start' | 'Mid-journey' | 'Arrival'; progress: number; timeOffset: number }[] = [
    { label: 'Start', progress: 0, timeOffset: 0 },
    { label: 'Mid-journey', progress: 50, timeOffset: effectiveTime * 0.5 },
    { label: 'Arrival', progress: 100, timeOffset: effectiveTime }
  ];

  let maxTempC = -Infinity;

  const rawFinalRisk =
    referenceArrivalRisk !== undefined
      ? Math.min(100, Math.max(0, Math.round(referenceArrivalRisk)))
      : (() => {
          const endHour = departureHourDecimal + effectiveTime;
          const endAmbient = route.avgTempC + whatIf.temperatureAdjustment + getDiurnalOffset(endHour);
          let endEff = endAmbient;
          if (vehicle.hasCooling && vehicle.coolingFactor > 0) {
            endEff = endAmbient - vehicle.coolingFactor * Math.max(0, endAmbient - crop.preferredTemp);
          }
          return computeDeterministicRisk(route, crop, endEff, effectiveTime, adjustedDelay);
        })();

  const checkpoints: TripTimelineCheckpoint[] = points.map((pt) => {
    const curHour = departureHourDecimal + pt.timeOffset;
    const diurnalOffset = getDiurnalOffset(curHour);
    const ambientTemp = route.avgTempC + whatIf.temperatureAdjustment + diurnalOffset;

    let effectiveTemp = ambientTemp;
    if (vehicle.hasCooling && vehicle.coolingFactor > 0) {
      const gap = Math.max(0, ambientTemp - crop.preferredTemp);
      effectiveTemp = ambientTemp - vehicle.coolingFactor * gap;
    }

    if (ambientTemp > maxTempC) {
      maxTempC = ambientTemp;
    }

    // Smooth cumulative risk progression along journey culminating at Arrival = final route risk
    const thermalStressBump = Math.max(0, (effectiveTemp - crop.preferredTemp) * 0.4);
    let checkpointRisk = rawFinalRisk;
    if (pt.progress === 0) {
      checkpointRisk = Math.min(rawFinalRisk, Math.max(4, Math.round(rawFinalRisk * 0.30 + thermalStressBump)));
    } else if (pt.progress === 50) {
      const startEst = Math.min(rawFinalRisk, Math.max(4, Math.round(rawFinalRisk * 0.30 + thermalStressBump)));
      checkpointRisk = Math.min(rawFinalRisk, Math.round(startEst + (rawFinalRisk - startEst) * 0.56));
    }

    let status: 'cool' | 'moderate' | 'elevated' | 'critical' = 'cool';
    if (ambientTemp >= HEAT_STRESS_THRESHOLD_C || checkpointRisk > 70) {
      status = 'critical';
    } else if (checkpointRisk > 50) {
      status = 'elevated';
    } else if (checkpointRisk > 30) {
      status = 'moderate';
    }

    return {
      checkpoint: pt.label,
      timeLabel: formatDecimalHourToLabel(curHour),
      hourDecimal: Number(curHour.toFixed(2)),
      progressPercent: pt.progress,
      ambientTempC: Number(ambientTemp.toFixed(1)),
      effectiveTempC: Number(effectiveTemp.toFixed(1)),
      checkpointRisk: Math.min(100, Math.max(0, checkpointRisk)),
      status
    };
  });

  return {
    checkpoints,
    maxTempC: Number(maxTempC.toFixed(1)),
    hasHeatStressAlert: maxTempC >= HEAT_STRESS_THRESHOLD_C
  };
}
