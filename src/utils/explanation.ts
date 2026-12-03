import { Crop, EvaluatedRoute, ExplanationDetails, WhatIfAdjustments } from '../types';

export function generateExplanation(
  recommended: EvaluatedRoute,
  allEvaluated: EvaluatedRoute[],
  crop: Crop,
  whatIf: WhatIfAdjustments
): ExplanationDetails {
  const isSensitiveCrop = crop.id === 'leafy_vegetables' || crop.id === 'tomato';
  const otherRoutes = allEvaluated.filter((r) => r.route.id !== recommended.route.id);
  
  // 1. Why ranked first & summary
  const summary = `${recommended.route.name} offers the lowest overall estimated spoilage risk (${recommended.totalRisk}/100) while arriving safely within the required delivery window (${recommended.effectiveTime.toFixed(1)} h).`;
  
  let whyRankedFirst = `Ranked #1 among candidate options because it delivers the best simulated balance of thermal safety (adjusted temp ${recommended.adjustedTemp.toFixed(1)}°C) and manageable transit time.`;
  if (isSensitiveCrop) {
    whyRankedFirst += ` Note that ${crop.name} has a high perishability sensitivity (${crop.sensitivity}/100), making thermal exposure mitigation the priority.`;
  }

  // 2. Temperature comparison
  const hotterRoutes = otherRoutes.filter((r) => r.adjustedTemp > recommended.adjustedTemp);
  const coolerRoutes = otherRoutes.filter((r) => r.adjustedTemp < recommended.adjustedTemp);

  let temperatureComparison = `At ${recommended.adjustedTemp.toFixed(1)}°C, this route maintains a thermal exposure of ${recommended.thermalExposure.toFixed(1)} °C·h above preferred storage (${crop.preferredTemp}°C).`;
  if (hotterRoutes.length > 0) {
    const avgHotterDiff = (hotterRoutes.reduce((acc, r) => acc + (r.adjustedTemp - recommended.adjustedTemp), 0) / hotterRoutes.length).toFixed(1);
    temperatureComparison += ` It avoids hotter corridors (averaging ~${avgHotterDiff}°C higher temperature).`;
  } else if (coolerRoutes.length > 0) {
    temperatureComparison += ` While slightly warmer than alternative paths, it compensates with substantially shorter delay and transit exposure.`;
  }

  // 3. Time comparison
  const fasterRoutes = otherRoutes.filter((r) => r.effectiveTime < recommended.effectiveTime && r.isValid);
  const slowerRoutes = otherRoutes.filter((r) => r.effectiveTime > recommended.effectiveTime);

  let timeComparison = `Effective transit time is ${recommended.effectiveTime.toFixed(1)} hours (including ${recommended.adjustedDelay.toFixed(1)} h estimated delay).`;
  if (slowerRoutes.length > 0) {
    timeComparison += ` It arrives faster than slower alternatives which would prolong uncooled heat accumulation.`;
  } else if (fasterRoutes.length > 0) {
    timeComparison += ` Although slightly longer in duration than the fastest corridor, it avoids severe thermal decay risk.`;
  }

  // 4. Distance trade-off
  const shortestRoute = [...allEvaluated].sort((a, b) => a.route.distanceKm - b.route.distanceKm)[0];
  let distanceTradeoff = `Distance is ${recommended.route.distanceKm} km.`;
  if (recommended.route.id !== shortestRoute.route.id) {
    const kmDiff = recommended.route.distanceKm - shortestRoute.route.distanceKm;
    distanceTradeoff += ` Traveling ${kmDiff} km extra is an advantageous trade-off to avoid higher thermal stress and preserve estimated produce quality (${recommended.estimatedQuality}/100).`;
  } else {
    distanceTradeoff += ` This also represents the shortest travel distance among all candidate routes.`;
  }

  // 5. Practical action
  let practicalAction = `Ensure cargo is covered with reflective tarp or natural ventilation before dispatch.`;
  if (whatIf.weather === 'Heavy rain') {
    practicalAction = `Heavy rain detected: ensure tarp is water-tight to prevent moisture accumulation and mold risk.`;
  } else if (recommended.adjustedTemp > 32) {
    practicalAction = `High ambient heat: expedite loading in shade and avoid mid-day transit bottlenecks.`;
  }

  // 6. Caution
  let caution = `Non-refrigerated transport risk increases rapidly if unexpected roadside delays exceed ${Math.max(0.2, (4 - recommended.effectiveTime)).toFixed(1)} hours.`;
  if (whatIf.trafficAdjustment > 0.5) {
    caution = `Elevated traffic delays are currently eating into the produce safety margin.`;
  } else if (whatIf.temperatureAdjustment > 4) {
    caution = `High ambient heat wave condition significantly accelerates biological respiration.`;
  }

  // 7. Changed because (if what-if parameters active)
  let changedBecause: string | undefined = undefined;
  const whatIfActive = whatIf.temperatureAdjustment !== 0 || whatIf.trafficAdjustment !== 0 || whatIf.weather !== 'Dry';
  if (whatIfActive) {
    const parts: string[] = [];
    if (whatIf.temperatureAdjustment !== 0) {
      parts.push(`temperature ${whatIf.temperatureAdjustment > 0 ? '+' : ''}${whatIf.temperatureAdjustment}°C`);
    }
    if (whatIf.trafficAdjustment !== 0) {
      parts.push(`traffic delay ${whatIf.trafficAdjustment > 0 ? '+' : ''}${whatIf.trafficAdjustment}h`);
    }
    if (whatIf.weather !== 'Dry') {
      parts.push(`weather condition "${whatIf.weather}"`);
    }
    changedBecause = `Conditions adjusted (${parts.join(', ')}). Risk scores and ranking recalculated dynamically.`;
  }

  return {
    summary,
    whyRankedFirst,
    temperatureComparison,
    timeComparison,
    distanceTradeoff,
    practicalAction,
    caution,
    changedBecause
  };
}
