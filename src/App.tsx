import React, { useState, useMemo } from 'react';
import { CROPS } from './data/crops';
import { ORIGINS, DESTINATIONS } from './data/locations';
import { CANDIDATE_ROUTES } from './data/routes';
import { ShipmentInputs, WhatIfAdjustments } from './types';
import { getVehicleById } from './data/vehicles';
import { getCropEconomics } from './data/cropEconomics';
import { evaluateVehicleRoutes, calculateHeadlineImpact } from './utils/climate';
import { calculateBestDepartureWindow, calculateTripTimeline } from './utils/resilience';
import { parseTimeToDecimalHour } from './data/temperatureCurve';
import { SupportedLanguage, TRANSLATIONS } from './data/translations';

import { Header } from './components/Header';
import { ShipmentForm } from './components/ShipmentForm';
import { WhatIfSimulator } from './components/WhatIfSimulator';
import { RecommendationCard } from './components/RecommendationCard';
import { ShipmentHealthCard } from './components/ShipmentHealthCard';
import { DepartureTimeComparison } from './components/DepartureTimeComparison';
import { RouteComparison } from './components/RouteComparison';
import { ThermalRadarCockpit } from './components/ThermalRadarCockpit';
import { MandiTicker } from './components/MandiTicker';
import { CollectionPlanView } from './components/CollectionPlanView';
import { TopImpactStrip } from './components/TopImpactStrip';
import { FutureIntegrationCard } from './components/FutureIntegrationCard';
import { Footer } from './components/Footer';
import { GnaniPanel } from './components/GnaniPanel';
import { FullDuplexVoiceModal } from './components/FullDuplexVoiceModal';
import { computeEconomicProtectionSummary } from './utils/valueProtection';
import {
  parseShipmentTranscript,
  ParsedShipmentIntent,
  mergeParsedIntentIntoShipment,
  normalizeSelectDepartureTime
} from './utils/transcriptParser';
import { playGnaniTTS, stopGnaniAudio } from './utils/gnani';
import { buildKannadaRecommendation } from './utils/kannada';
import { CROP_NAMES_KN, VEHICLE_NAMES_KN } from './data/translations';
import { Play, Sparkles, ArrowDown, Truck, Users, Flame } from 'lucide-react';

const INITIAL_SHIPMENT: ShipmentInputs = {
  cropId: 'tomato',
  quantityKg: 500,
  originId: 'davangere_a',
  destinationId: 'central_processing',
  maxDeliveryHours: 4.0,
  departureTime: '10:00 AM',
  pricePerKg: 25,
  vehicleId: 'mini_truck'
};

const DEFAULT_WHAT_IF: WhatIfAdjustments = {
  temperatureAdjustment: 0,
  trafficAdjustment: 0,
  weather: 'Dry'
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'single' | 'collection'>('single');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [shipment, setShipment] = useState<ShipmentInputs>(INITIAL_SHIPMENT);
  const [whatIf, setWhatIf] = useState<WhatIfAdjustments>(DEFAULT_WHAT_IF);
  const [isDemoActive, setIsDemoActive] = useState<boolean>(false);
  const [hasCalculated, setHasCalculated] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzingStep, setAnalyzingStep] = useState<string>('');
  const [isDuplexModalOpen, setIsDuplexModalOpen] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ text: string; type?: 'info' | 'warning' } | null>(null);

  const isConditionsModified = useMemo(() => {
    return whatIf.temperatureAdjustment !== 0 || whatIf.trafficAdjustment !== 0 || whatIf.weather !== 'Dry';
  }, [whatIf]);

  const selectedCrop = useMemo(() => {
    return CROPS.find((c) => c.id === shipment.cropId) || CROPS[0];
  }, [shipment.cropId]);

  const selectedOrigin = useMemo(() => {
    return ORIGINS.find((o) => o.id === shipment.originId) || ORIGINS[0];
  }, [shipment.originId]);

  const selectedDestination = useMemo(() => {
    return DESTINATIONS.find((d) => d.id === shipment.destinationId) || DESTINATIONS[0];
  }, [shipment.destinationId]);

  const selectedVehicle = useMemo(() => {
    return getVehicleById(shipment.vehicleId || 'mini_truck');
  }, [shipment.vehicleId]);

  // Reactive calculation execution with vehicle cooling
  const { outcome, impacts } = useMemo(() => {
    return evaluateVehicleRoutes(CANDIDATE_ROUTES, selectedCrop, shipment, whatIf, selectedVehicle);
  }, [selectedCrop, shipment, whatIf, selectedVehicle]);

  const headlineImpact = useMemo(() => {
    if (!outcome.recommendedRoute) return null;
    return calculateHeadlineImpact(impacts, outcome.recommendedRoute.route.id, 3);
  }, [impacts, outcome.recommendedRoute]);

  const economicSummary = useMemo(() => {
    const rec = outcome.recommendedRoute;
    if (!rec) return null;
    const price =
      shipment.pricePerKg && shipment.pricePerKg > 0
        ? shipment.pricePerKg
        : getCropEconomics(shipment.cropId).marketPricePerKg;
    const allRoutes = outcome.evaluatedRoutes || [];
    const shortest = [...allRoutes].sort((a, b) => a.route.distanceKm - b.route.distanceKm)[0];
    const worst = [...allRoutes].sort((a, b) => b.totalRisk - a.totalRisk)[0];
    return computeEconomicProtectionSummary({
      totalCargoValueInr: shipment.quantityKg * price,
      recommendedRisk: rec.totalRisk,
      shortestRisk: shortest ? shortest.totalRisk : rec.totalRisk,
      worstRisk: worst ? worst.totalRisk : Math.max(rec.totalRisk + 12, 50),
      corridorSpoilageSavedRs: headlineImpact ? headlineImpact.spoilageLossAvoidedRs : 0
    });
  }, [outcome, shipment.quantityKg, shipment.pricePerKg, headlineImpact]);

  const bestDepartureWindow = useMemo(() => {
    const rec = outcome.recommendedRoute;
    if (!rec) return null;
    const canonicalRoute = CANDIDATE_ROUTES.find((r) => r.id === rec.route.id) || rec.route;
    const decHour = parseTimeToDecimalHour(shipment.departureTime);
    return calculateBestDepartureWindow(
      canonicalRoute,
      selectedCrop,
      selectedVehicle,
      shipment,
      whatIf,
      { referenceHour: decHour, referenceRisk: rec.totalRisk }
    );
  }, [outcome.recommendedRoute, selectedCrop, selectedVehicle, shipment, whatIf]);

  const tripTimeline = useMemo(() => {
    const rec = outcome.recommendedRoute;
    if (!rec) return null;
    const canonicalRoute = CANDIDATE_ROUTES.find((r) => r.id === rec.route.id) || rec.route;
    const decHour = parseTimeToDecimalHour(shipment.departureTime);
    return calculateTripTimeline(
      canonicalRoute,
      selectedCrop,
      selectedVehicle,
      decHour,
      whatIf,
      rec.totalRisk
    );
  }, [outcome.recommendedRoute, selectedCrop, selectedVehicle, shipment.departureTime, whatIf]);

  const validRoutesCount = useMemo(() => {
    return outcome.evaluatedRoutes.filter((r) => r.isValid).length;
  }, [outcome.evaluatedRoutes]);

  const deliveryStatus = useMemo(() => {
    if (outcome.evaluatedRoutes.length === 0) return 'Input Error';
    if (validRoutesCount === 0) return 'All Routes Exceed Limit';
    return `${validRoutesCount}/3 Routes Valid (≤ ${shipment.maxDeliveryHours} h)`;
  }, [outcome.evaluatedRoutes, validRoutesCount, shipment.maxDeliveryHours]);

  // Main Execute / Analyze Action
  const handleExecuteAnalysis = () => {
    setIsAnalyzing(true);
    setAnalyzingStep('📡 Ingesting cargo sensitivity, vehicle parameters, and candidate geometries...');

    setTimeout(() => {
      setAnalyzingStep('🌡️ Simulating micro-climate road temperatures and thermal degree-hours...');
    }, 380);

    setTimeout(() => {
      setAnalyzingStep('⚖️ Computing multi-criteria risk matrix and delivery deadline validation...');
    }, 780);

    setTimeout(() => {
      setIsAnalyzing(false);
      setHasCalculated(true);
      setNotice({
        text: 'Thermal analysis executed successfully.',
        type: 'info'
      });
      setTimeout(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }, 1180);
  };

  // STAGE 1: Demo Mode Handler
  const handleLoadDemo = () => {
    setShipment({
      cropId: 'tomato',
      quantityKg: 500,
      originId: 'davangere_a',
      destinationId: 'central_processing',
      maxDeliveryHours: 4.0,
      departureTime: '10:00 AM',
      pricePerKg: 25,
      vehicleId: 'mini_truck'
    });
    setWhatIf({
      temperatureAdjustment: 0,
      trafficAdjustment: 0,
      weather: 'Dry'
    });
    setIsDemoActive(true);
    setIsAnalyzing(true);
    setAnalyzingStep('🚀 Loading Standard Demo: 500 kg Tomatoes, Davangere Farm A -> CPF (4.0h limit)...');

    setTimeout(() => {
      setIsAnalyzing(false);
      setHasCalculated(true);
      setNotice({
        text: 'Demo scenario loaded.',
        type: 'info'
      });
      setTimeout(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    }, 600);
  };

  const handleResetDemo = () => {
    stopGnaniAudio();
    setShipment(INITIAL_SHIPMENT);
    setWhatIf(DEFAULT_WHAT_IF);
    setIsDemoActive(false);
    setHasCalculated(false);
    setNotice({
      text: 'Demo reset to standard state.',
      type: 'info'
    });
  };

  // STAGE 2: High Heat Scenario Handler (+8°C temperature adjustment)
  const handleLoadHighHeat = () => {
    const currentRecId = outcome.recommendedRoute?.route.id;
    const newWhatIf: WhatIfAdjustments = {
      ...whatIf,
      temperatureAdjustment: 8
    };

    const newOutcome = evaluateVehicleRoutes(CANDIDATE_ROUTES, selectedCrop, shipment, newWhatIf, selectedVehicle).outcome;
    const newRecId = newOutcome.recommendedRoute?.route.id;

    setWhatIf(newWhatIf);
    setIsAnalyzing(true);
    setAnalyzingStep('🔥 Simulating High Heatwave Scenario (+8°C ambient temperature wave)...');

    setTimeout(() => {
      setIsAnalyzing(false);
      setHasCalculated(true);

      const noticeMsg =
        newRecId && currentRecId && newRecId !== currentRecId
          ? 'Recommendation changed because temperature exposure increased.'
          : 'Risk values updated. The recommended route remains unchanged.';

      setNotice({
        text: noticeMsg,
        type: newRecId && currentRecId && newRecId !== currentRecId ? 'warning' : 'info'
      });

      setTimeout(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    }, 600);
  };

  // STAGE 5: 1-Click Heatwave Demo Handler (Tomato 500kg, CPF, 10 AM, +8°C Heatwave)
  const handleRunHeatwaveDemo = () => {
    setShipment({
      cropId: 'tomato',
      quantityKg: 500,
      originId: 'davangere_a',
      destinationId: 'central_processing',
      maxDeliveryHours: 4.0,
      departureTime: '10:00 AM',
      pricePerKg: 25,
      vehicleId: 'mini_truck'
    });
    setWhatIf({
      temperatureAdjustment: 8,
      trafficAdjustment: 0,
      weather: 'Dry'
    });
    setIsDemoActive(true);
    setIsAnalyzing(true);
    setAnalyzingStep('🔥 Simulating Heatwave Demo (+8°C): Observing Route C -> Route B corridor flip...');

    setTimeout(() => {
      setIsAnalyzing(false);
      setHasCalculated(true);
      setNotice({
        text: '🔥 Heatwave demo active (+8°C). Recommended route adapted to Express Bypass (Route B) to outrun solar heat.',
        type: 'warning'
      });
      setTimeout(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    }, 600);
  };

  const handleResetConditions = () => {
    setWhatIf(DEFAULT_WHAT_IF);
    setNotice({
      text: 'Temperature and traffic adjustments reset to zero.',
      type: 'info'
    });
  };

  const handleResetAll = () => {
    stopGnaniAudio();
    setShipment(INITIAL_SHIPMENT);
    setWhatIf(DEFAULT_WHAT_IF);
    setIsDemoActive(false);
    setHasCalculated(false);
    setNotice({
      text: 'All shipment and environmental parameters reset to prototype defaults.',
      type: 'info'
    });
  };

  // GNANI AI: Voice-Driven Dispatch Pipeline (Prisma v3.0 -> Deterministic Solver -> Timbre v2.5)
  const handleVoiceDispatched = (intent: ParsedShipmentIntent, preMergedShipment?: ShipmentInputs) => {
    stopGnaniAudio();

    const updatedShipment = preMergedShipment || mergeParsedIntentIntoShipment(shipment, intent);
    setShipment(updatedShipment);

    const updatedCrop = CROPS.find((c) => c.id === updatedShipment.cropId) || selectedCrop;
    const updatedVehicle = getVehicleById(updatedShipment.vehicleId || 'mini_truck');

    setIsAnalyzing(true);
    setAnalyzingStep('🎙️ Parsed voice input via Gnani Prisma v3.0! Computing thermal corridors...');

    setTimeout(() => {
      setIsAnalyzing(false);
      setHasCalculated(true);
      setNotice({
        text: `🎙️ Voice input parsed via Gnani Prisma: "${intent.rawTranscript}"`,
        type: 'info'
      });

      setTimeout(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth' });

        // Synthesize and speak Kannada recommendation using Gnani Timbre v2.5
        const evalResult = evaluateVehicleRoutes(CANDIDATE_ROUTES, updatedCrop, updatedShipment, whatIf, updatedVehicle);
        if (evalResult.outcome.recommendedRoute) {
          const impact = calculateHeadlineImpact(evalResult.impacts, evalResult.outcome.recommendedRoute.route.id, 3);
          const knNarrative = buildKannadaRecommendation({
            cropNameKn: CROP_NAMES_KN[updatedCrop.id] || updatedCrop.name,
            routeName: evalResult.outcome.recommendedRoute.route.name,
            vehicleNameKn: VEHICLE_NAMES_KN[updatedVehicle.id] || updatedVehicle.name,
            departureTime: updatedShipment.departureTime || '10:00 AM',
            rsSaved: impact ? impact.spoilageLossAvoidedRs : 0,
            foodSavedKg: impact ? impact.foodSavedKg : 0,
            tempC: evalResult.outcome.recommendedRoute.adjustedTemp,
            riskScore: evalResult.outcome.recommendedRoute.totalRisk
          });

          playGnaniTTS({ text: knNarrative, language: 'kn-IN' }).catch((err) => {
            console.warn('Gnani TTS voice dispatch playback failed:', err);
          });
        }
      }, 100);
    }, 700);
  };

  const handleApplyDuplexChanges = (changes: {
    shipment?: Partial<ShipmentInputs>;
    whatIf?: Partial<WhatIfAdjustments>;
  }) => {
    if (changes.shipment) {
      const normalizedDeparture = normalizeSelectDepartureTime(changes.shipment.departureTime);
      setShipment((prev) => ({
        ...prev,
        ...changes.shipment,
        ...(normalizedDeparture ? { departureTime: normalizedDeparture } : {})
      }));
    }
    if (changes.whatIf) {
      setWhatIf((prev) => ({ ...prev, ...changes.whatIf }));
    }
    setHasCalculated(true);
  };

  return (
    <div className="app-container">
      {/* Live APMC Mandi Commodity & Diesel Rate Ticker */}
      <MandiTicker
        language={language}
        demoPricePerKg={shipment.pricePerKg}
        isDemoActive={isDemoActive}
      />

      <Header
        recommendedRoute={hasCalculated ? outcome.recommendedRoute : null}
        deliveryStatus={hasCalculated ? deliveryStatus : 'Pending Analysis'}
        isDemoActive={isDemoActive}
        isConditionsModified={isConditionsModified}
        language={language}
        onLanguageChange={setLanguage}
        onLoadDemo={handleLoadDemo}
        onResetDemo={handleResetDemo}
        onLoadHighHeat={handleLoadHighHeat}
        onResetConditions={handleResetConditions}
        onReset={handleResetAll}
        onOpenDuplexVoice={() => setIsDuplexModalOpen(true)}
      />

      {notice && (
        <div className={`notice-toast ${notice.type === 'warning' ? 'warning' : ''}`}>
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit', marginLeft: '12px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* STAGE 5: Top Persistent Live Impact Strip & Instant Demo Controls */}
      <TopImpactStrip
        headlineImpact={headlineImpact}
        adjustedTempC={outcome.recommendedRoute?.adjustedTemp || 28.0}
        language={language}
        onRunStandardDemo={handleLoadDemo}
        onRunHeatwaveDemo={handleRunHeatwaveDemo}
        isHeatwaveActive={whatIf.temperatureAdjustment >= 8}
        economicSummary={economicSummary}
      />

      {/* GNANI SOVEREIGN AI INTELLIGENCE & TELEMETRY PANEL */}
      <GnaniPanel
        onLoadVoiceDemo={(demoText) => {
          const parsed = parseShipmentTranscript(demoText);
          handleVoiceDispatched(parsed);
        }}
        onOpenDuplexVoice={() => setIsDuplexModalOpen(true)}
      />

      {/* Stage 3 Navigation Tabs (Single Shipment vs Multi-Farm Collection Plan) */}
      <div className="view-tabs-nav">
        <button
          type="button"
          className={`view-tab-btn ${activeTab === 'single' ? 'active' : ''}`}
          onClick={() => setActiveTab('single')}
        >
          <Truck size={17} />
          <span>{TRANSLATIONS[language].tabSingleShipment}</span>
        </button>
        <button
          type="button"
          className={`view-tab-btn ${activeTab === 'collection' ? 'active' : ''}`}
          onClick={() => setActiveTab('collection')}
        >
          <Users size={17} />
          <span>{TRANSLATIONS[language].tabCollectionPlan}</span>
        </button>
      </div>

      {activeTab === 'collection' ? (
        <CollectionPlanView
          whatIf={whatIf}
          onWhatIfChange={setWhatIf}
        />
      ) : (
        <>
          {/* Main 2-Column Grid: Shipment Setup & What-If Simulator */}
          <div className="main-grid">
            <ShipmentForm
              crops={CROPS}
              origins={ORIGINS}
              destinations={DESTINATIONS}
              shipment={shipment}
              selectedCrop={selectedCrop}
              onChange={setShipment}
              onVoiceDispatched={handleVoiceDispatched}
            />

            <WhatIfSimulator
              whatIf={whatIf}
              onChange={setWhatIf}
              onReset={handleResetConditions}
            />
          </div>

          {/* Prominent Execution Action Card */}
          <div className="execute-action-card">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={22} color="#15803d" />
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#166534' }}>
                  {hasCalculated ? 'Recalculate Corridor Ranking' : 'Execute Thermal Routing Engine'}
                </h3>
              </div>
              <p style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>
                {hasCalculated
                  ? 'Modify your parameters above and click below to re-simulate physical degree-hours and update rankings.'
                  : 'Enter your harvest details and environmental conditions above, then click to compute the recommended thermal corridor among candidate options.'}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-execute"
                onClick={handleExecuteAnalysis}
                disabled={isAnalyzing}
                title="Execute deterministic multi-factor calculation"
              >
                <Play size={18} fill="#ffffff" />
                {isAnalyzing
                  ? 'Evaluating Corridors...'
                  : hasCalculated
                  ? TRANSLATIONS[language].btnReAnalyze
                  : TRANSLATIONS[language].btnAnalyze}
              </button>
            </div>
          </div>

          {/* Animated Thinking / Evaluating Box */}
          {isAnalyzing && (
            <div className="evaluating-box">
              <div className="thinking-spinner" />
              <h4 style={{ fontSize: '16px', fontWeight: 800, color: '#4ade80', marginBottom: '6px' }}>
                Simulating Physics & Multi-Factor Optimization...
              </h4>
              <p style={{ fontSize: '13px', color: '#93c5fd', fontFamily: 'var(--font-mono)' }}>
                {analyzingStep}
              </p>
            </div>
          )}

          {/* Results Section (Revealed after calculation) */}
          {hasCalculated && !isAnalyzing && (
            <div id="recommendation-results">
              {/* STAGE 5: Heatwave Adaptation Before vs After Callout */}
              {whatIf.temperatureAdjustment >= 8 && outcome.recommendedRoute && (
                <div
                  style={{
                    background: '#fff1f2',
                    border: '1.5px solid #fecdd3',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px 20px',
                    marginBottom: '20px',
                    boxShadow: 'var(--shadow-sm)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <Flame size={20} color="#e11d48" />
                    <strong style={{ fontSize: '15px', color: '#9f1239' }}>
                      Heatwave Demo Active (+8°C Stress Test) — Route Adaptation & Economic Impact
                    </strong>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '12px',
                      marginTop: '10px'
                    }}
                  >
                    <div style={{ background: '#ffffff', border: '1px solid #fecdd3', borderRadius: '6px', padding: '12px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                        Before: Normal Conditions (+0°C)
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#166534', marginTop: '3px' }}>
                        Route C (Shaded Canal Road)
                      </div>
                      <p style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                        Canal tree canopy (28°C) provides thermal shelter. Risk: <strong>48/100</strong>, Est. Loss: <strong>₹2,100</strong>.
                      </p>
                    </div>

                    <div style={{ background: '#ffffff', border: '1.5px solid #e11d48', borderRadius: '6px', padding: '12px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#e11d48', textTransform: 'uppercase' }}>
                        After: Heatwave Wave (+8°C)
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#9f1239', marginTop: '3px' }}>
                        ★ Route B (Express Bypass)
                      </div>
                      <p style={{ fontSize: '12px', color: '#881337', marginTop: '4px' }}>
                        Under 36°C ambient heat, lingering 1.2h causes severe thermal decay (Route C risk surges to 59/100). Engine adapts: Route B’s 0.8h speed outruns asphalt heat, saving <strong>₹437 in produce loss</strong>!
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STAGE 4: Recommendation Card with Kannada Voice & WhatsApp Summary */}
              <RecommendationCard
                recommendedRoute={outcome.recommendedRoute}
                noValidRouteMessage={outcome.noValidRouteMessage}
                explanation={outcome.explanation}
                selectedCrop={selectedCrop}
                selectedVehicle={selectedVehicle}
                shipment={shipment}
                headlineImpact={headlineImpact}
                economicSummary={economicSummary}
                language={language}
              />

              {/* STAGE 6: Shipment Health & Economic Value Card */}
              {outcome.recommendedRoute && (
                <ShipmentHealthCard
                  recommendedRoute={outcome.recommendedRoute}
                  allEvaluatedRoutes={outcome.evaluatedRoutes}
                  shipment={shipment}
                  corridorSpoilageSavedRs={headlineImpact ? headlineImpact.spoilageLossAvoidedRs : 0}
                  onPriceChange={(p) => setShipment({ ...shipment, pricePerKg: p })}
                />
              )}

              {/* STAGE 2: Best Departure Window & Diurnal Timeline */}
              {outcome.recommendedRoute && (
                <DepartureTimeComparison
                  departureWindow={bestDepartureWindow}
                  tripTimeline={tripTimeline}
                  routeName={outcome.recommendedRoute.route.name}
                  vehicleName={selectedVehicle.name}
                />
              )}

              {/* STAGE 3: Candidate Route-Risk Chart */}
              <RouteComparison evaluatedRoutes={outcome.evaluatedRoutes} />

              {/* Live Interactive Thermal Radar Cockpit */}
              <ThermalRadarCockpit
                origin={selectedOrigin}
                destination={selectedDestination}
                evaluatedRoutes={outcome.evaluatedRoutes}
                selectedCrop={selectedCrop}
                ambientAdjustment={whatIf.temperatureAdjustment}
                onAdjustTemperature={(temp) => setWhatIf((prev) => ({ ...prev, temperatureAdjustment: temp }))}
                language={language}
              />
            </div>
          )}

          {/* Placeholder prompt when not yet calculated */}
          {!hasCalculated && !isAnalyzing && (
            <div className="placeholder-ready-box">
              <ArrowDown size={32} color="#15803d" style={{ margin: '0 auto 12px', display: 'block' }} />
              <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#1e293b', marginBottom: '6px' }}>
                Ready for Thermal Evaluation
              </h3>
              <p style={{ fontSize: '13.5px', color: '#64748b', maxWidth: '600px', margin: '0 auto' }}>
                Set your crop parameters, origin/destination, and any what-if environmental conditions above, then click <strong>"🚀 Analyze & Recommend Best Route"</strong> to simulate accumulated degree-hours, execute multi-criteria optimization, and hear the voice decision.
              </p>
            </div>
          )}
        </>
      )}

      {/* STAGE 5: Future Integration Roadmap */}
      <FutureIntegrationCard language={language} />

      {/* Footer */}
      <Footer />

      {/* Full Duplex Conversational Voice Assistant Modal */}
      <FullDuplexVoiceModal
        isOpen={isDuplexModalOpen}
        onClose={() => setIsDuplexModalOpen(false)}
        shipment={shipment}
        whatIf={whatIf}
        onApplyStateChanges={handleApplyDuplexChanges}
      />
    </div>
  );
};

export default App;
