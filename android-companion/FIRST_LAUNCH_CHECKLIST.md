# ASURA Android — Phase 19 Installation & First-Launch Device Test Checklist

> **Honest Status Notice:** No compiled `.apk` or `.aab` file exists in the web container because Java/JDK, Gradle, Android SDK, and `adb` are not installed there. Build the APK locally using Android Studio first (see `README.md`), then follow this guide on a physical Android phone.

---

## 1. Verified Package & Compatibility Specs
| Field | Debug Build | Release Build |
|---|---|---|
| **App Name** | `ASURA` | `ASURA` |
| **Application ID** | `com.asura.companion.debug` | `com.asura.companion` |
| **Version Name / Code** | `1.0.0-debug` / `1` | `1.0.0` / `1` |
| **Minimum Android** | Android 8.0 Oreo (`minSdk = 26`) | Android 8.0 Oreo (`minSdk = 26`) |
| **Target / Compile SDK** | Android 15 (`35`) | Android 15 (`35`) |
| **Network Security** | HTTPS only (`cleartextTrafficPermitted="false"`) | HTTPS only (`cleartextTrafficPermitted="false"`) |
| **Cloud Backup / Transfer** | Disabled (`allowBackup="false"` + `data_extraction_rules.xml`) | Disabled |
| **Expected Output Path (after local build)** | `app/build/outputs/apk/debug/app-debug.apk` | `app/build/outputs/apk/release/app-release.apk` |

---

## 2. Safe Android Installation Instructions

### Option A — USB / ADB (Recommended for Debug)
1. Enable **Developer Options** on your phone (**Settings → About phone → tap Build number 7 times**).
2. Turn on **USB debugging** under **Developer Options**.
3. Connect the phone via USB and run:
   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```
4. Turn off **USB debugging** after testing.

### Option B — Direct APK Install on Phone
1. Copy **only** the APK you built yourself in Android Studio to your phone (never download third-party copies).
2. Tap the `.apk` file in **Files** / your file manager.
3. If prompted for **Install unknown apps**, allow it temporarily for that file manager only (**Settings → Apps → Special app access → Install unknown apps**).
4. Complete installation, launch **ASURA**, and **turn Install unknown apps back OFF** right after installing.

---

## 3. First-Launch Onboarding & Permissions Behavior
- On first launch, **ASURA** displays `AsuraOnboardingScreen` explaining Microphone, Camera, Location, Notification, and Owner Authentication privacy **before** any permission prompt appears.
- No permissions are requested blindly on startup.
- Tapping **Microphone**, **Camera**, or **Location** inside the native controls shows an in-app privacy explanation dialog before triggering Android's official runtime prompt.
- Zero API keys, Owner PINs, or tokens are embedded inside the APK.

---

## 4. First Device Test Checklist (Record Pass / Fail on Real Hardware)
- [ ] **App Opening & Closing:** Cold launch shows Android 12+ SplashScreen, first-launch onboarding appears once, pressing Home / Recent Apps / reopening works cleanly, and pressing Back navigates WebView history before exiting.
- [ ] **HTTPS Dashboard Loading:** Web dashboard loads over `https://` with zero mixed-content or cleartext errors; entering an invalid/offline origin shows a clear state instead of crashing.
- [ ] **AI Chat:** Send a prompt in English, Hindi, and Hinglish; verify reply renders cleanly and keyboard resizes viewport (`adjustResize`) without hiding the input box.
- [ ] **Voice Input & Voice Output:** Grant Microphone after the privacy dialog; test speech recognition, audible TTS playback, replay, and stop controls.
- [ ] **Normal Mode & Original Form:** Switch modes inside both the native Compose top bar and web dashboard; confirm voice label and accent colors update properly.
- [ ] **Module Navigation:** Open AI Chat, Voice Assistant, Persona Studio, Memory, Research, Automation, Vision, GPS Intelligence, Network Intelligence, DNS Security, Cyber Defense, Smart Home, and System Readiness.
- [ ] **Permissions & Revocation:** Deny Camera or Location once and confirm the app stays stable; grant/revoke in Android Settings and confirm `onResume()` updates native status badges.
- [ ] **Owner Auth & Self-Protection Mode:** Test `BiometricPrompt` / device lock screen verification, Owner PIN verification on backend, and toggling defensive Self-Protection Mode (stops mic/screen capture and blocks sensitive actions).
- [ ] **Error Handling & Network Connectivity:** Toggle Airplane Mode on/off; confirm graceful offline/error messages appear with retry options and zero unhandled crashes.
- [ ] **Optional Hardware Verification:** Confirm `ACTION_DIAL` opens the phone dialer for confirmation (never dials silently) and foreground microphone notification **Stop** button immediately shuts off the service.
