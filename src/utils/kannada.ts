// Kannada Farmer Accessibility & WhatsApp Integration Engine
// Provides deterministic Kannada recommendations, voice synthesis with fallback, and WhatsApp summaries.

import { SupportedLanguage } from '../data/translations';

export interface KannadaRecParams {
  cropNameKn: string;
  routeName: string;
  vehicleNameKn: string;
  departureTime: string;
  rsSaved: number;
  foodSavedKg: number;
  tempC: number;
  riskScore: number;
}

export interface WhatsAppSummaryParams {
  lang: SupportedLanguage;
  cropName: string;
  quantityKg: number;
  routeName: string;
  vehicleName: string;
  departureTime: string;
  totalRisk: number;
  riskBadgeLabel: string;
  rsSaved: number;
  foodSavedKg: number;
  co2eSavedKg: number;
  tempC: number;
}

/**
 * Builds a deterministic, simple, conversational Kannada recommendation for farmers.
 * Written in warm, respectful, everyday farmer Kannada (no rigid bureaucratic jargon).
 */
export function buildKannadaRecommendation(params: KannadaRecParams): string {
  const isHighHeat = params.tempC >= 38;
  const isLowRisk = params.riskScore < 50;

  const heatAlert = isHighHeat
    ? 'ಎಚ್ಚರಿಕೆ: ಮಾರ್ಗದಲ್ಲಿ 38 ಡಿಗ್ರಿಗಿಂತ ಹೆಚ್ಚಿನ ಶಾಖವಿದೆ. ಮಧ್ಯಾಹ್ನದ ಬಿಸಿಲಿನ ಮೊದಲು ಬೇಗ ತಲುಪಿಸಿ.'
    : 'ಮಾರ್ಗದ ತಾಪಮಾನ ಸುರಕ್ಷಿತವಾಗಿದೆ.';

  const riskLabel = isLowRisk
    ? `ರಿಸ್ಕ್ ಕೇವಲ ${params.riskScore} ಮಾತ್ರ, ಆರಾಮಾಗಿ ತಲುಪಿಸಬಹುದು.`
    : `ರಿಸ್ಕ್ ${params.riskScore} ಇದೆ, ಬಿಸಿಲು ಏರುವ ಮುನ್ನ ಬೇಗ ತಲುಪಿಸಿ.`;

  return `ನಮಸ್ಕಾರ! ನಿಮ್ಮ ${params.cropNameKn}ಗೆ ${params.routeName} ಮತ್ತು ${params.vehicleNameKn} ತುಂಬಾ ಒಳ್ಳೆಯದು. ನೀವು ಬೆಳಗ್ಗೆ ${params.departureTime}ಗೆ ಹೊರಟ್ರೆ, ರಸ್ತೆಯಲ್ಲಿ ಸುಮಾರು ${Math.round(params.rsSaved)} ರೂಪಾಯಿ ನಷ್ಟ ಉಳಿಯುತ್ತೆ, ಜೊತೆಗೆ ${params.foodSavedKg} ಕೆಜಿ ಬೆಳೆ ಹಾಳಾಗೋದು ತಪ್ಪುತ್ತೆ. ${riskLabel} ${heatAlert}`;
}

/**
 * Builds a clean, copy-pasteable WhatsApp message summary in the active language.
 */
export function buildWhatsAppSummary(params: WhatsAppSummaryParams): string {
  if (params.lang === 'kn') {
    const heatWarning = params.tempC >= 38 ? ' ⚠️ (ತೀವ್ರ ಶಾಖದ ಎಚ್ಚರಿಕೆ!)' : '';
    return [
      `🌿 *CropRoute AI - ಸಾಗಣೆ ಶಿಫಾರಸು*`,
      `📦 *ಬೆಳೆ:* ${params.cropName} (${params.quantityKg} kg)`,
      `🚚 *ಸಾರಿಗೆ ವಾಹನ:* ${params.vehicleName}`,
      `🛣️ *ಶಿಫಾರಸು ಮಾರ್ಗ:* ${params.routeName}`,
      `⏰ *ಹೊರಡುವ ಸಮಯ:* ${params.departureTime}`,
      `🛡️ *ಅಂದಾಜು ಅಪಾಯ:* ${params.totalRisk}/100 (${params.riskBadgeLabel})`,
      `💰 *ಉಳಿಸಲಾದ ನಷ್ಟ:* ₹${Math.round(params.rsSaved).toLocaleString()}`,
      `🥦 *ಉಳಿಸಿದ ಆಹಾರ:* ${params.foodSavedKg} kg`,
      `🌍 *ತಪ್ಪಿಸಲಾದ CO2e:* ${params.co2eSavedKg} kg`,
      `🌡️ *ಮಾರ್ಗ ತಾಪಮಾನ:* ${params.tempC}°C${heatWarning}`,
      ``,
      `_CropRoute AI ಹವಾಮಾನ ಚೇತರಿಕೆ ಪ್ರೋಟೋಟೈಪ್ ಊಹೆಗಳು_`
    ].join('\n');
  }

  if (params.lang === 'hi') {
    const heatWarning = params.tempC >= 38 ? ' ⚠️ (तीव्र गर्मी चेतावनी!)' : '';
    return [
      `🌿 *CropRoute AI - कोल्ड-चेन परिवहन सिफारिश*`,
      `📦 *फसल:* ${params.cropName} (${params.quantityKg} kg)`,
      `🚚 *परिवहन वाहन:* ${params.vehicleName}`,
      `🛣️ *अनुशंसित मार्ग:* ${params.routeName}`,
      `⏰ *रवानगी समय:* ${params.departureTime}`,
      `🛡️ *अनुमानित जोखिम:* ${params.totalRisk}/100 (${params.riskBadgeLabel})`,
      `💰 *बचाया गया नुकसान:* ₹${Math.round(params.rsSaved).toLocaleString()}`,
      `🥦 *बचाया गया खाद्यान्न:* ${params.foodSavedKg} kg`,
      `🌍 *कम किया गया CO2e:* ${params.co2eSavedKg} kg`,
      `🌡️ *सड़क तापमान:* ${params.tempC}°C${heatWarning}`,
      ``,
      `_CropRoute AI सॉवरेन एआई प्रोटोटाइप_`
    ].join('\n');
  }

  // English default
  const heatWarning = params.tempC >= 38 ? ' ⚠️ (High Heat Stress!)' : '';
  return [
    `🌿 *CropRoute AI - Cold-Chain Route Recommendation*`,
    `📦 *Crop:* ${params.cropName} (${params.quantityKg} kg)`,
    `🚚 *Vehicle:* ${params.vehicleName}`,
    `🛣️ *Recommended Route:* ${params.routeName}`,
    `⏰ *Departure Time:* ${params.departureTime}`,
    `🛡️ *Estimated Risk:* ${params.totalRisk}/100 (${params.riskBadgeLabel})`,
    `💰 *Est. Spoilage Loss Avoided:* ₹${Math.round(params.rsSaved).toLocaleString()}`,
    `🥦 *Food Preserved:* ${params.foodSavedKg} kg`,
    `🌍 *Est. CO2e Avoided:* ${params.co2eSavedKg} kg`,
    `🌡️ *Route Exposure Temp:* ${params.tempC}°C${heatWarning}`,
    ``,
    `_CropRoute AI Climate Resilience Prototype Assumptions_`
  ].join('\n');
}

/**
 * Robust clipboard copy with textarea fallback for restricted sandbox / iframe environments.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  // Try Modern Clipboard API
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea fallback
    }
  }

  // Fallback using temporary textarea
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    textArea.remove();
    return successful;
  } catch (err) {
    console.warn('Clipboard copy failed:', err);
    return false;
  }
}
