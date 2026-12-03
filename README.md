# 🌾 CropRoute AI × Gnani AI

> **Sovereign Indic Voice & Heatwave-Ready Cold-Chain Intelligence for Indian Farmers**  
> **Event:** CodeRush 24hr Hackathon  
> **Location:** Davangere (Tier-2 City), Karnataka | GM University  
> **Tagline:** *"Deliver fresh. Waste less. Earn more. Emit less."*

---

## 🇮🇳 Gnani Models Used (Submission Documentation)

This application integrates **Gnani AI's Sovereign Indic Voice Stack** directly into an agricultural cold-chain routing engine:

### 1. Gnani Prisma v3.0 (Speech-to-Text)
- **API Endpoint:** `POST https://api.vachana.ai/stt/v3`
- **Language Mode:** `indic-auto` (Automatic language identification for Kannada, English, and code-mixed Kannada-English)
- **Format:** `transcribe`
- **Agricultural Keyterm Biasing (`keyterms`):** 24 domain-specific terms passed to Prisma to guarantee high-accuracy transcription under noisy rural conditions:
  - Produce: `tomato`, `tamota`, `banana`, `baalehannu`, `mango`, `mavinahannu`, `potato`, `alugadde`, `leafy greens`, `soppu`
  - Locations: `Davangere`, `Bengaluru`, `Bangalore`, `Hubballi`, `Mysuru`, `Kolar`, `Chitradurga`
  - Units & Vehicles: `kg`, `kilo`, `quintal`, `tonne`, `auto rickshaw`, `mini truck`, `reefer van`
- **Security & Quotas:** Audio is capped at 30 seconds and routed strictly via serverless Netlify Functions (`/.netlify/functions/stt`). Zero API keys are exposed to the client.

### 2. Gnani Timbre v2.5 (Text-to-Speech, Beta)
- **API Endpoint:** `POST https://api.vachana.ai/api/v1/tts/inference`
- **Voice Model:** `timbre-v2.5` | Voice: `Nalini` (high naturalness Kannada/Indic female voice)
- **Audio Configuration:** 24,000 Hz, `linear_pcm`, mono WAV format.
- **Text Normalization Engine (`src/utils/textNormalization.ts`):** Automatically expands raw technical notations into phonetically natural Kannada words before calling Timbre:
  - Currency: `₹438` → `ನಾನ್ನೂರ ಮೂವತ್ತೆಂಟು ರೂಪಾಯಿ` (applies Kannada Sandhi rules)
  - Weights: `500 kg` → `ಐನೂರು ಕೆಜಿ`
  - Temperatures: `38°C` → `ಮೂವತ್ತೆಂಟು ಡಿಗ್ರಿ ಸೆಲ್ಸಿಯಸ್`
  - Fractions/Scores: `48/100` → `ನೂರರಲ್ಲಿ ನಲವತ್ತೆಂಟು`
  - Times: `10:00 AM` → `ಬೆಳಗ್ಗೆ ಹತ್ತು ಗಂಟೆ`
- **Resilience:** Includes session audio caching (prevents re-fetching identical advice) and automatic fallback to browser speech synthesis if offline or when quota limits are reached.

---

## 🌟 The Problem & The Sovereign AI Solution

1. **The Problem:** 25–35% of harvested perishable crops in India spoil in transit before reaching APMC mandis. Rising summer heatwaves (temperatures exceeding 38°C–42°C on asphalt roads) accelerate post-harvest cellular decay and bacterial rot.
2. **The Literacy & Language Barrier:** Most smallholder farmers in Karnataka are comfortable speaking in Kannada or mixed Kannada-English ("Tomato 500 kg, Davangere inda Bangalore"), but struggle with English text inputs, dropdowns, and complex dashboards.
3. **The Solution:** A voice-first sovereign AI pipeline:
   - **Farmer Speaks:** Tap the microphone and speak harvest details in Kannada or English.
   - **Prisma v3.0 Transcribes:** Fast automatic language detection and agri-entity extraction.
   - **Thermal Engine Optimizes:** Physics-based micro-climate routing simulates diurnal heat degree-hours ($\Theta = \Delta T \times t \times \mu$) across candidate corridors.
   - **Timbre v2.5 Speaks:** Delivers crisp, respectful spoken advice in Kannada explaining the best route, departure time, and exact rupees saved.

---

## 🚀 Live Netlify Deployment Guide

### Step 1: Deploy to Netlify
1. Fork or push this repository to GitHub.
2. Go to [Netlify](https://app.netlify.com/) and click **"Add new site"** → **"Import an existing project"**.
3. Select your repository.
4. Netlify will automatically detect configuration from `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
5. Click **"Deploy site"**.

### Step 2: Configure Environment Variables in Netlify
1. In your Netlify Site dashboard, go to **Site configuration** → **Environment variables**.
2. Click **"Add a variable"**:
   - **Key:** `GNANI_API_KEY`
   - **Value:** `vach_your_gnani_api_key_here`
3. (Optional) Add `GNANI_VOICE`:
   - **Key:** `GNANI_VOICE`
   - **Value:** `Nalini`
4. Trigger a new deploy (**Deploys** → **Trigger deploy** → **Deploy site**).

> ⚠️ **Security Guarantee:** `GNANI_API_KEY` is read strictly inside server-side Netlify Functions (`process.env.GNANI_API_KEY`). It is **never** bundled into the client-side JavaScript, HTML, or `dist/` directory.

---

## 💻 Local Development

1. **Clone and Install:**
   ```bash
   git clone <repo-url>
   cd crop-route-ai
   npm install
   ```

2. **Configure Local Environment:**
   Create a `.env` file in the root directory (already git-ignored):
   ```env
   GNANI_API_KEY=your_gnani_api_key_here
   GNANI_VOICE=Nalini
   ```

3. **Start Local Server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173). The custom Vite server middleware automatically proxies `/.netlify/functions/tts` and `/.netlify/functions/stt` using your local `.env`.

4. **Run Automated Test Suite:**
   ```bash
   npm test
   ```
   All 34 unit tests cover text normalization, Kannada Sandhi compounding, transcript parsing, climate impact math, and vehicle cooling physics.

---

## 🎬 60-Second Judge Demo Script ("Demo Day Drop")

| Time | Visual on Screen | Spoken Pitch / Action |
|---|---|---|
| **0:00 - 0:10** | Show **CropRoute AI** interface with the **Gnani AI Sovereign Intelligence Panel** visible at top. | *"Namaskara! Over 30% of Indian produce rots during transit due to extreme road heatwaves. For smallholder farmers in Karnataka, complex logistics software is unusable. CropRoute AI is India’s first voice-native, climate-resilient routing engine powered by Gnani AI."* |
| **0:10 - 0:25** | Click the **Microphone** button (or click **"Try Kannada Voice Demo"** in the Gnani Panel). | *(Speaks into mic or triggers demo:)* **"Tomato 500 kg, Davangere inda Bengaluru."** <br>Show the audio wave pulse, then see **Gnani Prisma v3.0** transcribe in under 2 seconds. The form fills instantly with 500 kg Tomato, Davangere, Bengaluru! |
| **0:25 - 0:42** | The thermal engine solves candidate corridors. Show the heatwave scenario flip: Route B (Express Bypass) beats Route C because faster travel outruns midday 38°C pavement heat. | *"Gnani Prisma v3.0 transcribes Kannada and code-mixed speech with zero latency. Our deterministic thermal physics engine calculates accumulated degree-hours, saving ₹438 in spoilage loss and 12 kg of food per trip."* |
| **0:42 - 0:55** | Click **"🔊 Voice Briefing (ಕನ್ನಡ)"** on the Recommendation Card. Audio plays loudly through **Gnani Timbre v2.5 (Nalini voice)**. | *(Timbre v2.5 speaks pure, normalized Kannada:)* <br>_**"ಕ್ರಾಪ್ ರೂಟ್ ಎಐ ಶಿಫಾರಸು: ಟೊಮೆಟೊ ಸಾಗಣೆಗೆ, ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಬೈಪಾಸ್ ಆಯ್ಕೆಮಾಡಿ... ಅಂದಾಜು ನಾನೂರ ಮೂವತ್ತೆಂಟು ರೂಪಾಯಿ ನಷ್ಟ ತಪ್ಪಿಸಬಹುದು..."**_ |
| **0:55 - 1:00** | Point camera to the live telemetry counters in the **Gnani Panel** showing live latencies, Nalini voice, and 100% serverless security. | *"Built by a solo student developer from Davangere, Karnataka. Sovereign Indic voice for real Indian farmers. That is CropRoute AI with Gnani AI."* |

---

## 🏆 CodeRush 24hr Hackathon Highlights
- **Vernacular Indic Voice:** Authentic Kannada, Hindi, and English voice synthesis with phonetic Sandhi text normalization via Gnani Timbre v2.5.
- **Mixed-Language Auto-Fill:** Robust handling of code-mixed English + Kannada + Hindi speech in Prisma v3.0 STT parsing across all shipment fields.
- **Real-World Impact:** Directly tackles India's massive annual post-harvest perishable spoilage crisis for smallholder farmers.
- **Built in Davangere:** Developed in Davangere (Tier-2 city, Karnataka) by a student from GM University.
- **Zero-Exposure Proxy Security:** Clean Netlify serverless functions, rural acoustic DSP pre-filtering, and deterministic thermal physics.

---

## 📄 License & Attribution
- Built with **Gnani AI Sovereign APIs** (Prisma v3.0 & Timbre v2.5).
- All agricultural climate and vehicle coefficients are prototype assumptions.
