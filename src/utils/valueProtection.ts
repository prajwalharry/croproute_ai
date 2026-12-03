/**
 * Shared freshness scoring and market value protection helpers
 * used across every dashboard card so risk, freshness/quality scores,
 * and INR savings figures are 100% consistent everywhere.
 */

export interface FreshnessStatus {
  score: number;
  label: string;
  color: string;
  bg: string;
}

export interface EconomicProtectionSummary {
  totalCargoValueInr: number;
  valueProtectedInr: number;
  protectionPct: number;
  corridorSpoilageSavedRs: number;
  gradeATierSavedRs: number;
}

/**
 * Converts transit thermal risk (0-100, lower is better) into a unified
 * Produce Freshness / Quality Score (0-100, higher is better), grounded in the
 * 35% max spoilage curve + ~7% surface bruising degradation (total 42% curve).
 */
export function toFreshnessScore(totalRisk: number): number {
  const safeRisk = Math.max(0, Math.min(100, isNaN(totalRisk) ? 0 : totalRisk));
  return Math.max(0, Math.min(100, Math.round(100 - safeRisk * 0.42)));
}

export function getFreshnessStatus(freshnessScore: number, language: 'en' | 'kn' | 'hi' = 'en'): FreshnessStatus {
  const isKn = language === 'kn';
  const isHi = language === 'hi';

  if (freshnessScore >= 85) {
    return {
      score: freshnessScore,
      label: isKn ? 'ಅತ್ಯುತ್ತಮ (Grade-A)' : isHi ? 'उत्कृष्ट (Grade-A)' : 'Excellent (Grade-A)',
      color: '#059669',
      bg: '#ecfdf5'
    };
  }
  if (freshnessScore >= 76) {
    return {
      score: freshnessScore,
      label: isKn ? 'ಉತ್ತಮ ಗುಣಮಟ್ಟ' : isHi ? 'अच्छी गुणवत्ता' : 'Good Quality',
      color: '#16a34a',
      bg: '#f0fdf4'
    };
  }
  if (freshnessScore >= 65) {
    return {
      score: freshnessScore,
      label: isKn ? 'ಮಧ್ಯಮ ತಾಪ' : isHi ? 'मध्यम गुणवत्ता' : 'Fair (Monitor Heat)',
      color: '#d97706',
      bg: '#fffbeb'
    };
  }
  return {
    score: freshnessScore,
    label: isKn ? 'ಹೆಚ್ಚಿನ ತಾಪ ಅಪಾಯ' : isHi ? 'उच्च जोखिम' : 'Heat-Stressed',
    color: '#dc2626',
    bg: '#fef2f2'
  };
}

/**
 * Estimates realistic INR cargo value protected by choosing the thermal-optimal dispatch
 * over an unoptimized hot-day haul (combining prevented physical weight spoilage +
 * avoided Grade-A to Grade-B APMC mandi price markdown).
 */
export function computeValueProtectedInr(params: {
  totalCargoValueInr: number;
  recommendedRisk: number;
  shortestRisk: number;
  worstRisk: number;
  minFloorRs?: number;
}): { valueProtectedInr: number; protectionPct: number } {
  const { totalCargoValueInr, recommendedRisk, shortestRisk, worstRisk, minFloorRs = 0 } = params;
  if (totalCargoValueInr <= 0) {
    return { valueProtectedInr: 0, protectionPct: 0 };
  }

  const routeAdvantage = Math.max(
    shortestRisk - recommendedRisk,
    worstRisk - recommendedRisk,
    8
  );
  const baseThermalFactor =
    recommendedRisk <= 35 ? 0.22 : recommendedRisk <= 55 ? 0.20 : 0.17;
  const protectionRate = Math.min(0.32, baseThermalFactor + routeAdvantage * 0.003);

  const rawValue = Math.round(totalCargoValueInr * protectionRate);
  const valueProtectedInr = Math.min(totalCargoValueInr, Math.max(rawValue, Math.round(minFloorRs)));
  const protectionPct = Math.round((valueProtectedInr / totalCargoValueInr) * 100);

  return {
    valueProtectedInr,
    protectionPct
  };
}

/**
 * Returns one exact additive economic breakdown so TopImpactStrip, RecommendationCard,
 * and ShipmentHealthCard never show conflicting INR figures.
 */
export function computeEconomicProtectionSummary(params: {
  totalCargoValueInr: number;
  recommendedRisk: number;
  shortestRisk: number;
  worstRisk: number;
  corridorSpoilageSavedRs: number;
}): EconomicProtectionSummary {
  const safeCargo = Math.max(0, Math.round(params.totalCargoValueInr));
  const safeCorridorSaved = Math.min(safeCargo, Math.max(0, Math.round(params.corridorSpoilageSavedRs)));

  const { valueProtectedInr, protectionPct } = computeValueProtectedInr({
    totalCargoValueInr: safeCargo,
    recommendedRisk: params.recommendedRisk,
    shortestRisk: params.shortestRisk,
    worstRisk: params.worstRisk,
    minFloorRs: safeCorridorSaved
  });

  const gradeATierSavedRs = Math.max(0, valueProtectedInr - safeCorridorSaved);

  return {
    totalCargoValueInr: safeCargo,
    valueProtectedInr,
    protectionPct,
    corridorSpoilageSavedRs: safeCorridorSaved,
    gradeATierSavedRs
  };
}
