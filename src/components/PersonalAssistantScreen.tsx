import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  Brain,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Fingerprint,
  Home,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Workflow,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Language, ScreenId } from "../types";
import {
  EMOTIONS,
  estimateUncertainUserCue,
  getAppearancePreset,
  getThemePreset,
  getVoicePreset,
  inferEmotionFromText,
  isValidEmotion,
  loadActivePersonaId,
  loadEmotionDetectionEnabled,
  loadManualVoiceOverrides,
  loadSavedPersonaProfiles,
  loadUserEmotionCueOptIn,
  saveActivePersonaId,
  saveCustomPersonaProfiles,
  saveEmotionDetectionEnabled,
  saveManualVoiceOverride,
  saveUserEmotionCueOptIn,
} from "../lib/asuraPersonas";
import type {
  AppearanceId,
  AsuraEmotion,
  SavedPersonaProfile,
  ThemeId,
  VoicePersonaId,
} from "../lib/asuraPersonas";
import {
  captureAcousticVoiceSample,
  getTtsQuotaCooldownSec,
  playAudioDataUrl,
  playSoftReminderChime,
  preloadBrowserVoices,
  resetTtsQuotaCooldown,
  speakAssistantReply,
  stopAllSpeech,
  unlockAudioPlayback,
} from "../lib/voiceProfile";
import type { AcousticSampleMetrics, SpeechResult } from "../lib/voiceProfile";
import { AsuraAvatarStage } from "./AsuraAvatarStage";
import { PersonaStudio } from "./PersonaStudio";
import { BrainCommandCenter } from "./BrainCommandCenter";
import { AutomationCenter } from "./AutomationCenter";
import { ResearchCenter } from "./ResearchCenter";
import { VisionIntelligenceCenter } from "./VisionIntelligenceCenter";
import { MemoryControlCenter } from "./MemoryControlCenter";
import { CommandCenterDashboard } from "./CommandCenterDashboard";
import { SkillsCenter } from "./SkillsCenter";
import { CyberDefenseCenter } from "./CyberDefenseCenter";
import { SmartHomeCenter } from "./SmartHomeCenter";
import { ReadinessDashboard } from "./ReadinessDashboard";
import { OwnerEnrollmentWizard } from "./OwnerEnrollmentWizard";
import {
  getOrCreateMemoryOwnerId,
  loadPersonalityBehavior,
} from "../lib/brainClient";
import type { PersonalityBehaviorConfig } from "../lib/brainClient";
import {
  buildConnectionDashboardItems,
  queryBrowserMediaPermissions,
  readAndroidBattery,
  readAndroidBridgeSnapshot,
  requestAndroidBiometricPrompt,
  sendAndroidCommand,
  subscribeAndroidStatus,
} from "../lib/androidCompanionBridge";
import type {
  AndroidBatteryReading,
  AndroidBridgeSnapshot,
  AndroidStatusBadge,
  BrowserPermState,
} from "../lib/androidCompanionBridge";

type AssistantMode = "normal" | "original";
type AssistantTab = "command" | "stage" | "brain" | "skills" | "automation" | "smarthome" | "research" | "memory" | "studio" | "security" | "cyber" | "vision" | "android" | "readiness";
type VoiceUiState = "listening" | "processing" | "speaking" | "off";

interface SecurityEvent {
  id: string;
  ts: string;
  severity: "info" | "warn" | "alert";
  eventType: string;
  actor: string;
  message: string;
  messageHi: string;
}

interface ProtectionState {
  locked: boolean;
  reason: string | null;
  reasonHi: string | null;
  lockedAt: string | null;
  failedAttempts: number;
  lockoutRemainingSec: number;
  pinMode: "env" | "claimed" | "unclaimed";
  pinConfigured: boolean;
  pinOverriddenByRecovery?: boolean;
  recoveryConfigured?: boolean;
  recoveryLockoutRemainingSec?: number;
  voiceProfileEnrolled: boolean;
  voiceProfileUpdatedAt: string | null;
  voiceSampleCount?: number;
  voiceMethod?: string;
  faceProfileEnrolled?: boolean;
  faceSampleCount?: number;
  faceSdkStatus?: string;
  lastVerificationAt?: string | null;
  lastVerificationOutcome?: "verified" | "partial" | "rejected" | "unverified";
  lastVerificationVoiceScore?: number | null;
  lastVerificationFaceScore?: number | null;
  ownerIdentity?: {
    name: string;
    role: string;
    title: string;
    immutable: boolean;
  };
  ownerAlertUnread: number;
  lastAlertsReviewedAt?: string | null;
  suspiciousBurstCount?: number;
  activeOwnerSessions?: number;
  authHistory?: SecurityEvent[];
  events: SecurityEvent[];
}

interface AndroidIntentPreview {
  detected: boolean;
  actionType: string;
  target: string;
  label: string;
  labelHi: string;
  parameters: Record<string, string | number>;
  androidPermission: string;
  androidApi: string;
  executionStatus: "web_preview_only";
  requiresConfirmation?: boolean;
  webLocalTimerSeconds?: number;
}

interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  mode: AssistantMode;
  text: string;
  ts: string;
  liveAi?: boolean;
  modelUsed?: string | null;
  commandBlocked?: boolean;
  blockedReason?: string;
  actionIntent?: AndroidIntentPreview | null;
  audioDataUrl?: string;
  voiceId?: VoicePersonaId;
  emotion?: AsuraEmotion;
  userCueNote?: { label: string; labelHi: string } | null;
}

interface LocalReminder {
  id: string;
  label: string;
  endsAt: number;
  totalSeconds: number;
  done: boolean;
}

interface SpeechRecognitionResultAlternative {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultItem {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultAlternative;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

interface PersonalAssistantScreenProps {
  lang: Language;
  onLog: (entry: string) => void;
  onNavigateScreen?: (screen: ScreenId) => void;
}

const DEFAULT_PROTECTION: ProtectionState = {
  locked: false,
  reason: null,
  reasonHi: null,
  lockedAt: null,
  failedAttempts: 0,
  lockoutRemainingSec: 0,
  pinMode: "unclaimed",
  pinConfigured: false,
  pinOverriddenByRecovery: false,
  recoveryConfigured: false,
  recoveryLockoutRemainingSec: 0,
  voiceProfileEnrolled: false,
  voiceProfileUpdatedAt: null,
  ownerAlertUnread: 0,
  events: [],
};

function formatTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatCountdown(remainingSec: number): string {
  const clamped = Math.max(0, remainingSec);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PersonalAssistantScreen({ lang, onLog, onNavigateScreen }: PersonalAssistantScreenProps) {
  const [tab, setTab] = useState<AssistantTab>("command");
  const [profiles, setProfiles] = useState<SavedPersonaProfile[]>(() => loadSavedPersonaProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => loadActivePersonaId());
  const [voiceId, setVoiceId] = useState<VoicePersonaId>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).voiceId;
  });
  const [appearanceId, setAppearanceId] = useState<AppearanceId>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).appearanceId;
  });
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).themeId;
  });
  const [speechRate, setSpeechRate] = useState<number>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).speechRate;
  });
  const [speechPitch, setSpeechPitch] = useState<number>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).speechPitch;
  });
  const [speechVolume, setSpeechVolume] = useState<number>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).speechVolume;
  });
  const [mode, setMode] = useState<AssistantMode>(() => {
    const all = loadSavedPersonaProfiles();
    const id = loadActivePersonaId();
    return (all.find((p) => p.id === id) ?? all[0]).modeBinding;
  });
  const [currentEmotion, setCurrentEmotion] = useState<AsuraEmotion>("idle");
  const [userEmotionCueOptIn, setUserEmotionCueOptIn] = useState<boolean>(() =>
    loadUserEmotionCueOptIn()
  );
  const [emotionDetectionEnabled, setEmotionDetectionEnabled] = useState<boolean>(() =>
    loadEmotionDetectionEnabled()
  );
  const [emotionHistory, setEmotionHistory] = useState<AsuraEmotion[]>(["idle"]);
  const [voiceLang, setVoiceLang] = useState<"hi-IN" | "en-IN">(lang === "hi" ? "hi-IN" : "en-IN");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [protection, setProtection] = useState<ProtectionState>(DEFAULT_PROTECTION);
  const emotionResetTimerRef = useRef<number | null>(null);

  // Owner session token lives ONLY in React memory (never localStorage/sessionStorage)
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [callerRole, setCallerRole] = useState<"owner" | "guest">("guest");
  const [pinInput, setPinInput] = useState("");
  const [setupPinInput, setSetupPinInput] = useState("");
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);
  const [recoverySecretInput, setRecoverySecretInput] = useState("");
  const [recoveryNewPin, setRecoveryNewPin] = useState("");
  const [recoveryConfirmPin, setRecoveryConfirmPin] = useState("");
  const [recoveryUnlockProtection, setRecoveryUnlockProtection] = useState(false);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securityLogFilter, setSecurityLogFilter] = useState<"all" | "alerts" | "suspicious">("all");
  const [authBusy, setAuthBusy] = useState(false);

  // Acoustic voice reference & device biometric availability
  const [samplingVoice, setSamplingVoice] = useState(false);
  const [lastSample, setLastSample] = useState<AcousticSampleMetrics | null>(null);
  const [recordedSamples, setRecordedSamples] = useState<AcousticSampleMetrics[]>([]);
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Hardware & streaming indicators (truthful live states only)
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPreparingSpeech, setIsPreparingSpeech] = useState(false);
  const [micPausedForSpeech, setMicPausedForSpeech] = useState(false);
  const [manualVoiceOverrides, setManualVoiceOverrides] = useState<
    Partial<Record<VoicePersonaId, string>>
  >(() => loadManualVoiceOverrides());
  const [voiceTestResults, setVoiceTestResults] = useState<
    Partial<Record<VoicePersonaId, SpeechResult>>
  >({});
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [lastSpeechEngine, setLastSpeechEngine] = useState<string | null>(null);
  const [blockedAudioRetry, setBlockedAudioRetry] = useState<{
    dataUrl?: string;
    text: string;
    mode: AssistantMode;
    voiceId?: VoicePersonaId;
    emotion?: AsuraEmotion;
  } | null>(null);
  const [ttsConfigured, setTtsConfigured] = useState<boolean | null>(null);
  const [ttsCooldownActive, setTtsCooldownActive] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);

  // Conversation state
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [conversation, setConversation] = useState<ConversationMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      mode: "normal",
      ts: new Date().toISOString(),
      text:
        lang === "hi"
          ? "नमस्ते! मैं ASURA हूँ। नॉर्मल मोड के लिए \"Hello ASURA\" बोलें, और ओरिजिनल फॉर्म के लिए \"ASURAAA, apne asli roop mein aao\" बोलें। कोई भी मुझसे बात कर सकता है, पर एडमिन निर्देश केवल मालिक PIN सत्यापन के बाद चलते हैं।"
          : "Hello! I am ASURA. Say \"Hello ASURA\" for Normal Mode, or \"ASURAAA, apne asli roop mein aao\" for Original Form. Anyone may chat normally, while owner-only admin commands require PIN verification.",
    },
  ]);

  // Vision & Actions
  const [visionQuestion, setVisionQuestion] = useState("");
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionResult, setVisionResult] = useState<{
    source: "camera" | "screen";
    text: string;
    modelUsed: string;
  } | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [reminders, setReminders] = useState<LocalReminder[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Refs for foreground continuous listening, echo guard & cleanup
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeProbeStreamRef = useRef<MediaStream | null>(null);
  const micStartSeqRef = useRef(0);
  const audioCaptureRetryCountRef = useRef(0);
  const listeningSessionWantedRef = useRef(false);
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const isProcessingRef = useRef(false);
  const permStatusRef = useRef<PermissionStatus | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const restartAttemptsRef = useRef(0);
  const lastStopReasonRef = useRef<string | null>(null);
  const lastFinalSentRef = useRef<{ text: string; ts: number }>({ text: "", ts: 0 });
  const voiceLangRef = useRef<"hi-IN" | "en-IN">(voiceLang);
  const langRef = useRef<Language>(lang);
  const sendMessageRef = useRef<(rawText: string) => Promise<void>>(async () => undefined);
  const startRecognitionRef = useRef<(opts?: { skipPermissionProbe?: boolean; initialDelayMs?: number }) => Promise<void>>(
    async () => undefined
  );
  const camStreamRef = useRef<MediaStream | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const authHeaders = useCallback(
    (tokenOverride?: string | null): Record<string, string> => {
      const tok = tokenOverride !== undefined ? tokenOverride : ownerToken;
      return {
        "Content-Type": "application/json",
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      };
    },
    [ownerToken]
  );

  const fetchStatus = useCallback(
    async (tokenOverride?: string | null) => {
      try {
        const res = await fetch("/api/assistant/status", {
          headers: authHeaders(tokenOverride),
        });
        const data = await res.json();
        if (data?.ok) {
          setGeminiConfigured(Boolean(data.geminiConfigured));
          setTtsConfigured(Boolean(data.ttsConfigured ?? data.geminiConfigured));
          setCallerRole(data.callerRole === "owner" ? "owner" : "guest");
          setProtection(data.protection);
          if (data.callerRole !== "owner" && (tokenOverride ?? ownerToken)) {
            setOwnerToken(null);
          }
        }
      } catch {
        // Keep current UI state on transient failure
      }
    },
    [authHeaders, ownerToken]
  );

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    setVoiceLang(lang === "hi" ? "hi-IN" : "en-IN");
  }, [lang]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then((ok) => setBiometricAvailable(ok))
        .catch(() => setBiometricAvailable(false));
    } else {
      setBiometricAvailable(false);
    }
  }, []);

  // Real (non-simulated) Android companion bridge & browser permission monitoring
  const [androidSnapshot, setAndroidSnapshot] = useState<AndroidBridgeSnapshot | null>(() =>
    readAndroidBridgeSnapshot()
  );
  const [browserMicPerm, setBrowserMicPerm] = useState<BrowserPermState>("unknown");
  const [browserCamPerm, setBrowserCamPerm] = useState<BrowserPermState>("unknown");
  const [androidBattery, setAndroidBattery] = useState<AndroidBatteryReading | null>(null);
  const [androidBridgeFeedback, setAndroidBridgeFeedback] = useState<string | null>(null);
  const [personalityBehavior, setPersonalityBehavior] = useState<PersonalityBehaviorConfig>(() =>
    loadPersonalityBehavior()
  );

  const refreshAndroidStatus = useCallback(async () => {
    const snap = readAndroidBridgeSnapshot();
    setAndroidSnapshot(snap);
    const perms = await queryBrowserMediaPermissions();
    setBrowserMicPerm(perms.mic);
    setBrowserCamPerm(perms.camera);
    if (snap?.connected) {
      setAndroidBattery(readAndroidBattery());
    } else {
      setAndroidBattery(null);
    }
  }, []);

  useEffect(() => {
    void refreshAndroidStatus();
    const unsub = subscribeAndroidStatus((snap) => {
      setAndroidSnapshot(snap);
      if (snap?.connected) {
        setAndroidBattery(readAndroidBattery());
      }
    });
    return unsub;
  }, [refreshAndroidStatus]);

  const releaseProbeStream = useCallback(() => {
    if (activeProbeStreamRef.current) {
      activeProbeStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      activeProbeStreamRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopRecognitionOnly = useCallback(() => {
    clearRestartTimer();
    releaseProbeStream();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort?.();
        } catch {
          // ignore
        }
      }
    }
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript("");
  }, [clearRestartTimer, releaseProbeStream]);

  const scheduleForegroundRestart = useCallback(
    (reason?: string, extraDelayMs = 0) => {
      clearRestartTimer();
      if (
        !listeningSessionWantedRef.current ||
        isSpeakingRef.current ||
        isProcessingRef.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      // Harmless idle silence pauses should keep foreground listening alive cleanly without exhausting error retries
      const isQuietSilence = reason === "no-speech" || !reason;
      if (!isQuietSilence) {
        if (restartAttemptsRef.current >= 6) {
          listeningSessionWantedRef.current = false;
          setVoiceError(
            langRef.current === "hi"
              ? `माइक्रोफ़ोन बार-बार बंद हुआ (${reason})। कृपया 'बोलना शुरू करें' दोबारा दबाएं।`
              : `Microphone listening stopped repeatedly (${reason}). Tap Start Speaking to resume.`
          );
          return;
        }
        restartAttemptsRef.current += 1;
        setVoiceNotice(
          langRef.current === "hi"
            ? `स्पीच सेवा रुकी (${reason}) — फ़ोरग्राउंड सत्र में पुनः चालू हो रहा है...`
            : `Speech recognition paused (${reason}) — restarting foreground session...`
        );
      }

      const delayMs = isQuietSilence
        ? Math.max(220, extraDelayMs)
        : Math.max(extraDelayMs, Math.min(2000, 420 + restartAttemptsRef.current * 280));
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (
          listeningSessionWantedRef.current &&
          !isSpeakingRef.current &&
          !isProcessingRef.current &&
          document.visibilityState === "visible"
        ) {
          void startRecognitionRef.current({ skipPermissionProbe: true });
        }
      }, delayMs);
    },
    [clearRestartTimer]
  );

  const clearEmotionResetTimer = useCallback(() => {
    if (emotionResetTimerRef.current !== null) {
      window.clearTimeout(emotionResetTimerRef.current);
      emotionResetTimerRef.current = null;
    }
  }, []);

  const scheduleIdleEmotionReset = useCallback(
    (delayMs = 1400) => {
      clearEmotionResetTimer();
      emotionResetTimerRef.current = window.setTimeout(() => {
        emotionResetTimerRef.current = null;
        if (!isSpeakingRef.current && !isProcessingRef.current) {
          setCurrentEmotion(protection.locked ? "protective" : "idle");
        }
      }, delayMs);
    },
    [clearEmotionResetTimer, protection.locked]
  );

  const speakAndTrack = useCallback(
    async (
      text: string,
      targetMode: AssistantMode,
      opts?: {
        messageId?: string;
        cachedAudioDataUrl?: string;
        bypassCooldown?: boolean;
        voiceIdOverride?: VoicePersonaId;
        emotionOverride?: AsuraEmotion;
        pitchOverride?: number;
        rateOverride?: number;
        volumeOverride?: number;
      }
    ): Promise<SpeechResult> => {
      const clean = text.trim();
      if (!clean) return { started: false, engine: "none" };
      setBlockedAudioRetry(null);
      setVoiceError(null);
      clearEmotionResetTimer();

      const nextEmotion: AsuraEmotion = protection.locked
        ? "protective"
        : !emotionDetectionEnabled && !opts?.emotionOverride
          ? "idle"
          : (opts?.emotionOverride ?? inferEmotionFromText(clean, targetMode, protection.locked));
      setCurrentEmotion(nextEmotion);
      setEmotionHistory((prev) =>
        prev[0] === nextEmotion ? prev : [nextEmotion, ...prev].slice(0, 4)
      );

      // Echo guard: pause mic listening while ASURA prepares & speaks so it does not capture its own output
      const pausedMic = isListeningRef.current || listeningSessionWantedRef.current;
      if (isListeningRef.current) {
        stopRecognitionOnly();
      }
      if (pausedMic && listeningSessionWantedRef.current) {
        setMicPausedForSpeech(true);
      }

      const usedVoiceId =
        opts?.voiceIdOverride ??
        voiceId ??
        (targetMode === "original" ? "dark_guardian" : "sweet_female");
      const preferredVoiceUri = manualVoiceOverrides[usedVoiceId] ?? null;

      // Sync speaking animation STRICTLY with real audio playback (onStart / onEnd)
      const res = await speakAssistantReply({
        text: clean,
        mode: targetMode,
        voiceId: usedVoiceId,
        emotion: nextEmotion,
        preferredVoiceUri,
        pitchOverride: opts?.pitchOverride ?? speechPitch,
        rateOverride: opts?.rateOverride ?? speechRate,
        volumeOverride: opts?.volumeOverride ?? speechVolume,
        uiLang: langRef.current,
        voiceLang: voiceLangRef.current,
        cachedAudioDataUrl: opts?.cachedAudioDataUrl,
        bypassCooldown: opts?.bypassCooldown,
        onPreparing: () => {
          setIsPreparingSpeech(true);
        },
        onStart: () => {
          setIsPreparingSpeech(false);
          isSpeakingRef.current = true;
          setIsSpeaking(true);
          setCurrentEmotion(nextEmotion);
        },
        onEnd: () => {
          setIsPreparingSpeech(false);
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          scheduleIdleEmotionReset(1200);
        },
      });

      setIsPreparingSpeech(false);
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      setTtsCooldownActive(Boolean(res.cooldownActive || getTtsQuotaCooldownSec() > 0));
      scheduleIdleEmotionReset(1400);

      if (res.voiceLabel) {
        setLastSpeechEngine(res.voiceLabel);
      }

      if (res.errorCode !== "aborted") {
        setVoiceTestResults((prev) => ({ ...prev, [usedVoiceId]: res }));
      }

      if (res.audioDataUrl && opts?.messageId) {
        const msgId = opts.messageId;
        const audioUrl = res.audioDataUrl;
        setConversation((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, audioDataUrl: audioUrl, voiceId: usedVoiceId } : m))
        );
      }

      if (res.errorCode === "autoplay_blocked" || res.errorCode === "playback_error") {
        setVoiceError(
          res.errorMessage ||
            (langRef.current === "hi"
              ? "ऑडियो प्लेबैक नहीं चल सका। सुनने के लिए 'ऑडियो चलाएं' दबाएं।"
              : "Audio playback could not start. Tap Play Audio to listen.")
        );
        setBlockedAudioRetry({
          dataUrl: res.audioDataUrl,
          text: clean,
          mode: targetMode,
          voiceId: usedVoiceId,
          emotion: nextEmotion,
        });
      } else if (
        res.errorCode === "rate_limited" ||
        res.errorCode === "tts_api_error" ||
        res.errorCode === "missing_hindi_voice" ||
        res.errorCode === "missing_gender_voice"
      ) {
        setVoiceNotice(res.errorMessage || null);
      } else if (res.errorCode === "no_speech_engine") {
        setVoiceError(
          res.errorMessage ||
            (langRef.current === "hi"
              ? "इस ब्राउज़र में कोई ऑडियो स्पीच इंजन उपलब्ध नहीं है।"
              : "No speech output engine is available in this browser.")
        );
      }

      // Resume foreground listening automatically once ASURA finishes speaking (360ms echo-guard settle)
      if (
        listeningSessionWantedRef.current &&
        !isProcessingRef.current &&
        document.visibilityState === "visible" &&
        res.errorCode !== "aborted"
      ) {
        scheduleForegroundRestart(undefined, 360);
      } else {
        setMicPausedForSpeech(false);
      }

      return res;
    },
    [
      stopRecognitionOnly,
      scheduleForegroundRestart,
      clearEmotionResetTimer,
      scheduleIdleEmotionReset,
      voiceId,
      manualVoiceOverrides,
      speechPitch,
      speechRate,
      speechVolume,
      protection.locked,
    ]
  );

  // Local reminder ticker
  useEffect(() => {
    if (reminders.length === 0) return;
    const id = window.setInterval(() => {
      const ts = Date.now();
      setNowTick(ts);
      setReminders((prev) => {
        let anyTriggered = false;
        const next = prev.map((r) => {
          if (!r.done && ts >= r.endsAt) {
            anyTriggered = true;
            return { ...r, done: true };
          }
          return r;
        });
        if (anyTriggered) {
          playSoftReminderChime();
          const finished = next.filter((r, i) => r.done && !prev[i]?.done);
          if (finished.length > 0 && autoSpeak) {
            void speakAndTrack(
              lang === "hi"
                ? `रिमाइंडर पूरा हुआ: ${finished[0].label}`
                : `Reminder complete: ${finished[0].label}`,
              mode
            );
          }
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [reminders.length, autoSpeak, lang, mode, speakAndTrack]);

  // Clean up all streams, timers, audio contexts on unmount
  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setCamActive(false);
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setScreenActive(false);
  }, []);

  // Pause honestly when browser tab goes to background (no fake background listening)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (isListeningRef.current || listeningSessionWantedRef.current) {
          stopRecognitionOnly();
          setVoiceNotice(
            langRef.current === "hi"
              ? "टैब बैकग्राउंड में जाने पर माइक रोका गया। बैकग्राउंड वेक-वर्ड केवल Android Companion Foreground Service से चलता है।"
              : "Microphone paused while tab is in the background. Background listening requires the Android companion foreground service."
          );
        }
      } else if (
        document.visibilityState === "visible" &&
        listeningSessionWantedRef.current &&
        !isSpeakingRef.current &&
        !isProcessingRef.current &&
        !isListeningRef.current
      ) {
        scheduleForegroundRestart();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stopRecognitionOnly, scheduleForegroundRestart]);

  useEffect(() => {
    preloadBrowserVoices();
    return () => {
      micStartSeqRef.current += 1;
      listeningSessionWantedRef.current = false;
      stopRecognitionOnly();
      stopAllSpeech();
      clearEmotionResetTimer();
      if (permStatusRef.current) {
        permStatusRef.current.onchange = null;
        permStatusRef.current = null;
      }
      stopCamera();
      stopScreenShare();
    };
  }, [stopRecognitionOnly, clearEmotionResetTimer, stopCamera, stopScreenShare]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [conversation.length]);

  // Stops only speech output (used when turning off the Voice Reply checkbox without killing the mic)
  const stopSpeechAudioOnly = useCallback(() => {
    stopAllSpeech();
    setIsPreparingSpeech(false);
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setBlockedAudioRetry(null);
    scheduleIdleEmotionReset(400);
  }, [scheduleIdleEmotionReset]);

  // Full Stop Speaking control: halts audio playback AND completely turns off the microphone & pending restarts
  const stopSpeech = useCallback(() => {
    micStartSeqRef.current += 1;
    listeningSessionWantedRef.current = false;
    setMicPausedForSpeech(false);
    clearRestartTimer();
    stopRecognitionOnly();
    stopAllSpeech();
    setIsPreparingSpeech(false);
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setBlockedAudioRetry(null);
    scheduleIdleEmotionReset(250);
    setVoiceNotice(
      langRef.current === "hi"
        ? "आवाज़ और माइक्रोफ़ोन पूरी तरह बंद किए गए।"
        : "Audio output and microphone stopped completely."
    );
  }, [clearRestartTimer, stopRecognitionOnly, scheduleIdleEmotionReset]);

  const handleRetryBlockedAudio = useCallback(async () => {
    if (!blockedAudioRetry) return;
    unlockAudioPlayback();
    setVoiceError(null);
    if (blockedAudioRetry.dataUrl) {
      isSpeakingRef.current = true;
      setIsSpeaking(true);
      const played = await playAudioDataUrl({
        dataUrl: blockedAudioRetry.dataUrl,
        mode: blockedAudioRetry.mode,
        onStart: () => {
          isSpeakingRef.current = true;
          setIsSpeaking(true);
        },
        onEnd: () => {
          isSpeakingRef.current = false;
          setIsSpeaking(false);
        },
      });
      if (played.played) {
        setBlockedAudioRetry(null);
      } else {
        setVoiceError(played.error || "Unable to play audio clip.");
      }
    } else {
      await speakAndTrack(blockedAudioRetry.text, blockedAudioRetry.mode, {
        voiceIdOverride: blockedAudioRetry.voiceId,
        emotionOverride: blockedAudioRetry.emotion,
      });
    }
  }, [blockedAudioRetry, speakAndTrack]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isProcessingRef.current) return;

      // Prevent accidentally logging or sending explicit PINs/recovery secrets in chat history
      if (
        /\b(my\s+pin\s+(is|:|=)|owner\s+pin\s*(is|:|=)|recovery\s+secret\s*(is|:|=)|asura_owner_(pin|recovery_secret)\s*[:=])\s*\S+/i.test(
          text
        ) ||
        /(मेरा\s*पिन|मालिक\s*पिन|रिकवरी\s*सीक्रेट)\s*(है|:|=)\s*\S+/i.test(text)
      ) {
        setInputText("");
        setSecurityError(
          lang === "hi"
            ? "सुरक्षा कारणों से PIN या रिकवरी सीक्रेट चैट में नहीं सहेजा/भेजा गया। कृपया 'Owner & Security' टैब के सुरक्षित फ़ॉर्म का उपयोग करें।"
            : "For your protection, PINs and recovery secrets are never stored in chat history or sent to chat. Please use the secure form in the Owner & Security tab."
        );
        setTab("security");
        return;
      }

      unlockAudioPlayback();
      // Pause mic while processing & replying to prevent echo loops
      if (isListeningRef.current) {
        stopRecognitionOnly();
      }

      const userMsg: ConversationMessage = {
        id: crypto.randomUUID(),
        role: "user",
        mode,
        text,
        ts: new Date().toISOString(),
        userCueNote: userEmotionCueOptIn ? estimateUncertainUserCue(text) : null,
      };
      setConversation((prev) => [...prev, userMsg].slice(-40));
      setInputText("");
      setInterimTranscript("");
      isProcessingRef.current = true;
      setSending(true);
      clearEmotionResetTimer();
      setCurrentEmotion("thinking");

      let speechToPlay: {
        text: string;
        mode: AssistantMode;
        messageId?: string;
        emotion?: AsuraEmotion;
        voiceIdOverride?: VoicePersonaId;
      } | null = null;

      try {
        const historyPayload = conversation.slice(-8).map((m) => ({
          role: m.role === "user" ? ("user" as const) : ("model" as const),
          text: m.text,
        }));

        const res = await fetch("/api/assistant/converse", {
          method: "POST",
          headers: {
            ...authHeaders(),
            "X-Memory-Owner": getOrCreateMemoryOwnerId(),
          },
          body: JSON.stringify({
            message: text,
            mode,
            voiceId,
            uiLang: lang,
            history: historyPayload,
            personalityConfig: personalityBehavior,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          const errText =
            data?.error ||
            (lang === "hi"
              ? "सर्वर त्रुटि। कृपया पुनः प्रयास करें।"
              : "Unable to reach ASURA right now. Please retry.");
          const errMsg: ConversationMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            mode,
            ts: new Date().toISOString(),
            text: errText,
          };
          setConversation((prev) => [...prev, errMsg].slice(-40));
          speechToPlay = { text: errText, mode };
          return;
        }

        const nextMode: AssistantMode = data.mode === "original" ? "original" : "normal";
        let modeSwitchedVoice: VoicePersonaId = voiceId;
        if (nextMode !== mode) {
          setMode(nextMode);
          const presetProfile =
            nextMode === "original"
              ? profiles.find((p) => p.modeBinding === "original")
              : profiles.find((p) => p.modeBinding === "normal");
          if (presetProfile) {
            modeSwitchedVoice = presetProfile.voiceId;
            setVoiceId(presetProfile.voiceId);
            setAppearanceId(presetProfile.appearanceId);
            setThemeId(presetProfile.themeId);
            setSpeechRate(presetProfile.speechRate);
            setSpeechPitch(presetProfile.speechPitch);
            setSpeechVolume(presetProfile.speechVolume);
            setActiveProfileId(presetProfile.id);
            saveActivePersonaId(presetProfile.id);
          }
        }
        if (data.protectionState) {
          setProtection(data.protectionState);
          if (data.protectionState.locked && ownerToken) {
            setOwnerToken(null);
            setCallerRole("guest");
          }
        }
        if (data.modeChanged) {
          onLog(`ASURA Assistant switched to ${nextMode === "original" ? "Original Form" : "Normal Mode"}`);
        }
        if (data.commandBlocked) {
          onLog(`Blocked unverified admin command: ${data.blockedReason || "restricted"}`);
        }

        const replyEmotion: AsuraEmotion = Boolean(data.protectionTriggered)
          ? "protective"
          : !emotionDetectionEnabled
            ? "idle"
            : isValidEmotion(data.emotion)
              ? data.emotion
              : inferEmotionFromText(data.reply, nextMode, Boolean(data.protectionTriggered));
        setCurrentEmotion(replyEmotion);
        setEmotionHistory((prev) =>
          prev[0] === replyEmotion ? prev : [replyEmotion, ...prev].slice(0, 4)
        );

        const msgId = crypto.randomUUID();
        const replyMsg: ConversationMessage = {
          id: msgId,
          role: "assistant",
          mode: nextMode,
          text: data.reply,
          ts: new Date().toISOString(),
          liveAi: Boolean(data.liveAi),
          modelUsed: data.modelUsed ?? null,
          commandBlocked: Boolean(data.commandBlocked),
          blockedReason: data.blockedReason,
          actionIntent: data.actionIntent ?? null,
          voiceId: modeSwitchedVoice ?? voiceId,
          emotion: replyEmotion,
        };
        setConversation((prev) => [...prev, replyMsg].slice(-40));
        speechToPlay = {
          text: data.reply,
          mode: nextMode,
          messageId: msgId,
          emotion: replyEmotion,
          voiceIdOverride: modeSwitchedVoice,
        };
      } catch {
        const netErrId = crypto.randomUUID();
        const netErrText =
          lang === "hi"
            ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।"
            : "Network error. Please retry.";
        setCurrentEmotion("concern");
        setConversation((prev) => [
          ...prev,
          {
            id: netErrId,
            role: "assistant",
            mode,
            ts: new Date().toISOString(),
            text: netErrText,
            emotion: "concern",
          },
        ]);
        speechToPlay = { text: netErrText, mode, messageId: netErrId, emotion: "concern" };
      } finally {
        isProcessingRef.current = false;
        setSending(false);
      }

      if (speechToPlay && autoSpeak) {
        await speakAndTrack(speechToPlay.text, speechToPlay.mode, {
          messageId: speechToPlay.messageId,
          emotionOverride: speechToPlay.emotion,
          voiceIdOverride: speechToPlay.voiceIdOverride,
        });
      } else {
        scheduleIdleEmotionReset(2600);
        if (
          listeningSessionWantedRef.current &&
          !isSpeakingRef.current &&
          document.visibilityState === "visible"
        ) {
          scheduleForegroundRestart();
        }
      }
    },
    [
      mode,
      voiceId,
      profiles,
      userEmotionCueOptIn,
      conversation,
      authHeaders,
      lang,
      onLog,
      ownerToken,
      autoSpeak,
      clearEmotionResetTimer,
      scheduleIdleEmotionReset,
      stopRecognitionOnly,
      speakAndTrack,
      scheduleForegroundRestart,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    unlockAudioPlayback();
    void sendMessage(inputText);
  };

  const startRecognitionSession = useCallback(
    async (opts?: { skipPermissionProbe?: boolean; initialDelayMs?: number }) => {
      const startSeq = ++micStartSeqRef.current;
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

      if (!window.isSecureContext) {
        listeningSessionWantedRef.current = false;
        setVoiceError(
          langRef.current === "hi"
            ? "माइक्रोफ़ोन के लिए सुरक्षित HTTPS कनेक्शन आवश्यक है।"
            : "Microphone access requires a secure HTTPS connection."
        );
        return;
      }

      if (!SpeechRec) {
        listeningSessionWantedRef.current = false;
        setVoiceError(
          langRef.current === "hi"
            ? "इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है। Android/Desktop पर Chrome या Edge (HTTPS) उपयोग करें, या नीचे टाइप करें।"
            : "Web Speech Recognition is unavailable in this browser. Use Chrome or Edge over HTTPS, or type your message below."
        );
        return;
      }

      // Check Permissions API FIRST so we NEVER open a conflicting dummy getUserMedia stream
      // when permission is already granted (fixes Android Chrome / Windows audio-capture lockup).
      let permissionState: PermissionState | "unknown" = "unknown";
      if (!opts?.skipPermissionProbe && navigator.permissions?.query) {
        try {
          const perm = await navigator.permissions.query({
            name: "microphone" as PermissionName,
          });
          permissionState = perm.state;
          if (permStatusRef.current && permStatusRef.current !== perm) {
            permStatusRef.current.onchange = null;
          }
          permStatusRef.current = perm;
          perm.onchange = () => {
            if (perm.state === "granted") {
              setVoiceError(null);
            } else if (perm.state === "denied") {
              listeningSessionWantedRef.current = false;
              setMicPausedForSpeech(false);
              stopRecognitionOnly();
              setVoiceError(
                langRef.current === "hi"
                  ? "माइक्रोफ़ोन की अनुमति अवरुद्ध कर दी गई है।"
                  : "Microphone permission was revoked in browser settings."
              );
            }
          };
        } catch {
          permissionState = "unknown";
        }
      }

      if (startSeq !== micStartSeqRef.current || !listeningSessionWantedRef.current) {
        return;
      }

      if (permissionState === "denied") {
        listeningSessionWantedRef.current = false;
        setVoiceError(
          langRef.current === "hi"
            ? "माइक्रोफ़ोन की अनुमति अवरुद्ध (Denied) है। ब्राउज़र/फोन सेटिंग्स → Permissions → Microphone में जाकर Allow करें।"
            : "Microphone permission is denied. Enable Microphone access in browser/device site settings and retry."
        );
        return;
      }

      let waitedAfterProbe = false;
      // Only request getUserMedia once when permission is NOT already granted; then release tracks
      // and wait ~320ms for OS/Android audio daemon teardown before opening SpeechRecognition.
      if (!opts?.skipPermissionProbe && permissionState !== "granted" && navigator.mediaDevices?.getUserMedia) {
        try {
          const probeStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          activeProbeStreamRef.current = probeStream;
          if (startSeq !== micStartSeqRef.current || !listeningSessionWantedRef.current) {
            releaseProbeStream();
            return;
          }
          releaseProbeStream();
          await new Promise<void>((resolve) => window.setTimeout(resolve, 320));
          waitedAfterProbe = true;
        } catch (err) {
          releaseProbeStream();
          listeningSessionWantedRef.current = false;
          const name = err instanceof Error ? err.name : "";
          setVoiceError(
            name === "NotAllowedError" || name === "PermissionDeniedError"
              ? langRef.current === "hi"
                ? "माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र में Allow दबाएं या सेटिंग्स से माइक अनुमति चालू करें।"
                : "Microphone permission denied. Allow microphone access in browser settings and retry."
              : name === "NotFoundError" || name === "DevicesNotFoundError"
                ? langRef.current === "hi"
                  ? "कोई माइक्रोफ़ोन डिवाइस नहीं मिला। कृपया माइक या हेडसेट कनेक्ट करें।"
                  : "No microphone device was detected. Connect a microphone or headset and retry."
                : name === "NotReadableError" || name === "TrackStartError"
                  ? langRef.current === "hi"
                    ? "माइक्रोफ़ोन उपलब्ध नहीं है या किसी अन्य ऐप (कॉल, रिकॉर्डर, कैमरा या दूसरा टैब) द्वारा इस्तेमाल किया जा रहा है। उसे बंद करके फिर प्रयास करें।"
                    : "Microphone is unavailable or in use by another app (call, recorder, camera, or another tab). Close it and retry."
                  : langRef.current === "hi"
                    ? `माइक्रोफ़ोन शुरू नहीं हो सका (${name || "error"})। कृपया दोबारा प्रयास करें।`
                    : `Could not access microphone (${err instanceof Error ? err.message : "unknown error"}).`
          );
          return;
        }
      }

      if (opts?.initialDelayMs && !waitedAfterProbe) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, opts.initialDelayMs));
      }

      if (
        startSeq !== micStartSeqRef.current ||
        !listeningSessionWantedRef.current ||
        isSpeakingRef.current ||
        isProcessingRef.current
      ) {
        return;
      }

      stopRecognitionOnly();
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = voiceLangRef.current;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      lastStopReasonRef.current = null;

      rec.onstart = () => {
        if (recognitionRef.current !== rec) return;
        isListeningRef.current = true;
        setMicPausedForSpeech(false);
        restartAttemptsRef.current = 0;
        audioCaptureRetryCountRef.current = 0;
        setIsListening(true);
        setVoiceError(null);
        setVoiceNotice(
          langRef.current === "hi"
            ? `सुन रहा है (${voiceLangRef.current}) — स्पष्ट बोलें। (ब्राउज़र फ़ोरग्राउंड सत्र)`
            : `Listening (${voiceLangRef.current}) — speak naturally. (Foreground browser session)`
        );
      };

      rec.onresult = (event) => {
        if (recognitionRef.current !== rec) return;
        restartAttemptsRef.current = 0;
        let interimText = "";
        const finalSegments: string[] = [];

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim() || "";
          if (!text) continue;
          if (item.isFinal) {
            finalSegments.push(text);
          } else {
            interimText += `${text} `;
          }
        }

        setInterimTranscript(interimText.trim());

        const combinedFinal = finalSegments.join(" ").trim();
        if (combinedFinal) {
          const now = Date.now();
          // Guard against duplicate final emissions on Android Chrome
          if (
            combinedFinal.toLowerCase() === lastFinalSentRef.current.text.toLowerCase() &&
            now - lastFinalSentRef.current.ts < 2500
          ) {
            return;
          }
          lastFinalSentRef.current = { text: combinedFinal, ts: now };
          setInterimTranscript("");
          void sendMessageRef.current(combinedFinal);
        }
      };

      rec.onerror = (ev) => {
        if (recognitionRef.current !== rec) return;
        const code = ev.error || "unknown";
        lastStopReasonRef.current = code;

        if (code === "aborted") {
          return;
        }
        if (code === "no-speech") {
          // Normal quiet pause: onend restarts cleanly without exhausting retry limit
          return;
        }
        if (code === "not-allowed" || code === "service-not-allowed") {
          listeningSessionWantedRef.current = false;
          stopRecognitionOnly();
          setVoiceError(
            langRef.current === "hi"
              ? "माइक्रोफ़ोन की अनुमति अस्वीकृत है। ब्राउज़र/फोन सेटिंग्स में जाकर Microphone अनुमति चालू करें।"
              : `Microphone permission blocked (${code}). Check browser microphone permissions.`
          );
          return;
        }
        if (code === "audio-capture") {
          stopRecognitionOnly();
          // Two gentle backoff retries (550ms, 1100ms) after verifying an audioinput device exists
          if (audioCaptureRetryCountRef.current < 2 && listeningSessionWantedRef.current) {
            const attemptNum = audioCaptureRetryCountRef.current + 1;
            audioCaptureRetryCountRef.current = attemptNum;
            const retryDelay = attemptNum === 1 ? 550 : 1100;
            setVoiceNotice(
              langRef.current === "hi"
                ? `माइक्रोफ़ोन रीसेट हो रहा है (प्रयास ${attemptNum}/2) — कृपया प्रतीक्षा करें...`
                : `Microphone device is resetting (retry ${attemptNum}/2)...`
            );
            void (async () => {
              let hasMicDevice = true;
              if (navigator.mediaDevices?.enumerateDevices) {
                try {
                  const devices = await navigator.mediaDevices.enumerateDevices();
                  hasMicDevice = devices.some((d) => d.kind === "audioinput");
                } catch {
                  hasMicDevice = true;
                }
              }
              if (!hasMicDevice) {
                listeningSessionWantedRef.current = false;
                setMicPausedForSpeech(false);
                setVoiceError(
                  langRef.current === "hi"
                    ? "इस डिवाइस पर कोई माइक्रोफ़ोन नहीं मिला। कृपया माइक या हेडसेट कनेक्ट करें।"
                    : "No microphone input device detected on this device."
                );
                return;
              }
              if (
                listeningSessionWantedRef.current &&
                !isSpeakingRef.current &&
                !isProcessingRef.current &&
                document.visibilityState === "visible"
              ) {
                void startRecognitionRef.current({
                  skipPermissionProbe: true,
                  initialDelayMs: retryDelay,
                });
              }
            })();
            return;
          }
          listeningSessionWantedRef.current = false;
          setMicPausedForSpeech(false);
          audioCaptureRetryCountRef.current = 0;
          setVoiceError(
            langRef.current === "hi"
              ? "माइक्रोफ़ोन उपलब्ध नहीं है या किसी अन्य ऐप (कॉल, रिकॉर्डर, कैमरा या दूसरा ब्राउज़र टैब) द्वारा इस्तेमाल किया जा रहा है। उसे बंद करके 'बोलना शुरू करें' फिर दबाएं।"
              : "Microphone is unavailable or in use by another app (call, recorder, camera, or another tab). Close it and tap Start Speaking again."
          );
          return;
        }
        if (code === "network") {
          setVoiceNotice(
            langRef.current === "hi"
              ? "स्पीच सेवा नेटवर्क त्रुटि — पुनः कनेक्ट करने का प्रयास हो रहा है..."
              : "Speech recognition network interruption — attempting to reconnect..."
          );
          return;
        }
        setVoiceError(
          langRef.current === "hi"
            ? `माइक्रोफ़ोन त्रुटि: ${code}। कृपया दोबारा प्रयास करें।`
            : `Speech recognition error: ${code}.`
        );
      };

      rec.onend = () => {
        if (recognitionRef.current !== rec) return;
        recognitionRef.current = null;
        isListeningRef.current = false;
        setIsListening(false);
        setInterimTranscript("");

        if (
          listeningSessionWantedRef.current &&
          !isSpeakingRef.current &&
          !isProcessingRef.current &&
          document.visibilityState === "visible" &&
          lastStopReasonRef.current !== "audio-capture"
        ) {
          scheduleForegroundRestart(lastStopReasonRef.current || undefined);
        }
      };

      try {
        rec.start();
      } catch (err) {
        recognitionRef.current = null;
        isListeningRef.current = false;
        setIsListening(false);
        const msg = err instanceof Error ? err.message : "Failed to start recognition.";
        const errName = err instanceof Error ? err.name : "";
        if (msg.toLowerCase().includes("already started") || errName === "InvalidStateError") {
          scheduleForegroundRestart("already-started", 350);
        } else {
          listeningSessionWantedRef.current = false;
          setMicPausedForSpeech(false);
          setVoiceError(
            langRef.current === "hi"
              ? `माइक्रोफ़ोन शुरू नहीं हो सका: ${msg}`
              : `Could not start speech recognition: ${msg}`
          );
        }
      }
    },
    [releaseProbeStream, stopRecognitionOnly, scheduleForegroundRestart]
  );

  useEffect(() => {
    startRecognitionRef.current = startRecognitionSession;
  }, [startRecognitionSession]);

  const toggleListening = () => {
    unlockAudioPlayback();
    setVoiceError(null);

    if (listeningSessionWantedRef.current || isListening) {
      micStartSeqRef.current += 1;
      listeningSessionWantedRef.current = false;
      setMicPausedForSpeech(false);
      clearRestartTimer();
      stopRecognitionOnly();
      setVoiceNotice(
        lang === "hi" ? "माइक्रोफ़ोन पूरी तरह बंद किया गया।" : "Microphone stopped completely."
      );
      return;
    }

    // Starting a new foreground listening session cleanly
    stopAllSpeech();
    setIsPreparingSpeech(false);
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setBlockedAudioRetry(null);
    restartAttemptsRef.current = 0;
    audioCaptureRetryCountRef.current = 0;
    listeningSessionWantedRef.current = true;
    void startRecognitionSession({ skipPermissionProbe: false });
  };

  const handleVoiceLangChange = (nextLang: "hi-IN" | "en-IN") => {
    setVoiceLang(nextLang);
    voiceLangRef.current = nextLang;
    if (listeningSessionWantedRef.current && !isSpeakingRef.current && !isProcessingRef.current) {
      stopRecognitionOnly();
      void startRecognitionSession({ skipPermissionProbe: true });
    }
  };

  /* ---------------- Owner Security Handlers ---------------- */
  const handleSetupPin = async (e: FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setSecurityNotice(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/assistant/owner/setup-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: setupPinInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSecurityError((lang === "hi" && data.errorHi) || data.error || "PIN setup failed.");
        return;
      }
      setOwnerToken(data.token);
      setCallerRole("owner");
      setProtection(data.state);
      setSetupPinInput("");
      setSecurityNotice(
        lang === "hi"
          ? "मालिक PIN सुरक्षित रूप से सेट हो गया (15 मिनट का सत्र सक्रिय)।"
          : "Owner PIN configured securely on server (15-minute owner session active)."
      );
      onLog("ASURA Assistant owner PIN configured");
    } catch {
      setSecurityError("Network error while configuring PIN.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPin = async (unlockProtection = false) => {
    setSecurityError(null);
    setSecurityNotice(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/assistant/owner/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: pinInput,
          unlockProtection,
          acousticProfile: lastSample ?? undefined,
        }),
      });
      const data = await res.json();
      if (data.state) setProtection(data.state);
      if (!res.ok || !data.ok) {
        setSecurityError((lang === "hi" && data.errorHi) || data.error || "PIN verification failed.");
        return;
      }
      setOwnerToken(data.token);
      setCallerRole("owner");
      setPinInput("");
      const greeting =
        typeof data.ownerGreeting === "string" && data.ownerGreeting.trim()
          ? data.ownerGreeting.trim()
          : "Welcome back, Boss DHANUK! Main aapka ASURA hoon. Aapka intezaar kar raha tha.";
      const voiceInfo = data.voiceCheck?.checked
        ? ` · Voice similarity: ${data.voiceCheck.similarityScore}%`
        : "";
      setSecurityNotice(
        unlockProtection
          ? `${greeting} (Self-Protection unlocked${voiceInfo})`
          : `${greeting}${voiceInfo}`
      );
      void speakAssistantReply({
        text: greeting,
        mode,
        voiceId,
        emotion: currentEmotion,
        uiLang: lang,
      });
      onLog(
        unlockProtection
          ? "Self-Protection Mode unlocked by Boss DHANUK"
          : "Boss DHANUK verified via Owner PIN"
      );
    } catch {
      setSecurityError("Network error during PIN verification.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOwnerLogout = async () => {
    await fetch("/api/assistant/owner/logout", {
      method: "POST",
      headers: authHeaders(),
    }).catch(() => undefined);
    setOwnerToken(null);
    setCallerRole("guest");
    setSecurityNotice(lang === "hi" ? "मालिक सत्र लॉक कर दिया गया।" : "Owner session locked (now in Guest Mode).");
    void fetchStatus(null);
  };

  const handleRecoverPin = async (e: FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setSecurityNotice(null);

    if (!recoverySecretInput.trim()) {
      setSecurityError(
        lang === "hi" ? "सर्वर रिकवरी सीक्रेट दर्ज करें।" : "Enter your server recovery secret."
      );
      return;
    }
    if (!/^\d{4,12}$/.test(recoveryNewPin)) {
      setSecurityError(
        lang === "hi"
          ? "नया मालिक PIN 4 से 12 अंकों का होना चाहिए।"
          : "New Owner PIN must be 4 to 12 digits."
      );
      return;
    }
    if (recoveryNewPin !== recoveryConfirmPin) {
      setSecurityError(
        lang === "hi" ? "दोनों नए PIN मेल नहीं खा रहे हैं।" : "New PIN and confirmation do not match."
      );
      return;
    }

    setAuthBusy(true);
    try {
      const res = await fetch("/api/assistant/owner/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recoverySecret: recoverySecretInput.trim(),
          newPin: recoveryNewPin,
          unlockProtection: recoveryUnlockProtection,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.state) setProtection(data.state);
      // Always clear recovery secret input immediately after attempt
      setRecoverySecretInput("");

      if (!res.ok || !data.ok) {
        setSecurityError(
          (lang === "hi" && data.errorHi) || data.error || "Owner PIN recovery failed."
        );
        return;
      }

      setRecoveryNewPin("");
      setRecoveryConfirmPin("");
      setRecoveryUnlockProtection(false);
      setShowRecoveryForm(false);

      if (data.token) {
        setOwnerToken(data.token);
        setCallerRole("owner");
      } else {
        setOwnerToken(null);
        setCallerRole("guest");
      }

      setSecurityNotice(
        data.unlockedProtection
          ? lang === "hi"
            ? "नया मालिक PIN सेट हुआ और आत्म-सुरक्षा मोड सुरक्षित रूप से अनलॉक किया गया (15 मिनट का सत्र सक्रिय)।"
            : "New Owner PIN set and Self-Protection Mode unlocked via verified recovery secret (15-minute session active)."
          : data.state?.locked
            ? lang === "hi"
              ? "नया मालिक PIN सेट हो गया। आत्म-सुरक्षा मोड अभी लॉक है—अब अपने नए PIN से सत्यापित व अनलॉक करें।"
              : "New Owner PIN set securely. Self-Protection Mode remains locked—sign in and unlock with your new PIN."
            : lang === "hi"
              ? "नया मालिक PIN सुरक्षित रूप से सेट हो गया और पुराने सत्र रद्द कर दिए गए (15 मिनट का नया सत्र सक्रिय)।"
              : "New Owner PIN set securely and previous sessions were revoked (15-minute owner session active)."
      );
      onLog("ASURA Assistant owner PIN recovered securely via server secret");
    } catch {
      setRecoverySecretInput("");
      setSecurityError(
        lang === "hi"
          ? "रिकवरी के दौरान नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।"
          : "Network error during Owner PIN recovery."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLockProtection = async () => {
    setSecurityError(null);
    try {
      const res = await fetch("/api/assistant/protection/lock", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data?.ok) {
        setProtection(data.state);
        setOwnerToken(null);
        setCallerRole("guest");
        setSecurityNotice(
          lang === "hi"
            ? "आत्म-सुरक्षा मोड सक्रिय। सभी संवेदनशील कार्य लॉक कर दिए गए हैं।"
            : "Self-Protection Mode activated defensively. All sensitive actions are locked."
        );
        onLog("ASURA Self-Protection Mode activated");
      }
    } catch {
      setSecurityError("Failed to activate Self-Protection Mode.");
    }
  };

  const handleAckAlerts = async () => {
    const res = await fetch("/api/assistant/protection/ack-alerts", {
      method: "POST",
      headers: authHeaders(),
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      if (data?.state) setProtection(data.state);
    }
  };

  const handleSampleVoice = async (enroll: boolean) => {
    setSecurityError(null);
    setSecurityNotice(null);
    setSamplingVoice(true);
    try {
      const metrics = await captureAcousticVoiceSample(2400);
      setLastSample(metrics);
      const nextSamples = [...recordedSamples, metrics].slice(-5);
      setRecordedSamples(nextSamples);
      if (enroll && ownerToken) {
        const res = await fetch("/api/assistant/owner/enroll-voice", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ samples: nextSamples }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setSecurityError(data.error || "Voice enrollment failed.");
          return;
        }
        setProtection(data.state);
        setSecurityNotice(
          lang === "hi"
            ? `DHANUK वॉइस संदर्भ सहेजा गया (${data.sampleCount} सैंपल; औसत पिच ~${metrics.avgPitchHz} Hz)। संवेदनशील कार्यों के लिए PIN/बायोमेट्रिक फिर भी अनिवार्य है।`
            : `DHANUK voice reference saved (${data.sampleCount} sample(s); pitch ~${metrics.avgPitchHz} Hz). PIN or biometric remains mandatory for sensitive actions.`
        );
      } else {
        setSecurityNotice(
          lang === "hi"
            ? `वॉइस सैंपल कैप्चर हुआ (~${metrics.avgPitchHz} Hz)। सत्यापन के लिए PIN के साथ सबमिट करें।`
            : `Voice sample captured (~${metrics.avgPitchHz} Hz). It will be compared when you verify with your PIN.`
        );
      }
    } catch (err) {
      setSecurityError(err instanceof Error ? err.message : "Could not capture microphone sample.");
    } finally {
      setSamplingVoice(false);
    }
  };

  const handleResetBiometrics = async () => {
    setSecurityError(null);
    setSecurityNotice(null);
    const res = await fetch("/api/assistant/owner/reset-biometrics", {
      method: "POST",
      headers: authHeaders(),
    }).catch(() => null);
    if (!res?.ok) {
      setSecurityError("Owner PIN verification required to clear enrollment templates.");
      return;
    }
    const data = await res.json();
    if (data?.state) setProtection(data.state);
    setRecordedSamples([]);
    setLastSample(null);
    setSecurityNotice("DHANUK voice and face enrollment templates cleared for fresh re-enrollment.");
  };

  /* ---------------- Camera / Screen Understanding ---------------- */
  const startCamera = async () => {
    setVisionError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVisionError("Camera API unavailable in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 960 } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = stream;
      }
      setCamActive(true);
      onLog("Personal Assistant camera stream started by user");
    } catch (err) {
      setVisionError(err instanceof Error ? err.message : "Camera permission denied.");
    }
  };

  const startScreenShare = async () => {
    setVisionError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setVisionError(
        lang === "hi"
          ? "इस ब्राउज़र में स्क्रीन शेयर उपलब्ध नहीं है (अधिकांश मोबाइल ब्राउज़र इसे ब्लॉक करते हैं; इसके लिए एंड्रॉइड कंपैनियन ऐप चाहिए)।"
          : "Screen sharing is not supported in this browser (most mobile browsers require the Android companion app with MediaProjection)."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => stopScreenShare());
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
      }
      setScreenActive(true);
      onLog("Personal Assistant screen share started by user");
    } catch (err) {
      setVisionError(err instanceof Error ? err.message : "Screen share permission cancelled.");
    }
  };

  const captureAndDescribe = async (sourceType: "camera" | "screen") => {
    const videoEl = sourceType === "camera" ? camVideoRef.current : screenVideoRef.current;
    if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
      setVisionError("No live video frame ready yet. Start the stream first.");
      return;
    }
    setVisionError(null);
    setVisionBusy(true);
    try {
      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight));
      const w = Math.max(1, Math.round(videoEl.videoWidth * scale));
      const h = Math.max(1, Math.round(videoEl.videoHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.drawImage(videoEl, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);

      const res = await fetch("/api/assistant/vision", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          question: visionQuestion,
          sourceType,
          mode,
          uiLang: lang,
          consent: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setVisionError(data.error || "Unable to describe captured frame.");
        return;
      }
      setVisionResult({ source: sourceType, text: data.description, modelUsed: data.modelUsed });
      if (autoSpeak) {
        unlockAudioPlayback();
        void speakAndTrack(data.description, mode);
      }
      onLog(`Described single ${sourceType} frame (not stored)`);
    } catch (err) {
      setVisionError(err instanceof Error ? err.message : "Snapshot analysis failed.");
    } finally {
      setVisionBusy(false);
    }
  };

  const addLocalReminder = (label: string, seconds: number) => {
    const safeSec = Math.max(5, Math.min(7200, seconds));
    setReminders((prev) => [
      {
        id: crypto.randomUUID(),
        label,
        totalSeconds: safeSec,
        endsAt: Date.now() + safeSec * 1000,
        done: false,
      },
      ...prev,
    ]);
    onLog(`Local web reminder started (${safeSec}s)`);
  };

  const isOriginal = mode === "original";
  const activeVoicePreset = getVoicePreset(voiceId);
  const activeAppearancePreset = getAppearancePreset(appearanceId);
  const activeThemePreset = getThemePreset(themeId);
  const activeVoiceProfile = {
    label: activeVoicePreset.name,
    labelHi: activeVoicePreset.nameHi,
    personaTitle: activeAppearancePreset.name,
    personaTitleHi: activeAppearancePreset.nameHi,
    geminiVoice: activeVoicePreset.geminiVoice,
    description: activeVoicePreset.toneHint,
    descriptionHi: activeVoicePreset.toneHintHi,
  };
  const lastAssistantMessage = [...conversation].reverse().find((m) => m.role === "assistant") ?? null;

  const applyProfile = (prof: SavedPersonaProfile) => {
    setActiveProfileId(prof.id);
    saveActivePersonaId(prof.id);
    setVoiceId(prof.voiceId);
    setAppearanceId(prof.appearanceId);
    setThemeId(prof.themeId);
    setSpeechRate(prof.speechRate);
    setSpeechPitch(prof.speechPitch);
    setSpeechVolume(prof.speechVolume);
    setMode(prof.modeBinding);
    onLog(`Activated persona profile: ${prof.name}`);
  };

  const handleCreateCustomProfile = (name: string) => {
    const newProf: SavedPersonaProfile = {
      id: `custom_${Date.now()}`,
      name,
      voiceId,
      appearanceId,
      themeId,
      speechRate,
      speechPitch,
      speechVolume,
      modeBinding: mode,
      isBuiltIn: false,
    };
    const next = [...profiles, newProf];
    setProfiles(next);
    saveCustomPersonaProfiles(next);
    setActiveProfileId(newProf.id);
    saveActivePersonaId(newProf.id);
    onLog(`Created custom persona profile: ${name}`);
  };

  const handleRenameCustomProfile = (id: string, name: string) => {
    const next = profiles.map((p) => (p.id === id && !p.isBuiltIn ? { ...p, name } : p));
    setProfiles(next);
    saveCustomPersonaProfiles(next);
  };

  const handleSaveCurrentToActiveProfile = () => {
    const next = profiles.map((p) =>
      p.id === activeProfileId && !p.isBuiltIn
        ? {
            ...p,
            voiceId,
            appearanceId,
            themeId,
            speechRate,
            speechPitch,
            speechVolume,
            modeBinding: mode,
          }
        : p
    );
    setProfiles(next);
    saveCustomPersonaProfiles(next);
  };

  const handleDeleteCustomProfile = (id: string) => {
    const next = profiles.filter((p) => p.id !== id || p.isBuiltIn);
    setProfiles(next);
    saveCustomPersonaProfiles(next);
    if (activeProfileId === id) {
      applyProfile(next[0]);
    }
  };

  const switchModeKeepingHistory = (targetMode: AssistantMode) => {
    if (targetMode === mode) return;
    unlockAudioPlayback();
    stopAllSpeech();
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setMode(targetMode);

    const matchedProfile =
      targetMode === "original"
        ? profiles.find((p) => p.modeBinding === "original")
        : profiles.find((p) => p.modeBinding === "normal");
    const targetVoiceId: VoicePersonaId = matchedProfile
      ? matchedProfile.voiceId
      : targetMode === "original"
        ? "dark_guardian"
        : "sweet_female";
    if (matchedProfile) {
      applyProfile(matchedProfile);
    } else {
      setVoiceId(targetVoiceId);
      setAppearanceId(targetMode === "original" ? "demon_original" : "loving_companion");
      setThemeId(targetMode === "original" ? "crimson_obsidian" : "sapphire_blush");
      const vp = getVoicePreset(targetVoiceId);
      setSpeechRate(vp.defaultRate);
      setSpeechPitch(vp.defaultPitch);
      setSpeechVolume(vp.defaultVolume);
    }

    setLastSpeechEngine(null);
    setVoiceError(null);
    setCurrentEmotion(targetMode === "original" ? "confidence" : "love");
    setVoiceNotice(
      targetMode === "original"
        ? lang === "hi"
          ? `ओरिजिनल फॉर्म सक्रिय — ${getVoicePreset(targetVoiceId).nameHi} चयनित। बातचीत सुरक्षित है।`
          : `Original Form active — ${getVoicePreset(targetVoiceId).name} selected. Conversation preserved.`
        : lang === "hi"
          ? `नॉर्मल मोड सक्रिय — ${getVoicePreset(targetVoiceId).nameHi} चयनित। बातचीत सुरक्षित है।`
          : `Normal Mode active — ${getVoicePreset(targetVoiceId).name} selected. Conversation preserved.`
    );
    onLog(`Switched Assistant to ${targetMode === "original" ? "Original Form" : "Normal Mode"}`);

    // Immediately switch audible voice on tap when Voice Reply is enabled
    if (autoSpeak) {
      const greeting =
        voiceLangRef.current === "hi-IN"
          ? targetMode === "original"
            ? "ओरिजिनल फॉर्म सक्रिय... मैं असुरा हूँ।"
            : "नमस्ते... नॉर्मल मोड में आपका स्वागत है।"
          : targetMode === "original"
            ? "Original Form active. I am ASURA."
            : "Hello... I am here in Normal Mode.";
      const vp = getVoicePreset(targetVoiceId);
      void speakAndTrack(greeting, targetMode, {
        voiceIdOverride: targetVoiceId,
        emotionOverride: targetMode === "original" ? "confidence" : "love",
        pitchOverride: matchedProfile?.speechPitch ?? vp.defaultPitch,
        rateOverride: matchedProfile?.speechRate ?? vp.defaultRate,
        volumeOverride: matchedProfile?.speechVolume ?? vp.defaultVolume,
      });
    }
  };

  // Unified truthful voice readout synced with real audio playback & mic echo-guard state
  const voiceState: VoiceUiState = isSpeaking
    ? "speaking"
    : sending || isPreparingSpeech
      ? "processing"
      : isListening
        ? "listening"
        : "off";

  const voiceStateLabel =
    voiceState === "listening"
      ? lang === "hi" ? "सुन रहा है (Listening)" : "Listening"
      : voiceState === "processing"
        ? isPreparingSpeech
          ? lang === "hi" ? "आवाज़ तैयार हो रही है..." : "Preparing audio..."
          : lang === "hi" ? "सोच रहा है (Thinking)" : "Thinking"
        : voiceState === "speaking"
          ? lang === "hi" ? "बोल रहा है (Speaking)" : "Speaking"
          : micPausedForSpeech
            ? lang === "hi" ? "उत्तर के लिए माइक विराम" : "Mic paused (echo guard)"
            : lang === "hi" ? "माइक बंद (Microphone Off)" : "Microphone Off";

  const voiceStateTone =
    voiceState === "listening"
      ? "text-emerald-200 border-emerald-400/45 bg-emerald-500/15"
      : voiceState === "processing"
        ? "text-amber-200 border-amber-400/45 bg-amber-500/15"
        : voiceState === "speaking"
          ? isOriginal
            ? "text-orange-200 border-red-400/60 bg-red-600/20"
            : "text-cyan-100 border-cyan-300/55 bg-cyan-500/20"
          : "text-slate-300 border-white/15 bg-white/[0.04]";

  // Driven by the user's selected ThemePreset from Persona Studio
  const shellTheme = activeThemePreset.shellClass;
  const headerSurface = activeThemePreset.headerClass;
  const stageSurface = activeThemePreset.stageClass;
  const transcriptSurface = activeThemePreset.transcriptClass;
  const primaryActionBtn = activeThemePreset.primaryBtnClass;

  const particles = isOriginal
    ? [
        { left: "16%", bottom: "20%", delay: "0s", size: "w-1.5 h-1.5", color: "bg-orange-400/80" },
        { left: "28%", bottom: "14%", delay: "1.1s", size: "w-1 h-1", color: "bg-red-400/85" },
        { left: "72%", bottom: "18%", delay: "0.6s", size: "w-1.5 h-1.5", color: "bg-orange-500/75" },
        { left: "84%", bottom: "26%", delay: "2.0s", size: "w-1 h-1", color: "bg-red-500/80" },
        { left: "44%", bottom: "12%", delay: "2.8s", size: "w-1 h-1", color: "bg-amber-400/70" },
        { left: "58%", bottom: "22%", delay: "1.6s", size: "w-1 h-1", color: "bg-red-400/70" },
      ]
    : [
        { left: "18%", bottom: "22%", delay: "0.2s", size: "w-1.5 h-1.5", color: "bg-cyan-300/75" },
        { left: "32%", bottom: "16%", delay: "1.4s", size: "w-1 h-1", color: "bg-sky-300/75" },
        { left: "69%", bottom: "18%", delay: "0.9s", size: "w-1.5 h-1.5", color: "bg-cyan-200/70" },
        { left: "82%", bottom: "24%", delay: "2.3s", size: "w-1 h-1", color: "bg-blue-300/70" },
        { left: "50%", bottom: "12%", delay: "3.1s", size: "w-1 h-1", color: "bg-sky-200/65" },
      ];

  return (
    <div
      className={`animate-screen-enter rounded-3xl border p-3 sm:p-5 space-y-5 transition-colors duration-500 ${shellTheme}`}
    >
      {/* Header & Honest Hardware Access Indicator Bar */}
      <section className={`rounded-2xl border p-4 sm:p-5 flex flex-col gap-4 transition-colors duration-500 ${headerSurface}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className={`text-[11px] font-mono tracking-wide ${isOriginal ? "text-orange-300" : "text-cyan-300"}`}>
              {isOriginal
                ? lang === "hi" ? "डार्क गार्जियन कमांड सेंटर" : "Dark Guardian Command Center"
                : lang === "hi" ? "स्नेहपूर्ण होलोग्राफिक साथी" : "Holographic Companion Interface"}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5 text-balance">
              {isOriginal
                ? lang === "hi" ? "ASURA · ओरिजिनल फॉर्म" : "ASURA · Original Form"
                : lang === "hi" ? "ASURA पर्सनल वॉइस असिस्टेंट" : "ASURA Personal Voice Assistant"}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300/85 mt-1 max-w-2xl leading-relaxed">
              {isOriginal
                ? lang === "hi"
                  ? `गंभीर, शक्तिशाली रक्षक व्यक्तित्व (${activeVoicePreset.nameHi} · ${activeVoicePreset.geminiVoice}) — पूर्ण सुरक्षा नियंत्रण और लाइव ऑडिट निगरानी के साथ।`
                  : `Dark guardian command mode with ${activeVoicePreset.name} (${activeVoicePreset.geminiVoice}), owner PIN gatekeeping, and live defensive monitoring.`
                : lang === "hi"
                  ? `हिंदी और अंग्रेजी में सक्रिय आवाज़ (${activeVoicePreset.nameHi} · ${activeVoicePreset.geminiVoice}) के साथ प्राकृतिक संवाद — 'ASURAAA, apne asli roop mein aao' बोलकर ओरिजिनल फॉर्म सक्रिय करें।`
                  : `Natural Hindi & English companion voice (${activeVoicePreset.name} · ${activeVoicePreset.geminiVoice}). Say "ASURAAA, apne asli roop mein aao" to unleash Original Form.`}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl border border-white/10 bg-black/30 shrink-0">
            <button
              type="button"
              onClick={() => switchModeKeepingHistory("normal")}
              className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                !isOriginal
                  ? "bg-gradient-to-r from-cyan-400 to-sky-400 text-[#030914] shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {lang === "hi" ? "नॉर्मल मोड" : "Normal Mode"}
            </button>
            <button
              type="button"
              onClick={() => switchModeKeepingHistory("original")}
              className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                isOriginal
                  ? "bg-gradient-to-r from-red-700 to-orange-600 text-white shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {lang === "hi" ? "ओरिजिनल फॉर्म" : "Original Form"}
            </button>
          </div>
        </div>

        {/* Truthful live hardware access & security indicators */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-white/[0.08] text-xs font-mono">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              voiceState === "listening"
                ? "text-emerald-300"
                : voiceState === "processing"
                  ? "text-amber-300"
                  : voiceState === "speaking"
                    ? isOriginal
                      ? "text-orange-300"
                      : "text-cyan-300"
                    : "text-slate-400"
            }`}
          >
            {voiceState === "speaking" ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : voiceState === "listening" ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
            {voiceStateLabel}
          </span>
          <span className={`inline-flex items-center gap-1.5 ${camActive ? "text-amber-300 font-semibold" : "text-slate-400"}`}>
            {camActive ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
            {lang === "hi" ? "कैमरा" : "Camera"}: {camActive ? "LIVE" : "OFF"}
          </span>
          <span className={`inline-flex items-center gap-1.5 ${screenActive ? "text-amber-300 font-semibold" : "text-slate-400"}`}>
            {screenActive ? <Monitor className="w-3.5 h-3.5" /> : <MonitorOff className="w-3.5 h-3.5" />}
            {lang === "hi" ? "स्क्रीन" : "Screen"}: {screenActive ? "SHARING" : "OFF"}
          </span>
          <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
          <span className={`inline-flex items-center gap-1.5 ${callerRole === "owner" ? (isOriginal ? "text-orange-200" : "text-cyan-300") : "text-slate-300"}`}>
            {callerRole === "owner" ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
            {callerRole === "owner"
              ? lang === "hi" ? "सत्यापित मालिक" : "Verified Owner"
              : lang === "hi" ? "अतिथि मोड (एडमिन लॉक)" : "Guest Mode (Admin Locked)"}
          </span>
          <span className={`inline-flex items-center gap-1.5 ${protection.locked ? "text-red-300 font-semibold" : "text-emerald-300"}`}>
            {protection.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            {protection.locked
              ? lang === "hi" ? "आत्म-सुरक्षा: लॉक" : "Self-Protection: LOCKED"
              : lang === "hi" ? "सुरक्षा: सक्रिय" : "Protection: Ready"}
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1" role="tablist" aria-label="Assistant sections">
          {(
            [
              { id: "command", en: "Command Center", hi: "कमांड सेंटर", icon: LayoutDashboard },
              { id: "stage", en: "Voice Assistant", hi: "वॉइस असिस्टेंट", icon: Mic },
              { id: "brain", en: "Brain & Tasks", hi: "ब्रेन व टास्क", icon: Brain },
              { id: "skills", en: "Skills & Lab", hi: "कौशल व लैब", icon: Sparkles },
              { id: "automation", en: "Automation", hi: "ऑटोमेशन", icon: Workflow },
              { id: "smarthome", en: "Smart Home", hi: "स्मार्ट होम", icon: Home },
              { id: "research", en: "Research & Library", hi: "रिसर्च व पुस्तकालय", icon: Search },
              { id: "memory", en: "Memory Center", hi: "मेमोरी सेंटर", icon: Database },
              { id: "studio", en: "Persona Studio", hi: "पर्सोना स्टूडियो", icon: Palette },
              {
                id: "security",
                en: protection.ownerAlertUnread > 0 ? `Owner & Security (${protection.ownerAlertUnread})` : "Owner & Security",
                hi: protection.ownerAlertUnread > 0 ? `मालिक व सुरक्षा (${protection.ownerAlertUnread})` : "मालिक व सुरक्षा",
                icon: ShieldAlert,
              },
              { id: "cyber", en: "Cyber Defense", hi: "साइबर डिफेंस", icon: ShieldCheck },
              { id: "vision", en: "Vision & Actions", hi: "कैमरा व एक्शन", icon: Camera },
              { id: "android", en: "Android Integration", hi: "एंड्रॉइड गाइड", icon: Smartphone },
              { id: "readiness", en: "Readiness", hi: "तैयारी रिपोर्ट", icon: ClipboardCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? isOriginal
                      ? "bg-red-600/25 text-red-50 border border-red-400/50"
                      : "bg-cyan-400/18 text-cyan-50 border border-cyan-300/45"
                    : "text-slate-300 border border-transparent hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {lang === "hi" ? item.hi : item.en}
              </button>
            );
          })}
        </div>
      </section>

      {/* Defensive Self-Protection Active Alert Banner */}
      {protection.locked && (
        <div className="rounded-xl border border-red-500/50 bg-red-600/12 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-red-100">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-200">
                {lang === "hi" ? "आत्म-सुरक्षा मोड सक्रिय (केवल रक्षात्मक लॉकडाउन)" : "Self-Protection Mode Active (Defensive Lockdown)"}
              </p>
              <p className="opacity-90 mt-0.5">
                {lang === "hi" ? protection.reasonHi || protection.reason : protection.reason}
                {protection.lockedAt ? ` · ${formatTime(protection.lockedAt)}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab("security")}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-red-500/25 border border-red-400/45 text-red-50 font-semibold text-xs hover:bg-red-500/35 whitespace-nowrap cursor-pointer"
          >
            {lang === "hi" ? "मालिक PIN से अनलॉक करें" : "Unlock with Owner PIN"}
          </button>
        </div>
      )}

      {/* ---------------- TAB 0: PHASE 10 UNIFIED COMMAND CENTER ---------------- */}
      {tab === "command" && (
        <CommandCenterDashboard
          lang={lang}
          mode={mode}
          onModeChange={(nextMode) => switchModeKeepingHistory(nextMode)}
          voiceId={voiceId}
          onVoiceChange={(nextVoiceId) => setVoiceId(nextVoiceId)}
          emotion={currentEmotion}
          profiles={profiles}
          activeProfileId={activeProfileId}
          onSelectProfile={applyProfile}
          ownerToken={ownerToken}
          callerRole={callerRole}
          browserMicPerm={browserMicPerm}
          browserCamPerm={browserCamPerm}
          camActive={camActive}
          screenActive={screenActive}
          androidSnapshot={androidSnapshot}
          onNavigateTab={(nextTab) => setTab(nextTab)}
          onNavigateScreen={onNavigateScreen}
          onLog={onLog}
        />
      )}

      {/* ---------------- TAB 1: VOICE ASSISTANT STAGE ---------------- */}
      {tab === "stage" && (
        <div className="space-y-5">
          {/* Original Form Real Futuristic Monitoring Bar (zero fake telemetry!) */}
          {isOriginal && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-red-600/30 bg-[#120407]/90 px-4 py-3">
                <p className="text-[11px] text-red-300/80">{lang === "hi" ? "सक्रिय आवाज़ प्रोफ़ाइल" : "Active Voice Profile"}</p>
                <p className="font-semibold text-white mt-0.5 font-mono truncate">
                  {activeVoicePreset.geminiVoice} · {activeVoicePreset.gender === "male" ? "Male" : activeVoicePreset.gender === "female" ? "Female" : "Neutral"}
                </p>
              </div>
              <div className="rounded-xl border border-red-600/30 bg-[#120407]/90 px-4 py-3">
                <p className="text-[11px] text-red-300/80">{lang === "hi" ? "स्वामित्व अधिकार" : "Authorization Gate"}</p>
                <p className={`font-semibold mt-0.5 truncate ${callerRole === "owner" ? "text-emerald-300" : "text-amber-300"}`}>
                  {callerRole === "owner" ? "Owner Verified" : "Guest (Admin Locked)"}
                </p>
              </div>
              <div className="rounded-xl border border-red-600/30 bg-[#120407]/90 px-4 py-3">
                <p className="text-[11px] text-red-300/80">{lang === "hi" ? "सुरक्षा अलर्ट" : "Security Alerts"}</p>
                <p className={`font-semibold mt-0.5 font-mono tabular-nums ${protection.ownerAlertUnread > 0 ? "text-orange-300" : "text-slate-100"}`}>
                  {protection.ownerAlertUnread} unread · {protection.events.length} logged
                </p>
              </div>
              <div className="rounded-xl border border-red-600/30 bg-[#120407]/90 px-4 py-3">
                <p className="text-[11px] text-red-300/80">{lang === "hi" ? "आत्म-सुरक्षा स्थिति" : "Self-Protection"}</p>
                <p className={`font-semibold mt-0.5 ${protection.locked ? "text-red-300" : "text-emerald-300"}`}>
                  {protection.locked ? "LOCKDOWN ACTIVE" : "Defensive Ready"}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left: Cinematic Animated AI Presence / Dark Guardian Core */}
            <section className={`lg:col-span-5 relative overflow-hidden rounded-2xl border p-5 sm:p-6 flex flex-col items-center justify-between gap-5 transition-colors duration-500 ${stageSurface}`}>
              {/* Subtle ambient floating particles (compositor-only) */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {particles.map((p, idx) => (
                  <span
                    key={idx}
                    className={`absolute rounded-full asura-particle ${p.size} ${p.color}`}
                    style={{ left: p.left, bottom: p.bottom, animationDelay: p.delay }}
                  />
                ))}
              </div>

              <div className="relative z-10 w-full flex items-center justify-between gap-2 text-xs text-slate-300">
                <span className="font-semibold text-white truncate">
                  {lang === "hi" ? activeVoiceProfile.personaTitleHi : activeVoiceProfile.personaTitle}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-semibold shrink-0 ${voiceStateTone}`}
                >
                  {voiceState === "speaking" ? (
                    <Volume2 className="w-3 h-3" />
                  ) : voiceState === "listening" ? (
                    <Mic className="w-3 h-3" />
                  ) : (
                    <MicOff className="w-3 h-3" />
                  )}
                  {voiceStateLabel}
                </span>
              </div>

              {/* Live Animated Multi-Appearance Avatar & Expressive Emotion Engine */}
              <div className="relative z-10 w-full flex flex-col items-center justify-center my-1 gap-2">
                <AsuraAvatarStage
                  appearance={activeAppearancePreset}
                  emotion={protection.locked ? "protective" : currentEmotion}
                  isSpeaking={isSpeaking}
                  isListening={isListening}
                  isThinking={sending || isPreparingSpeech}
                  size="lg"
                  lang={lang}
                />
                {emotionHistory.length > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono text-slate-400">
                    {emotionHistory.slice(0, 4).map((eh, idx) => {
                      const meta = EMOTIONS[eh] ?? EMOTIONS.idle;
                      return (
                        <span
                          key={`${eh}_${idx}`}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                            idx === 0
                              ? "border-white/25 bg-white/10 text-white"
                              : "border-white/[0.08] bg-black/25 text-slate-400"
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: meta.auraHex }}
                          />
                          {lang === "hi" ? meta.labelHi.split(" ")[0] : meta.label.split(" ")[0]}
                        </span>
                      );
                    })}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setTab("studio")}
                  className="text-[11px] font-medium text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  {lang === "hi"
                    ? "पर्सोना स्टूडियो में आवाज़, रूप और थीम बदलें"
                    : "Customize voice, appearance & theme in Persona Studio"}
                </button>
              </div>

              {/* Distinct Voice Profile & Live Speech Diagnostics */}
              <div className="relative z-10 w-full space-y-2 text-center">
                <p className="text-sm font-semibold text-white">
                  {lang === "hi" ? activeVoiceProfile.labelHi : activeVoiceProfile.label}
                </p>
                <p className="text-xs text-slate-300/85 leading-relaxed">
                  {lang === "hi" ? activeVoiceProfile.descriptionHi : activeVoiceProfile.description}
                </p>
                <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {ttsConfigured === false || ttsCooldownActive
                    ? lang === "hi"
                      ? `Browser TTS Fallback${ttsCooldownActive ? " (Gemini 429 कोटा सीमा)" : ""}`
                      : `Browser TTS fallback${ttsCooldownActive ? " (Gemini 429 quota)" : ""}`
                    : `Gemini ${activeVoiceProfile.geminiVoice}`}{" "}
                  · {voiceLang}
                  {lastSpeechEngine ? ` · ${lastSpeechEngine}` : ""}
                </p>
                {ttsCooldownActive && (
                  <button
                    type="button"
                    onClick={() => {
                      resetTtsQuotaCooldown();
                      setTtsCooldownActive(false);
                      unlockAudioPlayback();
                      const sample =
                        voiceLang === "hi-IN"
                          ? isOriginal
                            ? "ओरिजिनल फॉर्म... आवाज़ पुनः जांची जा रही है।"
                            : "नमस्ते... आवाज़ पुनः जांची जा रही है।"
                          : isOriginal
                            ? "Original Form. Checking Gemini voice."
                            : "Hello. Checking Gemini voice.";
                      void speakAndTrack(sample, mode, { bypassCooldown: true });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {lang === "hi" ? "Gemini TTS पुनः जांचें" : "Retry Gemini TTS"}
                  </button>
                )}

                {/* Live interim speech transcript preview */}
                {interimTranscript && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-1.5 text-xs text-emerald-100 text-left">
                    <span className="font-mono text-[10px] tracking-wide text-emerald-300 mr-1.5">
                      {lang === "hi" ? "सुन रहा:" : "Heard:"}
                    </span>
                    {interimTranscript}
                  </div>
                )}

                {/* Visible Mic & Audio Error / Autoplay Recovery Banner */}
                {voiceError && (
                  <div className="rounded-xl border border-red-500/45 bg-red-600/15 px-3 py-2 text-xs text-red-100 text-left space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                      <span>{voiceError}</span>
                    </div>
                    {blockedAudioRetry && (
                      <button
                        type="button"
                        onClick={() => void handleRetryBlockedAudio()}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#00d4ff] text-[#050509] font-semibold text-xs cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {lang === "hi" ? "ऑडियो चलाएं" : "Play Audio"}
                      </button>
                    )}
                  </div>
                )}

                {!voiceError && voiceNotice && (
                  <p className="text-[11px] text-slate-200 bg-black/30 border border-white/12 rounded-lg px-2.5 py-1.5 leading-snug">
                    {voiceNotice}
                  </p>
                )}
              </div>

              {/* Primary Voice Controls: Start Speaking, Stop Speaking & Replay */}
              <div className="relative z-10 w-full flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={toggleListening}
                    className={`min-h-[46px] flex-1 min-w-[148px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition cursor-pointer ${primaryActionBtn}`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {isListening
                      ? lang === "hi" ? "सुनना बंद करें" : "Stop Listening"
                      : lang === "hi" ? "बोलना शुरू करें" : "Start Speaking"}
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeech}
                    className={`min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                      isSpeaking
                        ? "border-red-400/70 bg-red-600/25 text-red-50 hover:bg-red-600/35"
                        : "border-white/15 bg-black/30 text-slate-200 hover:border-white/30"
                    }`}
                  >
                    <VolumeX className="w-4 h-4" />
                    {lang === "hi" ? "बोलना रोकें" : "Stop Speaking"}
                  </button>
                  {lastAssistantMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback();
                        const replayVoiceId = lastAssistantMessage.voiceId ?? voiceId;
                        void speakAndTrack(lastAssistantMessage.text, lastAssistantMessage.mode, {
                          messageId: lastAssistantMessage.id,
                          voiceIdOverride: replayVoiceId,
                          emotionOverride: lastAssistantMessage.emotion,
                          cachedAudioDataUrl:
                            lastAssistantMessage.mode === mode &&
                            replayVoiceId === (lastAssistantMessage.voiceId ?? voiceId)
                              ? lastAssistantMessage.audioDataUrl
                              : undefined,
                        });
                      }}
                      className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-white/15 bg-black/30 text-slate-200 hover:border-white/30 text-xs font-semibold transition whitespace-nowrap cursor-pointer"
                      title={lang === "hi" ? "अंतिम उत्तर दोबारा सुनें" : "Replay last reply"}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {lang === "hi" ? "दोबारा" : "Replay"}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <div className="flex items-center gap-1 p-0.5 rounded-md border border-white/10 bg-black/30">
                    <button
                      type="button"
                      onClick={() => handleVoiceLangChange("hi-IN")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        voiceLang === "hi-IN" ? "bg-white/15 text-white" : "text-slate-400"
                      }`}
                    >
                      हिंदी (hi-IN)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoiceLangChange("en-IN")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        voiceLang === "en-IN" ? "bg-white/15 text-white" : "text-slate-400"
                      }`}
                    >
                      English (en-IN)
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback();
                        const vp = getVoicePreset(voiceId);
                        const sample =
                          voiceLang === "hi-IN"
                            ? vp.modeBinding === "original"
                              ? `ओरिजिनल फॉर्म... ${vp.nameHi} सक्रिय है। मैं पूरी शक्ति से रक्षक मोड में तैयार हूँ।`
                              : `नमस्ते... मैं आपकी असुरा हूँ। ${vp.nameHi} स्पष्ट रूप से काम कर रही है।`
                            : vp.modeBinding === "original"
                              ? `I am ASURA. ${vp.name} voice profile is active and standing watch.`
                              : `Hello... I am your ASURA. Testing ${vp.name} voice profile.`;
                        void speakAndTrack(sample, vp.modeBinding, {
                          voiceIdOverride: voiceId,
                          emotionOverride: vp.modeBinding === "original" ? "confidence" : "love",
                        });
                      }}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
                        isOriginal
                          ? "text-orange-300 hover:text-orange-200"
                          : "text-cyan-300 hover:text-cyan-200"
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {lang === "hi" ? "आवाज़ जांचें" : "Test Voice"}
                    </button>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
                      <input
                        type="checkbox"
                        checked={autoSpeak}
                        onChange={(e) => {
                          setAutoSpeak(e.target.checked);
                          if (!e.target.checked) stopSpeechAudioOnly();
                        }}
                        className={isOriginal ? "accent-red-500" : "accent-cyan-400"}
                      />
                      {lang === "hi" ? "आवाज़ में बोलें" : "Voice reply"}
                    </label>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400/80 text-center leading-snug">
                  {lang === "hi"
                    ? "ब्राउज़र में सुनना केवल इस टैब के खुले रहने पर चलता है। बैकग्राउंड 'Hey ASURA' के लिए Android Companion Foreground Service चाहिए।"
                    : "Web listening works only while this tab stays open. Background 'Hey ASURA' wake-word requires the Android companion foreground service."}
                </p>
              </div>
            </section>

            {/* Right: Mode-Themed Live Transcript & Security Feed */}
            <section className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 flex flex-col gap-4 min-h-[480px] transition-colors duration-500 ${transcriptSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {isOriginal
                      ? lang === "hi" ? "कमांड लॉग व संवाद" : "Command Channel & Transcript"
                      : lang === "hi" ? "संवाद ट्रांसक्रिप्ट" : "Voice & Text Conversation"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === "hi"
                      ? "मोड बदलने से बातचीत का इतिहास कभी नहीं मिटता।"
                      : "Switching modes immediately updates the theme and voice while preserving full chat history."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLockProtection}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-600/12 text-red-100 text-xs font-medium hover:bg-red-600/22 cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {lang === "hi" ? "लॉक डाउन" : "Self-Protection Lock"}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1 max-h-[360px]">
                {conversation.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-white/10 text-white"
                          : msg.commandBlocked
                            ? "border border-amber-500/40 bg-amber-500/10 text-amber-100"
                            : msg.mode === "original"
                              ? "border border-red-500/40 bg-red-950/50 text-red-50"
                              : "border border-cyan-400/30 bg-[#08203c]/80 text-cyan-50"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      {msg.role === "user" && msg.userCueNote && (
                        <p className="mt-1 text-[10px] text-slate-300/70 font-mono">
                          {lang === "hi"
                            ? `अनिश्चित टेक्स्ट संकेत: ${msg.userCueNote.labelHi}`
                            : `Uncertain text cue: ${msg.userCueNote.label}`}
                        </p>
                      )}
                      {msg.role === "assistant" && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-[11px] text-slate-300/80 font-mono">
                          <span>{msg.mode === "original" ? "Original Form" : "Normal Mode"}</span>
                          {msg.emotion && EMOTIONS[msg.emotion] && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: EMOTIONS[msg.emotion].auraHex }}>
                                {lang === "hi" ? EMOTIONS[msg.emotion].labelHi : EMOTIONS[msg.emotion].label}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{msg.liveAi ? `LIVE Gemini (${msg.modelUsed})` : "Local / Mode Handler"}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatTime(msg.ts)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              unlockAudioPlayback();
                              void speakAndTrack(msg.text, msg.mode, {
                                messageId: msg.id,
                                voiceIdOverride: msg.voiceId ?? voiceId,
                                cachedAudioDataUrl: msg.audioDataUrl,
                                emotionOverride: msg.emotion,
                              });
                            }}
                            className={`inline-flex items-center gap-1 cursor-pointer min-h-[28px] ${
                              msg.mode === "original"
                                ? "text-orange-300 hover:text-orange-200"
                                : "text-cyan-300 hover:text-cyan-200"
                            }`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            {msg.audioDataUrl
                              ? lang === "hi" ? "दोबारा सुनें" : "Replay"
                              : lang === "hi" ? "सुनें" : "Play"}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Honest Android Action Intent Preview */}
                    {msg.actionIntent && (
                      <div className="max-w-[92%] rounded-xl border border-purple-500/30 bg-[#100d1d] p-3 text-xs space-y-1.5 text-slate-200">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-purple-200 inline-flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5" />
                            {lang === "hi" ? msg.actionIntent.labelHi : msg.actionIntent.label}
                          </span>
                          <span className="font-mono text-[10px] text-amber-300">
                            {androidSnapshot?.connected
                              ? lang === "hi"
                                ? "Android ब्रिज तैयार"
                                : "Android Bridge Ready"
                              : "Web Preview Only · Android Companion Required"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono">
                          API: {msg.actionIntent.androidApi} · Permission: {msg.actionIntent.androidPermission}
                        </p>
                        {msg.actionIntent.requiresConfirmation && (
                          <p className="text-[11px] text-amber-200 font-medium">
                            {lang === "hi"
                              ? "पुष्टि आवश्यक: कॉल या संदेश कभी चुपचाप नहीं भेजा जाएगा।"
                              : "Confirmation required: calls and messages are never executed silently."}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {msg.actionIntent.webLocalTimerSeconds && (
                            <button
                              type="button"
                              onClick={() =>
                                addLocalReminder(
                                  msg.actionIntent!.label,
                                  msg.actionIntent!.webLocalTimerSeconds!
                                )
                              }
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#00d4ff]/15 border border-[#00d4ff]/35 text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/25 cursor-pointer"
                            >
                              <Timer className="w-3.5 h-3.5" />
                              {lang === "hi" ? "ब्राउज़र टाइमर अभी शुरू करें" : "Start Local Browser Timer"}
                            </button>
                          )}
                          {androidSnapshot?.connected &&
                            msg.actionIntent.actionType !== "battery_status" &&
                            msg.actionIntent.actionType !== "open_camera" &&
                            msg.actionIntent.actionType !== "set_reminder" && (
                              <button
                                type="button"
                                onClick={() => {
                                  const intent = msg.actionIntent!;
                                  const res = sendAndroidCommand({
                                    actionType: intent.actionType as Parameters<typeof sendAndroidCommand>[0]["actionType"],
                                    target: intent.target,
                                    message: typeof intent.parameters.draft === "string" ? intent.parameters.draft : undefined,
                                    enabled: intent.parameters.enabled === "true",
                                    hour: typeof intent.parameters.hour === "number" ? intent.parameters.hour : undefined,
                                    minute: typeof intent.parameters.minute === "number" ? intent.parameters.minute : undefined,
                                    seconds: typeof intent.parameters.durationSeconds === "number" ? intent.parameters.durationSeconds : undefined,
                                    label: intent.label,
                                    requiresOwner: false,
                                  });
                                  setAndroidBridgeFeedback(
                                    res.ok
                                      ? res.message || (lang === "hi" ? "Android पुष्टि/कमांड शुरू।" : "Android command dispatched.")
                                      : res.error || (lang === "hi" ? "कमांड अस्वीकृत।" : "Command blocked.")
                                  );
                                }}
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-500/20 border border-purple-400/40 text-purple-100 text-xs font-medium hover:bg-purple-500/30 cursor-pointer"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                                {msg.actionIntent.requiresConfirmation
                                  ? lang === "hi"
                                    ? "पुष्टि के साथ चलाएं"
                                    : "Confirm on Android"
                                  : lang === "hi"
                                    ? "Android पर चलाएं"
                                    : "Run on Android"}
                              </button>
                            )}
                          {androidSnapshot?.connected && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = sendAndroidCommand({ actionType: "stop_automation" });
                                setAndroidBridgeFeedback(
                                  res.ok
                                    ? lang === "hi"
                                      ? "आपातकालीन Stop Automation सक्रिय।"
                                      : "Emergency Stop Automation activated."
                                    : res.error || "Stop failed."
                                );
                              }}
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-500/15 border border-red-400/40 text-red-200 text-xs font-medium hover:bg-red-500/25 cursor-pointer"
                            >
                              {lang === "hi" ? "Stop Automation" : "Stop Automation"}
                            </button>
                          )}
                        </div>
                        {androidSnapshot?.connected && androidBridgeFeedback && (
                          <p className="text-[11px] text-cyan-200 font-mono">{androidBridgeFeedback}</p>
                        )}
                      </div>
                    )}
                </div>
              ))}
              {sending && (
                <div className="text-xs text-slate-400 font-mono">
                  {lang === "hi" ? "ASURA सोच रहा है..." : "ASURA is responding..."}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Voice/Mode Trigger Buttons */}
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/[0.07]">
              {[
                { label: "Hello ASURA", value: "Hello ASURA" },
                { label: "ASURAAA, asli roop!", value: "ASURAAA, apne asli roop mein aao" },
                { label: "YouTube kholo", value: "ASURA, YouTube kholo." },
                { label: "Alarm lagao", value: "ASURA, alarm lagao." },
                { label: "Wi-Fi settings", value: "ASURA, Wi-Fi settings kholo." },
                { label: "Flashlight on", value: "ASURA, flashlight on karo." },
                { label: "Battery status", value: "ASURA, battery status batao." },
                { label: "Timer 1 min", value: "Remind me in 1 minute" },
                { label: "Show security logs", value: "Show security logs" },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => void sendMessage(chip.value)}
                  disabled={sending}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 text-xs hover:border-[#00d4ff]/40 hover:text-white transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  lang === "hi"
                    ? "हिंदी, Hinglish या English में बोलें या लिखें..."
                    : "Type or speak in Hindi, Hinglish, or English..."
                }
                className="flex-1 min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl font-semibold text-sm transition cursor-pointer disabled:opacity-45 ${primaryActionBtn}`}
              >
                <Send className="w-4 h-4" />
                {lang === "hi" ? "भेजें" : "Send"}
              </button>
            </form>
          </section>
          </div>
        </div>
      )}

      {/* ---------------- TAB: PERSONA STUDIO (VOICES, APPEARANCES, THEMES & EMOTIONS) ---------------- */}
      {tab === "studio" && (
        <PersonaStudio
          lang={lang}
          voiceLang={voiceLang}
          profiles={profiles}
          activeProfileId={activeProfileId}
          voiceId={voiceId}
          appearanceId={appearanceId}
          themeId={themeId}
          speechRate={speechRate}
          speechPitch={speechPitch}
          speechVolume={speechVolume}
          isSpeaking={isSpeaking}
          ttsConfigured={ttsConfigured}
          userEmotionCueOptIn={userEmotionCueOptIn}
          manualVoiceOverrides={manualVoiceOverrides}
          voiceTestResults={voiceTestResults}
          onSelectProfile={applyProfile}
          onChangeVoice={(id) => {
            setVoiceId(id);
            const vp = getVoicePreset(id);
            setSpeechRate(vp.defaultRate);
            setSpeechPitch(vp.defaultPitch);
            setSpeechVolume(vp.defaultVolume);
          }}
          onChangeManualVoice={(vid, uri) => {
            saveManualVoiceOverride(vid, uri);
            setManualVoiceOverrides((prev) => {
              const next = { ...prev };
              if (uri && uri.trim()) next[vid] = uri.trim();
              else delete next[vid];
              return next;
            });
          }}
          onChangeAppearance={(id) => {
            setAppearanceId(id);
            const ap = getAppearancePreset(id);
            setMode(ap.modeBinding);
          }}
          onChangeTheme={(id) => setThemeId(id)}
          onChangeSpeechRate={setSpeechRate}
          onChangeSpeechPitch={setSpeechPitch}
          onChangeSpeechVolume={setSpeechVolume}
          onCreateProfile={handleCreateCustomProfile}
          onRenameProfile={handleRenameCustomProfile}
          onSaveCurrentToProfile={handleSaveCurrentToActiveProfile}
          onDeleteProfile={handleDeleteCustomProfile}
          onPreviewVoice={(id, opts) => {
            unlockAudioPlayback();
            const vp = getVoicePreset(id);
            const sample =
              voiceLang === "hi-IN"
                ? vp.modeBinding === "original"
                  ? `मैं असुरा हूँ... ${vp.nameHi} सक्रिय है।`
                  : `नमस्ते... मैं आपकी असुरा हूँ। ${vp.nameHi} तैयार है।`
                : vp.modeBinding === "original"
                  ? `I am ASURA. ${vp.name} is active and standing watch.`
                  : `Hello... I am ASURA. Previewing ${vp.name}.`;
            void speakAndTrack(sample, vp.modeBinding, {
              voiceIdOverride: id,
              pitchOverride: id === voiceId ? speechPitch : vp.defaultPitch,
              rateOverride: id === voiceId ? speechRate : vp.defaultRate,
              volumeOverride: id === voiceId ? speechVolume : vp.defaultVolume,
              bypassCooldown: opts?.bypassCooldown,
              emotionOverride: vp.modeBinding === "original" ? "confidence" : "love",
            });
          }}
          onStopPreview={stopSpeechAudioOnly}
          onToggleUserEmotionCue={(enabled) => {
            setUserEmotionCueOptIn(enabled);
            saveUserEmotionCueOptIn(enabled);
          }}
          emotionDetectionEnabled={emotionDetectionEnabled}
          onToggleEmotionDetection={(enabled) => {
            setEmotionDetectionEnabled(enabled);
            saveEmotionDetectionEnabled(enabled);
            if (!enabled && !protection.locked) {
              setCurrentEmotion("idle");
            }
          }}
        />
      )}

      {/* ---------------- TAB 2: OWNER VERIFICATION & SELF-PROTECTION ---------------- */}
      {tab === "security" && (
        <div className="space-y-5">
          {/* Step 5: Owner Enrollment Dashboard (Owner, Voice, Face, Last Verification, Auth) */}
          <section className="rounded-2xl border border-cyan-400/30 bg-[#0b0c14]/95 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#00d4ff]" />
                  {lang === "hi"
                    ? `मालिक नामांकन डैशबोर्ड — ${protection.ownerIdentity?.name || "DHANUK"}`
                    : `Owner Enrollment Dashboard — ${protection.ownerIdentity?.name || "DHANUK"}`}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {protection.ownerIdentity?.role || "Creator, Master and Administrator"} · {protection.ownerIdentity?.title || "ASURA'S BOSS"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="min-h-[42px] px-5 rounded-xl bg-[#00d4ff] text-[#050509] font-bold text-xs sm:text-sm hover:brightness-110 transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-lg shadow-cyan-500/20"
              >
                <Fingerprint className="w-4 h-4" />
                {lang === "hi"
                  ? `${protection.ownerIdentity?.name || "DHANUK"} के रूप में रजिस्टर करें`
                  : `Register as ${protection.ownerIdentity?.name || "DHANUK"}`}
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Owner</p>
                <p className="font-bold text-white mt-0.5">{protection.ownerIdentity?.name || "DHANUK"}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Voice Enrollment</p>
                <p className={`font-semibold mt-0.5 ${protection.voiceProfileEnrolled ? "text-emerald-300" : "text-amber-300"}`}>
                  {protection.voiceProfileEnrolled
                    ? `Complete (${protection.voiceSampleCount ?? 0}/5)`
                    : "Pending"}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Face Enrollment</p>
                <p className={`font-semibold mt-0.5 ${protection.faceProfileEnrolled ? "text-emerald-300" : "text-amber-300"}`}>
                  {protection.faceProfileEnrolled ? "Complete" : "Pending (SDK)"}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Last Verification</p>
                <p className="font-mono text-[11px] text-slate-100 mt-0.5 truncate">
                  {protection.lastVerificationAt ? formatTime(protection.lastVerificationAt) : "Not yet"}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5 col-span-2 md:col-span-1">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Owner Auth</p>
                <p className={`font-semibold mt-0.5 ${callerRole === "owner" ? "text-emerald-300" : "text-amber-300"}`}>
                  {callerRole === "owner" ? "Verified" : "Not Verified"}
                </p>
              </div>
            </div>
          </section>

          {/* Security Dashboard Overview Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#0b0c14]/90 px-4 py-3">
              <p className="text-[11px] text-slate-400">
                {lang === "hi" ? "मालिक सत्यापन" : "Owner Verification"}
              </p>
              <p className={`font-semibold mt-0.5 ${callerRole === "owner" ? "text-emerald-300" : "text-amber-300"}`}>
                {callerRole === "owner"
                  ? lang === "hi" ? "सत्यापित मालिक" : "Verified Owner"
                  : lang === "hi" ? "अतिथि (सीमित)" : "Guest (Admin Locked)"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0b0c14]/90 px-4 py-3">
              <p className="text-[11px] text-slate-400">
                {lang === "hi" ? "आत्म-सुरक्षा मोड" : "Protection Mode"}
              </p>
              <p className={`font-semibold mt-0.5 ${protection.locked ? "text-red-300" : "text-emerald-300"}`}>
                {protection.locked
                  ? lang === "hi" ? "लॉक डाउन सक्रिय" : "LOCKDOWN ACTIVE"
                  : lang === "hi" ? "रक्षात्मक तैयार" : "Defensive Ready"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0b0c14]/90 px-4 py-3">
              <p className="text-[11px] text-slate-400">
                {lang === "hi" ? "सुरक्षा अलर्ट" : "Security Alerts"}
              </p>
              <p className={`font-semibold mt-0.5 font-mono tabular-nums ${protection.ownerAlertUnread > 0 ? "text-orange-300" : "text-slate-100"}`}>
                {protection.ownerAlertUnread} unread · {protection.events.length} logged
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0b0c14]/90 px-4 py-3">
              <p className="text-[11px] text-slate-400">
                {lang === "hi" ? "संदिग्ध गतिविधि / सत्र" : "Threat Burst / Sessions"}
              </p>
              <p className="font-semibold mt-0.5 font-mono tabular-nums text-slate-100">
                {protection.suspiciousBurstCount ?? 0}/4 · {protection.activeOwnerSessions ?? (callerRole === "owner" ? 1 : 0)} active
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#00d4ff]" />
                  {lang === "hi" ? "मालिक सत्यापन (PIN व बायोमेट्रिक)" : "Owner Verification (PIN & Voice)"}
                </h3>
                <span className="text-xs font-mono text-slate-400">
                  {protection.pinMode === "env"
                    ? protection.pinOverriddenByRecovery
                      ? "Env PIN (Recovered)"
                      : "Env PIN"
                    : protection.pinMode === "claimed"
                      ? "Claimed PIN"
                      : "Unclaimed"}
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {lang === "hi"
                  ? "कोई भी व्यक्ति सामान्य बातचीत कर सकता है, पर एडमिन या संवेदनशील निर्देश केवल सर्वर-सत्यापित मालिक PIN के बाद ही चलते हैं। सत्र टोकन केवल मेमोरी में रहता है (localStorage नहीं)।"
                  : "Anyone may speak with ASURA normally, but administrator or sensitive actions strictly require server-verified owner PIN confirmation. Session tokens live in memory only."}
              </p>

              {securityNotice && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{securityNotice}</span>
                </div>
              )}
              {securityError && (
                <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-100 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{securityError}</span>
                </div>
              )}

              {!protection.pinConfigured ? (
                <form onSubmit={handleSetupPin} className="space-y-3 pt-2 border-t border-white/[0.08]">
                  <label className="block text-xs font-medium text-slate-200">
                    {lang === "hi"
                      ? "पहली बार मालिक PIN सेट करें (4–12 अंक):"
                      : "First-run setup: Create Owner PIN (4–12 digits):"}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,12}"
                    value={setupPinInput}
                    onChange={(e) => setSetupPinInput(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    placeholder="Enter 4–12 digit PIN"
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 font-mono text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <button
                    type="submit"
                    disabled={authBusy || setupPinInput.length < 4}
                    className="min-h-[44px] px-4 rounded-xl bg-[#00d4ff] text-[#050509] font-semibold text-sm disabled:opacity-45 cursor-pointer"
                  >
                    {lang === "hi" ? "PIN सेट और सत्यापित करें" : "Set & Verify Owner PIN"}
                  </button>
                </form>
              ) : callerRole === "owner" && !protection.locked ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 space-y-3">
                  <p className="text-sm font-semibold text-emerald-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    {lang === "hi" ? "सत्यापित मालिक सत्र सक्रिय है" : "Verified Owner Session Active"}
                  </p>
                  <p className="text-xs text-slate-300">
                    {lang === "hi"
                      ? "आप अब प्रमाणीकरण इतिहास व सुरक्षा लॉग देख सकते हैं, वॉइस संदर्भ सहेज सकते हैं, और अलर्ट क्लियर कर सकते हैं।"
                      : "You can inspect authentication history & security logs, enroll an acoustic voice reference, and mark alerts reviewed."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleOwnerLogout}
                      className="min-h-[40px] px-4 rounded-xl border border-white/15 bg-white/[0.05] text-slate-200 text-xs font-semibold hover:border-white/30 cursor-pointer"
                    >
                      {lang === "hi" ? "अतिथि मोड में लॉक करें" : "Lock Back to Guest Mode"}
                    </button>
                    <button
                      type="button"
                      onClick={handleLockProtection}
                      className="min-h-[40px] px-4 rounded-xl border border-red-500/40 bg-red-500/15 text-red-200 text-xs font-semibold hover:bg-red-500/25 cursor-pointer"
                    >
                      {lang === "hi" ? "आत्म-सुरक्षा लॉक चालू करें" : "Activate Self-Protection Lock"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                  <label className="block text-xs font-medium text-slate-200">
                    {protection.locked
                      ? lang === "hi" ? "आत्म-सुरक्षा अनलॉक करने हेतु मालिक PIN दर्ज करें:" : "Enter Owner PIN to unlock Self-Protection Mode:"
                      : lang === "hi" ? "मालिक PIN दर्ज करें:" : "Enter Owner PIN to unlock admin commands:"}
                  </label>
                  <input
                    ref={pinInputRef}
                    type="password"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    placeholder="••••"
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 font-mono text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={authBusy || pinInput.length < 4 || protection.lockoutRemainingSec > 0}
                      onClick={() => void handleVerifyPin(protection.locked)}
                      className="min-h-[42px] px-4 rounded-xl bg-[#00d4ff] text-[#050509] font-semibold text-sm disabled:opacity-45 cursor-pointer"
                    >
                      {protection.locked
                        ? lang === "hi" ? "सत्यापित व अनलॉक करें" : "Verify & Unlock"
                        : lang === "hi" ? "मालिक सत्यापित करें" : "Verify Owner"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecoveryForm((prev) => !prev);
                        setSecurityError(null);
                        setSecurityNotice(null);
                      }}
                      className="min-h-[38px] text-xs font-medium text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                    >
                      {showRecoveryForm
                        ? lang === "hi" ? "रिकवरी बंद करें" : "Hide Recovery"
                        : lang === "hi" ? "मालिक PIN भूल गए?" : "Forgot Owner PIN?"}
                    </button>
                  </div>

                  {showRecoveryForm && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-amber-200">
                          {lang === "hi"
                            ? "सर्वर-आधारित मालिक PIN रिकवरी"
                            : "Secure Owner PIN Recovery"}
                        </p>
                        <span className="font-mono text-[10px] text-slate-300">
                          {protection.recoveryConfigured ? "Secret Configured" : "Not Configured"}
                        </span>
                      </div>

                      {!protection.recoveryConfigured ? (
                        <div className="space-y-2 text-slate-200 leading-relaxed">
                          <p>
                            {lang === "hi"
                              ? "रिकवरी सुरक्षा के लिए बंद है क्योंकि सर्वर पर ASURA_OWNER_RECOVERY_SECRET सेट नहीं है (कोई फ्रंटएंड बायपास उपलब्ध नहीं है)।"
                              : "Recovery is locked because ASURA_OWNER_RECOVERY_SECRET (12+ characters) is not configured in server secrets. No frontend bypass exists."}
                          </p>
                          <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                            <li>
                              {lang === "hi"
                                ? "AI Studio में Settings → Secrets खोलें।"
                                : "Open AI Studio Settings → Secrets."}
                            </li>
                            <li>
                              {lang === "hi"
                                ? "ASURA_OWNER_RECOVERY_SECRET नाम से एक मजबूत सीक्रेट (कम से कम 12 अक्षर) जोड़ें।"
                                : "Add ASURA_OWNER_RECOVERY_SECRET with a strong random value (12+ characters)."}
                            </li>
                            <li>
                              {lang === "hi"
                                ? "वैकल्पिक रूप से आप सीधे ASURA_OWNER_PIN Secret बदलकर ऐप को रीस्टार्ट कर सकते हैं।"
                                : "Or update ASURA_OWNER_PIN directly in Secrets and restart the app."}
                            </li>
                            <li>
                              {lang === "hi"
                                ? "ऐप रीस्टार्ट होने पर इस पैनल से नया PIN सेट करें।"
                                : "After restart, return here to verify your recovery secret and set a new PIN."}
                            </li>
                          </ol>
                        </div>
                      ) : (
                        <form onSubmit={handleRecoverPin} className="space-y-2.5">
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {lang === "hi"
                              ? "AI Studio Secrets में सेट किया गया ASURA_OWNER_RECOVERY_SECRET दर्ज करें। 3 गलत प्रयासों पर रिकवरी 5 मिनट के लिए लॉक होगी और आत्म-सुरक्षा मोड सक्रिय होगा।"
                              : "Enter the ASURA_OWNER_RECOVERY_SECRET stored in AI Studio Secrets. 3 failed attempts lock recovery for 5 minutes and trigger Self-Protection Mode."}
                          </p>
                          {(protection.recoveryLockoutRemainingSec ?? 0) > 0 && (
                            <p className="text-[11px] font-mono text-red-300">
                              {lang === "hi"
                                ? `रिकवरी लॉक शेष समय: ${protection.recoveryLockoutRemainingSec}s`
                                : `Recovery locked for ${protection.recoveryLockoutRemainingSec}s`}
                            </p>
                          )}
                          <input
                            type="password"
                            autoComplete="off"
                            value={recoverySecretInput}
                            onChange={(e) => setRecoverySecretInput(e.target.value)}
                            placeholder={
                              lang === "hi"
                                ? "सर्वर रिकवरी सीक्रेट दर्ज करें"
                                : "Server recovery secret"
                            }
                            className="w-full min-h-[42px] rounded-lg border border-white/15 bg-[#05060b] px-3.5 font-mono text-xs text-white focus:outline-none focus:border-amber-400"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="password"
                              inputMode="numeric"
                              autoComplete="new-password"
                              value={recoveryNewPin}
                              onChange={(e) =>
                                setRecoveryNewPin(e.target.value.replace(/\D/g, "").slice(0, 12))
                              }
                              placeholder={
                                lang === "hi" ? "नया PIN (4–12 अंक)" : "New PIN (4–12 digits)"
                              }
                              className="w-full min-h-[42px] rounded-lg border border-white/15 bg-[#05060b] px-3.5 font-mono text-xs text-white focus:outline-none focus:border-[#00d4ff]"
                            />
                            <input
                              type="password"
                              inputMode="numeric"
                              autoComplete="new-password"
                              value={recoveryConfirmPin}
                              onChange={(e) =>
                                setRecoveryConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 12))
                              }
                              placeholder={
                                lang === "hi" ? "नए PIN की पुष्टि करें" : "Confirm new PIN"
                              }
                              className="w-full min-h-[42px] rounded-lg border border-white/15 bg-[#05060b] px-3.5 font-mono text-xs text-white focus:outline-none focus:border-[#00d4ff]"
                            />
                          </div>
                          {protection.locked && (
                            <label className="flex items-start gap-2 text-[11px] text-slate-200 cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={recoveryUnlockProtection}
                                onChange={(e) => setRecoveryUnlockProtection(e.target.checked)}
                                className="mt-0.5 accent-amber-400"
                              />
                              <span>
                                {lang === "hi"
                                  ? "रिकवरी सीक्रेट सत्यापित होने के बाद आत्म-सुरक्षा मोड भी अनलॉक करें"
                                  : "Also unlock Self-Protection Mode after verifying recovery secret"}
                              </span>
                            </label>
                          )}
                          <button
                            type="submit"
                            disabled={
                              authBusy ||
                              (protection.recoveryLockoutRemainingSec ?? 0) > 0 ||
                              !recoverySecretInput.trim() ||
                              recoveryNewPin.length < 4 ||
                              recoveryConfirmPin.length < 4
                            }
                            className="min-h-[40px] px-4 rounded-lg bg-amber-400 text-[#050509] font-semibold text-xs hover:brightness-110 disabled:opacity-45 cursor-pointer"
                          >
                            {lang === "hi"
                              ? "सत्यापित करें और नया PIN सेट करें"
                              : "Verify Secret & Set New PIN"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Permanent DHANUK Master Identity + Dual Recognition (Voice + Face) */}
              <div className="pt-3 border-t border-white/[0.08] space-y-2.5 text-xs">
                <div className="rounded-xl border border-cyan-400/30 bg-cyan-950/20 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white tracking-wide">
                      {protection.ownerIdentity?.name || "DHANUK"} · {protection.ownerIdentity?.title || "ASURA'S BOSS"}
                    </span>
                    <span className="font-mono text-[10px] text-cyan-200 uppercase">Permanent · Locked</span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Role: {protection.ownerIdentity?.role || "Creator, Master and Administrator"} — cannot be modified by other users.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-purple-300" />
                    {lang === "hi" ? "DHANUK मल्टी-सैंपल वॉइस नामांकन" : "DHANUK Multi-Sample Voice Enrollment"}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {protection.voiceProfileEnrolled
                      ? `Enrolled (${protection.voiceSampleCount ?? 1}/5)`
                      : "Not enrolled"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {lang === "hi"
                    ? "अधिक सटीकता के लिए 2–5 वॉइस सैंपल रिकॉर्ड करें (कच्ची ऑडियो अपलोड नहीं होती)। वेब पर यह सहायक पिच/टोन तुलना है—पूर्ण पहचान नहीं; संवेदनशील निर्देशों के लिए PIN या Android बायोमेट्रिक अनिवार्य है।"
                    : "Record 2–5 voice samples for DHANUK (zero raw audio uploaded). Web acoustic metrics are auxiliary—never standalone proof of identity; PIN or Android biometric stays mandatory for sensitive commands."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={samplingVoice}
                    onClick={() => void handleSampleVoice(callerRole === "owner")}
                    className="min-h-[38px] px-3.5 rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 text-xs font-medium hover:border-[#00d4ff]/45 cursor-pointer disabled:opacity-50"
                  >
                    {samplingVoice
                      ? lang === "hi" ? "2.4 सेकंड रिकॉर्ड हो रहा है..." : "Sampling 2.4s..."
                      : callerRole === "owner"
                        ? lang === "hi"
                          ? `वॉइस सैंपल जोड़ें (${recordedSamples.length}/5)`
                          : `Record & Save Sample (${recordedSamples.length}/5)`
                        : lang === "hi" ? "वॉइस सैंपल मापें" : "Capture Check Sample"}
                  </button>
                  {callerRole === "owner" && (protection.voiceProfileEnrolled || protection.faceProfileEnrolled) && (
                    <button
                      type="button"
                      onClick={() => void handleResetBiometrics()}
                      className="min-h-[38px] px-3 rounded-lg border border-red-400/35 bg-red-500/10 text-red-100 text-xs font-medium cursor-pointer"
                    >
                      {lang === "hi" ? "पुनः नामांकन (रीसेट)" : "Reset for Re-Enrollment"}
                    </button>
                  )}
                </div>

                <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[11px] text-slate-300 space-y-1">
                  <p className="font-semibold text-white">
                    Face Recognition & Dual Verification ({protection.faceProfileEnrolled ? `Enrolled (${protection.faceSampleCount})` : "Needs Android SDK"})
                  </p>
                  <p className="text-slate-400">
                    {lang === "hi"
                      ? "वेब प्रीव्यू में न्यूरल फेस-आईडी SDK नहीं है (कोई नकली पहचान नहीं)। Android CameraX + ML Kit / MobileFaceNet स्कैफ़ोल्ड /android-companion/AsuraFaceEnrollManager.kt में तैयार है; कभी गुप्त कैमरा निगरानी नहीं।"
                      : "Web preview has no neural face-ID SDK (zero fake matching). Consented Android CameraX + ML Kit/MobileFaceNet scaffold is prepared in /android-companion/AsuraFaceEnrollManager.kt — never activates camera secretly."}
                  </p>
                </div>

                <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-1">
                  <Fingerprint className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>
                    {lang === "hi" ? "डिवाइस बायोमेट्रिक (WebAuthn): " : "Device Biometric (WebAuthn): "}
                    {biometricAvailable
                      ? "Platform authenticator available (BiometricPrompt on Android companion)"
                      : "Not detected in this browser — using server-verified PIN"}
                  </span>
                </p>
              </div>
            </section>

            {/* Defensive Self-Protection Alerts & Audit Log */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-300" />
                  {lang === "hi" ? "आत्म-सुरक्षा और गतिविधि लॉग" : "Security Alerts & Audit Log"}
                </h3>
                {callerRole === "owner" && protection.ownerAlertUnread > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleAckAlerts()}
                    className="min-h-[34px] px-3 rounded-lg border border-cyan-400/40 bg-cyan-500/10 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                  >
                    {lang === "hi" ? "अलर्ट समीक्षा व साफ़ करें" : "Review & Clear Unread"}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1 p-0.5 rounded-lg border border-white/10 bg-black/35">
                  {(["all", "alerts", "suspicious"] as const).map((flt) => (
                    <button
                      key={flt}
                      type="button"
                      onClick={() => setSecurityLogFilter(flt)}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition ${
                        securityLogFilter === flt
                          ? "bg-white/15 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {flt === "all"
                        ? lang === "hi" ? "सभी" : "All"
                        : flt === "alerts"
                          ? lang === "hi" ? "अलर्ट" : "Alerts"
                          : lang === "hi" ? "संदिग्ध" : "Suspicious"}
                    </button>
                  ))}
                </div>
                {protection.lastAlertsReviewedAt && (
                  <span className="font-mono text-slate-400">
                    {lang === "hi" ? "समीक्षा: " : "Reviewed: "}
                    {formatTime(protection.lastAlertsReviewedAt)}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {lang === "hi"
                  ? "आत्म-सुरक्षा मोड केवल रक्षात्मक है: संदिग्ध प्रयास दर्ज करता है, मालिक को सचेत करता है और संवेदनशील कार्य लॉक करता है। अलर्ट साफ़ करने से पूरा ऑडिट इतिहास कभी नहीं मिटता।"
                  : "Strictly defensive: records suspicious attempts, alerts the owner, and locks sensitive actions. Clearing unread alerts preserves the complete audit log."}
              </p>

              <div className="flex-1 max-h-[300px] overflow-y-auto space-y-2 pr-1">
                {(() => {
                  const filtered = protection.events.filter((ev) => {
                    if (securityLogFilter === "alerts") return ev.severity === "alert" || ev.severity === "warn";
                    if (securityLogFilter === "suspicious") {
                      return (
                        ev.eventType === "suspicious_api_activity" ||
                        ev.eventType === "unauthorized_settings_change" ||
                        ev.eventType === "unauthorized_command" ||
                        ev.eventType === "pin_failed" ||
                        ev.eventType === "recovery_failed" ||
                        ev.eventType === "voice_mismatch"
                      );
                    }
                    return true;
                  });
                  if (filtered.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 py-8 text-center">
                        {lang === "hi" ? "इस फ़िल्टर में कोई सुरक्षा घटना नहीं मिली।" : "No security events match this filter yet."}
                      </p>
                    );
                  }
                  return filtered.map((ev) => (
                    <div
                      key={ev.id}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                        ev.severity === "alert"
                          ? "border-red-500/35 bg-red-500/10 text-red-100"
                          : ev.severity === "warn"
                            ? "border-amber-500/35 bg-amber-500/10 text-amber-100"
                            : "border-white/10 bg-[#05060b]/80 text-slate-200"
                      }`}
                    >
                      <p className="font-medium leading-snug">{lang === "hi" ? ev.messageHi : ev.message}</p>
                      <p className="font-mono text-[10px] opacity-75">
                        {ev.actor} · {ev.eventType} · {formatTime(ev.ts)}
                      </p>
                    </div>
                  ));
                })()}
              </div>
              {callerRole !== "owner" && (
                <p className="text-[11px] text-amber-300/90">
                  {lang === "hi"
                    ? "पूर्ण सुरक्षा लॉग और प्रमाणीकरण इतिहास देखने के लिए बाईं ओर मालिक PIN सत्यापित करें।"
                    : "Verify Owner PIN on the left to unlock the full audit log and authentication history."}
                </p>
              )}
            </section>
          </div>

          {/* Dedicated Authentication History Panel */}
          <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                {lang === "hi" ? "प्रमाणीकरण इतिहास (Authentication History)" : "Authentication History"}
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                {callerRole === "owner"
                  ? `${protection.authHistory?.length ?? 0} entries`
                  : lang === "hi" ? "मालिक सत्यापन आवश्यक" : "Owner verification required"}
              </span>
            </div>
            {callerRole !== "owner" ? (
              <p className="text-xs text-slate-400">
                {lang === "hi"
                  ? "PIN लॉगिन, विफल प्रयास, रिकवरी और लॉगआउट का विवरण गोपनीय है और केवल सत्यापित मालिक को दिखाया जाता है।"
                  : "PIN verifications, failed attempts, recoveries, and lockouts are protected and visible only to the verified owner."}
              </p>
            ) : (protection.authHistory ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === "hi" ? "अभी तक कोई प्रमाणीकरण रिकॉर्ड नहीं।" : "No authentication records yet in this session."}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
                {(protection.authHistory ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border px-3 py-2 text-xs space-y-0.5 ${
                      ev.severity === "alert"
                        ? "border-red-500/30 bg-red-500/[0.08] text-red-100"
                        : ev.severity === "warn"
                          ? "border-amber-500/30 bg-amber-500/[0.08] text-amber-100"
                          : "border-white/10 bg-[#05060b]/75 text-slate-200"
                    }`}
                  >
                    <p className="font-medium leading-snug">{lang === "hi" ? ev.messageHi : ev.message}</p>
                    <p className="font-mono text-[10px] opacity-75">
                      {ev.eventType} · {ev.actor} · {formatTime(ev.ts)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <OwnerEnrollmentWizard
            open={wizardOpen}
            lang={lang}
            ownerName={protection.ownerIdentity?.name || "DHANUK"}
            callerRole={callerRole}
            ownerToken={ownerToken}
            protectionLocked={protection.locked}
            voiceEnrolled={protection.voiceProfileEnrolled}
            voiceSampleCount={protection.voiceSampleCount ?? 0}
            faceEnrolled={Boolean(protection.faceProfileEnrolled)}
            lastVerificationAt={protection.lastVerificationAt ?? null}
            lastVerificationOutcome={protection.lastVerificationOutcome ?? "unverified"}
            onClose={() => setWizardOpen(false)}
            onStateUpdated={(nextState) => {
              if (nextState && typeof nextState === "object") {
                setProtection(nextState as ProtectionState);
              }
            }}
            onRequestPinFallback={() => {
              window.setTimeout(() => pinInputRef.current?.focus(), 60);
            }}
          />
        </div>
      )}

      {/* ---------------- TAB 3: PHASE 8 ADVANCED VISION, SCREEN & ACTIONS ---------------- */}
      {tab === "vision" && (
        <div className="space-y-5">
          <VisionIntelligenceCenter
            lang={lang}
            mode={mode}
            voiceId={voiceId}
            ownerToken={ownerToken}
            callerRole={callerRole}
          />

          {/* Active Local Reminders & Honest Capability Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Timer className="w-4 h-4 text-[#00d4ff]" />
                  {lang === "hi" ? "स्थानीय वेब रिमाइंडर (केवल इस टैब में)" : "Local Browser Reminders (Active Tab Only)"}
                </h4>
                <button
                  type="button"
                  onClick={() => addLocalReminder(lang === "hi" ? "त्वरित 30s जांच" : "Quick 30s check-in", 30)}
                  className="text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  + 30s test
                </button>
              </div>
              {reminders.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {lang === "hi"
                    ? "कोई स्थानीय रिमाइंडर सक्रिय नहीं है। 'Remind me in 1 minute' बोलकर या ऊपर बटन से जोड़ें।"
                    : "No active timers. Say \"Remind me in 1 minute\" or add a test timer above."}
                </p>
              ) : (
                <div className="space-y-2">
                  {reminders.map((rem) => {
                    const leftSec = Math.max(0, Math.ceil((rem.endsAt - nowTick) / 1000));
                    return (
                      <div
                        key={rem.id}
                        className="rounded-xl border border-white/10 bg-[#05060b] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-slate-100 truncate">{rem.label}</p>
                          <p className={`font-mono tabular-nums ${rem.done ? "text-emerald-300" : "text-cyan-300"}`}>
                            {rem.done ? "Completed" : formatCountdown(leftSec)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReminders((prev) => prev.filter((item) => item.id !== rem.id))}
                          aria-label="Delete reminder"
                          className="p-1.5 text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
              <h4 className="text-sm font-semibold text-white">
                {lang === "hi" ? "वेब बनाम एंड्रॉइड क्षमता पारदर्शिता" : "Web vs. Android Device-Control Status"}
              </h4>
              {[
                { feature: "Hindi & English voice conversation", status: "Available (Web + Gemini)" },
                { feature: "Normal Mode & Original Form voices", status: "Available (Gemini TTS + Fallback)" },
                { feature: "Owner PIN & Self-Protection lock", status: "Available (Server scrypt)" },
                { feature: 'Background wake word "Hey ASURA"', status: "Android Companion Required" },
                { feature: "Open installed apps / OS alarms", status: "Web Preview Only (Android Required)" },
                { feature: "Background screen reading", status: "Android MediaProjection Required" },
              ].map((row) => (
                <div
                  key={row.feature}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] last:border-b-0"
                >
                  <span className="text-slate-300">{row.feature}</span>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      row.status.startsWith("Available") ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}

      {/* ---------------- TAB: ADVANCED AI BRAIN, MEMORY & TASK CENTER ---------------- */}
      {tab === "brain" && (
        <BrainCommandCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
          behavior={personalityBehavior}
          onBehaviorChange={setPersonalityBehavior}
        />
      )}

      {/* ---------------- TAB: PHASE 11 ADVANCED LEARNING & SKILL EXPANSION ---------------- */}
      {tab === "skills" && (
        <SkillsCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB: PHASE 13 DEFENSIVE CYBERSECURITY INTELLIGENCE ---------------- */}
      {tab === "cyber" && (
        <CyberDefenseCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB: PHASE 14 SMART HOME & DEVICE ECOSYSTEM ---------------- */}
      {tab === "smarthome" && (
        <SmartHomeCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB: PHASE 15 FINAL READINESS DASHBOARD ---------------- */}
      {tab === "readiness" && (
        <ReadinessDashboard
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
        />
      )}

      {/* ---------------- TAB: PHASE 6 AUTOMATION & SMART TASK EXECUTION ---------------- */}
      {tab === "automation" && (
        <AutomationCenter
          lang={lang}
          mode={mode}
          voiceId={voiceId}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB: PHASE 7 KNOWLEDGE & RESEARCH INTELLIGENCE ENGINE ---------------- */}
      {tab === "research" && (
        <ResearchCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB: PHASE 9 ADVANCED MEMORY & PERSONAL INTELLIGENCE ---------------- */}
      {tab === "memory" && (
        <MemoryControlCenter
          lang={lang}
          mode={mode}
          ownerToken={ownerToken}
          callerRole={callerRole}
        />
      )}

      {/* ---------------- TAB 4: ANDROID COMPANION CONNECTION DASHBOARD ---------------- */}
      {tab === "android" && (() => {
        const dashboardItems = buildConnectionDashboardItems({
          androidSnapshot,
          browserMicPerm,
          browserCamPerm,
          browserScreenActive: screenActive,
          browserCamActive: camActive,
          ownerVerified: callerRole === "owner",
          pinConfigured: protection.pinConfigured,
          protectionLocked: protection.locked,
        });

        const badgeClass = (badge: AndroidStatusBadge) => {
          if (badge === "Ready") {
            return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
          }
          if (badge === "Permission Required") {
            return "border-amber-400/40 bg-amber-500/15 text-amber-200";
          }
          if (badge === "Not Tested") {
            return "border-cyan-400/40 bg-cyan-500/15 text-cyan-200";
          }
          return "border-slate-400/35 bg-slate-500/15 text-slate-200";
        };

        const bridgeConnected = Boolean(androidSnapshot?.connected);

        return (
          <section className="space-y-4 text-sm text-slate-300">
            {/* Top Header & Honest Mode Banner */}
            <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-[#00d4ff]" />
                    {lang === "hi"
                      ? "एंड्रॉइड कंपैनियन कनेक्शन स्थिति डैशबोर्ड"
                      : "Android Companion Connection Status Dashboard"}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {lang === "hi"
                      ? "यह डैशबोर्ड केवल वास्तविक ब्राउज़र और Android ब्रिज स्थिति दिखाता है। वेब प्रीव्यू में कोई भी Android फ़ीचर नक़ली रूप से सक्रिय नहीं दिखाया जाता।"
                      : "Displays real browser permissions and live Android bridge telemetry only. Android capabilities are never simulated inside the web preview."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAndroidBridgeFeedback(null);
                    void refreshAndroidStatus();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {lang === "hi" ? "स्थिति रिफ्रेश करें" : "Refresh Status"}
                </button>
              </div>

              {/* 6-Item Connection Status Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {dashboardItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-[#05060b] p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-white leading-snug">
                        {lang === "hi" ? item.titleHi : item.titleEn}
                      </p>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium ${badgeClass(item.badge)}`}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      {lang === "hi" ? item.detailHi : item.detailEn}
                    </p>
                  </div>
                ))}
              </div>

              {/* Live Bridge Controls (Strictly honest when disconnected) */}
              <div className="rounded-xl border border-white/10 bg-[#05060b] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-100 flex items-center gap-2">
                    <BatteryCharging className="w-4 h-4 text-emerald-300" />
                    {lang === "hi" ? "नेटिव Android नियंत्रण (केवल जुड़े ऐप पर)" : "Native Android Bridge Controls"}
                  </p>
                  {bridgeConnected && androidBattery?.available ? (
                    <p className="font-mono text-[11px] text-emerald-300">
                      Battery: {androidBattery.levelPercent}% {androidBattery.charging ? "(Charging)" : "(On Battery)"}
                      {androidBattery.plugType ? ` · ${androidBattery.plugType}` : ""}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      {bridgeConnected
                        ? androidBattery?.error || "Connected — battery reading pending."
                        : lang === "hi"
                          ? "ब्राउज़र में निष्क्रिय। /android-companion/ ऐप इंस्टॉल होने पर सक्रिय होगा।"
                          : "Disabled in web browser. Activates only when loaded inside the native /android-companion/ APK."}
                    </p>
                  )}
                  {androidBridgeFeedback && (
                    <p className="font-mono text-[11px] text-cyan-200">{androidBridgeFeedback}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!bridgeConnected}
                    onClick={() => {
                      const res = readAndroidBattery();
                      setAndroidBattery(res);
                      setAndroidBridgeFeedback(
                        res.available ? `Battery: ${res.levelPercent}%` : res.error || "Unavailable"
                      );
                    }}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {lang === "hi" ? "बैटरी पढ़ें" : "Read Battery"}
                  </button>
                  <button
                    type="button"
                    disabled={!bridgeConnected}
                    onClick={() => {
                      const res = sendAndroidCommand({
                        actionType: androidSnapshot?.wakeWordServiceActive
                          ? "stop_wake_service"
                          : "start_wake_service",
                      });
                      setAndroidBridgeFeedback(res.ok ? res.message || "Updated" : res.error || "Failed");
                    }}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {androidSnapshot?.wakeWordServiceActive
                      ? lang === "hi"
                        ? "वेक वर्ड रोकें"
                        : "Stop Wake Service"
                      : lang === "hi"
                        ? "वेक वर्ड शुरू करें"
                        : "Start Wake Service"}
                  </button>
                  <button
                    type="button"
                    disabled={!bridgeConnected}
                    onClick={() => {
                      const res = requestAndroidBiometricPrompt();
                      setAndroidBridgeFeedback(res.ok ? "Biometric prompt requested" : res.error || "Unavailable");
                    }}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {lang === "hi" ? "बायोमेट्रिक जाँच" : "Test Biometric"}
                  </button>
                </div>
              </div>
            </div>

            {/* Architecture, Permissions & Honesty Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3 text-xs">
                <h4 className="text-sm font-semibold text-white">
                  {lang === "hi" ? "Kotlin कंपैनियन मॉड्यूल (/android-companion/)" : "Supported Official Android APIs"}
                </h4>
                <div className="divide-y divide-white/[0.06]">
                  {[
                    {
                      cmd: "Open installed apps",
                      api: "PackageManager + <queries> allowlist",
                      status: "Needs Android App" as AndroidStatusBadge,
                    },
                    {
                      cmd: "Make phone calls (user confirms)",
                      api: "Intent.ACTION_DIAL (no CALL_PHONE)",
                      status: "Needs Android App" as AndroidStatusBadge,
                    },
                    {
                      cmd: "Set alarms & reminders",
                      api: "AlarmClock.ACTION_SET_ALARM + WorkManager",
                      status: "Needs Android App" as AndroidStatusBadge,
                    },
                    {
                      cmd: "Battery & device status",
                      api: "BatteryManager / ACTION_BATTERY_CHANGED",
                      status: bridgeConnected ? ("Ready" as AndroidStatusBadge) : ("Needs Android App" as AndroidStatusBadge),
                    },
                    {
                      cmd: "Permitted system settings",
                      api: "Wi-Fi, Bluetooth, Sound, Battery Intents",
                      status: "Needs Android App" as AndroidStatusBadge,
                    },
                    {
                      cmd: "Background \"Hey ASURA\" wake word",
                      api: "FOREGROUND_SERVICE_MICROPHONE + Porcupine/openWakeWord",
                      status: "Not Tested" as AndroidStatusBadge,
                    },
                    {
                      cmd: "Opt-in Accessibility Service",
                      api: "canRetrieveWindowContent=false, canPerformGestures=false",
                      status: "Not Tested" as AndroidStatusBadge,
                    },
                  ].map((row) => (
                    <div key={row.cmd} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-slate-100 font-medium">{row.cmd}</p>
                        <p className="font-mono text-[10px] text-slate-400 truncate">{row.api}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] ${badgeClass(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3 text-xs">
                <h4 className="text-sm font-semibold text-white">
                  {lang === "hi" ? "Android Studio सेटअप व पारदर्शिता नोट" : "Android Studio Setup & Safety Transparency"}
                </h4>
                <div className="rounded-xl border border-white/10 bg-[#05060b] p-3.5 space-y-2 leading-relaxed text-slate-300">
                  <p>
                    <span className="font-semibold text-cyan-300">1. Build Requirement:</span> Open{" "}
                    <code className="font-mono text-cyan-200">/android-companion/</code> in Android Studio (JDK 17, SDK 35), set{" "}
                    <code className="font-mono text-cyan-200">ASURA_BASE_URL</code> to your HTTPS origin in{" "}
                    <code className="font-mono text-cyan-200">gradle.properties</code>, and install on a real Android 13/14/15 phone.
                  </p>
                  <p>
                    <span className="font-semibold text-amber-300">2. Wake-Word & Battery:</span> Always shows a persistent notification while listening. Respects Android Doze &amp; battery optimization; users may opt in via system settings.
                  </p>
                  <p>
                    <span className="font-semibold text-purple-300">3. Security &amp; Privacy:</span> HTTPS-only (<code className="font-mono">usesCleartextTraffic=&quot;false&quot;</code>), no hardcoded secrets, <code className="font-mono">ownerToken</code> held in RAM only, <code className="font-mono">BiometricPrompt</code> gates sensitive phone commands, and zero silent call placement or hidden screen scraping.
                  </p>
                  <p>
                    <span className="font-semibold text-emerald-300">4. Full Documentation:</span> See{" "}
                    <code className="font-mono text-emerald-200">ANDROID_COMPANION_INTEGRATION.md</code> for Gradle dependencies, permissions, and physical-device test checklist.
                  </p>
                </div>
                <p className="text-[11px] text-amber-200/90 leading-relaxed">
                  {lang === "hi"
                    ? "नोट: इस वेब वातावरण में Android SDK/फ़ोन नहीं है, इसलिए Kotlin APK संकलन, वेक-वर्ड पहचान और बायोमेट्रिक फ़ोन परीक्षण असली Android डिवाइस पर आवश्यक हैं।"
                    : "Honesty note: This container has no Android SDK or physical phone, so APK compilation, background \"Hey ASURA\" detection, BiometricPrompt, and native intents remain untested until run on a real Android device."}
                </p>
              </div>
            </div>
          </section>
        );
      })()}
    </div>
  );
}
