import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";
import {
  APPEARANCES,
  DEFAULT_PROFILES,
  EMOTION_LIST,
  THEMES,
  VOICE_PRESETS,
} from "../lib/asuraPersonas";

interface ReadinessItem {
  id: string;
  label: string;
  detail: string;
}

type ApiVerifyState =
  | "connected"
  | "configured_unverified"
  | "optional_unconfigured"
  | "not_configured"
  | "failed"
  | "permission_denied";

interface ApiCheck {
  id: string;
  label: string;
  configured: boolean;
  optional?: boolean;
  required: boolean;
  verificationState?: ApiVerifyState;
  note: string;
}

interface ReadinessPayload {
  ok: boolean;
  checkedAt: string;
  summary: {
    totalModules: number;
    geminiConfigured: boolean;
    webSearchConfigured: boolean;
    ownerPinConfigured: boolean;
    ownerVerified: boolean;
    protectionLocked: boolean;
    connectedApis?: number;
    configuredApis: number;
    totalApis: number;
  };
  apiChecks: ApiCheck[];
  categories: {
    fullyTested: ReadinessItem[];
    workingWithLimitations: ReadinessItem[];
    permissionRequired: ReadinessItem[];
    androidAppRequired: ReadinessItem[];
    apiConfigRequired: ReadinessItem[];
    notTested: ReadinessItem[];
    knownIssues: ReadinessItem[];
  };
}

interface Props {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
}

export function ReadinessDashboard({ lang, mode, ownerToken }: Props) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";
  const ownerId = getOrCreateMemoryOwnerId();

  const surface = isOriginal
    ? "bg-[#120709]/85 border-red-500/25"
    : "bg-slate-950/75 border-cyan-400/20";
  const accentText = isOriginal ? "text-red-300" : "text-cyan-300";

  const [data, setData] = useState<ReadinessPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReadiness = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = { "X-Memory-Owner": ownerId };
      if (ownerToken) headers.Authorization = `Bearer ${ownerToken}`;
      const res = await fetch("/api/readiness", { headers });
      const json = (await res.json()) as ReadinessPayload & { error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || `Readiness check returned HTTP ${res.status}.`);
        return;
      }
      setData(json);
    } catch {
      setError("Could not reach /api/readiness endpoint. Check your network and retry.");
    } finally {
      setLoading(false);
    }
  }, [ownerId, ownerToken]);

  const verifyLiveApis = useCallback(async () => {
    setProbing(true);
    setError(null);
    try {
      const res = await fetch("/api/audit/verify-live", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Memory-Owner": ownerId },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error || `Live API verification returned HTTP ${res.status}.`);
        return;
      }
      await loadReadiness();
    } catch {
      setError("Live API verification request failed. Please retry.");
    } finally {
      setProbing(false);
    }
  }, [ownerId, loadReadiness]);

  useEffect(() => {
    void loadReadiness();
  }, [loadReadiness]);

  const sections: Array<{
    key: keyof ReadinessPayload["categories"];
    title: string;
    titleHi: string;
    tone: string;
    badgeTone: string;
    icon: typeof CheckCircle2;
  }> = [
    {
      key: "fullyTested",
      title: "Fully Tested",
      titleHi: "पूरी तरह परीक्षित",
      tone: "text-emerald-300",
      badgeTone: "bg-emerald-500/15 border-emerald-400/35 text-emerald-200",
      icon: CheckCircle2,
    },
    {
      key: "workingWithLimitations",
      title: "Working with Limitations",
      titleHi: "सीमाओं के साथ सक्रिय",
      tone: "text-sky-300",
      badgeTone: "bg-sky-500/15 border-sky-400/35 text-sky-200",
      icon: Cpu,
    },
    {
      key: "permissionRequired",
      title: "Permission Required",
      titleHi: "अनुमति आवश्यक",
      tone: "text-amber-300",
      badgeTone: "bg-amber-500/15 border-amber-400/35 text-amber-200",
      icon: Lock,
    },
    {
      key: "androidAppRequired",
      title: "Android App Required",
      titleHi: "एंड्रॉइड ऐप आवश्यक",
      tone: "text-indigo-300",
      badgeTone: "bg-indigo-500/15 border-indigo-400/35 text-indigo-200",
      icon: Smartphone,
    },
    {
      key: "apiConfigRequired",
      title: "API Configuration Required",
      titleHi: "API कॉन्फ़िगरेशन बाकी",
      tone: "text-purple-300",
      badgeTone: "bg-purple-500/15 border-purple-400/35 text-purple-200",
      icon: KeyRound,
    },
    {
      key: "notTested",
      title: "Not Tested",
      titleHi: "परीक्षण बाकी",
      tone: "text-slate-300",
      badgeTone: "bg-slate-600/25 border-slate-400/35 text-slate-200",
      icon: AlertCircle,
    },
    {
      key: "knownIssues",
      title: "Known Issues",
      titleHi: "ज्ञात समस्याएं",
      tone: "text-rose-300",
      badgeTone: "bg-rose-500/15 border-rose-400/35 text-rose-200",
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-4">
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className={`w-4 h-4 ${accentText}`} />
              <p className={`text-[11px] font-mono tracking-wide ${accentText}`}>
                {isHi ? "ASURA अंतिम तैयारी रिपोर्ट" : "Final ASURA Readiness Dashboard"}
              </p>
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-white mt-1">
              {isHi
                ? "सभी 16 मॉड्यूल, सुरक्षा और एंड्रॉइड तत्परता"
                : "All 16 Modules, Security & Real-Device Readiness"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isHi
                ? "केवल वास्तविक सर्वर जांच और सत्यापित स्थिति। कोई नकली LIVE या SUCCESS लेबल नहीं।"
                : "Grounded strictly in live server inspection. Zero fake LIVE, CONNECTED, or unverified claims."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={probing}
              onClick={() => void verifyLiveApis()}
              className="min-h-[36px] px-3 rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {probing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              {isHi ? "लाइव API जांचें" : "Verify Live APIs"}
            </button>
            <button
              type="button"
              onClick={() => void loadReadiness()}
              className="min-h-[36px] px-3 rounded-lg border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {isHi ? "पुनः जांचें" : "Re-check"}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-100 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadReadiness()}
              className="px-2.5 py-1 rounded-md border border-rose-300/40 text-rose-50 hover:bg-rose-500/20 shrink-0 cursor-pointer"
            >
              {isHi ? "फिर प्रयास करें" : "Retry"}
            </button>
          </div>
        )}

        {/* Verified Asset & Server Snapshot */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[11px] text-slate-400">Integrated Modules</p>
            <p className={`text-xl font-bold font-mono mt-0.5 ${accentText}`}>
              {data?.summary.totalModules ?? 16}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[11px] text-slate-400">Verified Connected</p>
            <p className="text-xl font-bold font-mono mt-0.5 text-emerald-300">
              {data ? `${data.summary.connectedApis ?? 0}/${data.summary.totalApis}` : "…"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[11px] text-slate-400">Voices / Personas</p>
            <p className="text-xl font-bold font-mono mt-0.5 text-sky-300">
              {VOICE_PRESETS.length} / {DEFAULT_PROFILES.length}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[11px] text-slate-400">Themes / Emotions</p>
            <p className="text-xl font-bold font-mono mt-0.5 text-purple-300">
              {THEMES.length} / {EMOTION_LIST.length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-black/25">
            <Mic className="w-3.5 h-3.5 text-cyan-300" />
            {VOICE_PRESETS.length} Voice Profiles
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-black/25">
            <Sparkles className="w-3.5 h-3.5 text-purple-300" />
            {APPEARANCES.length} Appearances · {THEMES.length} Themes · {EMOTION_LIST.length} Emotions
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-black/25">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            {data?.summary.ownerVerified ? "Owner Session Verified" : "Guest Preview (PIN Protected)"}
          </span>
        </div>
      </section>

      {/* 7 Readiness Categories */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {sections.map((sec) => {
            const Icon = sec.icon;
            const items = data.categories[sec.key];
            return (
              <section key={sec.key} className={`rounded-2xl border p-4 space-y-2.5 ${surface}`}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className={`text-sm font-bold flex items-center gap-2 ${sec.tone}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {isHi ? sec.titleHi : sec.title}
                  </h4>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${sec.badgeTone}`}>
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-xs text-slate-400">None reported.</p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5 text-xs"
                      >
                        <p className="font-semibold text-white">{item.label}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{item.detail}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Live API Configuration Matrix */}
      {data && (
        <section className={`rounded-2xl border p-4 space-y-2.5 ${surface}`}>
          <h4 className="text-sm font-bold text-white">
            {isHi ? "API और पर्यावरण कॉन्फ़िगरेशन स्थिति" : "Server API & Secret Status Matrix"}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {data.apiChecks.map((api) => {
              const st =
                api.verificationState ??
                (api.configured ? "configured_unverified" : api.optional ? "optional_unconfigured" : "not_configured");
              const badge =
                st === "connected"
                  ? { label: "Connected", cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" }
                  : st === "failed"
                    ? { label: "Failed", cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" }
                    : st === "permission_denied"
                      ? { label: "Permission Denied", cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" }
                      : st === "configured_unverified"
                        ? { label: "Key Set · Unverified", cls: "border-amber-400/35 bg-amber-500/15 text-amber-200" }
                        : st === "optional_unconfigured"
                          ? { label: "Optional · Unset", cls: "border-slate-500/35 bg-slate-700/25 text-slate-300" }
                          : { label: "Not Configured", cls: "border-amber-400/35 bg-amber-500/15 text-amber-200" };
              return (
                <div
                  key={api.id}
                  className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-200 truncate">{api.label}</span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{api.note}</p>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 font-mono">
            Last checked: {new Date(data.checkedAt).toLocaleString()} · Values and tokens are never exposed to the browser.
          </p>
        </section>
      )}

      {/* Deployment & Android Setup Guide */}
      <section className={`rounded-2xl border p-4 space-y-2 text-xs text-slate-300 ${surface}`}>
        <h4 className="text-sm font-bold text-white">
          {isHi ? "डिप्लॉयमेंट और एंड्रॉइड सेटअप गाइड" : "Deployment & Android Companion Setup Guide"}
        </h4>
        <ol className="list-decimal list-inside space-y-1 text-slate-300">
          <li>
            Configure server-side secrets (never in client code): <span className="font-mono text-cyan-200">GEMINI_API_KEY</span>, optional <span className="font-mono">TAVILY_API_KEY</span> / <span className="font-mono">BRAVE_SEARCH_API_KEY</span>, <span className="font-mono">ABUSEIPDB_API_KEY</span>, <span className="font-mono">ASURA_OWNER_PIN</span>, and <span className="font-mono">ASURA_OWNER_RECOVERY_SECRET</span> (12+ chars).
          </li>
          <li>
            Build and verify the web backend with <span className="font-mono">npm run build</span> and <span className="font-mono">npm run lint</span>; start in production with <span className="font-mono">node server.ts</span>.
          </li>
          <li>
            For native Android features, open <span className="font-mono">/android-companion/</span> in Android Studio (JDK 17, SDK 35), set HTTPS <span className="font-mono">ASURA_BASE_URL</span> in <span className="font-mono">gradle.properties</span>, and install onto a physical Android 13/14/15 device.
          </li>
          <li>
            For optional background wake-word (<span className="font-mono">&quot;Hey ASURA&quot;</span>), integrate Picovoice Porcupine or openWakeWord TFLite in <span className="font-mono">AsuraWakeWordService.kt</span> before enabling <span className="font-mono">wakeEngineIntegrated</span>.
          </li>
          <li>
            For live Smart Home control, set authorized hub credentials server-side (Home Assistant, SmartThings, Tuya, Hue, or MQTT) and verify pairing before controlling physical devices.
          </li>
        </ol>
      </section>
    </div>
  );
}
