# Nutriva.ai — Capacitor Android (`.apk`), Health Connect & Life Fitness QR/NFC Guide

This guide packages the Nutriva.ai Next.js PWA (`frontend/`) as a native Android `.apk` using Capacitor 6+, connects **Google Health Connect** for steps/sleep/heart-rate/workouts, and bridges **Life Fitness QR/NFC** & **Panatta NFC** gym equipment taps directly to the FastAPI backend (`POST /api/workouts/sync-external` and `POST /api/nutrition/daily-metrics`).

---

## 1. Prerequisites

- Node.js `22+` and `npm`
- Android Studio (Android SDK Platform 34+, Android Build-Tools 34+, JDK 17+)
- Deployed FastAPI backend URL (e.g. `https://api.nutriva.example.com`) and deployed/static Next.js frontend

---

## 2. Configure Static Export (or Hosted URL) in Next.js

`frontend/next.config.mjs` already sets `images: { unoptimized: true }`.

- **Option A — Bundled offline-first assets (recommended for `.apk`):**
  Temporarily enable `output: 'export'` in `frontend/next.config.mjs` when generating the Capacitor bundle, then run `npm run build` so Next.js outputs static files to `frontend/out/`.
- **Option B — Thin native shell pointing at Vercel:**
  Set `server.url` in `capacitor.config.ts` to your Vercel HTTPS domain so the `.apk` receives instant web updates while retaining native Health Connect & NFC plugins.

---

## 3. Initialize Capacitor & Install Native Plugins

Run inside `frontend/`:

```bash
cd frontend
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Nutriva.ai" "ai.nutriva.family" --web-dir out

# Native plugins for Health Connect, QR Camera, and NFC gym machines
npm install @capgo/capacitor-health @capacitor-mlkit/barcode-scanning @capgo/capacitor-nfc
npx cap add android
```

Example `frontend/capacitor.config.ts`:

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ai.nutriva.family',
  appName: 'Nutriva.ai',
  webDir: 'out',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#070803',
    },
  },
};

export default config;
```

---

## 4. Android Permissions (`android/app/src/main/AndroidManifest.xml`)

Add Health Connect, Camera (QR), and NFC permissions inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.NFC" />

<!-- Android Health Connect permissions -->
<uses-permission android:name="android.permission.health.READ_STEPS" />
<uses-permission android:name="android.permission.health.READ_SLEEP" />
<uses-permission android:name="android.permission.health.READ_HEART_RATE" />
<uses-permission android:name="android.permission.health.READ_RESTING_HEART_RATE" />
<uses-permission android:name="android.permission.health.READ_EXERCISE" />
<uses-permission android:name="android.permission.health.READ_ACTIVE_CALORIES_BURNED" />

<queries>
  <package android:name="com.google.android.apps.healthdata" />
</queries>
```

Inside `<application><activity android:name=".MainActivity" ...>`, declare the Health Connect rationale intent filter (required by Android 14+ / Play Store):

```xml
<intent-filter>
  <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
</intent-filter>
```

---

## 5. Syncing Health Connect Data to Nutriva.ai

After requesting Health Connect read permissions on app foreground, push daily metrics and exercise sessions using the user's Bearer JWT stored in `localStorage` (`nutriva_access_token`):

### A. Daily Steps, Sleep, and Resting Heart Rate → `POST /api/nutrition/daily-metrics`

```ts
await fetch(`${API_BASE}/api/nutrition/daily-metrics`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    steps: healthConnectStepsToday,
    sleep_hours: healthConnectSleepHours,
    resting_hr: healthConnectRestingHr,
    active_calories: healthConnectActiveCalories,
  }),
});
```

### B. External Workouts → `POST /api/workouts/sync-external`

`backend/app/routers/workouts.py` accepts `ExternalWorkoutSyncRequest` (`backend/app/schemas/workout.py`):

```ts
await fetch(`${API_BASE}/api/workouts/sync-external`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    source: 'health_connect',
    machine_id: 'lf_treadmill',
    exercise_name: 'Life Fitness Treadmill Run',
    logged_at: sessionEndIso,
    input_unit: 'kg',
    load_mode: 'cardio',
    duration_mins: 32,
    cardio_metrics: {
      distance_km: 4.1,
      calories_burned: 315,
      avg_hr: 146,
    },
    notes: 'Synced from Android Health Connect',
  }),
});
```

---

## 6. Life Fitness QR / NFC & Panatta NFC Gym Machine Sync

Supported gym cardio/selectorized machines (`gym_machines.json`) include Life Fitness (`lf_treadmill`, `lf_powermill`, `lf_elliptical`, `lf_assist_dip_chin`, `lf_pec_fly_rear_delt`, `lf_leg_extension`) and Panatta (`panatta_curved_treadmill`).

1. **QR Scan (`@capacitor-mlkit/barcode-scanning`)**: Scan the QR sticker on a Life Fitness console and capture the raw URL/token string.
2. **NFC Tap (`@capgo/capacitor-nfc`)**: Listen for NDEF tag payloads when tapping the phone on a Life Fitness or Panatta NFC reader.
3. **Post directly to `/api/workouts/sync-external`**:

```ts
await fetch(`${API_BASE}/api/workouts/sync-external`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    source: isPanatta ? 'panatta_nfc' : 'life_fitness_qr',
    qr_nfc_payload: rawQrOrNdefPayload,
    machine_id: matchedMachineId, // optional if backend resolves from qr_nfc_payload
    exercise_name: machineDisplayName,
    input_unit: preferredUnit, // 'lbs' or 'kg'
    sets: parsedSetsIfAvailable,
    duration_mins: elapsedMinutes,
    cardio_metrics: cardioPayloadOrNull,
  }),
});
```

---

## 7. Build Debug & Release `.apk`

```bash
# 1. Build web bundle and sync native Android project
cd frontend
npm run build
npx cap sync android

# 2. Build Debug APK (for sideloading onto family Android phones)
cd android
./gradlew assembleDebug
# Output: frontend/android/app/build/outputs/apk/debug/app-debug.apk

# 3. Build Signed Release APK
./gradlew assembleRelease
# Sign with apksigner / Android Studio "Generate Signed Bundle / APK"
```

> **Note:** Keep `frontend/android/` out of git if you regenerate it locally, or add `frontend/android/` to `.gitignore` if your team builds native artifacts per machine.
