import { evaluateRoutes } from './calculations';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';

const tomato = CROPS.find(c => c.id === 'tomato')!;
const leafy = CROPS.find(c => c.id === 'leafy_vegetables')!;

console.log('=== ROUTE SENSITIVITY AND FLIP ANALYSIS ===');

// Test 1: Leafy Vegetables vs Tomato
for (const crop of [tomato, leafy]) {
  console.log(`\n--- Crop: ${crop.name} (Sensitivity: ${crop.sensitivity}) ---`);
  for (let t = -5; t <= 10; t += 3) {
    for (let tr of [0, 0.4, 0.8]) {
      const outcome = evaluateRoutes(CANDIDATE_ROUTES, crop, {
        cropId: crop.id,
        quantityKg: 500,
        originId: 'davangere_a',
        destinationId: 'central_processing',
        maxDeliveryHours: 4.0
      }, {
        temperatureAdjustment: t,
        trafficAdjustment: tr,
        weather: 'Dry'
      });
      const rec = outcome.recommendedRoute ? outcome.recommendedRoute.route.name : 'NONE';
      console.log(`Temp: ${t >= 0 ? '+' : ''}${t}°C, Delay: +${tr}h -> Recommended: ${rec}`);
    }
  }
}
