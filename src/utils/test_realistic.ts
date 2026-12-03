import { evaluateRoutes } from './calculations';
import { CROPS } from '../data/crops';

const tomato = CROPS.find(c => c.id === 'tomato')!;

const testRoutes = [
  { id: 'route_a', name: 'Route A, Short Highway (NH 48)', distanceKm: 28, travelTimeHours: 0.8, avgTempC: 33, trafficDelayHours: 0.2, roadCondition: 'Good' as const },
  { id: 'route_b', name: 'Route B, Express Bypass', distanceKm: 36, travelTimeHours: 0.7, avgTempC: 37, trafficDelayHours: 0.1, roadCondition: 'Excellent' as const },
  { id: 'route_c', name: 'Route C, Shaded Canal Route', distanceKm: 42, travelTimeHours: 1.1, avgTempC: 28, trafficDelayHours: 0.1, roadCondition: 'Good' as const }
];

console.log('=== REALISTIC LOCAL DATA SWEEP (Max 2.0h) ===');
for (let t = -3; t <= 8; t += 1) {
  const outcome = evaluateRoutes(testRoutes, tomato, {
    cropId: 'tomato', quantityKg: 500, originId: 'davangere_a', destinationId: 'central_processing', maxDeliveryHours: 2.0
  }, { temperatureAdjustment: t, trafficAdjustment: 0, weather: 'Dry' });
  
  const rec = outcome.recommendedRoute ? outcome.recommendedRoute.route.name : 'None';
  const aRisk = outcome.evaluatedRoutes.find(r => r.route.id === 'route_a')!.totalRisk;
  const bRisk = outcome.evaluatedRoutes.find(r => r.route.id === 'route_b')!.totalRisk;
  const cRisk = outcome.evaluatedRoutes.find(r => r.route.id === 'route_c')!.totalRisk;
  console.log(`Temp ${t >= 0 ? '+' : ''}${t}°C | A: ${aRisk} | B: ${bRisk} | C: ${cRisk} -> Winner: ${rec}`);
}
