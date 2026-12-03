export type SensitivityLevel = 'very high' | 'high' | 'medium-high' | 'medium' | 'lower';

export interface Crop {
  id: string;
  name: string;
  sensitivity: number; // e.g. 100, 80, 70, 55, 35
  sensitivityLabel: SensitivityLevel;
  preferredTemp: number; // in °C
}

export interface OriginLocation {
  id: string;
  name: string;
}

export interface DestinationLocation {
  id: string;
  name: string;
}

export type RoadQuality = 'Good' | 'Excellent' | 'Fair';

export interface CandidateRoute {
  id: string;
  name: string;
  distanceKm: number;
  travelTimeHours: number;
  avgTempC: number;
  trafficDelayHours: number;
  roadCondition: RoadQuality;
}

export type WeatherType = 'Dry' | 'Light rain' | 'Heavy rain';

export interface WhatIfAdjustments {
  temperatureAdjustment: number; // -5 to +10 °C
  trafficAdjustment: number;     // -0.2 to +1.5 h
  weather: WeatherType;          // Dry (1.0), Light rain (1.15), Heavy rain (1.4)
}

export interface ShipmentInputs {
  cropId: string;
  quantityKg: number;
  originId: string;
  destinationId: string;
  maxDeliveryHours: number;
  departureTime?: string;
  pricePerKg?: number;
  vehicleId?: 'auto_rickshaw' | 'mini_truck' | 'refrigerated_van';
}

export type RiskBandLabel = 'Low risk' | 'Moderate risk' | 'High risk';

export interface EvaluatedRoute {
  route: CandidateRoute;
  adjustedTemp: number;
  adjustedDelay: number;
  effectiveTime: number;
  isValid: boolean;
  thermalExposure: number;
  distanceScore: number;
  timeScore: number;
  trafficScore: number;
  normalizedThermal: number;
  bandScore: number;
  temperatureScore: number;
  produceRisk: number;
  unroundedRisk: number;
  totalRisk: number;          // Clamped 0-100, rounded for display
  estimatedQuality: number;   // Clamped 0-100
  riskBadgeLabel: RiskBandLabel;
  isRecommended: boolean;
}

export interface ExplanationDetails {
  summary: string;
  whyRankedFirst: string;
  temperatureComparison: string;
  timeComparison: string;
  distanceTradeoff: string;
  practicalAction: string;
  caution: string;
  changedBecause?: string;
}

export interface RecommendationOutcome {
  evaluatedRoutes: EvaluatedRoute[];
  recommendedRoute: EvaluatedRoute | null;
  noValidRouteMessage: string | null;
  explanation: ExplanationDetails | null;
}

export interface HourlyDepartureRisk {
  timeLabel: string;
  hour: number;
  tempOffset: number;
  adjustedTemp: number;
  effectiveTime: number;
  thermalExposure: number;
  riskScore: number;
  qualityIndex: number;
  isOptimal: boolean;
}

export interface DepartureComparisonResult {
  recommendedRouteName: string;
  hourlyRisks: HourlyDepartureRisk[];
  optimalDeparture: HourlyDepartureRisk;
  currentDeparture: HourlyDepartureRisk;
  pointsSaved: number;
  summaryText: string;
}
