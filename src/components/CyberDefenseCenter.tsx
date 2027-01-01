import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Globe,
  Link2,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import { getOrCreateMemoryOwnerId } from "../lib/brainClient";

type CyberSubTab = "overview" | "url" | "text" | "headers" | "triage";

interface CapabilityStatus {
  id: string;
  label: string;
  status: "authorized" | "optional_unconfigured" | "permission_required" | "needs_android_app";
  category: string;
  detail: string;
}

interface DefensiveFinding {
  id: string;
  kind: string;
  severity: "info" | "warn" | "high";
  verdict: "low_risk" | "caution" | "high_risk";
  summary: string;
  recommendation: string;
  reviewed: boolean;
  createdAt: string;
}

interface ApiProbeItem {
  provider: string;
  label?: string;
  configured: boolean;
  available?: boolean;
  status: "connected" | "not_configured" | "permission_denied" | "rate_limited" | "failed" | "not_indexed";
  httpStatus: number | null;
  summary: string;
  checkedAt: string;
}

interface SecurityEventItem {
  id: string;
  ts: string;
  severity: "info" | "warn" | "alert";
  eventType: string;
  actor: string;
  message: string;
  messageHi: string;
}

interface DeviceSecurityData {
  transportSecure: boolean;
  transportDetail: string;
  configBaselineChanged: boolean;
  configFingerprint: string;
  configDetail: string;
  storagePosture: {
    ownerTokensInMemoryOnly: boolean;
    rawImagesStored: boolean;
    secretsSentToFrontend: boolean;
    androidAllowBackupFalse: boolean;
    note: string;
  };
  dependencyCheck: {
    checked: boolean;
    flaggedPackages: Array<{ name: string; version: string; note: string }>;
    totalDependencies: number;
    note: string;
  };
  recommendations: string[];
}

interface CyberDashboardData {
  ok: boolean;
  postureScore: number;
  postureLabel: string;
  protectionLocked: boolean;
  protectionReason?: string | null;
  activeOwnerSessions?: number;
  pinConfigured: boolean;
  recoveryConfigured?: boolean;
  ownerVerified: boolean;
  unreadSecurityEvents: number;
  suspiciousBurstCount?: number;
  counts: {
    authorizedCapabilities: number;
    optionalUnconfigured: number;
    requiresPermissionOrDevice: number;
    totalFindings: number;
    unreviewedFindings: number;
    highRiskUnreviewed: number;
  };
  capabilities: CapabilityStatus[];
  recentFindings: DefensiveFinding[];
  recentSuspiciousEvents?: SecurityEventItem[];
  authHistory?: SecurityEventItem[];
  unresolvedWarnings?: string[];
  deviceSecurity?: DeviceSecurityData;
  recoveryProcedure?: string[];
  hardeningChecklist: Array<{ id: string; done: boolean; label: string }>;
  storage: { backend: string; persistent: boolean; note: string };
}

interface UrlReport {
  urlHost: string;
  scheme: string;
  riskScore: number;
  verdict: "low_risk" | "caution" | "high_risk";
  outboundFetched: false;
  findings: Array<{ severity: "info" | "warn" | "high"; title: string; detail: string }>;
  recommendations: string[];
}

interface TextReport {
  riskScore: number;
  verdict: "low_risk" | "caution" | "high_risk";
  rawTextStored: false;
  detectedCategories: Array<{
    category: string;
    severity: "info" | "warn" | "high";
    label: string;
    detail: string;
    count: number;
  }>;
  redactedPreview: string;
  recommendations: string[];
}

interface HeaderReport {
  fromDomain: string | null;
  replyToDomain: string | null;
  spfStatus: string;
  dkimStatus: string;
  dmarcStatus: string;
  receivedHopCount: number;
  mismatchDetected: boolean;
  riskScore: number;
  verdict: "low_risk" | "caution" | "high_risk";
  findings: Array<{ severity: "info" | "warn" | "high"; title: string; detail: string }>;
  recommendations: string[];
}

interface TriageReport {
  summary: string;
  severity: "info" | "warn" | "high";
  immediateActions: string[];
  containmentSteps: string[];
  verificationSteps: string[];
  usedAi: boolean;
  modelUsed: string | null;
  note: string;
}

interface CyberDefenseCenterProps {
  lang: Language;
  mode: "normal" | "original";
  ownerToken: string | null;
  callerRole: "owner" | "guest";
}

function verdictStyle(verdict: string): string {
  if (verdict === "high_risk") return "border-red-400/45 bg-red-500/15 text-red-200";
  if (verdict === "caution") return "border-amber-400/40 bg-amber-500/15 text-amber-200";
  return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
}

function capBadge(status: CapabilityStatus["status"]): { cls: string; label: string } {
  switch (status) {
    case "authorized":
      return { cls: "border-emerald-400/40 bg-emerald-500/12 text-emerald-200", label: "Authorized" };
    case "optional_unconfigured":
      return { cls: "border-slate-500/40 bg-slate-500/15 text-slate-300", label: "Unconfigured" };
    case "needs_android_app":
      return { cls: "border-purple-400/40 bg-purple-500/12 text-purple-200", label: "Needs Android" };
    default:
      return { cls: "border-amber-400/40 bg-amber-500/12 text-amber-200", label: "Needs Permission" };
  }
}

export function CyberDefenseCenter({ lang, mode, ownerToken, callerRole }: CyberDefenseCenterProps) {
  const isHi = lang === "hi";
  const isOriginal = mode === "original";

  const [subTab, setSubTab] = useState<CyberSubTab>("overview");
  const [data, setData] = useState<CyberDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // URL Shield
  const [urlInput, setUrlInput] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlReport, setUrlReport] = useState<UrlReport | null>(null);

  // Secret & Scam Scanner
  const [textInput, setTextInput] = useState("");
  const [textBusy, setTextBusy] = useState(false);
  const [textReport, setTextReport] = useState<TextReport | null>(null);

  // Email Header Analyzer
  const [headerInput, setHeaderInput] = useState("");
  const [headerBusy, setHeaderBusy] = useState(false);
  const [headerReport, setHeaderReport] = useState<HeaderReport | null>(null);

  // Public Asset Check & AI Incident Triage
  const [assetTarget, setAssetTarget] = useState("");
  const [assetType, setAssetType] = useState<"domain" | "ip">("domain");
  const [assetConsent, setAssetConsent] = useState(false);
  const [assetBusy, setAssetBusy] = useState(false);
  const [assetSummary, setAssetSummary] = useState<string | null>(null);
  const [assetProviders, setAssetProviders] = useState<ApiProbeItem[]>([]);

  // Live API Health Probe & Emergency Lock
  const [apiProbeBusy, setApiProbeBusy] = useState(false);
  const [apiProbeResults, setApiProbeResults] = useState<ApiProbeItem[]>([]);
  const [apiProbeNote, setApiProbeNote] = useState<string | null>(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const [triageInput, setTriageInput] = useState("");
  const [triageBusy, setTriageBusy] = useState(false);
  const [triageReport, setTriageReport] = useState<TriageReport | null>(null);

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Memory-Owner": getOrCreateMemoryOwnerId(),
    };
    if (ownerToken) h.Authorization = `Bearer ${ownerToken}`;
    return h;
  }, [ownerToken]);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/cyber/dashboard", { headers: headers() });
      const json = (await res.json()) as CyberDashboardData & { error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not load defensive security dashboard.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error while reading defensive security posture.");
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleScanUrl = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setUrlBusy(true);
    try {
      const res = await fetch("/api/cyber/scan-url", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ url: urlInput }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; report?: UrlReport };
      if (!res.ok || !json.ok || !json.report) {
        setError(json.error || "URL inspection failed.");
        return;
      }
      setUrlReport(json.report);
      await loadDashboard();
    } catch {
      setError("Network error during static URL scan.");
    } finally {
      setUrlBusy(false);
    }
  };

  const handleScanText = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setTextBusy(true);
    try {
      const res = await fetch("/api/cyber/scan-text", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ text: textInput }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; report?: TextReport };
      if (!res.ok || !json.ok || !json.report) {
        setError(json.error || "Text security scan failed.");
        return;
      }
      setTextReport(json.report);
      setTextInput(""); // Immediately clear raw pasted text from UI memory
      await loadDashboard();
    } catch {
      setError("Network error during text threat scan.");
    } finally {
      setTextBusy(false);
    }
  };

  const handleAnalyzeHeaders = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setHeaderBusy(true);
    try {
      const res = await fetch("/api/cyber/analyze-headers", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ rawHeaders: headerInput }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; report?: HeaderReport };
      if (!res.ok || !json.ok || !json.report) {
        setError(json.error || "Email header analysis failed.");
        return;
      }
      setHeaderReport(json.report);
      await loadDashboard();
    } catch {
      setError("Network error analyzing headers.");
    } finally {
      setHeaderBusy(false);
    }
  };

  const handleCheckAsset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAssetSummary(null);
    setAssetProviders([]);
    setAssetBusy(true);
    try {
      const res = await fetch("/api/cyber/threat-intel", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          target: assetTarget,
          assetType,
          consentConfirmed: assetConsent,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        target?: string;
        riskScore?: number;
        riskLevel?: string;
        providers?: ApiProbeItem[];
        note?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Passive threat intelligence lookup failed.");
        return;
      }
      setAssetSummary(
        `Passive threat lookup for ${json.target || assetTarget}: risk ${json.riskScore ?? "—"}/100 (${json.riskLevel || "unknown"}). ${json.note || ""}`
      );
      setAssetProviders(Array.isArray(json.providers) ? json.providers : []);
      await loadDashboard();
    } catch {
      setError("Network error running passive threat intelligence lookup.");
    } finally {
      setAssetBusy(false);
    }
  };

  const handleRunApiProbe = async () => {
    setError(null);
    setApiProbeBusy(true);
    try {
      const res = await fetch("/api/cyber/api-health?refresh=1", { headers: headers() });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        cached?: boolean;
        checkedAt?: string;
        providers?: ApiProbeItem[];
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not probe threat intelligence APIs.");
        return;
      }
      setApiProbeResults(Array.isArray(json.providers) ? json.providers : []);
      setApiProbeNote(
        `Verified at ${json.checkedAt ? new Date(json.checkedAt).toLocaleTimeString() : "now"}${json.cached ? " (cached)" : " (live read-only probe)"}.`
      );
    } catch {
      setError("Network error probing API health.");
    } finally {
      setApiProbeBusy(false);
    }
  };

  const handleEmergencyLock = async () => {
    setError(null);
    setNotice(null);
    setEmergencyBusy(true);
    try {
      const res = await fetch("/api/assistant/protection/lock", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ reason: "Emergency Lock triggered from Cyber Defense Center." }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not activate Emergency Lock.");
        return;
      }
      setNotice("Emergency Lock active: all owner sessions revoked and sensitive controls locked. User data was NOT erased.");
      await loadDashboard();
    } catch {
      setError("Network error activating Emergency Lock.");
    } finally {
      setEmergencyBusy(false);
    }
  };

  const handleTerminateSession = async () => {
    setError(null);
    setNotice(null);
    setEmergencyBusy(true);
    try {
      await fetch("/api/assistant/owner/logout", { method: "POST", headers: headers() });
      setNotice("Owner session terminated safely.");
      await loadDashboard();
    } catch {
      setError("Network error terminating session.");
    } finally {
      setEmergencyBusy(false);
    }
  };

  const handleTriage = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setTriageBusy(true);
    try {
      const res = await fetch("/api/cyber/triage", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ description: triageInput, uiLang: lang }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; triage?: TriageReport };
      if (!res.ok || !json.ok || !json.triage) {
        setError(json.error || "Incident triage failed.");
        return;
      }
      setTriageReport(json.triage);
      await loadDashboard();
    } catch {
      setError("Network error during incident triage.");
    } finally {
      setTriageBusy(false);
    }
  };

  const handleAckAll = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/cyber/ack-finding", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ findingId: "all" }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Owner verification required to acknowledge findings.");
        return;
      }
      setNotice("All defensive findings marked reviewed.");
      await loadDashboard();
    } catch {
      setError("Network error acknowledging findings.");
    }
  };

  const surface = isOriginal
    ? "border-red-600/35 bg-[#120408]/85"
    : "border-cyan-400/25 bg-[#07101f]/80";
  const accentText = isOriginal ? "text-orange-300" : "text-cyan-300";
  const accentBtn = isOriginal
    ? "bg-gradient-to-r from-red-700 to-orange-600 text-white hover:brightness-110"
    : "bg-gradient-to-r from-cyan-400 to-sky-400 text-[#030914] hover:brightness-110";

  return (
    <div className="space-y-5">
      {/* Header & Honest Defensive Scope */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className={`text-[11px] font-mono tracking-wide ${accentText} flex items-center gap-1.5`}>
              <Shield className="w-3.5 h-3.5" />
              {isHi ? "ASURA साइबर सुरक्षा व रक्षात्मक खुफिया" : "ASURA Defensive Cybersecurity Intelligence"}
            </p>
            <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
              {isHi ? "रक्षात्मक सुरक्षा केंद्र" : "Cyber Defense Center"}
            </h3>
            <p className="text-xs text-slate-300/85 mt-1 max-w-2xl">
              {isHi
                ? "केवल अधिकृत और रक्षात्मक जांच — कोई पोर्ट स्कैन, एक्सप्लॉइट या अनुमति बाईपास नहीं।"
                : "Strictly defensive checks using authorized APIs and static analysis only — zero exploits, port scanning, silent monitoring, or permission bypasses."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-slate-100 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {isHi ? "रिफ्रेश" : "Refresh"}
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/[0.08] text-xs">
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Defensive Posture</p>
            <p className="text-base font-bold text-white tabular-nums">
              {data ? `${data.postureScore}/100` : "—"}
              <span className="text-[10px] font-mono text-emerald-300 ml-1.5">
                {data?.postureLabel}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Authorized APIs</p>
            <p className="text-base font-bold text-emerald-300 tabular-nums">
              {data?.counts.authorizedCapabilities ?? "—"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Needs Perm / Key</p>
            <p className="text-base font-bold text-amber-300 tabular-nums">
              {data
                ? data.counts.optionalUnconfigured + data.counts.requiresPermissionOrDevice
                : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2">
            <p className="text-[10px] font-mono text-slate-400">Open Findings</p>
            <p
              className={`text-base font-bold tabular-nums ${
                (data?.counts.highRiskUnreviewed ?? 0) > 0 ? "text-red-300" : "text-white"
              }`}
            >
              {data?.counts.unreviewedFindings ?? "—"}
            </p>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
          {(
            [
              { id: "overview", label: isHi ? "अवलोकन व अनुमतियाँ" : "Overview & Perms", icon: ShieldCheck },
              { id: "url", label: isHi ? "URL शील्ड" : "Phishing & URL Shield", icon: Link2 },
              { id: "text", label: isHi ? "सीक्रेट व स्कैम स्कैन" : "Secret & Scam Scan", icon: FileWarning },
              { id: "headers", label: isHi ? "ईमेल हेडर" : "Email Headers", icon: MailCheck },
              { id: "triage", label: isHi ? "असेट व ट्रायज" : "Asset Check & Triage", icon: Sparkles },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? isOriginal
                      ? "bg-red-600/25 border border-red-400/50 text-red-50"
                      : "bg-cyan-400/20 border border-cyan-300/45 text-cyan-50"
                    : "text-slate-300 border border-transparent hover:bg-white/[0.05]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-4 py-2.5 text-xs text-emerald-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-400/45 bg-red-500/12 px-4 py-2.5 text-xs text-red-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ---------------- OVERVIEW & PERMISSIONS ---------------- */}
      {subTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Lock className={`w-4 h-4 ${accentText}`} />
              Available Permissions & Authorized API Coverage
            </h4>
            <div className="space-y-2">
              {(data?.capabilities ?? []).map((cap) => {
                const badge = capBadge(cap.status);
                return (
                  <div
                    key={cap.id}
                    className="rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">{cap.label}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{cap.detail}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-mono shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={`lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
            <div className="space-y-2">
              <h4 className="text-sm font-bold text-white">Hardening Checklist</h4>
              {(data?.hardeningChecklist ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 text-xs text-slate-200 bg-black/20 border border-white/[0.06] rounded-lg px-3 py-2"
                >
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                  <span className={item.done ? "text-slate-300" : "text-white"}>{item.label}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white">Recent Sanitized Findings</h4>
                {(data?.counts.unreviewedFindings ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleAckAll()}
                    className="min-h-[28px] px-2.5 rounded-md border border-white/15 bg-white/[0.06] text-[10px] font-semibold text-white cursor-pointer"
                  >
                    {callerRole === "owner" ? "Mark all reviewed" : "Owner PIN req."}
                  </button>
                )}
              </div>
              {(data?.recentFindings.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  No defensive findings flagged in this session.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {data?.recentFindings.slice(0, 8).map((f) => (
                    <div
                      key={f.id}
                      className={`rounded-lg border p-2.5 text-[11px] ${
                        f.reviewed
                          ? "border-white/[0.06] bg-black/15 text-slate-400"
                          : verdictStyle(f.verdict)
                      }`}
                    >
                      <p className="font-semibold">{f.summary}</p>
                      <p className="opacity-85 mt-0.5">{f.recommendation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Unresolved Warnings & Emergency Protection */}
          <section className={`lg:col-span-12 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldAlert className={`w-4 h-4 ${data?.protectionLocked ? "text-red-400" : accentText}`} />
                  {isHi ? "आपातकालीन सुरक्षा व सत्र नियंत्रण" : "Emergency Protection & Session Control"}
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {data?.protectionLocked
                    ? `LOCKED: ${data.protectionReason || "Self-Protection Mode active."}`
                    : `Defensive mode ready · Active owner sessions: ${data?.activeOwnerSessions ?? 0} · Burst alerts (2m): ${data?.suspiciousBurstCount ?? 0}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={emergencyBusy}
                  onClick={() => void handleEmergencyLock()}
                  className="min-h-[34px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isHi ? "इमरजेंसी लॉक" : "Emergency Lock"}
                </button>
                {callerRole === "owner" && (
                  <button
                    type="button"
                    disabled={emergencyBusy}
                    onClick={() => void handleTerminateSession()}
                    className="min-h-[34px] px-3 rounded-lg border border-white/20 bg-white/[0.06] text-xs font-semibold text-white cursor-pointer"
                  >
                    {isHi ? "सत्र समाप्त करें" : "End Owner Session"}
                  </button>
                )}
              </div>
            </div>
            {(data?.unresolvedWarnings?.length ?? 0) > 0 && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.08] p-3 text-xs text-amber-100 space-y-1">
                <p className="font-semibold">Unresolved Security Warnings ({data?.unresolvedWarnings?.length})</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {data?.unresolvedWarnings?.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5">
                <p className="font-semibold text-white">Device & Runtime Security</p>
                <p className="text-[11px] text-slate-300">
                  Transport: <strong className={data?.deviceSecurity?.transportSecure ? "text-emerald-300" : "text-amber-300"}>
                    {data?.deviceSecurity?.transportSecure ? "HTTPS Verified" : "HTTP (Local Only)"}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-300">
                  Config Integrity: <strong className={data?.deviceSecurity?.configBaselineChanged ? "text-red-300" : "text-emerald-300"}>
                    {data?.deviceSecurity?.configBaselineChanged ? "Changed" : `Stable (${data?.deviceSecurity?.configFingerprint || "—"})`}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-400">{data?.deviceSecurity?.storagePosture.note}</p>
                <p className="text-[11px] text-slate-400">
                  Dependencies scanned: {data?.deviceSecurity?.dependencyCheck.totalDependencies ?? 0} ({data?.deviceSecurity?.dependencyCheck.flaggedPackages.length ?? 0} advisory note(s))
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5">
                <p className="font-semibold text-white">Recovery Procedure (No Data Erased)</p>
                <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-1">
                  {(data?.recoveryProcedure ?? []).map((step, i) => <li key={i}>{step}</li>)}
                </ul>
              </div>
            </div>
          </section>

          {/* Live Threat Intel API Integration Health */}
          <section className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">Live API Integration Health</h4>
              <button
                type="button"
                disabled={apiProbeBusy}
                onClick={() => void handleRunApiProbe()}
                className="min-h-[30px] px-3 rounded-lg border border-cyan-400/35 bg-cyan-500/10 text-[11px] font-semibold text-cyan-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {apiProbeBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                Run Safe API Probe
              </button>
            </div>
            {apiProbeNote && <p className="text-[11px] text-slate-400 font-mono">{apiProbeNote}</p>}
            {apiProbeResults.length === 0 ? (
              <p className="text-xs text-slate-400">
                Click "Run Safe API Probe" to verify VirusTotal, URLScan, AbuseIPDB, ProxyCheck, DNS/TLS, and Gemini with read-only checks (unavailable APIs are never shown as safe).
              </p>
            ) : (
              <div className="space-y-2">
                {apiProbeResults.map((p) => (
                  <div key={p.provider} className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{p.label || p.provider}</span>
                      <span className={`font-mono uppercase px-1.5 py-0.5 rounded border text-[10px] ${
                        p.status === "connected"
                          ? "border-emerald-400/40 text-emerald-200 bg-emerald-500/10"
                          : p.status === "not_configured"
                            ? "border-slate-500/40 text-slate-300"
                            : p.status === "rate_limited"
                              ? "border-amber-400/40 text-amber-200"
                              : "border-red-400/40 text-red-200"
                      }`}>
                        {p.status}{p.httpStatus ? ` (${p.httpStatus})` : ""}
                      </span>
                    </div>
                    <p className="text-slate-400 mt-0.5">{p.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Suspicious Activity & Owner Auth History */}
          <section className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white">Suspicious Activity & Auth History</h4>
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
              {(data?.recentSuspiciousEvents?.length ?? 0) === 0 ? (
                <p className="text-slate-400">No suspicious login, token, or voice-mismatch alerts recorded.</p>
              ) : (
                data?.recentSuspiciousEvents?.map((ev) => (
                  <div key={ev.id} className="rounded-lg border border-amber-400/25 bg-amber-950/20 px-2.5 py-1.5 text-amber-100">
                    <span className="font-mono text-[10px] opacity-75 mr-1.5">{new Date(ev.ts).toLocaleTimeString()}</span>
                    <span>{isHi ? ev.messageHi : ev.message}</span>
                  </div>
                ))
              )}
            </div>
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-200">
                Authentication History {callerRole === "owner" ? "(Owner Verified)" : "(Verify Owner PIN to view)"}
              </p>
              {callerRole === "owner" && (data?.authHistory?.length ?? 0) > 0 ? (
                <div className="space-y-1 max-h-36 overflow-y-auto text-[11px]">
                  {data?.authHistory?.slice(0, 10).map((ev) => (
                    <div key={ev.id} className="flex justify-between gap-2 text-slate-300 bg-black/20 rounded px-2 py-1">
                      <span className="truncate">{isHi ? ev.messageHi : ev.message}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">{new Date(ev.ts).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  {callerRole === "owner" ? "No authentication events recorded yet." : "Detailed authentication history is restricted to verified Owner sessions."}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ---------------- PHISHING & URL SHIELD ---------------- */}
      {subTab === "url" && (
        <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
          <div>
            <h4 className="text-sm font-bold text-white">Static SSRF-Safe Phishing & URL Shield</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Inspects URL structure, punycode/IDN spoofs, raw IP hosts, credential embeds, suspicious TLDs, and lure keywords offline — <strong>never visits or fetches the target URL</strong>.
            </p>
          </div>
          <form onSubmit={handleScanUrl} className="flex flex-col sm:flex-row gap-2">
            <input
              required
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste suspicious link (e.g. https://kyc-update.xyz/login?otp=1)"
              className="flex-1 min-h-[42px] rounded-xl border border-white/15 bg-black/35 px-3.5 text-xs text-white"
            />
            <button
              type="submit"
              disabled={urlBusy}
              className={`min-h-[42px] px-5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${accentBtn}`}
            >
              {urlBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              Inspect Link
            </button>
          </form>

          {urlReport && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08] text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-white">
                  {urlReport.urlHost} ({urlReport.scheme}) · Outbound fetch: NONE
                </span>
                <span className={`px-2.5 py-0.5 rounded-md border font-mono uppercase ${verdictStyle(urlReport.verdict)}`}>
                  {urlReport.verdict.replace("_", " ")} · {urlReport.riskScore}/100
                </span>
              </div>
              {urlReport.findings.map((f, i) => (
                <div key={i} className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <p className="font-semibold text-white">{f.title}</p>
                  <p className="text-slate-300 mt-0.5">{f.detail}</p>
                </div>
              ))}
              <ul className="list-disc pl-5 text-slate-300 space-y-1">
                {urlReport.recommendations.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ---------------- SECRET & SCAM SCANNER ---------------- */}
      {subTab === "text" && (
        <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
          <div>
            <h4 className="text-sm font-bold text-white">Redacted Secret Exposure & Scam Scanner</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Checks pasted messages or config snippets for leaked API keys/PINs/OTPs, KYC/AnyDesk scams, prompt injection, and dangerous commands. Raw input is cleared immediately and never stored.
            </p>
          </div>
          <form onSubmit={handleScanText} className="space-y-3">
            <textarea
              required
              rows={5}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste suspicious SMS/WhatsApp message or config snippet to inspect safely…"
              className="w-full rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={textBusy}
              className={`min-h-[42px] px-5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${accentBtn}`}
            >
              {textBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileWarning className="w-4 h-4" />}
              Scan & Redact
            </button>
          </form>

          {textReport && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08] text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-300">Raw text stored: FALSE</span>
                <span className={`px-2.5 py-0.5 rounded-md border font-mono uppercase ${verdictStyle(textReport.verdict)}`}>
                  {textReport.verdict.replace("_", " ")} · {textReport.riskScore}/100
                </span>
              </div>
              {textReport.detectedCategories.map((c, i) => (
                <div key={i} className="rounded-lg border border-amber-400/30 bg-amber-500/[0.08] p-3">
                  <p className="font-semibold text-white">{c.label}</p>
                  <p className="text-slate-300 mt-0.5">{c.detail}</p>
                </div>
              ))}
              <div className="rounded-lg border border-white/10 bg-black/35 p-3 font-mono text-[11px] text-slate-200 whitespace-pre-wrap">
                {textReport.redactedPreview}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ---------------- EMAIL HEADER ANALYZER ---------------- */}
      {subTab === "headers" && (
        <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${surface}`}>
          <div>
            <h4 className="text-sm font-bold text-white">Static Email Header Authentication Analyzer</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Paste raw email headers (e.g., Gmail "Show original") to inspect SPF, DKIM, DMARC, and From/Reply-To mismatches. Never connects to any mailbox.
            </p>
          </div>
          <form onSubmit={handleAnalyzeHeaders} className="space-y-3">
            <textarea
              required
              rows={5}
              value={headerInput}
              onChange={(e) => setHeaderInput(e.target.value)}
              placeholder={"From: alert@bank-example.com\nReply-To: claim@other-domain.xyz\nAuthentication-Results: spf=fail dkim=fail dmarc=fail"}
              className="w-full rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white font-mono"
            />
            <button
              type="submit"
              disabled={headerBusy}
              className={`min-h-[42px] px-5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${accentBtn}`}
            >
              {headerBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MailCheck className="w-4 h-4" />}
              Analyze Headers
            </button>
          </form>

          {headerReport && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08] text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-200">
                  SPF: {headerReport.spfStatus.toUpperCase()} · DKIM: {headerReport.dkimStatus.toUpperCase()} · DMARC: {headerReport.dmarcStatus.toUpperCase()} · Hops: {headerReport.receivedHopCount}
                </span>
                <span className={`px-2.5 py-0.5 rounded-md border font-mono uppercase ${verdictStyle(headerReport.verdict)}`}>
                  {headerReport.verdict.replace("_", " ")} · {headerReport.riskScore}/100
                </span>
              </div>
              {headerReport.findings.map((f, i) => (
                <div key={i} className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <p className="font-semibold text-white">{f.title}</p>
                  <p className="text-slate-300 mt-0.5">{f.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---------------- PUBLIC ASSET CHECK & DEFENSIVE TRIAGE ---------------- */}
      {subTab === "triage" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleCheckAsset} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className={`w-4 h-4 ${accentText}`} />
              Authorized Read-Only Public Asset Check
            </h4>
            <p className="text-xs text-slate-400">
              Uses existing public DNS/RDAP/SPF/DMARC or IP lookup only (no port scans or active probing).
            </p>
            <div className="flex gap-2">
              <select
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as "domain" | "ip")}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#090d16] px-3 text-xs text-white"
              >
                <option value="domain">Domain</option>
                <option value="ip">Public IP</option>
              </select>
              <input
                required
                value={assetTarget}
                onChange={(e) => setAssetTarget(e.target.value)}
                placeholder={assetType === "domain" ? "example.com" : "8.8.8.8"}
                className="flex-1 min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
              />
            </div>
            <label className="flex items-start gap-2 text-xs text-amber-100 bg-amber-500/[0.08] border border-amber-400/25 rounded-xl p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={assetConsent}
                onChange={(e) => setAssetConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>I confirm I am authorized to run a read-only public lookup on this domain/IP.</span>
            </label>
            <button
              type="submit"
              disabled={assetBusy}
              className={`min-h-[40px] px-5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${accentBtn}`}
            >
              {assetBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
              Run Read-Only Check
            </button>
            {assetSummary && (
              <p className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                {assetSummary}
              </p>
            )}
            {assetProviders.length > 0 && (
              <div className="space-y-1.5">
                {assetProviders.map((p) => (
                  <div key={p.provider} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase text-white">{p.provider}</span>
                      <span className="font-mono text-[10px] text-slate-300">{p.status}{p.httpStatus ? ` (${p.httpStatus})` : ""}</span>
                    </div>
                    <p className="text-slate-400 mt-0.5">{p.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form onSubmit={handleTriage} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${surface}`}>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className={`w-4 h-4 ${accentText}`} />
              Defensive AI Incident Triage
            </h4>
            <p className="text-xs text-slate-400">
              Turns an alert summary into a defensive containment checklist. Secrets are redacted before triage; deterministic fallback runs if AI is offline.
            </p>
            <textarea
              required
              rows={4}
              value={triageInput}
              onChange={(e) => setTriageInput(e.target.value)}
              placeholder="Describe what happened (e.g. suspicious login alert or accidental key commit)…"
              className="w-full rounded-xl border border-white/15 bg-black/35 p-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={triageBusy}
              className={`min-h-[40px] px-5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${accentBtn}`}
            >
              {triageBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Generate Containment Plan
            </button>
            {triageReport && (
              <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{triageReport.summary}</span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {triageReport.usedAi ? triageReport.modelUsed || "AI" : "deterministic"}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-amber-200 uppercase">Immediate</p>
                <ul className="list-disc pl-5 text-slate-200 space-y-0.5">
                  {triageReport.immediateActions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <p className="text-[11px] font-mono text-sky-200 uppercase">Containment</p>
                <ul className="list-disc pl-5 text-slate-200 space-y-0.5">
                  {triageReport.containmentSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <p className="text-[10px] text-slate-400">{triageReport.note}</p>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
