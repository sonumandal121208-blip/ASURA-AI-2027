import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  Brain,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  Globe,
  Home,
  Loader2,
  Lock,
  MapPin,
  Mic,
  MicOff,
  Monitor,
  Network,
  Palette,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Workflow,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Language, ScreenId } from "../types";
import {
  EMOTIONS,
  VOICE_PRESETS,
  getVoicePreset,
} from "../lib/asuraPersonas";
import type {
  AsuraEmotion,
  SavedPersonaProfile,
  VoicePersonaId,
} from "../lib/asuraPersonas";
import type {
  AndroidBridgeSnapshot,
  BrowserPermState,
} from "../lib/androidCompanionBridge";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";
import { speakAssistantReply, stopAllSpeech } from "../lib/voiceProfile";

export type CommandCenterNavTab =
  | "command"
  | "stage"
  | "brain"
  | "skills"
  | "automation"
  | "research"
  | "memory"
  | "studio"
  | "security"
  | "cyber"
  | "smarthome"
  | "vision"
  | "android"
  | "readiness";

type ModuleStatusLabel =
  | "Ready"
  | "Active"
  | "Offline"
  | "Permission Required"
  | "Needs Android App"
  | "Paused"
  | "Locked"
  | "Setup Required"
  | "Not Tested";

interface ServerModuleStatus {
  status: string;
  detail: string;
  activeShares?: number;
  count?: number;
  consentGranted?: boolean;
  paused?: boolean;
  docsCount?: number;
  liveSearchReady?: boolean;
  pendingApprovals?: number;
  activeAutomations?: number;
  locked?: boolean;
  pinConfigured?: boolean;
  verified?: boolean;
  unreadAlerts?: number;
}

interface ActivityItem {
  id: string;
  category: "automation" | "security" | "research" | "vision" | "system";
  status: "completed" | "failed" | "pending_approval" | "alert" | "info";
  title: string;
  detail: string;
  timestamp: string;
}

interface UnifiedNotification {
  id: string;
  channel: "task" | "security" | "research" | "system";
  title: string;
  message: string;
  read: boolean;
  timestamp: string;
  source: "automation" | "research" | "security";
}

interface NotificationPrefs {
  completion: boolean;
  failure: boolean;
  approval: boolean;
  reminder: boolean;
  spokenFeedback: boolean;
  quietHoursEnabled: boolean;
}

interface CommandCenterPayload {
  ok: boolean;
  checkedAt: string;
  serverModules: {
    aiBrain: ServerModuleStatus;
    voiceAssistant: ServerModuleStatus;
    gpsIntelligence: ServerModuleStatus;
    networkIntelligence: ServerModuleStatus;
    dnsSecurity: ServerModuleStatus;
    cameraVisionBackend: ServerModuleStatus;
    memoryEngine: ServerModuleStatus;
    researchEngine: ServerModuleStatus;
    automationEngine: ServerModuleStatus;
    ownerSecurity: ServerModuleStatus;
  };
  activity: ActivityItem[];
  notifications: UnifiedNotification[];
  unreadNotifications: number;
  notificationPrefs: NotificationPrefs;
  pendingApprovals: number;
  skillsSummary?: {
    installedCount: number;
    pendingCount: number;
    totalRuns: number;
    successRate: number;
  };
  cyberSummary?: {
    postureScore: number;
    postureLabel: string;
    unreviewedFindings: number;
    authorizedCapabilities: number;
  };
  smartHomeSummary?: {
    verifiedOnline: number;
    registeredDevices: number;
    activeRoutines: number;
    pendingPermissions: number;
  };
}

interface QuickChatEntry {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  toolLabel?: string | null;
  toolStatus?: string | null;
  ts: string;
}

interface MinimalRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface PendingConfirmAction {
  id: string;
  title: string;
  description: string;
  requiresOwner: boolean;
  requiresAndroid?: boolean;
  actionLabel: string;
  onConfirm: () => void;
}

interface CommandCenterDashboardProps {
  lang: Language;
  mode: "normal" | "original";
  onModeChange: (mode: "normal" | "original") => void;
  voiceId: VoicePersonaId;
  onVoiceChange: (voiceId: VoicePersonaId) => void;
  emotion: AsuraEmotion;
  profiles: SavedPersonaProfile[];
  activeProfileId: string;
  onSelectProfile: (profile: SavedPersonaProfile) => void;
  ownerToken: string | null;
  callerRole: "owner" | "guest";
  browserMicPerm: BrowserPermState;
  browserCamPerm: BrowserPermState;
  camActive: boolean;
  screenActive: boolean;
  androidSnapshot: AndroidBridgeSnapshot | null;
  onNavigateTab: (tab: CommandCenterNavTab) => void;
  onNavigateScreen?: (screen: ScreenId) => void;
  onLog?: (entry: string) => void;
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 45) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function statusBadgeStyle(status: string): string {
  switch (status) {
    case "Ready":
    case "Active":
      return "border-emerald-400/40 bg-emerald-500/12 text-emerald-200";
    case "Permission Required":
    case "Setup Required":
      return "border-amber-400/40 bg-amber-500/12 text-amber-200";
    case "Locked":
      return "border-red-400/45 bg-red-500/15 text-red-200";
    case "Paused":
      return "border-sky-400/35 bg-sky-500/10 text-sky-200";
    case "Needs Android App":
    case "Not Tested":
      return "border-purple-400/35 bg-purple-500/12 text-purple-200";
    case "Offline":
    default:
      return "border-slate-500/40 bg-slate-500/15 text-slate-300";
  }
}

export function CommandCenterDashboard({
  lang,
  mode,
  onModeChange,
  voiceId,
  onVoiceChange,
  emotion,
  profiles,
  activeProfileId,
  onSelectProfile,
  ownerToken,
  callerRole,
  browserMicPerm,
  browserCamPerm,
  camActive,
  screenActive,
  androidSnapshot,
  onNavigateTab,
  onNavigateScreen,
  onLog,
}: CommandCenterDashboardProps) {
  const isOriginal = mode === "original";
  const isHi = lang === "hi";
  const activeVoice = useMemo(() => getVoicePreset(voiceId), [voiceId]);
  const emotionMeta = useMemo(
    () => EMOTIONS[emotion] ?? EMOTIONS.idle,
    [emotion]
  );

  const [statusData, setStatusData] = useState<CommandCenterPayload | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  // Quick central chat & voice command state
  const [commandInput, setCommandInput] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeakReply, setAutoSpeakReply] = useState(true);
  const [voiceLang, setVoiceLang] = useState<"en-IN" | "hi-IN">(isHi ? "hi-IN" : "en-IN");
  const [chatHistory, setChatHistory] = useState<QuickChatEntry[]>([]);
  const recognitionRef = useRef<MinimalRec | null>(null);

  // Activity filter & notifications
  const [activityFilter, setActivityFilter] = useState<
    "all" | "failed" | "security" | "pending_approval" | "automation"
  >("all");
  const [showNotifPrefs, setShowNotifPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);

  // Sensitive action confirmation dialog
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  useEffect(() => {
    setVoiceLang(isHi ? "hi-IN" : "en-IN");
  }, [isHi]);

  const ownerHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": getOrCreateMemoryOwnerId(),
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerToken]);

  const fetchDashboard = useCallback(async () => {
    setStatusError(null);
    try {
      const res = await fetch("/api/command-center/status", {
        headers: ownerHeaders(),
      });
      const json = (await res.json()) as CommandCenterPayload & { error?: string };
      if (!res.ok || !json.ok) {
        setStatusError(json.error || "Could not load system overview.");
        return;
      }
      setStatusData(json);
      setLastUpdated(json.checkedAt);
    } catch {
      setStatusError(
        isHi
          ? "सर्वर से कनेक्शन नहीं हो सका।"
          : "Network error while reading live system overview."
      );
    } finally {
      setLoadingStatus(false);
    }
  }, [ownerHeaders, isHi]);

  useEffect(() => {
    void fetchDashboard();
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchDashboard();
    }, 30_000);
    return () => {
      window.clearInterval(timer);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopAllSpeech();
    };
  }, [fetchDashboard]);

  const sendCommand = async (rawText?: string) => {
    const prompt = (rawText ?? commandInput).trim();
    if (!prompt || sending) return;
    setCommandInput("");
    const userEntry: QuickChatEntry = {
      id: `u_${Date.now()}`,
      role: "user",
      text: prompt,
      ts: new Date().toISOString(),
    };
    setChatHistory((prev) => [...prev.slice(-7), userEntry]);
    setSending(true);
    try {
      const historyPayload = chatHistory.slice(-6).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        text: m.text,
      }));
      const res = await fetch("/api/brain/think", {
        method: "POST",
        headers: ownerHeaders(),
        body: JSON.stringify({
          message: prompt,
          history: historyPayload,
          mode,
          uiLang: lang,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        error?: string;
        selectedTool?: string | null;
        toolStatus?: string | null;
      };
      if (!res.ok || !data.ok || !data.reply) {
        setChatHistory((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "error",
            text: data.error || (isHi ? "जवाब प्राप्त नहीं हुआ।" : "No response returned."),
            ts: new Date().toISOString(),
          },
        ]);
        return;
      }
      const replyText = data.reply;
      setChatHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: replyText,
          toolLabel: data.selectedTool ?? null,
          toolStatus: data.toolStatus ?? null,
          ts: new Date().toISOString(),
        },
      ]);
      onLog?.(`Command Center executed: ${prompt.slice(0, 60)}`);
      void fetchDashboard();
      if (autoSpeakReply) {
        setSpeaking(true);
        void speakAssistantReply({
          text: replyText,
          mode,
          voiceId,
          uiLang: lang,
          voiceLang,
          onStart: () => setSpeaking(true),
          onEnd: () => setSpeaking(false),
        }).finally(() => setSpeaking(false));
      }
    } catch {
      setChatHistory((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "error",
          text: isHi ? "नेटवर्क त्रुटि।" : "Network error while contacting AI Brain.",
          ts: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendCommand();
  };

  const toggleVoiceCommand = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => MinimalRec;
      webkitSpeechRecognition?: new () => MinimalRec;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setChatHistory((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "error",
          text: isHi
            ? "इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है। कृपया Chrome/Edge का उपयोग करें या टाइप करें।"
            : "Speech recognition is not supported in this browser. Type your command or use Chrome/Edge.",
          ts: new Date().toISOString(),
        },
      ]);
      return;
    }
    const rec = new Rec();
    rec.lang = voiceLang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const first = event.results?.[0]?.[0]?.transcript?.trim();
      if (first) {
        setCommandInput(first);
        void sendCommand(first);
      }
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    try {
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleStopSpeaking = () => {
    stopAllSpeech();
    setSpeaking(false);
  };

  const handleMarkAllRead = async () => {
    setMarkingRead(true);
    try {
      await Promise.all([
        fetch("/api/automation/notifications/all/read", {
          method: "POST",
          headers: ownerHeaders(),
        }).catch(() => undefined),
        fetch("/api/research/notifications/all/read", {
          method: "POST",
          headers: ownerHeaders(),
        }).catch(() => undefined),
      ]);
      await fetchDashboard();
    } finally {
      setMarkingRead(false);
    }
  };

  const togglePref = async (key: keyof NotificationPrefs) => {
    if (!statusData) return;
    setSavingPrefs(true);
    const nextVal = !statusData.notificationPrefs[key];
    try {
      const res = await fetch("/api/automation/notifications/prefs", {
        method: "PATCH",
        headers: ownerHeaders(),
        body: JSON.stringify({ [key]: nextVal }),
      });
      if (res.ok) {
        await fetchDashboard();
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  // Build exact 13 honest system status tiles
  const androidConnected = Boolean(androidSnapshot?.connected);
  const micStatus: ModuleStatusLabel =
    browserMicPerm === "granted"
      ? "Ready"
      : browserMicPerm === "denied"
        ? "Permission Required"
        : "Permission Required";

  const camStatus: ModuleStatusLabel = camActive
    ? "Active"
    : statusData?.serverModules.cameraVisionBackend.status === "Offline"
      ? "Offline"
      : browserCamPerm === "granted"
        ? "Ready"
        : "Permission Required";

  const screenStatus: ModuleStatusLabel = screenActive
    ? "Active"
    : androidConnected
      ? "Ready"
      : "Needs Android App";

  const modules = useMemo(() => {
    const sm = statusData?.serverModules;
    return [
      {
        id: "ai_brain",
        title: isHi ? "AI ब्रेन" : "AI Brain",
        status: (sm?.aiBrain.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.aiBrain.detail ?? "Checking server status…",
        icon: Brain,
        onClick: () => onNavigateTab("brain"),
      },
      {
        id: "voice",
        title: isHi ? "वॉइस असिस्टेंट" : "Voice Assistant",
        status: (sm?.voiceAssistant.status ?? "Not Tested") as ModuleStatusLabel,
        detail: `${activeVoice.geminiVoice} · ${sm?.voiceAssistant.detail ?? "Checking TTS…"}`,
        icon: Volume2,
        onClick: () => onNavigateTab("stage"),
      },
      {
        id: "microphone",
        title: isHi ? "माइक्रोफ़ोन" : "Microphone",
        status: micStatus,
        detail:
          browserMicPerm === "granted"
            ? isHi
              ? "ब्राउज़र माइक अनुमति मिली"
              : "Browser mic permission granted"
            : browserMicPerm === "denied"
              ? isHi
                ? "ब्राउज़र सेटिंग्स में अनुमति दें"
                : "Mic blocked in browser settings"
              : isHi
                ? "पहली बार उपयोग पर अनुमति मांगी जाएगी"
                : "Requested on first voice capture",
        icon: Mic,
        onClick: () => onNavigateTab("stage"),
      },
      {
        id: "android",
        title: isHi ? "एंड्रॉइड कनेक्शन" : "Android Connection",
        status: (androidConnected ? "Ready" : "Needs Android App") as ModuleStatusLabel,
        detail: androidConnected
          ? isHi
            ? "नेटिव कंपेनियन ब्रिज जुड़ा है"
            : "Native companion bridge active"
          : isHi
            ? "Kotlin स्रोत तैयार · वास्तविक डिवाइस परीक्षण बाकी"
            : "Kotlin companion ready; physical device pairing required",
        icon: Smartphone,
        onClick: () => onNavigateTab("android"),
      },
      {
        id: "gps",
        title: isHi ? "GPS इंटेलिजेंस" : "GPS Intelligence",
        status: (sm?.gpsIntelligence.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.gpsIntelligence.detail ?? "Consent-based location module",
        icon: MapPin,
        onClick: () => onNavigateScreen?.("gps"),
      },
      {
        id: "network",
        title: isHi ? "नेटवर्क इंटेलिजेंस" : "Network Intelligence",
        status: (sm?.networkIntelligence.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.networkIntelligence.detail ?? "Live IP, ASN & ISP intelligence",
        icon: Network,
        onClick: () => onNavigateScreen?.("network"),
      },
      {
        id: "dns",
        title: isHi ? "DNS सुरक्षा" : "DNS Security",
        status: (sm?.dnsSecurity.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.dnsSecurity.detail ?? "SPF / DMARC / CAA / RDAP audit",
        icon: Globe,
        onClick: () => onNavigateScreen?.("network"),
      },
      {
        id: "camera",
        title: isHi ? "कैमरा विज़न" : "Camera Vision",
        status: camStatus,
        detail: camActive
          ? isHi
            ? "लाइव कैमरा सक्रिय है"
            : "Camera stream active right now"
          : sm?.cameraVisionBackend.detail ?? "Image & bilingual OCR ready with permission",
        icon: Camera,
        onClick: () => onNavigateTab("vision"),
      },
      {
        id: "screen",
        title: isHi ? "स्क्रीन शेयरिंग" : "Screen Sharing",
        status: screenStatus,
        detail: screenActive
          ? isHi
            ? "स्क्रीन कैप्चर सक्रिय है"
            : "User-approved screen capture active"
          : isHi
            ? "केवल अनुमति पर · एंड्रॉइड MediaProjection तैयार"
            : "Consent-only · Android MediaProjection unverified on phone",
        icon: Monitor,
        onClick: () => onNavigateTab("vision"),
      },
      {
        id: "memory",
        title: isHi ? "मेमोरी इंजन" : "Memory Engine",
        status: (sm?.memoryEngine.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.memoryEngine.detail ?? "Owner-controlled 6-category memory",
        icon: Database,
        onClick: () => onNavigateTab("memory"),
      },
      {
        id: "research",
        title: isHi ? "रिसर्च इंजन" : "Research Engine",
        status: (sm?.researchEngine.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.researchEngine.detail ?? "Web search, fact-check & library",
        icon: Search,
        onClick: () => onNavigateTab("research"),
      },
      {
        id: "automation",
        title: isHi ? "ऑटोमेशन इंजन" : "Automation Engine",
        status: (sm?.automationEngine.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.automationEngine.detail ?? "Scheduled workflows & approvals",
        icon: Workflow,
        onClick: () => onNavigateTab("automation"),
      },
      {
        id: "security",
        title: isHi ? "मालिक सुरक्षा" : "Owner Security",
        status: (sm?.ownerSecurity.status ?? "Not Tested") as ModuleStatusLabel,
        detail: sm?.ownerSecurity.detail ?? "PIN auth & self-protection monitor",
        icon: sm?.ownerSecurity.locked ? Lock : ShieldCheck,
        onClick: () => onNavigateTab("security"),
      },
      {
        id: "skills",
        title: isHi ? "कौशल व लैब" : "Skills & Lab",
        status: (statusData?.skillsSummary ? "Ready" : "Not Tested") as ModuleStatusLabel,
        detail: statusData?.skillsSummary
          ? `${statusData.skillsSummary.installedCount} enabled · ${statusData.skillsSummary.totalRuns} sandbox run(s)`
          : "Custom skills & safe testing lab",
        icon: Sparkles,
        onClick: () => onNavigateTab("skills"),
      },
      {
        id: "cyber",
        title: isHi ? "साइबर डिफेंस" : "Cyber Defense",
        status: (statusData?.cyberSummary ? "Ready" : "Not Tested") as ModuleStatusLabel,
        detail: statusData?.cyberSummary
          ? `Posture ${statusData.cyberSummary.postureScore}/100 · ${statusData.cyberSummary.unreviewedFindings} open finding(s)`
          : "URL, secret & email header audits",
        icon: Shield,
        onClick: () => onNavigateTab("cyber"),
      },
      {
        id: "smarthome",
        title: isHi ? "स्मार्ट होम" : "Smart Home",
        status: (statusData?.smartHomeSummary
          ? statusData.smartHomeSummary.verifiedOnline > 0
            ? "Active"
            : "Setup Required"
          : "Not Tested") as ModuleStatusLabel,
        detail: statusData?.smartHomeSummary
          ? `${statusData.smartHomeSummary.verifiedOnline} verified online · ${statusData.smartHomeSummary.registeredDevices} registered`
          : "Authorized hubs, rooms & routines",
        icon: Home,
        onClick: () => onNavigateTab("smarthome"),
      },
    ];
  }, [
    statusData,
    isHi,
    activeVoice.geminiVoice,
    micStatus,
    browserMicPerm,
    androidConnected,
    camStatus,
    camActive,
    screenStatus,
    screenActive,
    onNavigateTab,
    onNavigateScreen,
  ]);

  const filteredActivity = useMemo(() => {
    const items = statusData?.activity ?? [];
    if (activityFilter === "all") return items;
    if (activityFilter === "failed") return items.filter((i) => i.status === "failed");
    if (activityFilter === "security") return items.filter((i) => i.category === "security");
    if (activityFilter === "pending_approval")
      return items.filter((i) => i.status === "pending_approval");
    return items.filter((i) => i.category === "automation");
  }, [statusData, activityFilter]);

  const readyCount = modules.filter((m) => m.status === "Ready" || m.status === "Active").length;
  const attentionCount = modules.filter(
    (m) => m.status === "Locked" || m.status === "Offline" || m.status === "Setup Required"
  ).length;

  const surface = isOriginal
    ? "border-red-600/35 bg-[#120408]/85"
    : "border-cyan-400/25 bg-[#07101f]/80";

  const accentText = isOriginal ? "text-orange-300" : "text-cyan-300";
  const accentBtn = isOriginal
    ? "bg-gradient-to-r from-red-700 to-orange-600 text-white hover:brightness-110"
    : "bg-gradient-to-r from-cyan-400 to-sky-400 text-[#030914] hover:brightness-110";

  const quickCommands: Array<{
    id: string;
    label: string;
    sub: string;
    icon: typeof Mic;
    sensitive?: boolean;
    run: () => void;
  }> = [
    {
      id: "voice_chat",
      label: isHi ? "वॉइस चैट शुरू करें" : "Start Voice Chat",
      sub: isHi ? "लाइव माइक व अवतार" : "Open holographic stage",
      icon: Mic,
      run: () => onNavigateTab("stage"),
    },
    {
      id: "research",
      label: isHi ? "रिसर्च लॉन्च करें" : "Launch Research",
      sub: isHi ? "वेब खोज व दस्तावेज़" : "Web search & library",
      icon: Search,
      run: () => onNavigateTab("research"),
    },
    {
      id: "dns_net",
      label: isHi ? "DNS व नेटवर्क जांच" : "Run DNS & Network",
      sub: isHi ? "IP, SPF, DMARC, RDAP" : "Live DNS & IP audit",
      icon: Globe,
      run: () => onNavigateScreen?.("network"),
    },
    {
      id: "automation",
      label: isHi ? "रिमाइंडर / ऑटोमेशन" : "New Reminder / Flow",
      sub: isHi ? "शेड्यूल्ड कार्य बनाएं" : "Schedule smart tasks",
      icon: Workflow,
      run: () => onNavigateTab("automation"),
    },
    {
      id: "phone_apps",
      label: isHi ? "फ़ोन ऐप खोलें" : "Open Phone Apps",
      sub: isHi ? "एंड्रॉइड अनुमति आवश्यक" : "Needs Android Companion",
      icon: Smartphone,
      sensitive: true,
      run: () =>
        setConfirmAction({
          id: "phone_apps",
          title: isHi ? "एंड्रॉइड ऐप लॉन्च पुष्टि" : "Confirm Android App Launch",
          description: androidConnected
            ? isHi
              ? "फ़ोन कमांड चलाने के लिए मालिक सत्यापन व एंड्रॉइड अनुमति आवश्यक है।"
              : "Opening phone apps requires owner verification and Android companion confirmation."
            : isHi
              ? "वेब प्रीव्यू सीधे फ़ोन ऐप नहीं खोल सकता। कृपया Android Integration टैब में कंपेनियन सेटअप देखें।"
              : "The web preview cannot directly open installed phone apps. Open Android Integration to view companion setup status.",
          requiresOwner: true,
          requiresAndroid: !androidConnected,
          actionLabel: androidConnected
            ? isHi
              ? "एंड्रॉइड ब्रिज खोलें"
              : "Open Android Bridge"
            : isHi
              ? "एंड्रॉइड गाइड देखें"
              : "View Android Setup",
          onConfirm: () => {
            setConfirmAction(null);
            onNavigateTab("android");
          },
        }),
    },
    {
      id: "security",
      label: isHi ? "सुरक्षा नियंत्रण" : "Owner Security",
      sub: isHi ? "PIN, लॉक व ऑडिट लॉग" : "PIN, lock & audit logs",
      icon: ShieldAlert,
      sensitive: true,
      run: () =>
        setConfirmAction({
          id: "security",
          title: isHi ? "सुरक्षा नियंत्रण केंद्र खोलें" : "Open Owner Security Controls",
          description: isHi
            ? "PIN प्रबंधन, आत्म-सुरक्षा लॉकडाउन और संदिग्ध गतिविधि लॉग देखने के लिए आगे बढ़ें।"
            : "Proceed to manage Owner PIN, Self-Protection lockdown, and audit logs. Sensitive changes require owner PIN.",
          requiresOwner: false,
          actionLabel: isHi ? "आगे बढ़ें" : "Open Security",
          onConfirm: () => {
            setConfirmAction(null);
            onNavigateTab("security");
          },
        }),
    },
    {
      id: "studio",
      label: isHi ? "पर्सोना स्टूडियो" : "Persona Studio",
      sub: isHi ? "8 आवाज़ें, थीम व भाव" : "Voices, themes & moods",
      icon: Palette,
      run: () => onNavigateTab("studio"),
    },
    {
      id: "gps",
      label: isHi ? "GPS इंटेलिजेंस" : "GPS Intelligence",
      sub: isHi ? "केवल सहमति-आधारित" : "Consent-only location",
      icon: MapPin,
      run: () => onNavigateScreen?.("gps"),
    },
    {
      id: "skills",
      label: isHi ? "कौशल व लैब" : "Skills & Lab",
      sub: isHi ? "कस्टम कौशल व सैंडबॉक्स" : "Custom skills & sandbox",
      icon: Sparkles,
      run: () => onNavigateTab("skills"),
    },
    {
      id: "cyber_defense",
      label: isHi ? "साइबर डिफेंस" : "Cyber Defense",
      sub: isHi ? "URL, सीक्रेट व हेडर जांच" : "URL, secret & header audit",
      icon: ShieldCheck,
      run: () => onNavigateTab("cyber"),
    },
    {
      id: "smart_home",
      label: isHi ? "स्मार्ट होम" : "Smart Home",
      sub: isHi ? "डिवाइस, रूटीन व वॉइस कंट्रोल" : "Devices, routines & voice",
      icon: Home,
      run: () => onNavigateTab("smarthome"),
    },
    {
      id: "readiness",
      label: isHi ? "तैयारी रिपोर्ट" : "Readiness Report",
      sub: isHi ? "सभी 16 मॉड्यूल जांच" : "All 16 modules & API audit",
      icon: ClipboardCheck,
      run: () => onNavigateTab("readiness"),
    },
  ];

  const prefs = statusData?.notificationPrefs;

  return (
    <div className="space-y-5">
      {/* Top Unified Identity & Personalization Bar */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className={`w-4 h-4 shrink-0 ${accentText}`} />
              <p className={`text-[11px] font-mono tracking-wide ${accentText}`}>
                {isHi ? "ASURA एकीकृत कमांड सेंटर" : "ASURA Unified Command Center"}
              </p>
              <span className="text-[11px] font-mono text-slate-400">
                · {isHi ? emotionMeta.labelHi : emotionMeta.label}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-white mt-1">
              {isHi
                ? `${readyCount}/${modules.length} मॉड्यूल तैयार या सक्रिय`
                : `${readyCount} of ${modules.length} modules ready or active`}
            </h3>
            <p className="text-xs text-slate-300/85 mt-0.5">
              {isHi
                ? `सत्यापन समय: ${formatRelativeTime(lastUpdated)} · कोई नकली LIVE स्थिति नहीं दिखाई जाती।`
                : `Live check: ${formatRelativeTime(lastUpdated)}${attentionCount > 0 ? ` · ${attentionCount} needing setup/unlock` : ""} · Honest device & server states only.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Mode Toggle */}
            <div className="inline-flex rounded-lg border border-white/10 bg-black/30 p-0.5">
              <button
                type="button"
                onClick={() => onModeChange("normal")}
                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                  !isOriginal ? "bg-cyan-400 text-[#030914]" : "text-slate-300 hover:text-white"
                }`}
              >
                {isHi ? "नॉर्मल" : "Normal"}
              </button>
              <button
                type="button"
                onClick={() => onModeChange("original")}
                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                  isOriginal
                    ? "bg-gradient-to-r from-red-700 to-orange-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {isHi ? "ओरिजिनल" : "Original"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-slate-100 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
              {isHi ? "रिफ्रेश" : "Refresh"}
            </button>
          </div>
        </div>

        {/* Quick Voice & Saved Persona Switchers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-white/[0.08]">
          <label className="flex flex-col gap-1 text-[11px] font-mono text-slate-300">
            <span>{isHi ? "त्वरित आवाज़ चुनें (8 वास्तविक आवाज़ें)" : "Quick Voice Switch (8 voices)"}</span>
            <select
              value={voiceId}
              onChange={(e) => onVoiceChange(e.target.value as VoicePersonaId)}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#090d16] px-3 text-xs text-white focus:outline-none focus:border-cyan-400/60"
            >
              {VOICE_PRESETS.map((v) => (
                <option key={v.id} value={v.id}>
                  {(isHi ? v.nameHi : v.name)} ({v.geminiVoice})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-mono text-slate-300">
            <span>{isHi ? "सहेजा गया पर्सोना प्रोफ़ाइल" : "Saved Persona Profile"}</span>
            <select
              value={activeProfileId}
              onChange={(e) => {
                const match = profiles.find((p) => p.id === e.target.value);
                if (match) onSelectProfile(match);
              }}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#090d16] px-3 text-xs text-white focus:outline-none focus:border-cyan-400/60"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.modeBinding === "original" ? "Original" : "Normal"})
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab("studio")}
              className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-slate-100 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              {isHi ? "पर्सोना स्टूडियो" : "Customize Persona"}
            </button>
            <span
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border text-xs font-mono ${
                callerRole === "owner"
                  ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                  : "border-white/10 bg-black/25 text-slate-300"
              }`}
            >
              {callerRole === "owner" ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
              {callerRole === "owner" ? (isHi ? "मालिक" : "Owner") : isHi ? "अतिथि" : "Guest"}
            </span>
          </div>
        </div>
      </section>

      {statusError && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {/* Central AI Chat & Voice Command Bar */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Brain className={`w-4 h-4 ${accentText}`} />
            <h4 className="text-sm font-bold text-white">
              {isHi ? "केंद्रीय AI व वॉइस कमांड" : "Central AI & Voice Command"}
            </h4>
            <span className="text-[11px] font-mono text-slate-400">
              Hindi · English · Hinglish
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceLang((prev) => (prev === "hi-IN" ? "en-IN" : "hi-IN"))}
              className="min-h-[30px] px-2.5 rounded-md border border-white/15 bg-black/25 text-[11px] font-mono text-slate-200 cursor-pointer"
            >
              {voiceLang === "hi-IN" ? "HI-IN" : "EN-IN"}
            </button>
            <button
              type="button"
              onClick={() => setAutoSpeakReply((v) => !v)}
              className={`min-h-[30px] inline-flex items-center gap-1 px-2.5 rounded-md border text-[11px] font-mono cursor-pointer ${
                autoSpeakReply
                  ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                  : "border-white/10 bg-black/25 text-slate-400"
              }`}
            >
              {autoSpeakReply ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              {autoSpeakReply ? (isHi ? "आवाज़ ON" : "Speak ON") : isHi ? "आवाज़ OFF" : "Speak OFF"}
            </button>
            {speaking && (
              <button
                type="button"
                onClick={handleStopSpeaking}
                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 rounded-md border border-red-400/45 bg-red-500/15 text-[11px] font-semibold text-red-100 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                {isHi ? "रोकें" : "Stop"}
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={
              isHi
                ? "कमांड या सवाल लिखें… (जैसे: 'कहाँ रुके थे?' या 'AI news search karo')"
                : "Ask anything or issue a command… (e.g. 'Where did we stop?' or 'Latest AI news')"
            }
            className="flex-1 min-h-[44px] rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/60"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceCommand}
              aria-label={isHi ? "वॉइस कमांड" : "Voice command"}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition cursor-pointer ${
                listening
                  ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100 animate-pulse"
                  : "border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
              }`}
            >
              {listening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              type="submit"
              disabled={sending || !commandInput.trim()}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl text-xs font-bold transition disabled:opacity-50 cursor-pointer ${accentBtn}`}
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isHi ? "भेजें" : "Run"}
            </button>
          </div>
        </form>

        {chatHistory.length > 0 && (
          <div className="max-h-56 overflow-y-auto space-y-2 pt-2 border-t border-white/[0.07]">
            {chatHistory.slice(-4).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  msg.role === "user"
                    ? "bg-white/[0.06] text-slate-100 ml-6 sm:ml-14"
                    : msg.role === "error"
                      ? "bg-red-500/12 border border-red-400/35 text-red-100"
                      : isOriginal
                        ? "bg-red-950/40 border border-red-500/25 text-slate-100 mr-4 sm:mr-10"
                        : "bg-cyan-950/35 border border-cyan-400/25 text-slate-100 mr-4 sm:mr-10"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400 mb-1">
                  <span>
                    {msg.role === "user" ? (isHi ? "आप" : "You") : msg.role === "error" ? "Error" : "ASURA Brain"}
                  </span>
                  {msg.toolLabel && (
                    <span className="text-cyan-300">
                      Tool: {msg.toolLabel} {msg.toolStatus ? `(${msg.toolStatus})` : ""}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap">{msg.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 13-Module Live System Overview Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className={`w-4 h-4 ${accentText}`} />
            {isHi ? "लाइव सिस्टम अवलोकन (सभी 13 मॉड्यूल)" : "Live System Overview (All 13 Modules)"}
          </h4>
          <span className="text-[11px] font-mono text-slate-400">
            {isHi ? "मॉड्यूल खोलने के लिए कार्ड पर क्लिक करें" : "Tap any card to open module"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={mod.onClick}
                className={`text-left rounded-xl border p-3.5 transition cursor-pointer hover:brightness-110 flex flex-col gap-2 ${
                  isOriginal
                    ? "border-red-500/25 bg-[#110408]/75 hover:border-orange-400/45"
                    : "border-white/10 bg-[#081224]/75 hover:border-cyan-400/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${accentText}`} />
                    <span className="text-xs font-bold text-white truncate">{mod.title}</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${statusBadgeStyle(
                      mod.status
                    )}`}
                  >
                    {mod.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300/80 leading-snug line-clamp-2">
                  {mod.detail}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Commands Panel */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-white">
            {isHi ? "त्वरित कमांड" : "Quick Commands"}
          </h4>
          <span className="text-[11px] font-mono text-slate-400">
            {isHi ? "संवेदनशील कार्यों से पहले पुष्टि अनिवार्य" : "Confirmation required for sensitive actions"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {quickCommands.map((qc) => {
            const Icon = qc.icon;
            return (
              <button
                key={qc.id}
                type="button"
                onClick={qc.run}
                className={`text-left rounded-xl border p-3 transition cursor-pointer hover:bg-white/[0.06] ${
                  qc.sensitive
                    ? "border-amber-400/25 bg-amber-500/[0.05]"
                    : "border-white/10 bg-black/25"
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <Icon className={`w-4 h-4 ${qc.sensitive ? "text-amber-300" : accentText}`} />
                  {qc.sensitive && <Lock className="w-3 h-3 text-amber-300/80" />}
                </div>
                <p className="text-xs font-semibold text-white truncate">{qc.label}</p>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">{qc.sub}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Activity Center + Notification Center */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Activity Center */}
        <section className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock className={`w-4 h-4 ${accentText}`} />
              {isHi ? "गतिविधि केंद्र" : "Activity Center"}
              {(statusData?.pendingApprovals ?? 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md border border-amber-400/40 bg-amber-500/15 text-[10px] font-mono text-amber-200">
                  {statusData?.pendingApprovals} {isHi ? "लंबित स्वीकृति" : "pending"}
                </span>
              )}
            </h4>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: isHi ? "सभी" : "All" },
                  { id: "failed", label: isHi ? "विफल" : "Failed" },
                  { id: "pending_approval", label: isHi ? "लंबित" : "Approvals" },
                  { id: "security", label: isHi ? "सुरक्षा" : "Security" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActivityFilter(f.id)}
                  className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    activityFilter === f.id
                      ? "bg-white/15 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {filteredActivity.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                {isHi
                  ? "इस श्रेणी में अभी कोई गतिविधि दर्ज नहीं है।"
                  : "No recorded activity in this filter yet."}
              </p>
            ) : (
              filteredActivity.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {item.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    ) : item.status === "failed" ? (
                      <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                    ) : item.status === "alert" ? (
                      <ShieldAlert className="w-4 h-4 text-orange-300 shrink-0 mt-0.5" />
                    ) : item.status === "pending_approval" ? (
                      <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <Activity className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate capitalize">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-300/80 line-clamp-2 mt-0.5">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                    {formatRelativeTime(item.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Notification Center */}
        <section className={`lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Bell className={`w-4 h-4 ${accentText}`} />
              {isHi ? "सूचना केंद्र" : "Notification Center"}
              {(statusData?.unreadNotifications ?? 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md border border-cyan-400/40 bg-cyan-500/15 text-[10px] font-mono text-cyan-200">
                  {statusData?.unreadNotifications} unread
                </span>
              )}
            </h4>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowNotifPrefs((v) => !v)}
                className="min-h-[28px] px-2.5 rounded-md border border-white/15 bg-black/25 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                {showNotifPrefs
                  ? isHi
                    ? "सूची"
                    : "List"
                  : isHi
                    ? "प्राथमिकताएँ"
                    : "Prefs"}
              </button>
              {!showNotifPrefs && (statusData?.unreadNotifications ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={markingRead}
                  onClick={() => void handleMarkAllRead()}
                  className="min-h-[28px] px-2.5 rounded-md border border-white/15 bg-white/[0.06] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {isHi ? "सभी पढ़ा" : "Mark read"}
                </button>
              )}
            </div>
          </div>

          {showNotifPrefs && prefs ? (
            <div className="space-y-2 pt-1">
              {(
                [
                  { key: "completion", label: isHi ? "टास्क पूर्ण सूचना" : "Task completions" },
                  { key: "failure", label: isHi ? "विफलता अलर्ट" : "Failures & errors" },
                  { key: "approval", label: isHi ? "स्वीकृति अनुरोध" : "Pending approvals" },
                  { key: "reminder", label: isHi ? "रिमाइंडर अलर्ट" : "Reminders" },
                  { key: "spokenFeedback", label: isHi ? "बोलकर सूचना" : "Spoken feedback" },
                  { key: "quietHoursEnabled", label: isHi ? "क्वाइट आवर्स" : "Quiet hours" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => void togglePref(item.key)}
                  className="w-full min-h-[38px] rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-2 flex items-center justify-between text-xs text-slate-100 cursor-pointer hover:bg-white/[0.05] disabled:opacity-60"
                >
                  <span>{item.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono ${
                      prefs[item.key]
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-white/[0.04] text-slate-400"
                    }`}
                  >
                    {prefs[item.key] ? "ON" : "OFF"}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {(statusData?.notifications ?? []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                  <BellOff className="w-5 h-5 opacity-60" />
                  <span>
                    {isHi ? "कोई नई सूचना नहीं है।" : "You are all caught up — no notifications."}
                  </span>
                </div>
              ) : (
                (statusData?.notifications ?? []).map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                      n.read
                        ? "border-white/[0.06] bg-black/15 text-slate-300"
                        : n.channel === "security"
                          ? "border-orange-400/40 bg-orange-500/10 text-orange-50"
                          : "border-cyan-400/35 bg-cyan-500/10 text-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono opacity-80">
                      <span className="uppercase">{n.channel}</span>
                      <span>{formatRelativeTime(n.timestamp)}</span>
                    </div>
                    <p className="font-semibold mt-0.5">{n.title}</p>
                    <p className="text-[11px] opacity-85 mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      {/* Inline Sensitive Action Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#0b0e18] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-amber-200">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h4 className="text-sm font-bold text-white">{confirmAction.title}</h4>
              </div>
              <button
                type="button"
                aria-label="Close confirmation"
                onClick={() => setConfirmAction(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{confirmAction.description}</p>

            {confirmAction.requiresOwner && callerRole !== "owner" && (
              <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                {isHi
                  ? "आप अभी अतिथि मोड में हैं। संवेदनशील निर्देश केवल सत्यापित मालिक PIN सत्र में ही चलते हैं।"
                  : "You are in Guest Mode. Sensitive execution requires an active Owner PIN session."}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-[38px] px-4 rounded-lg border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
              >
                {isHi ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={confirmAction.onConfirm}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold cursor-pointer ${accentBtn}`}
              >
                {confirmAction.actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
