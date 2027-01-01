import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Fan,
  Home,
  Lightbulb,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Pause,
  Play,
  Plug,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Speaker,
  Thermometer,
  Trash2,
  Tv,
  Unplug,
  Video,
  WifiOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";

type SmartHomeSubTab = "devices" | "routines" | "integrations" | "history" | "permissions";

type DeviceType =
  | "light"
  | "fan"
  | "plug"
  | "tv"
  | "ac"
  | "speaker"
  | "camera"
  | "lock"
  | "sensor"
  | "phone"
  | "tablet"
  | "computer";

type DeviceConnectionState =
  | "verified_online"
  | "disconnected"
  | "unverified_manual"
  | "needs_hardware"
  | "permission_required";

type SmartActionType =
  | "turn_on"
  | "turn_off"
  | "dim"
  | "set_brightness"
  | "set_speed"
  | "set_volume"
  | "set_temp"
  | "lock"
  | "unlock";

interface EcosystemIntegration {
  id: string;
  label: string;
  category: "smart_home_hub" | "cloud_api" | "device_companion";
  configured: boolean;
  connectionVerified: boolean;
  status: "ready" | "needs_credentials" | "needs_hardware" | "needs_android_app";
  supportedDevices: DeviceType[];
  requiresOwnerAuth: boolean;
  detail: string;
}

interface SmartDevice {
  id: string;
  name: string;
  room: string;
  type: DeviceType;
  platformId: string;
  connectionState: DeviceConnectionState;
  sensitive: boolean;
  powerState: "on" | "off" | "unknown";
  settings: { brightness?: number; speed?: number; volume?: number; temperature?: number };
  lastVerifiedAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

interface SmartRoutine {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  scheduleType: "manual" | "daily" | "weekly" | "conditional";
  scheduleTime?: string;
  triggerCondition?: string;
  actions: Array<{ deviceId: string; deviceName: string; action: SmartActionType; value?: number }>;
  requiresOwnerApproval: boolean;
  lastRunAt: string | null;
  lastRunStatus: string | null;
}

interface DeviceHistoryEntry {
  id: string;
  deviceName: string;
  action: string;
  status: string;
  detail: string;
  actor: string;
  timestamp: string;
}

interface DashboardData {
  counts: {
    verifiedOnline: number;
    registeredDevices: number;
    rooms: number;
    activeRoutines: number;
    pendingPermissions: number;
  };
  devices: SmartDevice[];
  rooms: Array<{ name: string; deviceCount: number }>;
  routines: SmartRoutine[];
  integrations: EcosystemIntegration[];
  history: DeviceHistoryEntry[];
  pendingPermissions: Array<{ id: string; label: string; severity: "warn" | "info" }>;
  storage: { backend: string; persistent: boolean; lanScanEnabled: boolean; note: string };
}

interface ParsedVoiceCommand {
  matched: boolean;
  rawText: string;
  detectedLanguage: "hi" | "hinglish" | "en";
  intentType: "device_control" | "routine_run" | "unknown";
  action: SmartActionType | null;
  value: number | null;
  targetNameHint: string | null;
  matchedDevice: {
    id: string;
    name: string;
    room: string;
    type: DeviceType;
    sensitive: boolean;
    connectionState: DeviceConnectionState;
  } | null;
  matchedRoutine: { id: string; name: string; enabled: boolean } | null;
  requiresConfirmation: boolean;
  requiresOwnerAuth: boolean;
  readbackEn: string;
  readbackHi: string;
  honestAvailabilityNote: string;
}

interface PendingConfirmState {
  kind: "device" | "routine";
  id: string;
  title: string;
  action?: SmartActionType;
  value?: number;
  prompt: string;
  note?: string;
  actor?: "owner" | "voice" | "routine";
}

interface MinimalRec {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface Props {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "owner" | "guest";
}

const DEVICE_TYPE_OPTIONS: Array<{ value: DeviceType; label: string }> = [
  { value: "light", label: "Light / Bulb" },
  { value: "fan", label: "Fan" },
  { value: "tv", label: "TV" },
  { value: "ac", label: "AC" },
  { value: "plug", label: "Smart Plug" },
  { value: "speaker", label: "Speaker" },
  { value: "lock", label: "Smart Lock (Sensitive)" },
  { value: "camera", label: "Camera (Sensitive)" },
  { value: "sensor", label: "Sensor" },
  { value: "phone", label: "Android Phone" },
  { value: "tablet", label: "Tablet" },
  { value: "computer", label: "Computer" },
];

function deviceIcon(type: DeviceType) {
  switch (type) {
    case "light":
      return Lightbulb;
    case "fan":
      return Fan;
    case "tv":
      return Tv;
    case "ac":
      return Thermometer;
    case "plug":
      return Plug;
    case "speaker":
      return Speaker;
    case "lock":
      return Lock;
    case "camera":
      return Video;
    case "phone":
    case "tablet":
      return Smartphone;
    case "computer":
      return Cpu;
    default:
      return Home;
  }
}

export function SmartHomeCenter({ lang, mode, ownerToken, callerRole }: Props) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";
  const ownerId = getOrCreateMemoryOwnerId();

  const surface = isOriginal
    ? "bg-[#120709]/85 border-red-500/25"
    : "bg-slate-950/75 border-cyan-400/20";
  const accentText = isOriginal ? "text-red-300" : "text-cyan-300";
  const accentBtn = isOriginal
    ? "bg-red-600/30 border-red-400/45 text-red-50 hover:bg-red-600/40"
    : "bg-cyan-500/20 border-cyan-300/40 text-cyan-50 hover:bg-cyan-500/30";
  const tabActive = isOriginal
    ? "bg-red-600/25 text-red-50 border border-red-400/45"
    : "bg-cyan-400/20 text-cyan-50 border border-cyan-300/45";

  const [subTab, setSubTab] = useState<SmartHomeSubTab>("devices");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "info" | "warn" | "error"; text: string } | null>(null);

  // Voice bar state
  const [voiceText, setVoiceText] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceParsed, setVoiceParsed] = useState<ParsedVoiceCommand | null>(null);
  const recRef = useRef<MinimalRec | null>(null);

  // Room filter & forms
  const [roomFilter, setRoomFilter] = useState<string>("All");
  const [newRoom, setNewRoom] = useState("");
  const [devName, setDevName] = useState("");
  const [devType, setDevType] = useState<DeviceType>("light");
  const [devRoom, setDevRoom] = useState("Living Room");
  const [devPlatform, setDevPlatform] = useState("manual_only");
  const [devSensitive, setDevSensitive] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  // Routine form
  const [rtnName, setRtnName] = useState("");
  const [rtnDesc, setRtnDesc] = useState("");
  const [rtnScheduleType, setRtnScheduleType] = useState<"manual" | "daily" | "weekly" | "conditional">("daily");
  const [rtnTime, setRtnTime] = useState("07:00");
  const [rtnCondition, setRtnCondition] = useState("");

  // Discovery consent
  const [discoveryConsent, setDiscoveryConsent] = useState(false);
  const [discoveryMsg, setDiscoveryMsg] = useState<string | null>(null);

  // Confirmation card (never uses window.confirm)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": ownerId,
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerId, ownerToken]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/smart-home/dashboard", { headers: authHeaders() });
      const json = (await res.json()) as DashboardData & { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ kind: "error", text: json.error || "Failed to load Smart Home dashboard." });
      } else {
        setData(json);
      }
    } catch {
      setFeedback({ kind: "error", text: "Unable to reach Smart Home server endpoint." });
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleVoiceParse = async (overrideText?: string) => {
    const q = (overrideText ?? voiceText).trim();
    if (!q) return;
    setVoiceText(q);
    setFeedback(null);
    try {
      const res = await fetch("/api/smart-home/voice-parse", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ text: q }),
      });
      const json = (await res.json()) as { ok: boolean; parsed?: ParsedVoiceCommand; error?: string };
      if (!res.ok || !json.ok || !json.parsed) {
        setFeedback({ kind: "error", text: json.error || "Could not parse voice command." });
        return;
      }
      setVoiceParsed(json.parsed);
    } catch {
      setFeedback({ kind: "error", text: "Voice command parsing failed." });
    }
  };

  const toggleMic = () => {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => MinimalRec;
      webkitSpeechRecognition?: new () => MinimalRec;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setFeedback({
        kind: "warn",
        text: isHi
          ? "इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है। नीचे कमांड टाइप करें।"
          : "Browser speech recognition is unavailable here. Type your command below.",
      });
      return;
    }
    const rec = new Ctor();
    rec.lang = isHi ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || "";
      if (transcript) void handleVoiceParse(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleAddDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (!devName.trim()) return;
    setFeedback(null);
    const res = await fetch("/api/smart-home/devices", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        name: devName.trim(),
        type: devType,
        room: devRoom,
        platformId: devPlatform,
        sensitive: devSensitive,
      }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "error", text: json.error || "Failed to add device." });
      return;
    }
    setDevName("");
    setDevSensitive(false);
    setFeedback({
      kind: "info",
      text: isHi
        ? "डिवाइस रजिस्टर किया गया (असत्यापित — लाइव कंट्रोल के लिए हब पेयर करें)।"
        : "Device registered as unverified (never marked online until an authorized hub verifies it).",
    });
    await loadDashboard();
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRoom.trim()) return;
    const res = await fetch("/api/smart-home/rooms", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ name: newRoom.trim() }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "error", text: json.error || "Could not add room." });
      return;
    }
    setNewRoom("");
    await loadDashboard();
  };

  const handleDeleteRoom = async (roomName: string) => {
    const res = await fetch(`/api/smart-home/rooms/${encodeURIComponent(roomName)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "warn", text: json.error || "Could not remove room." });
      return;
    }
    if (roomFilter === roomName) setRoomFilter("All");
    await loadDashboard();
  };

  const handleRenameDevice = async (id: string) => {
    if (!editName.trim()) return;
    const res = await fetch(`/api/smart-home/devices/${id}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({ name: editName.trim() }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "error", text: json.error || "Rename failed." });
      return;
    }
    setEditingId(null);
    await loadDashboard();
  };

  const handleDisconnectDevice = async (id: string) => {
    const res = await fetch(`/api/smart-home/devices/${id}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({ markDisconnected: true }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "warn", text: json.error || "Could not disconnect device." });
      return;
    }
    setFeedback({ kind: "info", text: "Device marked disconnected." });
    await loadDashboard();
  };

  const handleRemoveDevice = async (id: string) => {
    const res = await fetch(`/api/smart-home/devices/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "warn", text: json.error || "Could not remove device." });
      return;
    }
    await loadDashboard();
  };

  const requestDeviceAction = (dev: SmartDevice, action: SmartActionType, value?: number, actor: "owner" | "voice" = "owner") => {
    setPendingConfirm({
      kind: "device",
      id: dev.id,
      title: dev.name,
      action,
      value,
      actor,
      prompt: `Confirm "${action.replace(/_/g, " ")}"${value !== undefined ? ` (${value})` : ""} on "${dev.name}" (${dev.room})?`,
      note:
        dev.connectionState === "verified_online"
          ? "Device verified online."
          : `Current status: ${dev.connectionState}. Physical execution requires an authorized connected hub.`,
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const target = pendingConfirm;
    setPendingConfirm(null);
    setFeedback(null);

    if (target.kind === "device" && target.action) {
      const res = await fetch(`/api/smart-home/devices/${target.id}/control`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          action: target.action,
          value: target.value,
          confirmed: true,
          actor: target.actor || "owner",
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ kind: res.status === 403 ? "error" : "warn", text: json.error || "Action blocked." });
      }
      await loadDashboard();
      return;
    }

    if (target.kind === "routine") {
      const res = await fetch(`/api/smart-home/routines/${target.id}/run`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ confirmed: true }),
      });
      const json = (await res.json()) as { ok: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ kind: res.status === 403 ? "error" : "warn", text: json.error || "Routine blocked." });
      } else {
        setFeedback({ kind: "info", text: json.message || "Routine checked." });
      }
      await loadDashboard();
    }
  };

  const handleCreateRoutine = async (preset?: {
    name: string;
    description: string;
    scheduleType: "manual" | "daily" | "weekly" | "conditional";
    scheduleTime?: string;
    triggerCondition?: string;
  }) => {
    const payload = preset || {
      name: rtnName.trim(),
      description: rtnDesc.trim(),
      scheduleType: rtnScheduleType,
      scheduleTime: rtnScheduleType === "daily" || rtnScheduleType === "weekly" ? rtnTime : undefined,
      triggerCondition: rtnScheduleType === "conditional" ? rtnCondition.trim() : undefined,
    };
    if (!payload.name) return;
    const res = await fetch("/api/smart-home/routines", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ ...payload, actions: [], requiresOwnerApproval: true }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "error", text: json.error || "Could not create routine." });
      return;
    }
    if (!preset) {
      setRtnName("");
      setRtnDesc("");
      setRtnCondition("");
    }
    setFeedback({ kind: "info", text: `Routine "${payload.name}" created.` });
    await loadDashboard();
  };

  const handleToggleRoutine = async (r: SmartRoutine) => {
    const res = await fetch(`/api/smart-home/routines/${r.id}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({ enabled: !r.enabled }),
    });
    if (res.ok) await loadDashboard();
  };

  const handleDeleteRoutine = async (id: string) => {
    const res = await fetch(`/api/smart-home/routines/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.ok) await loadDashboard();
  };

  const handleAuthorizedDiscovery = async () => {
    setDiscoveryMsg(null);
    setFeedback(null);
    const res = await fetch("/api/smart-home/discover", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ consentConfirmed: discoveryConsent }),
    });
    const json = (await res.json()) as { ok: boolean; message?: string; error?: string };
    if (!res.ok || !json.ok) {
      setFeedback({ kind: "error", text: json.error || "Discovery blocked." });
      return;
    }
    setDiscoveryMsg(json.message || "Authorized discovery complete.");
    await loadDashboard();
  };

  const badgeForDevice = (state: DeviceConnectionState) => {
    switch (state) {
      case "verified_online":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-400/35";
      case "disconnected":
        return "bg-slate-700/40 text-slate-300 border-slate-500/40";
      case "needs_hardware":
        return "bg-amber-500/15 text-amber-200 border-amber-400/35";
      default:
        return "bg-sky-500/15 text-sky-200 border-sky-400/30";
    }
  };

  const labelForDevice = (state: DeviceConnectionState) => {
    switch (state) {
      case "verified_online":
        return "Verified Online";
      case "disconnected":
        return "Disconnected";
      case "needs_hardware":
        return "Needs Hardware";
      case "permission_required":
        return "Permission Required";
      default:
        return "Unverified";
    }
  };

  const filteredDevices = (data?.devices || []).filter(
    (d) => roomFilter === "All" || d.room.toLowerCase() === roomFilter.toLowerCase()
  );

  return (
    <div className="space-y-4">
      {/* Header & Honest KPI Strip */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Home className={`w-4 h-4 ${accentText}`} />
              <p className={`text-[11px] font-mono tracking-wide ${accentText}`}>
                {isHi ? "ASURA स्मार्ट होम व डिवाइस इकोसिस्टम" : "ASURA Smart Home & Device Ecosystem"}
              </p>
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-white mt-1">
              {isHi ? "अधिकृत स्मार्ट होम व मल्टी-डिवाइस कंट्रोल" : "Authorized Smart Home & Multi-Device Hub"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isHi
                ? "कोई नकली कनेक्शन नहीं। बिना अनुमति के निजी LAN स्कैन नहीं। संवेदनशील नियंत्रण हेतु Owner PIN आवश्यक।"
                : "Zero fake connected devices. Zero unauthorized LAN scanning. Owner PIN required for sensitive controls & discovery."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg border border-white/10 text-slate-300">
              {callerRole === "owner" ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
              )}
              {callerRole === "owner" ? "Owner Verified" : "Guest (Read/Plan)"}
            </span>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              title="Refresh"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: isHi ? "सत्यापित ऑनलाइन" : "Verified Online", value: data?.counts.verifiedOnline ?? 0, tone: "text-emerald-300" },
            { label: isHi ? "पंजीकृत डिवाइस" : "Registered Devices", value: data?.counts.registeredDevices ?? 0, tone: accentText },
            { label: isHi ? "सक्रिय रूटीन" : "Active Routines", value: data?.counts.activeRoutines ?? 0, tone: "text-sky-300" },
            { label: isHi ? "लंबित अनुमतियां" : "Pending Permissions", value: data?.counts.pendingPermissions ?? 0, tone: "text-amber-300" },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-white/10 bg-black/25 p-3">
              <p className="text-[11px] text-slate-400">{kpi.label}</p>
              <p className={`text-xl font-bold font-mono mt-0.5 ${kpi.tone}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Voice Command Bar (Hindi / English / Hinglish) */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleMic}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                listening ? "bg-rose-600/35 border-rose-400/50 text-rose-100" : accentBtn
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {listening ? (isHi ? "रोकें" : "Stop") : isHi ? "बोलें" : "Voice"}
            </button>
            <input
              type="text"
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleVoiceParse();
                }
              }}
              placeholder={
                isHi
                  ? "उदाहरण: ASURA, light on karo. या TV band karo."
                  : 'Try: "ASURA, light on karo." or "TV band karo."'
              }
              className="flex-1 min-w-[200px] min-h-[40px] px-3 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
            />
            <button
              type="button"
              onClick={() => void handleVoiceParse()}
              className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${accentBtn}`}
            >
              {isHi ? "समझें" : "Parse Command"}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              "ASURA, light on karo.",
              "ASURA, TV band karo.",
              "ASURA, room ki light dim karo.",
              "ASURA, fan ki speed 3 karo.",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void handleVoiceParse(chip)}
                className="text-[11px] px-2.5 py-1 rounded-md border border-white/10 bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {voiceParsed && (
            <div className="rounded-lg border border-cyan-400/25 bg-slate-900/70 p-3 text-xs space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] uppercase text-cyan-300 mr-2">
                    {voiceParsed.detectedLanguage}
                  </span>
                  <span className="text-white font-medium">
                    {isHi ? voiceParsed.readbackHi : voiceParsed.readbackEn}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceParsed(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-amber-200/90">{voiceParsed.honestAvailabilityNote}</p>
              {voiceParsed.matchedDevice && voiceParsed.action && (
                <button
                  type="button"
                  onClick={() => {
                    const dev = data?.devices.find((d) => d.id === voiceParsed.matchedDevice?.id);
                    if (dev && voiceParsed.action) {
                      requestDeviceAction(dev, voiceParsed.action, voiceParsed.value ?? undefined, "voice");
                    }
                  }}
                  className={`mt-1 px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${accentBtn}`}
                >
                  {isHi ? "पुष्टि चरण खोलें" : "Proceed to Confirmation"}
                </button>
              )}
              {voiceParsed.matchedRoutine && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingConfirm({
                      kind: "routine",
                      id: voiceParsed.matchedRoutine!.id,
                      title: voiceParsed.matchedRoutine!.name,
                      prompt: isHi ? voiceParsed.readbackHi : voiceParsed.readbackEn,
                      note: voiceParsed.honestAvailabilityNote,
                    })
                  }
                  className={`mt-1 px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${accentBtn}`}
                >
                  {isHi ? "रूटीन पुष्टि करें" : "Confirm Routine"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Inline Confirmation Prompt (No browser confirm dialogs) */}
        {pendingConfirm && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-3.5 text-xs space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-100">{pendingConfirm.prompt}</p>
                {pendingConfirm.note && <p className="text-[11px] text-amber-200/80">{pendingConfirm.note}</p>}
              </div>
            </div>
            <div className="flex items-center gap-2 pl-6">
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="px-3 py-1.5 rounded-lg bg-amber-500/25 border border-amber-300/45 text-amber-50 font-semibold hover:bg-amber-500/35 cursor-pointer"
              >
                {isHi ? "पुष्टि करें व जांचें" : "Confirm & Verify"}
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              >
                {isHi ? "रद्द करें" : "Cancel"}
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              feedback.kind === "error"
                ? "border-rose-400/40 bg-rose-950/40 text-rose-100"
                : feedback.kind === "warn"
                  ? "border-amber-400/40 bg-amber-950/35 text-amber-100"
                  : "border-cyan-400/30 bg-cyan-950/30 text-cyan-100"
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-80 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: "devices", label: isHi ? "डिवाइस व कमरे" : "Devices & Rooms" },
            { id: "routines", label: isHi ? "रूटीन" : "Routines" },
            { id: "integrations", label: isHi ? "इंटीग्रेशन व खोज" : "Integrations & Discovery" },
            { id: "history", label: isHi ? "इतिहास" : "History" },
            { id: "permissions", label: isHi ? "अनुमतियां" : "Permissions" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === t.id ? tabActive : "text-slate-300 border border-transparent hover:bg-white/[0.05]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------------- SUB-TAB: DEVICES & ROOMS ---------------- */}
      {subTab === "devices" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {/* Room filter chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRoomFilter("All")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                  roomFilter === "All" ? tabActive : "border-white/10 text-slate-300 hover:bg-white/[0.05]"
                }`}
              >
                All ({data?.counts.registeredDevices ?? 0})
              </button>
              {(data?.rooms || []).map((rm) => (
                <div key={rm.name} className="inline-flex items-center rounded-md border border-white/10 bg-black/25">
                  <button
                    type="button"
                    onClick={() => setRoomFilter(rm.name)}
                    className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      roomFilter === rm.name ? accentText : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {rm.name} ({rm.deviceCount})
                  </button>
                  {rm.deviceCount === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoom(rm.name)}
                      className="pr-1.5 text-slate-500 hover:text-rose-300 cursor-pointer"
                      title={`Delete empty room ${rm.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {filteredDevices.length === 0 ? (
              <div className={`rounded-2xl border p-6 text-center space-y-2 ${surface}`}>
                <WifiOff className="w-7 h-7 mx-auto text-slate-500" />
                <p className="text-sm font-semibold text-white">
                  {isHi ? "कोई डिवाइस पंजीकृत नहीं है" : "No devices registered yet"}
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {isHi
                    ? "ASURA कोई नकली स्मार्ट डिवाइस नहीं दिखाता। दाईं ओर से मैन्युअल डिवाइस जोड़ें या अधिकृत हब कनेक्ट करें।"
                    : "ASURA never fakes connected devices. Register devices manually on the right to organize rooms and routines, or connect an authorized hub in Integrations."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredDevices.map((dev) => {
                  const Icon = deviceIcon(dev.type);
                  return (
                    <div key={dev.id} className={`rounded-xl border p-3.5 space-y-2.5 ${surface}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                            <Icon className={`w-4 h-4 ${accentText}`} />
                          </div>
                          <div className="min-w-0">
                            {editingId === dev.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="px-2 py-0.5 rounded bg-slate-900 border border-white/20 text-xs text-white w-28"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleRenameDevice(dev.id)}
                                  className="text-[11px] text-emerald-300 cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="text-[11px] text-slate-400 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <p className="text-sm font-semibold text-white truncate">{dev.name}</p>
                            )}
                            <p className="text-[11px] text-slate-400">
                              {dev.room} · {dev.type}
                              {dev.sensitive ? " · Sensitive" : ""}
                            </p>
                          </div>
                        </div>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${badgeForDevice(dev.connectionState)}`}>
                          {labelForDevice(dev.connectionState)}
                        </span>
                      </div>

                      {dev.lastError && <p className="text-[11px] text-slate-400">{dev.lastError}</p>}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => requestDeviceAction(dev, dev.type === "lock" ? "lock" : "turn_on")}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${accentBtn}`}
                        >
                          <Power className="w-3 h-3" />
                          {dev.type === "lock" ? "Lock" : "On"}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeviceAction(dev, dev.type === "lock" ? "unlock" : "turn_off")}
                          className="px-2.5 py-1 rounded-md border border-white/15 text-[11px] text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                        >
                          {dev.type === "lock" ? "Unlock" : "Off"}
                        </button>
                        {dev.type === "light" && (
                          <button
                            type="button"
                            onClick={() => requestDeviceAction(dev, "dim", 30)}
                            className="px-2.5 py-1 rounded-md border border-white/15 text-[11px] text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                          >
                            Dim 30%
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(dev.id);
                            setEditName(dev.name);
                          }}
                          className="px-2 py-1 rounded-md border border-white/10 text-[11px] text-slate-300 hover:bg-white/[0.06] cursor-pointer"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDisconnectDevice(dev.id)}
                          className="px-2 py-1 rounded-md border border-white/10 text-[11px] text-amber-200 hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer"
                          title="Mark Disconnected"
                        >
                          <Unplug className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveDevice(dev.id)}
                          className="px-2 py-1 rounded-md border border-white/10 text-[11px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          title="Remove Device"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Device + Add Room Forms */}
          <div className="space-y-3">
            <form onSubmit={(e) => void handleAddDevice(e)} className={`rounded-2xl border p-4 space-y-2.5 ${surface}`}>
              <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Plus className={`w-3.5 h-3.5 ${accentText}`} />
                {isHi ? "डिवाइस जोड़ें (मैन्युअल)" : "Register Device (Manual)"}
              </p>
              <input
                value={devName}
                onChange={(e) => setDevName(e.target.value)}
                placeholder="e.g. Bedroom Light"
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
                required
              />
              <select
                value={devType}
                onChange={(e) => setDevType(e.target.value as DeviceType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
              >
                {DEVICE_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                value={devRoom}
                onChange={(e) => setDevRoom(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
              >
                {(data?.rooms || [{ name: "Living Room", deviceCount: 0 }]).map((rm) => (
                  <option key={rm.name} value={rm.name}>
                    {rm.name}
                  </option>
                ))}
              </select>
              <select
                value={devPlatform}
                onChange={(e) => setDevPlatform(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
              >
                <option value="manual_only">Manual Only (Unverified)</option>
                {(data?.integrations || []).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={devSensitive}
                  onChange={(e) => setDevSensitive(e.target.checked)}
                />
                Require Owner PIN for controls
              </label>
              <button
                type="submit"
                className={`w-full py-2 rounded-lg border text-xs font-semibold cursor-pointer ${accentBtn}`}
              >
                {isHi ? "डिवाइस रजिस्टर करें" : "Add Device"}
              </button>
            </form>

            <form onSubmit={(e) => void handleAddRoom(e)} className={`rounded-2xl border p-4 space-y-2 ${surface}`}>
              <p className="text-xs font-semibold text-white">{isHi ? "नया कमरा जोड़ें" : "Add Room"}</p>
              <div className="flex gap-2">
                <input
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  placeholder="e.g. Balcony"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
                />
                <button
                  type="submit"
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${accentBtn}`}
                >
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- SUB-TAB: ROUTINES ---------------- */}
      {subTab === "routines" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {[
              {
                name: "Good Morning",
                description: "Morning wake-up lights & room setup (requires verified devices).",
                scheduleType: "daily" as const,
                scheduleTime: "07:00",
              },
              {
                name: "Good Night",
                description: "Turn off lights/TV & verify sensitive locks with Owner approval.",
                scheduleType: "daily" as const,
                scheduleTime: "23:00",
              },
              {
                name: "Away Mode",
                description: "Energy-saving off checks & security alert readiness.",
                scheduleType: "conditional" as const,
                triggerCondition: "Owner confirms departure",
              },
            ].map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                onClick={() => void handleCreateRoutine(tpl)}
                className={`rounded-xl border p-3 text-left hover:bg-white/[0.04] transition cursor-pointer ${surface}`}
              >
                <p className="text-xs font-bold text-white">+ {tpl.name}</p>
                <p className="text-[11px] text-slate-400 mt-1">{tpl.description}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2.5">
              {(data?.routines || []).length === 0 ? (
                <div className={`rounded-xl border p-5 text-center text-xs text-slate-400 ${surface}`}>
                  No custom routines created yet. Use a template above or create one on the right.
                </div>
              ) : (
                (data?.routines || []).map((r) => (
                  <div key={r.id} className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${surface}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-white">{r.name}</p>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                          r.enabled
                            ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                            : "border-slate-500/35 bg-slate-700/35 text-slate-300"
                        }`}>
                          {r.enabled ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {r.scheduleType}
                        {r.scheduleTime ? ` · ${r.scheduleTime}` : ""}
                        {r.triggerCondition ? ` · ${r.triggerCondition}` : ""}
                        {r.lastRunStatus ? ` · Last: ${r.lastRunStatus}` : ""}
                      </p>
                      {r.description && <p className="text-[11px] text-slate-300 mt-1">{r.description}</p>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            kind: "routine",
                            id: r.id,
                            title: r.name,
                            prompt: `Confirm running routine "${r.name}"?`,
                            note: "Owner PIN & verified hardware are required before any switch executes.",
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${accentBtn}`}
                      >
                        <Play className="w-3 h-3" /> Run
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleRoutine(r)}
                        className="px-2.5 py-1.5 rounded-lg border border-white/15 text-[11px] text-slate-200 hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {r.enabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        {r.enabled ? "Pause" : "Resume"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRoutine(r.id)}
                        className="p-1.5 rounded-lg border border-white/10 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        title="Delete routine"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreateRoutine();
              }}
              className={`rounded-2xl border p-4 space-y-2.5 ${surface}`}
            >
              <p className="text-xs font-semibold text-white">Create Custom Routine</p>
              <input
                value={rtnName}
                onChange={(e) => setRtnName(e.target.value)}
                placeholder="Routine name"
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
                required
              />
              <textarea
                value={rtnDesc}
                onChange={(e) => setRtnDesc(e.target.value)}
                placeholder="Description"
                rows={2}
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
              />
              <select
                value={rtnScheduleType}
                onChange={(e) => setRtnScheduleType(e.target.value as "manual" | "daily" | "weekly" | "conditional")}
                className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
              >
                <option value="manual">Manual Trigger</option>
                <option value="daily">Daily Schedule</option>
                <option value="weekly">Weekly Schedule</option>
                <option value="conditional">Conditional Trigger</option>
              </select>
              {(rtnScheduleType === "daily" || rtnScheduleType === "weekly") && (
                <input
                  type="time"
                  value={rtnTime}
                  onChange={(e) => setRtnTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
                />
              )}
              {rtnScheduleType === "conditional" && (
                <input
                  value={rtnCondition}
                  onChange={(e) => setRtnCondition(e.target.value)}
                  placeholder="Condition (e.g. Owner leaves home)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900/80 border border-white/10 text-xs text-white"
                />
              )}
              <button
                type="submit"
                className={`w-full py-2 rounded-lg border text-xs font-semibold cursor-pointer ${accentBtn}`}
              >
                Save Routine
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- SUB-TAB: INTEGRATIONS & DISCOVERY ---------------- */}
      {subTab === "integrations" && (
        <div className="space-y-4">
          <div className={`rounded-2xl border p-4 space-y-3 ${surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">Authorized Ecosystem Discovery</p>
                <p className="text-xs text-slate-400">
                  Checks configured server-side smart home integrations only. ASURA never scans your private Wi-Fi/LAN.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleAuthorizedDiscovery()}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${accentBtn}`}
              >
                Run Authorized Check
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={discoveryConsent}
                onChange={(e) => setDiscoveryConsent(e.target.checked)}
              />
              I authorize ASURA to query configured smart home APIs (requires verified Owner PIN).
            </label>
            {discoveryMsg && (
              <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-400/25 rounded-lg p-2.5">
                {discoveryMsg}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(data?.integrations || []).map((item) => (
              <div key={item.id} className={`rounded-xl border p-3.5 space-y-1.5 ${surface}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{item.label}</p>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${
                      item.status === "ready"
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                        : item.status === "needs_android_app"
                          ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                          : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {item.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{item.detail}</p>
                <p className="text-[11px] text-slate-500 font-mono">
                  Supports: {item.supportedDevices.join(", ")}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- SUB-TAB: HISTORY ---------------- */}
      {subTab === "history" && (
        <div className={`rounded-2xl border p-4 space-y-2.5 ${surface}`}>
          <p className="text-sm font-semibold text-white flex items-center gap-2">
            <Clock className={`w-4 h-4 ${accentText}`} /> Device & Command History
          </p>
          {(data?.history || []).length === 0 ? (
            <p className="text-xs text-slate-400">No device events recorded in this session yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {(data?.history || []).map((h) => (
                <div key={h.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div>
                    <p className="text-white font-medium">
                      {h.deviceName} · <span className="font-mono text-slate-300">{h.action}</span>
                    </p>
                    <p className="text-slate-400 mt-0.5">{h.detail}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-white/15 text-slate-200">
                      {h.status}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                      {new Date(h.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SUB-TAB: PERMISSIONS ---------------- */}
      {subTab === "permissions" && (
        <div className={`rounded-2xl border p-4 space-y-3 ${surface}`}>
          <p className="text-sm font-semibold text-white flex items-center gap-2">
            <ShieldCheck className={`w-4 h-4 ${accentText}`} /> Pending Permissions & Hardware Requirements
          </p>
          {(data?.pendingPermissions || []).map((p) => (
            <div
              key={p.id}
              className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
                p.severity === "warn"
                  ? "border-amber-400/35 bg-amber-950/30 text-amber-100"
                  : "border-white/10 bg-black/25 text-slate-300"
              }`}
            >
              {p.severity === "warn" ? (
                <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
              )}
              <span>{p.label}</span>
            </div>
          ))}
          {data?.storage && (
            <p className="text-[11px] text-slate-400 pt-1 border-t border-white/10">
              Storage: <span className="font-mono">{data.storage.backend}</span> · {data.storage.note}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
