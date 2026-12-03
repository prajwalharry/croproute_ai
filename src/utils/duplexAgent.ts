// Full Duplex Conversational Voice Agent Engine
// Connects Sovereign Agronomic Reasoning Engine with Gnani Prisma STT & Gnani Timbre TTS

import { ShipmentInputs, WhatIfAdjustments } from '../types';
import { ParsedShipmentIntent } from './transcriptParser';
import { executeSovereignReasoning } from './sovereignReasoningEngine';

export interface EconomicSnapshot {
  rsSavedPerTrip: number;
  annualSavedRs: number;
  foodSavedKg: number;
  co2eAvoidedKg: number;
  bestCorridorName: string;
  bestCorridorRisk: number;
}

export interface DuplexAgentResult {
  parsedIntent: ParsedShipmentIntent;
  updatedShipment?: Partial<ShipmentInputs>;
  updatedWhatIf?: Partial<WhatIfAdjustments>;
  speechTextKn: string;
  speechTextKanglish: string;
  speechTextHi?: string;
  speechTextEn: string;
  actionTaken: string;
  thoughtProcess: string[];
  suggestedFollowUps: string[];
  economicSnapshot?: EconomicSnapshot;
}

export function processDuplexVoiceTurn(
  transcript: string,
  currentState: {
    shipment: ShipmentInputs;
    whatIf: WhatIfAdjustments;
  }
): DuplexAgentResult {
  const result = executeSovereignReasoning(transcript, currentState);

  return {
    parsedIntent: result.parsedIntent,
    updatedShipment: result.updatedShipment,
    updatedWhatIf: result.updatedWhatIf,
    speechTextKn: result.speechTextKn,
    speechTextKanglish: result.speechTextKanglish,
    speechTextEn: result.speechTextEn,
    actionTaken: result.actionTaken,
    thoughtProcess: [
      result.chainOfThought.step1_perception,
      result.chainOfThought.step2_agronomic_physics,
      result.chainOfThought.step3_economic_corridor,
      result.chainOfThought.step4_indic_synthesis
    ],
    suggestedFollowUps: result.suggestedPrompts,
    economicSnapshot: {
      rsSavedPerTrip: result.economicMetrics.rsSavedPerTrip,
      annualSavedRs: result.economicMetrics.annualSavedRs,
      foodSavedKg: result.economicMetrics.foodSavedKg,
      co2eAvoidedKg: result.economicMetrics.co2eAvoidedKg,
      bestCorridorName: result.economicMetrics.bestRouteName,
      bestCorridorRisk: result.economicMetrics.bestRouteRisk
    }
  };
}
