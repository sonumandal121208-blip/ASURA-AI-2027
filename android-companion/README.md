# ASURA Android Companion Project (`com.asura.companion`)

This folder is the standalone, exportable **Kotlin + Jetpack Compose** Android Studio project for ASURA.

## Requirements
- **Android Studio** Ladybug (2024.2+) or newer
- **JDK 17** (bundled with Android Studio)
- **Android SDK Platform 35** (`minSdk = 26`, `targetSdk = 35`)
- **Physical Android 13/14/15 device** (or emulator) with USB debugging enabled

## Quick Setup & Debug APK Build
1. Copy `gradle.properties.example` to `gradle.properties` and set `ASURA_BASE_URL` to your deployed **HTTPS** ASURA server URL (never `http://` and never include API keys or Owner PINs).
2. Open this `android-companion/` folder in **Android Studio**.
3. Wait for **Gradle Sync** (Gradle 8.9 / AGP 8.7.3 / Kotlin 2.0.21).
4. Build the Debug APK:
   - **Android Studio:** **Build → Build Bundle(s) / APK(s) → Build APK(s)**
   - **Terminal (after wrapper sync):** `./gradlew assembleDebug`
   - Output: `app/build/outputs/apk/debug/app-debug.apk`
   - Application ID: `com.asura.companion.debug` (installs cleanly alongside release)

## Signed Release APK Build
1. Copy `keystore.properties.example` to `keystore.properties` (excluded by `.gitignore`) and point to your private `.jks` keystore stored outside git, OR use **Build → Generate Signed App Bundle / APK** in Android Studio.
2. Run `./gradlew assembleRelease` (or the Android Studio wizard).
3. Output: `app/build/outputs/apk/release/app-release.apk`
4. Application ID: `com.asura.companion` (`versionCode = 1`, `versionName = "1.0.0"`).

## Install & Test on Phone
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
Verify HTTPS dashboard loading, microphone/voice playback, Camera/Location/Notification runtime prompts, foreground wake-word notification stop button, defensive Self-Protection lock, `BiometricPrompt`, and `ACTION_DIAL` confirmation before shipping.

## Security Notes
- Zero API keys, Owner PINs, or recovery secrets are stored in this project or compiled into the APK.
- Cleartext HTTP is blocked by both `AndroidManifest.xml` and `res/xml/network_security_config.xml`.
- Cloud backup and device transfer are disabled via `allowBackup="false"` and `res/xml/data_extraction_rules.xml`.
- `CALL_PHONE` is intentionally excluded; phone calls always open the system dialer (`ACTION_DIAL`).
- Unrestricted background listening is not claimed; `wakeEngineIntegrated` remains `false` until an on-device wake-word model is integrated and tested on physical hardware.
