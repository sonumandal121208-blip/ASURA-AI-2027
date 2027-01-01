/**
 * Real (non-simulated) web-to-Android companion bridge contract.
 * Matches /android-companion/app/src/main/java/com/asura/companion/AsuraBridgeWebView.kt
 * and MainActivity.kt (`asura-android-status` CustomEvent).
 *
 * Honesty guarantee: Never simulates Android app connection, background wake word,
 * biometrics, or phone commands in a standard web browser.
 */

export type AndroidStatusBadge =
  | "Ready"
  | "Needs Android App"
  | "Permission Required"
  | "Not Tested";

export type BrowserPermState = "granted" | "denied" | "prompt" | "unknown";

export interface AndroidBridgeSnapshot {
  connected: boolean;
  platform: "android";
  appVersion: string;
  androidSdk: number;
  micPermission: "granted" | "prompt";
  cameraPermission: "granted" | "prompt";
  notificationsPermission: "granted" | "prompt";
  wakeWordServiceActive: boolean;
  wakeEngineBundled: boolean;
  screenSharingActive: boolean;
  accessibilityEnabled: boolean;
  biometricCapability: string;
  batteryOptimizationIgnored: boolean;
  ownerVerified: boolean;
  automationStopped?: boolean;
  locationPermission?: "granted" | "prompt";
}

export interface AndroidBatteryReading {
  available: boolean;
  levelPercent?: number;
  charging?: boolean;
  plugType?: string;
  error?: string;
}

export interface AndroidBridgeActionResult {
  ok: boolean;
  message?: string;
  error?: string;
  capability?: string;
}

export interface ConnectionStatusItem {
  id:
    | "android_app"
    | "mic_permission"
    | "wake_word"
    | "camera_permission"
    | "screen_sharing"
    | "owner_auth";
  titleEn: string;
  titleHi: string;
  badge: AndroidStatusBadge;
  detailEn: string;
  detailHi: string;
}

interface RawAsuraAndroidBridge {
  getStatusJson: () => string;
  readBatteryJson: () => string;
  executePermittedAction: (actionJson: string, currentPageUrl: string) => string;
  requestBiometricCheck: (currentPageUrl: string) => string;
}

declare global {
  interface Window {
    AsuraAndroidBridge?: RawAsuraAndroidBridge;
  }
}

function getRawBridge(): RawAsuraAndroidBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = window.AsuraAndroidBridge;
  if (
    candidate &&
    typeof candidate.getStatusJson === "function" &&
    typeof candidate.executePermittedAction === "function"
  ) {
    return candidate;
  }
  return null;
}

export function isAndroidCompanionConnected(): boolean {
  return getRawBridge() !== null;
}

export function readAndroidBridgeSnapshot(): AndroidBridgeSnapshot | null {
  const bridge = getRawBridge();
  if (!bridge) return null;
  try {
    const parsed = JSON.parse(bridge.getStatusJson()) as Partial<AndroidBridgeSnapshot>;
    if (!parsed || parsed.connected !== true) return null;
    return {
      connected: true,
      platform: "android",
      appVersion: String(parsed.appVersion || "unknown"),
      androidSdk: Number(parsed.androidSdk || 0),
      micPermission: parsed.micPermission === "granted" ? "granted" : "prompt",
      cameraPermission: parsed.cameraPermission === "granted" ? "granted" : "prompt",
      notificationsPermission: parsed.notificationsPermission === "granted" ? "granted" : "prompt",
      wakeWordServiceActive: Boolean(parsed.wakeWordServiceActive),
      wakeEngineBundled: Boolean(parsed.wakeEngineBundled),
      screenSharingActive: Boolean(parsed.screenSharingActive),
      accessibilityEnabled: Boolean(parsed.accessibilityEnabled),
      biometricCapability: String(parsed.biometricCapability || "UNKNOWN"),
      batteryOptimizationIgnored: Boolean(parsed.batteryOptimizationIgnored),
      ownerVerified: Boolean(parsed.ownerVerified),
      automationStopped: Boolean(parsed.automationStopped),
      locationPermission: parsed.locationPermission === "granted" ? "granted" : "prompt",
    };
  } catch {
    return null;
  }
}

export function subscribeAndroidStatus(
  onUpdate: (snapshot: AndroidBridgeSnapshot | null) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<Partial<AndroidBridgeSnapshot>>;
    if (custom?.detail && custom.detail.connected === true) {
      onUpdate({
        connected: true,
        platform: "android",
        appVersion: String(custom.detail.appVersion || "unknown"),
        androidSdk: Number(custom.detail.androidSdk || 0),
        micPermission: custom.detail.micPermission === "granted" ? "granted" : "prompt",
        cameraPermission: custom.detail.cameraPermission === "granted" ? "granted" : "prompt",
        notificationsPermission:
          custom.detail.notificationsPermission === "granted" ? "granted" : "prompt",
        wakeWordServiceActive: Boolean(custom.detail.wakeWordServiceActive),
        wakeEngineBundled: Boolean(custom.detail.wakeEngineBundled),
        screenSharingActive: Boolean(custom.detail.screenSharingActive),
        accessibilityEnabled: Boolean(custom.detail.accessibilityEnabled),
        biometricCapability: String(custom.detail.biometricCapability || "UNKNOWN"),
        batteryOptimizationIgnored: Boolean(custom.detail.batteryOptimizationIgnored),
        ownerVerified: Boolean(custom.detail.ownerVerified),
      });
    } else {
      onUpdate(readAndroidBridgeSnapshot());
    }
  };
  window.addEventListener("asura-android-status", handler);
  return () => window.removeEventListener("asura-android-status", handler);
}

export async function queryBrowserMediaPermissions(): Promise<{
  mic: BrowserPermState;
  camera: BrowserPermState;
}> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return { mic: "unknown", camera: "unknown" };
  }
  const readOne = async (name: "microphone" | "camera"): Promise<BrowserPermState> => {
    try {
      const res = await navigator.permissions.query({ name: name as PermissionName });
      if (res.state === "granted" || res.state === "denied" || res.state === "prompt") {
        return res.state;
      }
      return "unknown";
    } catch {
      return "unknown";
    }
  };
  const [mic, camera] = await Promise.all([readOne("microphone"), readOne("camera")]);
  return { mic, camera };
}

export function readAndroidBattery(): AndroidBatteryReading {
  const bridge = getRawBridge();
  if (!bridge || typeof bridge.readBatteryJson !== "function") {
    return { available: false, error: "Needs Android App" };
  }
  try {
    const parsed = JSON.parse(bridge.readBatteryJson()) as {
      percent?: number;
      charging?: boolean;
      plugType?: string;
      error?: string;
    };
    if (typeof parsed.percent !== "number") {
      return { available: false, error: parsed.error || "Battery reading unavailable." };
    }
    return {
      available: true,
      levelPercent: parsed.percent,
      charging: Boolean(parsed.charging),
      plugType: parsed.plugType,
    };
  } catch {
    return { available: false, error: "Failed to read battery status from Android bridge." };
  }
}

export function sendAndroidCommand(payload: {
  actionType:
    | "open_app"
    | "place_call"
    | "open_sms"
    | "set_alarm"
    | "set_timer"
    | "flashlight_toggle"
    | "list_installed_apps"
    | "return_home"
    | "device_settings"
    | "start_wake_service"
    | "stop_wake_service"
    | "request_screen_capture"
    | "stop_screen_capture"
    | "stop_automation"
    | "resume_automation"
    | "get_activity_log";
  target?: string;
  message?: string;
  enabled?: boolean;
  seconds?: number;
  hour?: number;
  minute?: number;
  label?: string;
  requiresOwner?: boolean;
}): AndroidBridgeActionResult {
  const bridge = getRawBridge();
  if (!bridge) {
    return { ok: false, error: "Needs Android App" };
  }
  try {
    const raw = bridge.executePermittedAction(JSON.stringify(payload), window.location.href);
    return JSON.parse(raw) as AndroidBridgeActionResult;
  } catch {
    return { ok: false, error: "Android bridge command failed." };
  }
}

export function requestAndroidBiometricPrompt(): AndroidBridgeActionResult {
  const bridge = getRawBridge();
  if (!bridge || typeof bridge.requestBiometricCheck !== "function") {
    return { ok: false, error: "Needs Android App" };
  }
  try {
    const raw = bridge.requestBiometricCheck(window.location.href);
    return JSON.parse(raw) as AndroidBridgeActionResult;
  } catch {
    return { ok: false, error: "Biometric bridge call failed." };
  }
}

export function buildConnectionDashboardItems(input: {
  androidSnapshot: AndroidBridgeSnapshot | null;
  browserMicPerm: BrowserPermState;
  browserCamPerm: BrowserPermState;
  browserScreenActive: boolean;
  browserCamActive: boolean;
  ownerVerified: boolean;
  pinConfigured: boolean;
  protectionLocked: boolean;
}): ConnectionStatusItem[] {
  const {
    androidSnapshot,
    browserMicPerm,
    browserCamPerm,
    browserScreenActive,
    browserCamActive,
    ownerVerified,
    pinConfigured,
    protectionLocked,
  } = input;

  // 1. Android App Connection
  const androidAppItem: ConnectionStatusItem = androidSnapshot?.connected
    ? {
        id: "android_app",
        titleEn: "Android App Connection",
        titleHi: "एंड्रॉइड ऐप कनेक्शन",
        badge: "Ready",
        detailEn: `Native bridge active (v${androidSnapshot.appVersion}, Android SDK ${androidSnapshot.androidSdk}).`,
        detailHi: `नेटिव ब्रिज सक्रिय (v${androidSnapshot.appVersion}, SDK ${androidSnapshot.androidSdk})।`,
      }
    : {
        id: "android_app",
        titleEn: "Android App Connection",
        titleHi: "एंड्रॉइड ऐप कनेक्शन",
        badge: "Needs Android App",
        detailEn:
          "Running in standard web browser. Kotlin project created in /android-companion/ — build and install via Android Studio.",
        detailHi:
          "वेब ब्राउज़र में चल रहा है। /android-companion/ में Kotlin प्रोजेक्ट तैयार है — Android Studio से बिल्ड व इंस्टॉल करें।",
      };

  // 2. Microphone Permission
  const micBadge: AndroidStatusBadge = androidSnapshot
    ? androidSnapshot.micPermission === "granted"
      ? "Ready"
      : "Permission Required"
    : browserMicPerm === "granted"
      ? "Ready"
      : browserMicPerm === "denied" || browserMicPerm === "prompt"
        ? "Permission Required"
        : "Not Tested";
  const micItem: ConnectionStatusItem = {
    id: "mic_permission",
    titleEn: "Microphone Permission",
    titleHi: "माइक्रोफ़ोन अनुमति",
    badge: micBadge,
    detailEn: androidSnapshot
      ? androidSnapshot.micPermission === "granted"
        ? "Android RECORD_AUDIO granted."
        : "Grant RECORD_AUDIO in Android companion app."
      : browserMicPerm === "granted"
        ? "Browser microphone granted for foreground listening (no background wake word)."
        : browserMicPerm === "denied"
          ? "Browser microphone blocked. Allow it in site permissions."
          : browserMicPerm === "prompt"
            ? "Browser will ask permission when you tap Start Speaking."
            : "Permission state not queried yet in this browser.",
    detailHi: androidSnapshot
      ? androidSnapshot.micPermission === "granted"
        ? "Android RECORD_AUDIO अनुमति मिली।"
        : "Android ऐप में RECORD_AUDIO अनुमति दें।"
      : browserMicPerm === "granted"
        ? "ब्राउज़र फ़ोरग्राउंड माइक्रोफ़ोन अनुमति मिली (बैकग्राउंड वेक-वर्ड नहीं)।"
        : browserMicPerm === "denied"
          ? "ब्राउज़र माइक्रोफ़ोन अवरुद्ध है। साइट सेटिंग से अनुमति दें।"
          : browserMicPerm === "prompt"
            ? "Start Speaking दबाने पर ब्राउज़र अनुमति पूछेगा।"
            : "इस ब्राउज़र में अनुमति स्थिति अभी जाँची नहीं गई।",
  };

  // 3. Wake Word Service ("Hey ASURA")
  const wakeItem: ConnectionStatusItem = !androidSnapshot
    ? {
        id: "wake_word",
        titleEn: 'Wake Word Service ("Hey ASURA")',
        titleHi: 'वेक वर्ड सेवा ("Hey ASURA")',
        badge: "Needs Android App",
        detailEn:
          "Web browsers block background microphone listening. Requires Android foreground service (FOREGROUND_SERVICE_MICROPHONE) and real-device test.",
        detailHi:
          "वेब ब्राउज़र बैकग्राउंड माइक्रोफ़ोन नहीं चला सकते। इसके लिए Android फ़ोरग्राउंड सेवा और असली फ़ोन टेस्ट आवश्यक है।",
      }
    : androidSnapshot.wakeWordServiceActive && androidSnapshot.wakeEngineBundled
      ? {
          id: "wake_word",
          titleEn: 'Wake Word Service ("Hey ASURA")',
          titleHi: 'वेक वर्ड सेवा ("Hey ASURA")',
          badge: "Ready",
          detailEn: "Foreground microphone service running with bundled on-device wake engine.",
          detailHi: "ऑन-डिवाइस वेक इंजन के साथ फ़ोरग्राउंड सेवा सक्रिय है।",
        }
      : {
          id: "wake_word",
          titleEn: 'Wake Word Service ("Hey ASURA")',
          titleHi: 'वेक वर्ड सेवा ("Hey ASURA")',
          badge: "Not Tested",
          detailEn:
            "Foreground service scaffold ready, but on-device wake engine (Porcupine/openWakeWord) is not bundled or device-tested yet.",
          detailHi:
            "फ़ोरग्राउंड सेवा तैयार है, पर ऑन-डिवाइस वेक इंजन अभी जुड़ा या असली फ़ोन पर जाँचा नहीं गया।",
        };

  // 4. Camera Permission
  const camBadge: AndroidStatusBadge = androidSnapshot
    ? androidSnapshot.cameraPermission === "granted"
      ? "Ready"
      : "Permission Required"
    : browserCamPerm === "granted" || browserCamActive
      ? "Ready"
      : browserCamPerm === "denied" || browserCamPerm === "prompt"
        ? "Permission Required"
        : "Not Tested";
  const camItem: ConnectionStatusItem = {
    id: "camera_permission",
    titleEn: "Camera Permission",
    titleHi: "कैमरा अनुमति",
    badge: camBadge,
    detailEn: androidSnapshot
      ? androidSnapshot.cameraPermission === "granted"
        ? "Android CAMERA granted for consented single-frame CameraX captures."
        : "Grant CAMERA permission in Android app before CameraX capture."
      : browserCamPerm === "granted" || browserCamActive
        ? "Web camera permitted for explicit single-frame analysis (no silent capture)."
        : browserCamPerm === "denied"
          ? "Browser camera blocked in site settings."
          : "Requested only when you press Capture Camera in Vision tab.",
    detailHi: androidSnapshot
      ? androidSnapshot.cameraPermission === "granted"
        ? "सहमति-आधारित CameraX कैप्चर के लिए Android CAMERA अनुमति मिली।"
        : "CameraX कैप्चर से पहले Android ऐप में CAMERA अनुमति दें।"
      : browserCamPerm === "granted" || browserCamActive
        ? "स्पष्ट एकल-फ़्रेम विश्लेषण के लिए वेब कैमरा अनुमति प्राप्त है।"
        : browserCamPerm === "denied"
          ? "ब्राउज़र कैमरा साइट सेटिंग्स में अवरुद्ध है।"
          : "केवल Vision टैब में Capture Camera दबाने पर अनुमति माँगी जाएगी।",
  };

  // 5. Screen Sharing Status
  const screenItem: ConnectionStatusItem = androidSnapshot
    ? {
        id: "screen_sharing",
        titleEn: "Screen Sharing Status",
        titleHi: "स्क्रीन शेयरिंग स्थिति",
        badge: androidSnapshot.screenSharingActive ? "Ready" : "Permission Required",
        detailEn: androidSnapshot.screenSharingActive
          ? "Consented MediaProjection capture session is active."
          : "Requires OS MediaProjection approval dialog for every single-frame capture.",
        detailHi: androidSnapshot.screenSharingActive
          ? "सहमति-आधारित MediaProjection कैप्चर सत्र सक्रिय है।"
          : "हर एकल-फ़्रेम कैप्चर के लिए Android MediaProjection सिस्टम सहमति आवश्यक है।",
      }
    : {
        id: "screen_sharing",
        titleEn: "Screen Sharing Status",
        titleHi: "स्क्रीन शेयरिंग स्थिति",
        badge: browserScreenActive ? "Ready" : "Needs Android App",
        detailEn: browserScreenActive
          ? "Browser tab/screen capture is currently active."
          : "OS-wide mobile screen understanding requires Android MediaProjection; desktop web uses manual picker in Vision tab.",
        detailHi: browserScreenActive
          ? "ब्राउज़र स्क्रीन कैप्चर वर्तमान में सक्रिय है।"
          : "मोबाइल स्क्रीन समझने के लिए Android MediaProjection आवश्यक है; डेस्कटॉप वेब में Vision टैब से मैन्युअल कैप्चर करें।",
      };

  // 6. Owner Authentication Status
  let ownerBadge: AndroidStatusBadge;
  let ownerDetailEn: string;
  let ownerDetailHi: string;
  if (protectionLocked) {
    ownerBadge = "Permission Required";
    ownerDetailEn = "Self-Protection Mode is LOCKED. Re-verify Owner PIN to unlock admin commands.";
    ownerDetailHi = "सेल्फ-प्रोटेक्शन मोड लॉक है। एडमिन निर्देशों के लिए मालिक PIN पुनः सत्यापित करें।";
  } else if (ownerVerified) {
    ownerBadge = "Ready";
    ownerDetailEn = androidSnapshot
      ? `Owner session verified (Android Biometric capability: ${androidSnapshot.biometricCapability}).`
      : "Owner PIN session verified in web browser. Android BiometricPrompt needs the companion app.";
    ownerDetailHi = androidSnapshot
      ? `मालिक सत्र सत्यापित (Android बायोमेट्रिक: ${androidSnapshot.biometricCapability})।`
      : "वेब में मालिक PIN सत्यापित। Android BiometricPrompt के लिए कंपैनियन ऐप चाहिए।";
  } else if (!pinConfigured) {
    ownerBadge = "Permission Required";
    ownerDetailEn = "Owner PIN is not configured yet. Configure it in the Security tab.";
    ownerDetailHi = "मालिक PIN अभी सेट नहीं है। Security टैब में सेट करें।";
  } else {
    ownerBadge = "Permission Required";
    ownerDetailEn = androidSnapshot
      ? `Owner PIN/Biometric verification required (${androidSnapshot.biometricCapability}).`
      : "Guest mode active. Verify Owner PIN in Security tab before running sensitive actions.";
    ownerDetailHi = androidSnapshot
      ? `मालिक PIN/बायोमेट्रिक सत्यापन आवश्यक (${androidSnapshot.biometricCapability})।`
      : "गेस्ट मोड सक्रिय। संवेदनशील निर्देशों से पहले Security टैब में मालिक PIN सत्यापित करें।";
  }

  const ownerItem: ConnectionStatusItem = {
    id: "owner_auth",
    titleEn: "Owner Authentication Status",
    titleHi: "मालिक प्रमाणीकरण स्थिति",
    badge: ownerBadge,
    detailEn: ownerDetailEn,
    detailHi: ownerDetailHi,
  };

  return [androidAppItem, micItem, wakeItem, camItem, screenItem, ownerItem];
}
