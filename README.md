# ⚡ Winter Arc Tracker

[![Deploy Winter Arc PWA to GitHub Pages](https://github.com/enrique-alex/winter-arc-tracker/actions/workflows/deploy.yml/badge.svg)](https://github.com/enrique-alex/winter-arc-tracker/actions/workflows/deploy.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=fff)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=fff)
![PWA](https://img.shields.io/badge/PWA-Offline--First-10B981)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**A mobile-first, offline-first Progressive Web App (PWA) for gym workout logging, progressive overload analytics, and knee-pain autoregulation — optionally synced in real time with your own private Google Sheet via a hardened Google Apps Script bridge.**

**[🚀 Live App (GitHub Pages)](https://enrique-alex.github.io/winter-arc-tracker/)**

> **Try it immediately without setup:** Open the live app, go to **Synchro**, and click **Simuler S17–S18 (Démo)** to explore the analytics, charts, and workout logging with sample data stored locally in your browser.
>
> *Note: The in-app UI copy and default 8-week training split (`S17–S24`) are written in French and can be customized in [`src/data/program.ts`](src/data/program.ts).*

---

## Screenshots

| Workout Logging & Overload Tips | Analytics & Epley 1RM | Biometrics & Recovery |
| :---: | :---: | :---: |
| <img src="docs/screenshots/workout-mobile.png" width="250" alt="Workout logging view" /> | <img src="docs/screenshots/dashboard-mobile.png" width="250" alt="Dashboard and charts view" /> | <img src="docs/screenshots/biometrics-mobile.png" width="250" alt="Biometrics tracking view" /> |

---

## Why This Project?

Generic fitness apps are often bloated, slow on poor gym cellular connections, or lock your workout history behind subscriptions. **Winter Arc Tracker** is built for speed between sets on a phone screen while keeping 100% ownership of your training data in a private Google Sheet (or purely local `localStorage` + CSV/JSON exports).

## Key Features

### 1. Gym-First Ergonomics & Offline-First PWA
- **Hybrid Set Logging**: Fast `+/-` steppers and quick RPE pills (`7`–`10`) by default, plus an expandable **per-set breakdown** when weights or reps vary across sets.
- **Offline Sync Queue**: Every edit is immediately persisted to `localStorage` (`pagehide` & `visibilitychange` safe on iOS) and queued when offline, then automatically synced once connectivity returns.
- **Custom Service Worker ([`public/sw.js`](public/sw.js))**: Caches the app shell for instant loading in areas with no signal while bypassing Google Apps Script API endpoints.
- **iOS Standalone Ready**: Supports `apple-mobile-web-app-capable`, `viewport-fit=cover`, `safe-area-inset-top`, haptic taps, and comma-to-dot decimal handling.

### 2. Timestamp-Accurate Timers & Guided Routines
- **Floating Rest Timer (`60s`–`120s`)**: Anchored to `Date.now()` target timestamps instead of interval ticks alone, so countdowns stay accurate even when your phone locks or the browser is backgrounded. Plays an audio chime at `00:00` with `+15s` / `-15s` quick adjustments.
- **Guided Interactive Modals**:
  - **Analgesic Knee Warm-Up (6 min)**: 3×`40s` 60° wall sits, wall tibialis raises, and ankle mobility drills.
  - **Postural Routine (8 min)**: Active psoas stretches, controlled Dead Bug / Bird-Dog, and glute bridge / plank work.
  - **Spanish Squat Isometric Timer**: Built-in `45s` timer for tendon-loading sets.

### 3. Dynamic "Osgood-Proof" Knee Autoregulation
- Pre-session knee pain check (`0–10`) on lower-body days (Tuesday & Friday):
  - **0–2 / 10**: Normal progression targets.
  - **3–4 / 10**: Automatic **`-20%` load reduction** on knee-sensitive exercises.
  - **≥ 5 / 10**: Automatic **substitution alert** to protect the patellar tendon.

### 4. Progressive Overload & Analytics (`S17–S24`)
- **Smart Next-Week Suggestions**: Recommends weight or rep bumps based on `S-1` performance and logged RPE.
- **Continuous Metrics**: Estimated **1RM (Epley)** per lift, weekly tonnage progression, effective sets per muscle group, and peak/deload periodization (**S23 Peak** at RPE `9.5` and **S24 Deload** at `70` sets / `-20%` load).
- **Biometrics & Recovery Tracking**: Weekly weight, waist, chest/arm/thigh measurements, knee & lumbar pain scores, nutrition adherence `%`, and creatine/hydration tracking with trend charts.
- **Data Portability**: One-click `.CSV` workout export and full `.JSON` backup/restore.

---

## Architecture

```mermaid
flowchart LR
    A["Mobile PWA\n(React 19 + TypeScript)"] -- "1. Instant save" --> B["localStorage\n+ Pending Sync Queue"]
    A -- "2. POST JSON (text/plain)\nPIN in body, never in URL" --> C["Google Apps Script\n(apps-script/Code.gs)"]
    C -- "3. LockService +\nPIN & Input Validation" --> D["Private Google Sheet\n(Restricted Drive Access)"]
    D -- "Pull / Biometrics / Notes" --> C
```

Because `apps-script/Code.gs` runs under your own Google account (`Execute as: Me`), your Google Sheet can remain **completely private (Restricted)** in Google Drive while still syncing with the PWA.

---

## Security & Hardening

Even though the sync endpoint is serverless, the bridge between the PWA and Google Sheets is hardened against common client and spreadsheet attack vectors:

- **No Secrets in URLs**: `doGet` is intentionally disabled in [`apps-script/Code.gs`](apps-script/Code.gs) so the PIN never appears in URL query parameters or server logs. Requests use `POST` with `Content-Type: text/plain;charset=utf-8` (avoiding CORS preflight issues with Apps Script).
- **PIN via Script Properties + Brute-Force Lockout**: Configure `WINTER_ARC_PIN` in Apps Script Project Properties rather than hardcoding it. Verification uses constant-time string comparison (`constantTimeEqual`) and locks out after `5` failed attempts for `10` minutes via `CacheService`.
- **Concurrency Safety**: Mutations acquire `LockService.getScriptLock()` to prevent concurrent writes from corrupting rows.
- **Strict Origin Validation**: The PWA rejects non-HTTPS URLs and any host outside `script.google.com` / `.googleusercontent.com` ([`validateAppsScriptUrl`](src/services/sheetsSync.ts)).
- **Formula Injection & Prototype Pollution Guards**: CSV exports (`escapeCSVCell`), Google Sheets text writes (`sanitizeSheetText`), and JSON backup imports (`validateAndSanitizeBackupJSON`) neutralize leading formula characters (`=`, `+`, `-`, `@`) and strip dangerous keys (`__proto__`, `constructor`, `prototype`).
- **Zero Hardcoded Sheet IDs**: No personal spreadsheet URL or ID is stored in the public repository; the Sheet link is returned dynamically only after successful PIN authentication.

---

## Self-Hosting & Google Sheets Setup

You can use the app purely locally, or connect it to your own Google Sheet in a few minutes.

### 1. Local Development

**Prerequisites:** Node.js `22+` and `npm`.

```bash
git clone https://github.com/enrique-alex/winter-arc-tracker.git
cd winter-arc-tracker
npm ci
npm run dev
```

Available scripts in [`package.json`](package.json):

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build production bundle to `dist/` |
| `npm test` | Run Vitest unit & security test suite |
| `npm run lint` | Run `oxlint` static analysis |
| `npm run preview` | Preview the production build locally |

### 2. Connect Your Own Private Google Sheet (Optional)

1. **Create a Google Sheet** with the expected worksheet names:
   - Weekly workout tabs: `Semaine_17`, `Semaine_18`, `Semaine_19`, `Semaine_20`, `Semaine_21`, `Semaine_22`, `Semaine_23`, and `S24_DELOAD`
     - Exercise blocks map to rows `9–39` (`row = 9 + workoutIdx * 8 + exerciseIdx` for 4 workouts × 7 exercises), reading/writing columns `J:N` (Weight, Reps, RPE, Tonnage formula preserved in `M`, Status in `N`, and per-set breakdown stored as a cell note on `J`).
   - Biometrics tab: `Biometrie_Nutrition_Genou`
     - Maps `S17–S24` to rows `6–13`, columns `B:O` (preserving calculated delta formulas in columns `D`, `E`, and `G`).
2. **Keep Drive Sharing Restricted**: Set Google Drive sharing to **Restricted** — the script executes under your account.
3. **Install the Apps Script Bridge**:
   - In your Google Sheet, open **Extensions → Apps Script**.
   - Paste the contents of [`apps-script/Code.gs`](apps-script/Code.gs) (also copyable directly inside the app's **Synchro** tab).
   - Go to **Project Settings → Script Properties** and add:
     - Property: `WINTER_ARC_PIN`
     - Value: your personal PIN (6+ characters recommended; overrides the fallback `'2026'`).
4. **Deploy as a Web App**:
   - Click **Deploy → New deployment → Web app**.
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` *(protected by your PIN + rate limiting)*
   - Copy the generated `https://script.google.com/macros/s/.../exec` URL.
5. **Link in the PWA**:
   - Open the **Synchro** tab in the app, paste your Web App URL and PIN, and click **Tester connexion**.

### 3. Deploy Your Own Fork to GitHub Pages

The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) automatically runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/` to GitHub Pages on every push to `main`.

If you fork this repository under a different repository name, update the production `base` path in [`vite.config.ts`](vite.config.ts):

```ts
base: command === 'build' ? '/<your-repo-name>/' : '/',
```

Then enable **Settings → Pages → Source: GitHub Actions** in your repository.

---

## Tech Stack

- **Frontend**: React 19, TypeScript 7, Vite 8, Lucide React
- **State & Persistence**: React state + `localStorage` + offline sync queue + Service Worker
- **Backend Bridge**: Google Apps Script (`ContentService`, `PropertiesService`, `CacheService`, `LockService`)
- **Quality & CI**: Vitest, `oxlint`, GitHub Actions → GitHub Pages

## Project Structure

```text
├── .github/workflows/deploy.yml   # CI test, build & GitHub Pages deployment
├── apps-script/Code.gs            # Hardened Google Apps Script sync bridge
├── docs/screenshots/              # Mobile UI preview screenshots
├── public/
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Offline-first service worker
├── src/
│   ├── components/
│   │   ├── BiometricsView.tsx     # Weekly body metrics & pain tracking
│   │   ├── Charts.tsx             # SVG tonnage, 1RM & biometric charts
│   │   ├── ExerciseCard.tsx       # Hybrid set logger, RPE & Osgood rules
│   │   ├── GuidedRoutineModal.tsx # Interactive knee & posture routine timers
│   │   ├── OverviewView.tsx       # Global KPIs, 1RM & weekly muscle volume
│   │   ├── RestTimerBar.tsx       # Timestamp-accurate floating rest bar
│   │   ├── SettingsView.tsx       # Sync wizard, Code.gs copier & CSV/JSON tools
│   │   └── WorkoutView.tsx        # Weekly selector, knee check & session view
│   ├── data/program.ts            # 8-week mesocycle templates (S17–S24)
│   ├── services/
│   │   ├── sheetsSync.ts          # Apps Script POST client & URL validator
│   │   ├── storage.ts             # localStorage persistence, CSV/JSON export
│   │   └── securityAndSync.test.ts
│   ├── types/workout.ts           # TypeScript domain types
│   └── utils/
│       ├── audio.ts               # Web Audio timer chime & haptics
│       ├── calculations.ts        # Epley 1RM, tonnage, overload & Osgood rules
│       └── calculations.test.ts
├── LICENSE
├── index.html
├── package.json
└── vite.config.ts
```

## Customization

To adapt this tracker to your own training split, exercises, rest durations, or language, edit [`src/data/program.ts`](src/data/program.ts) (`WEEKS_META`, `BASE_WORKOUTS`, and `PROTOCOL_CARDS`).

## License

This project is licensed under the [MIT License](LICENSE).

