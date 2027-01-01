# ASURA Personal Voice Assistant — Android Companion App & Integration Guide

This document describes the native **Kotlin Android Companion App** module located at `/android-companion/`, how it connects securely to the existing ASURA HTTPS backend and web interface, and what requires a physical Android device to build and verify.

> **Honesty & Testing Notice:**
> - **Implemented & Verified in Web/Server:** Hindi & English conversation, 8 voice personas, 8 appearances, 8 themes, 11 live emotions, real microphone + TTS/browser fallback, Owner PIN & recovery (`ASURA_OWNER_RECOVERY_SECRET`), defensive Self-Protection Mode, `actionIntent` parsing (including `open_app`, `place_call`, `battery_status`, `set_alarm`, `set_reminder`, `open_camera`, `device_settings`), and the live 6-item Android Connection Status Dashboard.
> - **Kotlin Source Architecture Only (Not Compiled or Device-Tested Here):** This web container has no Android SDK, Gradle runtime, emulator, or physical Android phone. The `/android-companion/` module must be opened, compiled, signed, and tested in **Android Studio** on a physical Android 13/14/15 device.
> - **Not Active in Web Browser:** Background `"Hey ASURA"` wake-word listening, Android `BiometricPrompt`, opening installed phone apps, setting OS alarms, reading battery via `BatteryManager`, and OS-wide `MediaProjection` screen capture are never simulated in the web preview.

---

## 1. Project Structure (`/android-companion/`)

```
android-companion/
├── settings.gradle.kts
├── build.gradle.kts                              # AGP 8.7.3, Kotlin 2.0.21
└── app/
    ├── build.gradle.kts                          # compileSdk 35, minSdk 26, ASURA_BASE_URL config
    └── src/main/
        ├── AndroidManifest.xml                   # HTTPS-only, allowBackup=false, NO CALL_PHONE
        ├── res/
        │   ├── values/strings.xml
        │   └── xml/asura_accessibility_config.xml # canRetrieveWindowContent=false, canPerformGestures=false
        └── java/com/asura/companion/
            ├── MainActivity.kt                   # HTTPS WebView host, runtime permission & MediaProjection launchers
            ├── AsuraApiClient.kt                 # HTTPS-only OkHttp client; ownerToken in RAM only
            ├── AsuraBiometricAuth.kt             # BiometricPrompt (BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
            ├── AsuraWakeWordService.kt           # FOREGROUND_SERVICE_MICROPHONE + persistent notification
            ├── AsuraCommandExecutor.kt           # Official APIs: apps, ACTION_DIAL, AlarmClock, BatteryManager, settings
            ├── AsuraScreenCaptureService.kt      # Consented single-frame MediaProjection + immediate teardown
            ├── AsuraAccessibilityService.kt      # Opt-in transparent service (no silent reading/gestures)
            └── AsuraBridgeWebView.kt             # Origin-checked @JavascriptInterface ("AsuraAndroidBridge")
```

---

## 2. Android Studio Setup & Build Steps

1. Open **Android Studio** (Ladybug / 2024.2+ recommended) with **JDK 17** and **Android SDK Platform 35**.
2. Select **File → Open** and choose the `android-companion/` folder from this project.
3. Create or edit `android-companion/gradle.properties` and set your deployed ASURA **HTTPS** origin (never `http://` and never include any API key or PIN):
   ```properties
   ASURA_BASE_URL=https://your-asura-deployment.example.com
   ```
4. Wait for Gradle Sync to download dependencies:
   - `androidx.core:core-ktx`, `androidx.appcompat:appcompat`, `com.google.android.material:material`
   - `androidx.biometric:biometric` (Owner `BiometricPrompt`)
   - `androidx.work:work-runtime-ktx` (Reminders / scheduled notifications)
   - `androidx.camera:camera-core`, `camera-camera2`, `camera-lifecycle` (Consented `CameraX`)
   - `androidx.webkit:webkit` (Secure WebView APIs)
   - `com.squareup.okhttp3:okhttp` (HTTPS-only backend API client)
5. Connect a physical Android 13/14/15 device with **USB Debugging** enabled.
6. Run **Build → Make Project**, then **Run 'app'** to install the debug APK.
7. *(Optional Wake-Word Engine):* Integrate **Picovoice Porcupine** (with your own AccessKey stored outside git) or **openWakeWord** ONNX/TFLite model inside `AsuraWakeWordService.kt`, and change `wakeEngineIntegrated` from `false` to `true` only after verifying `"Hey ASURA"` detection on real hardware.

---

## 3. Permissions & Safety Architecture (`AndroidManifest.xml`)

| Permission / Setting | Purpose | Safety Guarantee |
|---|---|---|
| `INTERNET` | HTTPS calls to ASURA backend | `usesCleartextTraffic="false"` (HTTPS enforced) |
| `RECORD_AUDIO` | Voice input & optional wake-word service | Runtime prompt; mic indicator visible |
| `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MICROPHONE` | `"Hey ASURA"` foreground service | Mandatory persistent notification with **Stop** action |
| `FOREGROUND_SERVICE_MEDIA_PROJECTION` | Single-frame consented screen understanding | OS consent prompt required every session; torn down immediately |
| `POST_NOTIFICATIONS` | Foreground service & reminder notifications | Runtime prompt on Android 13+ |
| `CAMERA` | Single-frame `CameraX` capture | Runtime prompt; explicit user action only |
| `USE_BIOMETRIC` | Owner verification (`BiometricPrompt`) | Never bypasses device lock screen |
| `com.android.alarm.permission.SET_ALARM` | `AlarmClock.ACTION_SET_ALARM` | Standard system alarm intent |
| `<queries>` | Explicit package visibility (Android 11+) | Allowlist only (`YouTube`, `WhatsApp`, `Chrome`, `Maps`, `Calendar`, etc.) |
| `android:allowBackup="false"` | Prevent cloud/ADB backup leakage | No session tokens persisted to disk |
| **Intentionally Excluded: `CALL_PHONE`** | Placing phone calls | Uses `Intent.ACTION_DIAL` instead so the user always sees and confirms the call |
| **`AsuraAccessibilityService`** | Opt-in accessibility scaffold | `canRetrieveWindowContent="false"`, `canPerformGestures="false"` — zero silent screen scraping or automated taps |

---

## 4. Secure WebView Bridge (`window.AsuraAndroidBridge`)

The web app connects to the native companion via `/src/lib/androidCompanionBridge.ts` with zero mock simulation:

- **Exact Origin Check:** `AsuraBridgeInterface` verifies `https://` scheme and exact host match against `ASURA_BASE_URL`.
- **No Secret Exposure:** API keys, Owner PINs, and bearer tokens are never injected into JavaScript or logged.
- **Owner Gating:** Actions with `requiresOwner: true` fail immediately unless `AsuraApiClient.hasOwnerSession()` is true.
- **Live Event Sync:** Native code dispatches `window.dispatchEvent(new CustomEvent('asura-android-status', { detail: ... }))` so the 6-item Connection Status Dashboard updates live:
  1. **Android App Connection**
  2. **Microphone Permission**
  3. **Wake Word Service (`"Hey ASURA"`)**
  4. **Camera Permission**
  5. **Screen Sharing Status**
  6. **Owner Authentication Status**

Every item is strictly labeled `Ready`, `Needs Android App`, `Permission Required`, or `Not Tested`.

---

## 5. Permitted Phone Commands (`AsuraCommandExecutor.kt`)

`POST /api/assistant/converse` returns an optional `actionIntent` (`executionStatus: "web_preview_only"` in browsers):

| `actionType` | Official Android API | User Confirmation / Permission |
|---|---|---|
| `open_app` | `PackageManager.getLaunchIntentForPackage(pkg)` | `<queries>` allowlist |
| `place_call` | `Intent(Intent.ACTION_DIAL, Uri.parse("tel:..."))` | User confirms call in native dialer (no `CALL_PHONE`) |
| `set_alarm` | `Intent(AlarmClock.ACTION_SET_ALARM)` | `SET_ALARM` permission |
| `set_reminder` | `WorkManager` / `AlarmManager` notification | `POST_NOTIFICATIONS` |
| `battery_status` | `BatteryManager` / `ACTION_BATTERY_CHANGED` | Standard broadcast (no extra permission) |
| `open_camera` | `CameraX` / `MediaStore.ACTION_IMAGE_CAPTURE` | `CAMERA` runtime permission |
| `device_settings` | `Intent(Settings.ACTION_*)` (Wi-Fi, Bluetooth, Sound, Battery, General) | Standard Android Intent |

---

## 6. Battery Optimization & Background Execution

Android 12–15 Doze mode and OEM battery killers can pause background services:
- `MainActivity.kt` exposes an **opt-in** helper (`requestIgnoreBatteryOptimizations`) that opens Android's official settings prompt only when the user chooses to keep `"Hey ASURA"` reliable.
- It never attempts to hide the service or bypass battery safeguards silently.

---

## 7. Backend API Endpoints & Security

- `GET /api/assistant/status` — Status, `callerRole`, Self-Protection state, `authHistory` (owner-only)
- `POST /api/assistant/owner/setup-pin` — First-run salted `scrypt` PIN setup (when `ASURA_OWNER_PIN` is unset)
- `POST /api/assistant/owner/verify` — Verifies Owner PIN (rate-limited + lockout + auto-protection)
- `POST /api/assistant/owner/recover` — Recovery strictly via `ASURA_OWNER_RECOVERY_SECRET` (12+ chars)
- `POST /api/assistant/owner/logout` — Revokes owner session immediately
- `POST /api/assistant/protection/lock` — Activates defensive Self-Protection Mode
- `POST /api/assistant/protection/ack-alerts` — Marks alerts reviewed (preserves full audit log)
- `POST /api/assistant/converse` — Dual-mode Hindi/English chat, admin guard, `actionIntent` parser
- `POST /api/assistant/tts` — Gemini TTS (`audio/wav`) with honest browser/OS fallback on quota limits
- `POST /api/assistant/vision` — Single-frame consented description (no storage, no face ID)

---

## 8. Physical Android Device Testing Checklist (Required Before Release)

- [ ] Project compiles cleanly in Android Studio (JDK 17, SDK 35) with HTTPS `ASURA_BASE_URL`.
- [ ] `window.AsuraAndroidBridge` passes origin check and shows `Ready` for Android App Connection.
- [ ] Persistent microphone notification appears when `AsuraWakeWordService` starts and disappears when stopped.
- [ ] On-device `"Hey ASURA"` wake engine triggers reliably with screen locked/off (after OEM battery setting opt-in).
- [ ] Revoking `RECORD_AUDIO`, `CAMERA`, or `POST_NOTIFICATIONS` shows `Permission Required` without crashing.
- [ ] `BiometricPrompt` unlocks owner verification cleanly using fingerprint/face or device PIN.
- [ ] `place_call` opens the system dialer (`ACTION_DIAL`) and **never** places a call silently.
- [ ] `battery_status`, `open_app`, `set_alarm`, and `device_settings` work through official Android Intents.
- [ ] `MediaProjection` displays the OS consent prompt and immediately releases capture after one frame.
- [ ] APK and Logcat contain zero API keys, Owner PINs, or session tokens.

---

## 9. Phase 17 Additions (Jetpack Compose, Security, & Build Prep)

- **Jetpack Compose Native Shell (`AsuraComposeShell.kt`):** Material 3 dark shell hosting the HTTPS `WebView` with a native privacy & mode bar (`Normal Mode` / `Original Form`, voice label, microphone foreground service toggle, defensive Self-Protection lock toggle, Camera/Location permission buttons, `BiometricPrompt` trigger, and an honest background-listening notice).
- **Updated Host (`MainActivity.kt`):** Installs the Android 12+ SplashScreen (`Theme.ASURA.Splash`), registers Camera and Location runtime permission launchers, enforces exact `URI` host + port comparison in `shouldOverrideUrlLoading`, gates sensitive actions behind defensive `selfProtectionLocked`, and reports `locationPermission`, `selfProtectionLocked`, and `assistantMode` to the web bridge.
- **Branding & Launcher Assets:** Renamed `app_name` to `ASURA` (`values/strings.xml`), added adaptive launcher icon drawables (`ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `mipmap-anydpi-v26/ic_launcher.xml`, `ic_launcher_round.xml`), and configured `Theme.ASURA` / `Theme.ASURA.Splash` (`values/themes.xml`).
- **HTTPS & Permissions:** Added `res/xml/network_security_config.xml` (`cleartextTrafficPermitted="false"`, system CAs only) and `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` runtime permissions in `AndroidManifest.xml`.
- **Build & ProGuard Configurations:** Enabled Jetpack Compose in `build.gradle.kts` / `app/build.gradle.kts`, added `debug` and `release` `buildTypes` (`isMinifyEnabled = true`, `isShrinkResources = true`), `app/proguard-rules.pro` (keeps `@JavascriptInterface` on `AsuraBridgeInterface` and OkHttp rules), and `gradle.properties.example` (HTTPS-only `ASURA_BASE_URL` template, no secrets).
- **APK Build Commands (run locally with Android Studio / JDK 17 / SDK 35):**
  1. Copy `android-companion/gradle.properties.example` to `android-companion/gradle.properties` and set your HTTPS `ASURA_BASE_URL`.
  2. Open `android-companion/` in Android Studio to generate the Gradle wrapper and sync dependencies.
  3. Debug APK: `./gradlew assembleDebug` (output: `app/build/outputs/apk/debug/app-debug.apk`).
  4. Signed Release APK: configure a private keystore outside git via Android Studio (**Build → Generate Signed App Bundle / APK**).
  5. *Note:* This web container has no JDK, Gradle, Android SDK, or emulator installed, so no installable APK can be compiled or verified here.

---

## 10. Phase 18 Additions (Exportable Project, Signing Config, & WebView Permissions)

- **Exportable Project Files Added:** `android-companion/.gitignore`, `android-companion/gradle/wrapper/gradle-wrapper.properties` (Gradle `8.9`), `android-companion/keystore.properties.example`, `android-companion/app/src/main/res/xml/data_extraction_rules.xml`, and `android-companion/README.md`.
- **Gradle Build & Signing Hardening (`app/build.gradle.kts`):** Rejects non-HTTPS `ASURA_BASE_URL` at build time, escapes quotes/backslashes, sets `applicationId = "com.asura.companion"` (`com.asura.companion.debug` for debug), `versionCode = 1`, `versionName = "1.0.0"`, and conditionally loads an untracked `keystore.properties` file for signed release APKs.
- **Manifest & Device Compatibility (`AndroidManifest.xml`):** Marks camera, microphone, and GPS hardware as `android:required="false"`, attaches `android:dataExtractionRules="@xml/data_extraction_rules"`, and sets `android:windowSoftInputMode="adjustResize"` on `MainActivity`.
- **WebView & Origin Security (`MainActivity.kt`, `AsuraBridgeWebView.kt`, `AsuraWakeWordService.kt`):** Enforces exact normalized HTTPS host + port matching in WebView navigation, JS bridge, and `WebChromeClient.onPermissionRequest` (grants audio/video capture only when OS runtime permissions are granted and Self-Protection Mode is unlocked), enables `MIXED_CONTENT_NEVER_ALLOW` + `safeBrowsingEnabled`, adds `OnBackPressedCallback` history navigation, refreshes permissions in `onResume()`, and defensively handles Android 14/15 foreground service exceptions.

---

## 11. Phase 19 Additions (First-Launch Onboarding & Device Test Checklist)

- **First-Launch Onboarding (`AsuraOnboardingScreen.kt`):** Explains Microphone, Camera, Location, Notification, and Owner Authentication privacy before any permission prompt appears; stores only a non-sensitive `onboarding_completed` boolean in private `SharedPreferences`.
- **Just-in-Time Privacy Dialogs (`AsuraComposeShell.kt`):** Displays clear in-app privacy rationale before triggering OS runtime prompts for Microphone, Camera, or Location.
- **Installation & Device Test Guide (`android-companion/FIRST_LAUNCH_CHECKLIST.md`):** Documents exact package IDs (`com.asura.companion.debug` / `com.asura.companion`), version (`1.0.0`), `minSdk = 26` / `targetSdk = 35`, safe sideloading ("Install unknown apps"), and the 10-point physical-device test checklist.
- **APK Status:** No `.apk` or `.aab` exists in this web container (no JDK, Gradle, Android SDK, or `adb`). Build locally in Android Studio before attempting phone installation.

---

## 12. Phase 21 Additions (Advanced Authorized Phone Control & Safety)

- **Expanded Native Controls (`AsuraCommandExecutor.kt`, `AsuraBridgeWebView.kt`):**
  - `open_sms` (`Intent.ACTION_SENDTO` `smsto:` — prefilled composer, **never** sends SMS silently or requests `SEND_SMS`).
  - `set_timer` (`AlarmClock.ACTION_SET_TIMER`) alongside `set_alarm` (`AlarmClock.ACTION_SET_ALARM`).
  - `flashlight_toggle` (`CameraManager.setTorchMode` with `FLASH_INFO_AVAILABLE` check).
  - `display` / `brightness` (`Settings.ACTION_DISPLAY_SETTINGS`) and `location` / `gps` (`Settings.ACTION_LOCATION_SOURCE_SETTINGS`) added to `openPermittedSettings`.
  - `list_installed_apps` (returns only `<queries>` allowlist apps installed on device — respects Android 11+ package visibility).
  - `return_home` (`FLAG_ACTIVITY_REORDER_TO_FRONT` back to ASURA dashboard).
- **Safety & Governance:**
  - In-app confirmation `AlertDialog` required before `place_call` (`ACTION_DIAL`), `open_sms` (`ACTION_SENDTO`), or any `requiresConfirmation: true` action. No `CALL_PHONE`, no `SEND_SMS`, no call recording.
  - Emergency **Stop Automation** kill-switch (`automationStopped` + native button in `AsuraComposeShell.kt` + owner biometric to resume) and capped 50-entry in-memory **Activity Log** (`get_activity_log`).
- **Voice Command Parser (`server/voiceAssistant.ts`):** Added Hinglish/Hindi/English intents including `"YouTube kholo"`, `"alarm lagao"`, `"Wi-Fi settings kholo"`, `"flashlight on karo"`, `"battery status batao"`, `"mujhe call karna hai"`, SMS composer drafts, installed apps listing, and dashboard return.

---

## 13. Phase 22 Additions (Advanced Vision & Visual Intelligence)

- **Native Android CameraX Preview (`AsuraCameraPreviewDialog.kt`, `app/build.gradle.kts`):**
  - Added `androidx.camera:camera-view:1.4.1` for live `PreviewView` + single-frame `ImageCapture`.
  - Mounted only after runtime `CAMERA` permission is granted and the user explicitly opens CameraX Preview (blocked during Self-Protection Mode and closed immediately on Self-Protection / **Stop Automation**).
  - Displays an unmistakable **`CAMERA ON · Front/Rear`** indicator with a red dot, front/rear lens switch, manual **Capture Photo** button (in-memory encoding via `AsuraCameraVisionManager.encodeConsentedFrameToDataUrl`, never saved to disk or auto-uploaded), and immediate **Stop** button (`unbindAll()` on dispose).
  - *Note:* Direct native frame-to-backend upload and live CameraX behavior require compilation and testing on a physical Android 13/14/15 device.
- **Native Android Screen Vision (`AsuraScreenCaptureService.kt`, `AsuraComposeShell.kt`):**
  - Explicit OS `MediaProjection` consent required every session, visible **`SCREEN SHARING ON`** banner in Compose, **Stop Sharing** action button directly on the persistent foreground notification, and strict respect for Android `FLAG_SECURE` protected screens.
- **Web & Server Object Recognition / Confidence / Privacy (`server/visionEngine.ts`, `src/components/VisionIntelligenceCenter.tsx`):**
  - Added structured **`confidenceLevel`** (`high`/`medium`/`low`), **`confidenceScore`** (0–100%), **`verifiedObservations`**, and **`uncertainGuesses`** separating clearly visible facts from unconfirmed guesses in Hindi & English.
  - Strengthened privacy prompt to explicitly refuse inferring **sensitive personal attributes** (identity, age, race/ethnicity, gender, religion, politics, health/medical conditions, emotional or financial status) alongside secret redaction.
  - Raw images and captured frames are discarded immediately after inference (`imageStored: false`).

---

## 14. Phase 23 Additions (Advanced Security & Intelligence)

- **Passive Threat Intelligence Adapters (`server/threatIntelAdapters.ts`, `server/threatIntelHelpers.ts`, `server/cyberDefenseEngine.ts`):**
  - Added read-only passive lookup adapters for **VirusTotal v3** (`/domains`, `/ip_addresses`, `/urls`) and **URLScan.io v1** (`/search`) alongside **AbuseIPDB v2**, **ProxyCheck.io v2**, and **DNS/TLS** inspection. Targets are never submitted publicly and private/loopback/metadata IPs are blocked locally.
  - Added `GET /api/cyber/api-health` (60s cached safe probe) and `POST /api/cyber/threat-intel` (requires explicit `consentConfirmed: true`).
  - Verified API failure handling: missing key returns `not_configured`, invalid VirusTotal key returns `permission_denied (HTTP 401)`, and private targets (`127.0.0.1`, `localhost`, `192.168.1.10`) are blocked before any outbound request.
- **Security Dashboard & Emergency Controls (`src/components/CyberDefenseCenter.tsx`):**
  - Added **Run Safe API Probe**, **Emergency Lock** (revokes all owner sessions without erasing data), **End Owner Session**, **Recovery Procedure**, **Device & Runtime Security** (HTTPS check, environment config fingerprint stability, dependency review), **Unresolved Warnings**, **Suspicious Activity**, and owner-only **Authentication History**.
  - Fixed `ack-finding` audit logging to distinguish missing auth headers from invalid/expired bearer tokens.
- **Android Hardware Note (`AsuraBiometricAuth.kt`):**
  - Uses official `BIOMETRIC_STRONG | DEVICE_CREDENTIAL` paired with server-verified PIN tokens (no insecure mock or lock-screen bypass). Keystore, Play Integrity, and native biometric execution still require compilation and testing on a physical Android 13/14/15 device.

---

## 15. Phase 24 Final Integration, Audit & Launch Preparation

- **Web & Server Verification:** All 13/13 module health/dashboard APIs returned `HTTP 200 ok: true`; live Gemini TTS returned `HTTP 200` valid `RIFF/WAVE` audio; zero private `VITE_*` secrets or leaked server keys in `src/` or `dist/`; production PWA files (`dist/sw.js`, `dist/manifest.webmanifest`, `dist/registerSW.js`) present; dev HTML contains zero `registerDevSW` scripts.
- **APK Status:** **No `.apk` or `.aab` exists** in this container (`java`, `javac`, `gradle`, `adb`, and `sdkmanager` are not installed).
- **Exact Steps to Build, Install & Launch on Android:**
  1. Copy `android-companion/` to a workstation with **Android Studio (Ladybug / 2024.2+)**, **JDK 17**, and **Android SDK Platform 35**.
  2. Copy `android-companion/gradle.properties.example` to `gradle.properties` and set your deployed HTTPS `ASURA_BASE_URL`.
  3. *(Release signing)* Copy `android-companion/keystore.properties.example` to `keystore.properties` (never commit it) and point to your private release keystore, or use **Build → Generate Signed App Bundle / APK**.
  4. Build Debug APK: `./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk` (`com.asura.companion.debug`, v`1.0.0`).
  5. Install on a physical Android 13/14/15 device (enable USB debugging or allow "Install unknown apps" for your trusted APK source) and complete `FIRST_LAUNCH_CHECKLIST.md`.

---

## 16. DHANUK Master Identity & Dual Recognition System

- **Permanent Owner Identity (`server/ownerIdentity.ts`, immutable `Object.freeze`):**
  - `OWNER_NAME`: `DHANUK`
  - `OWNER_ROLE`: `Creator, Master and Administrator`
  - `OWNER_TITLE`: `ASURA'S BOSS`
  - Cannot be altered by other users or API requests.
- **Consistent Identity Replies & Greeting (`server/voiceAssistant.ts`, `server/intelligenceEngine.ts`):**
  - Answers `"Tumhara Boss/Malik/Creator/Bhagwan kaun hai?"`, `"Who created you?"`, `"Who is your master?"` consistently in Hinglish, Hindi Devanagari, and English (`"Mere Creator aur Boss DHANUK hain. Main ASURA hoon, aur DHANUK mere original owner hain."`).
  - Verified owner greeting spoken using the active voice persona and emotion: `"Welcome back, Boss DHANUK! Main aapka ASURA hoon. Aapka intezaar kar raha tha."`
- **Multi-Sample Voice & Face Descriptor Architecture:**
  - `POST /api/assistant/owner/enroll-voice` accepts 1–5 voice samples (owner PIN + unlocked Self-Protection required; zero raw audio stored).
  - `POST /api/assistant/owner/enroll-face` accepts 1–5 normalized numeric face descriptors from a supported SDK (zero raw photos stored); `POST /api/assistant/owner/reset-biometrics` clears enrollment for secure re-enrollment.
  - Android scaffold prepared in `/android-companion/app/src/main/java/com/asura/companion/AsuraFaceEnrollManager.kt` (`embeddingModelBundled = false` until ML Kit / MobileFaceNet is bundled and tested on hardware).
  - Voice and face checks NEVER bypass Owner PIN or Android `BiometricPrompt` for sensitive commands.




