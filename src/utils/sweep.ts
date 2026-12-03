import { evaluateRoutes } from './calculations';
import { CANDIDATE_ROUTES } from '../data/routes';
import { CROPS } from '../data/crops';
import { ShipmentInputs, WhatIfAdjustments } from '../types';

const tomatoCrop = CROPS.find((c) => c.id === 'tomato')!;

const shipment: ShipmentInputs = {
  cropId: 'tomato',
  quantityKg: 500,
  originId: 'davangere_a',
  destinationId: 'central_processing',
  maxDeliveryHours: 4.0
};

function runSweep(trafficAdj: number, label: string) {
  console.log(`\n========================================================================================`);
  console.log(` SWEEP TABLE: ${label} (Traffic Adjustment = ${trafficAdj >= 0 ? '+' : ''}${trafficAdj}h, Weather = Dry)`);
  console.log(`========================================================================================`);
  console.log(
    `Temp Adj | Route A (Risk / Valid) | Route B (Risk / Valid) | Route C (Risk / Valid) | Recommended Route`
  );
  console.log(`----------------------------------------------------------------------------------------`);

  for (let tempAdj = -5; tempAdj <= 10; tempAdj++) {
    const whatIf: WhatIfAdjustments = {
      temperatureAdjustment: tempAdj,
      trafficAdjustment: trafficAdj,
      weather: 'Dry'
    };

    const outcome = evaluateRoutes(CANDIDATE_ROUTES, tomatoCrop, shipment, whatIf);
    const rA = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_a')!;
    const rB = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_b')!;
    const rC = outcome.evaluatedRoutes.find((r) => r.route.id === 'route_c')!;

    const formatRoute = (r: typeof rA) => {
      const riskStr = `${r.totalRisk} (${r.unroundedRisk.toFixed(2)})`;
      const valStr = r.isValid ? 'Valid' : 'INVALID';
      return `${riskStr.padEnd(10)} [${valStr}]`.padEnd(22);
    };

    const recName = outcome.recommendedRoute ? outcome.recommendedRoute.route.name : 'NONE (No Valid Route)';
    const tempStr = `${tempAdj >= 0 ? '+' : ''}${tempAdj}°C`.padStart(8);

    console.log(
      `${tempStr} | ${formatRoute(rA)} | ${formatRoute(rB)} | ${formatRoute(rC)} | ${recName}`
    );
  }
  console.log(`========================================================================================\n`);
}

runSweep(0.0, 'SCENARIO 1: BASELINE TRAFFIC');
runSweep(0.4, 'SCENARIO 2: ELEVATED TRAFFIC (+0.4h)');
