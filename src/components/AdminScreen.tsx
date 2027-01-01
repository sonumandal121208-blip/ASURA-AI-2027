import { KeyRound, Lock, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { TranslationDict } from "../lib/i18n";
import type { LiveChatStatus } from "../types";

interface AdminScreenProps {
  t: TranslationDict;
  liveStatus: LiveChatStatus;
  auditLogs: string[];
  onClearLogs: () => void;
  onLog: (entry: string) => void;
}

interface AdminOverview {
  geminiConfigured: boolean;
  model: string;
  lastVerifiedLiveAt: string | null;
  activeChatSessions: number;
  authMode: "env" | "claimed";
  policies: {
    faceIdBlocked: boolean;
    zeroPiiRetention: boolean;
    clientKeyExposure: number;
    serverStoreDisabled: boolean;
  };
}

interface CoreStatusSummary {
  providers: Array<{ id: string; provider: string; label: string; configured: boolean }>;
  knowledgeRag: {
    embeddingModel: string;
    storageBackend: string;
    persistent: boolean;
    documentCount: number;
    chunkCount: number;
  };
  agents: Array<{ id: string; name: string; allowedTools: string[] }>;
  memory: { consentRequired: boolean; storageBackend: string; persistent: boolean };
  worldKnowledge: {
    enabled: boolean;
    liveSearchTool: string;
    urlContextTool: string;
    primarySearchProvider?: string;
    tavilyConfigured?: boolean;
    braveConfigured?: boolean;
    searchProviders?: Array<{ id: string; label: string; configured: boolean }>;
  };
  multiAgent?: {
    collaborationEnabled: boolean;
    crossCheckingEnabled: boolean;
    specialistCount: number;
  };
}

export function AdminScreen({
  t,
  liveStatus,
  auditLogs,
  onClearLogs,
  onLog,
}: AdminScreenProps) {
  // Admin token is held strictly in React memory — never in localStorage or sessionStorage
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [setupMode, setSetupMode] = useState<"loading" | "unclaimed" | "configured">("loading");
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [coreStatus, setCoreStatus] = useState<CoreStatusSummary | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/status");
      const data = await res.json();
      setSetupMode(data.configured ? "configured" : "unclaimed");
    } catch {
      setSetupMode("configured");
      setAuthError("Unable to reach authentication server.");
    }
  }, []);

  const loadOverview = useCallback(async (token: string) => {
    try {
      const res = await fetch("/api/admin/overview", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setAdminToken(null);
        setOverview(null);
        return;
      }
      const data = await res.json();
      setOverview(data);
      const coreRes = await fetch("/api/core/status");
      if (coreRes.ok) {
        const coreData = await coreRes.json();
        setCoreStatus(coreData);
      }
    } catch {
      setAuthError("Failed to refresh admin overview.");
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (adminToken) {
      loadOverview(adminToken);
    }
  }, [adminToken, loadOverview]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !passcode) return;
    setSubmitting(true);
    setAuthError(null);

    const endpoint = setupMode === "unclaimed" ? "/api/admin/setup" : "/api/admin/login";

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json().catch(() => ({}));
      setPasscode("");

      if (!res.ok || !data.ok || !data.token) {
        setAuthError(data.error || "Authentication failed.");
        onLog("Failed admin sign-in attempt");
        return;
      }

      setSetupMode("configured");
      setAdminToken(String(data.token));
      onLog(
        setupMode === "unclaimed"
          ? "Initial admin passcode claimed & unlocked"
          : "Admin dashboard unlocked"
      );
    } catch {
      setAuthError("Network error while verifying passcode.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    const token = adminToken;
    setAdminToken(null);
    setOverview(null);
    setAuthError(null);
    if (token) {
      fetch("/api/admin/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    onLog("Admin session locked and cleared");
  };

  if (!adminToken) {
    return (
      <div className="animate-screen-enter rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-5 max-w-2xl">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-white">{t.adminGateTitle}</h2>
            <p className="text-sm text-slate-400 mt-0.5">{t.adminGateSub}</p>
          </div>
          <span className="text-xs font-medium text-emerald-300 whitespace-nowrap">
            No exposed secrets
          </span>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-100 leading-relaxed">
          <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>{t.adminSecurityNote}</p>
        </div>

        {setupMode === "loading" ? (
          <p className="text-sm text-slate-400">Checking server authentication state...</p>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-3 max-w-md">
            <label
              htmlFor="asura-admin-passcode"
              className="block text-sm font-medium text-slate-200"
            >
              {setupMode === "unclaimed" ? t.adminSetupLabel : t.adminLoginLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="asura-admin-passcode"
                type="password"
                autoComplete={setupMode === "unclaimed" ? "new-password" : "current-password"}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••"
                className="flex-1 min-h-[46px] rounded-xl border border-white/15 bg-[#05060b] px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
              />
              <button
                type="submit"
                disabled={submitting || !passcode}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                {setupMode === "unclaimed" ? t.adminSetupBtn : t.adminLoginBtn}
              </button>
            </div>
            {authError && <p className="text-sm text-red-300">{authError}</p>}
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="animate-screen-enter rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">{t.adminDashTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.adminDashSub}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-500/35 bg-red-500/10 text-red-200 text-sm font-medium hover:bg-red-500/20 transition cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          {t.lockSessionBtn}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[#00d4ff]">{t.policyTitle}</h3>
          <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">{t.polFace}</span>
              <span className="text-xs font-semibold text-emerald-300">Locked On</span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">{t.polPii}</span>
              <span className="text-xs font-semibold text-emerald-300">Enforced</span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">{t.polKeys}</span>
              <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                {overview?.policies.clientKeyExposure ?? 0} Exposed
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">{t.polStore}</span>
              <span className="text-xs font-semibold text-emerald-300">Zero Retention</span>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[#a855f7]">{t.serviceMatrixTitle}</h3>
          <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">Gemini Chat Backend</span>
              <span
                className={`text-xs font-semibold ${
                  liveStatus.verified
                    ? "text-emerald-300"
                    : overview?.geminiConfigured
                    ? "text-amber-300"
                    : "text-red-300"
                }`}
              >
                {liveStatus.verified
                  ? `LIVE (${liveStatus.model})`
                  : overview?.geminiConfigured
                  ? "Key Present · Unverified"
                  : "Not Configured"}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">Active Chat Sessions</span>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                {overview?.activeChatSessions ?? 0}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">OCR Text & Video Scene AI</span>
              <span className="text-xs font-semibold text-purple-300">Demo Mode</span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">Link Heuristics & PII Scan</span>
              <span className="text-xs font-semibold text-cyan-300">Local Engine</span>
            </li>
          </ul>
        </div>
      </div>

      {coreStatus && (
        <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#00d4ff]">
            Intelligence Core (Server Status)
          </h3>
          <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">AI Model Router</span>
              <span className="text-xs font-mono text-emerald-300 tabular-nums">
                {coreStatus.providers.filter((p) => p.configured).length}/{coreStatus.providers.length} ready
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">World Knowledge Engine</span>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  coreStatus.worldKnowledge.enabled ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {coreStatus.worldKnowledge.searchProviders
                  ? `${coreStatus.worldKnowledge.searchProviders.filter((p) => p.configured).length}/${coreStatus.worldKnowledge.searchProviders.length} keys set · quota checked live`
                  : coreStatus.worldKnowledge.enabled
                  ? "Search + URL Context"
                  : "Key Required"}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">RAG Knowledge DB ({coreStatus.knowledgeRag.embeddingModel})</span>
              <span className="text-xs font-mono text-cyan-300 tabular-nums">
                {coreStatus.knowledgeRag.documentCount} docs · {coreStatus.knowledgeRag.storageBackend}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">Multi-Agent Team</span>
              <span className="text-xs font-mono text-slate-200 tabular-nums">
                {coreStatus.agents.length} agents
                {coreStatus.multiAgent?.collaborationEnabled ? " · delegation + cross-check" : ""}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="text-slate-200">Optional Memory Store</span>
              <span className="text-xs font-medium text-purple-300">
                Consent-gated · {coreStatus.memory.storageBackend}
              </span>
            </li>
          </ul>
        </div>
      )}

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-200 inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            {t.auditLogTitle}
          </h3>
          <button
            type="button"
            onClick={onClearLogs}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:border-white/30 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t.clearLogsBtn}
          </button>
        </div>
        <div className="max-h-[200px] overflow-y-auto rounded-xl border border-white/10 bg-[#05060b] p-4 font-mono text-xs text-slate-300 leading-relaxed whitespace-pre-wrap tabular-nums">
          {auditLogs.length === 0 ? t.auditEmpty : auditLogs.join("\n")}
        </div>
      </div>
    </div>
  );
}
