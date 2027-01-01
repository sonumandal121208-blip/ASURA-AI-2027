import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getGeminiClient } from "./config.ts";
import { isValidPublicDomain, isValidPublicIpv4Or6 } from "./threatIntelHelpers.ts";

/* ---------------- Types ---------------- */
export type ApiIntegrationState =
  | "connected"
  | "not_configured"
  | "permission_denied"
  | "rate_limited"
  | "failed";

export interface ProviderEvidence {
  provider: "virustotal" | "urlscan" | "abuseipdb" | "proxycheck" | "dns_tls" | "gemini";
  label: string;
  configured: boolean;
  status: ApiIntegrationState;
  httpStatus: number | null;
  summary: string;
  evidence: Record<string, string | number | boolean | null>;
  checkedAt: string;
}

export interface PassiveThreatLookupResult {
  provider: "virustotal" | "urlscan";
  configured: boolean;
  available: boolean;
  status: ApiIntegrationState | "not_indexed";
  httpStatus: number | null;
  summary: string;
  evidence: Record<string, string | number | boolean | null>;
  checkedAt: string;
}

export interface DeviceSecurityReport {
  transportSecure: boolean;
  transportDetail: string;
  configBaselineChanged: boolean;
  configFingerprint: string;
  configDetail: string;
  storagePosture: {
    ownerTokensInMemoryOnly: true;
    rawImagesStored: false;
    secretsSentToFrontend: false;
    androidAllowBackupFalse: true;
    note: string;
  };
  dependencyCheck: {
    checked: boolean;
    flaggedPackages: Array<{ name: string; version: string; note: string }>;
    totalDependencies: number;
    note: string;
  };
  recommendations: string[];
  checkedAt: string;
}

/* ---------------- Config Integrity Baseline (Boolean Flags Only — ZERO Secret Values) ---------------- */
const TRACKED_ENV_FLAGS = [
  "GEMINI_API_KEY",
  "TAVILY_API_KEY",
  "BRAVE_SEARCH_API_KEY",
  "VIRUSTOTAL_API_KEY",
  "URLSCAN_API_KEY",
  "ABUSEIPDB_API_KEY",
  "PROXYCHECK_API_KEY",
  "SHODAN_API_KEY",
  "ASURA_OWNER_PIN",
  "ASURA_OWNER_RECOVERY_SECRET",
] as const;

function computeConfigFingerprint(): string {
  const snapshot = TRACKED_ENV_FLAGS.map((k) => `${k}:${Boolean(process.env[k]?.trim()) ? "1" : "0"}`).join("|");
  return crypto.createHash("sha256").update(snapshot, "utf8").digest("hex").slice(0, 12);
}

const STARTUP_CONFIG_FINGERPRINT = computeConfigFingerprint();

/* ---------------- Safe Fetch Helper (Strict Timeout, No Redirects to Private Hosts) ---------------- */
async function safeGetJson(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 7000
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      redirect: "manual",
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: 0,
      data: null,
      error: isAbort ? "Request timed out" : "Network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

function classifyHttpStatus(status: number): ApiIntegrationState {
  if (status >= 200 && status < 300) return "connected";
  if (status === 401 || status === 403) return "permission_denied";
  if (status === 429) return "rate_limited";
  return "failed";
}

/* ---------------- 1. Passive VirusTotal v3 Lookup (NEVER submits private URLs/files) ---------------- */
export async function lookupVirusTotalPassive(
  target: string,
  kind: "domain" | "ip" | "url"
): Promise<PassiveThreatLookupResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = process.env.VIRUSTOTAL_API_KEY?.trim();
  if (!apiKey) {
    return {
      provider: "virustotal",
      configured: false,
      available: false,
      status: "not_configured",
      httpStatus: null,
      summary: "VIRUSTOTAL_API_KEY is not configured. Unavailable — NOT treated as safe.",
      evidence: {},
      checkedAt,
    };
  }

  let endpoint: string | null = null;
  if (kind === "domain" && isValidPublicDomain(target)) {
    endpoint = `https://www.virustotal.com/api/v3/domains/${encodeURIComponent(target.trim().toLowerCase())}`;
  } else if (kind === "ip" && isValidPublicIpv4Or6(target)) {
    endpoint = `https://www.virustotal.com/api/v3/ip_addresses/${encodeURIComponent(target.trim())}`;
  } else if (kind === "url") {
    try {
      const parsed = new URL(target.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("scheme");
      const urlId = Buffer.from(parsed.toString(), "utf8").toString("base64url");
      endpoint = `https://www.virustotal.com/api/v3/urls/${encodeURIComponent(urlId)}`;
    } catch {
      endpoint = null;
    }
  }

  if (!endpoint) {
    return {
      provider: "virustotal",
      configured: true,
      available: false,
      status: "failed",
      httpStatus: null,
      summary: "Invalid or private target blocked before querying VirusTotal.",
      evidence: {},
      checkedAt,
    };
  }

  const res = await safeGetJson(endpoint, { "x-apikey": apiKey }, 7500);
  if (res.status === 404) {
    return {
      provider: "virustotal",
      configured: true,
      available: true,
      status: "not_indexed",
      httpStatus: 404,
      summary:
        "No existing public report found in VirusTotal (passive lookup only — target was NOT submitted publicly).",
      evidence: { httpStatus: 404, submittedPublicly: false },
      checkedAt,
    };
  }

  if (!res.ok) {
    const state = classifyHttpStatus(res.status);
    return {
      provider: "virustotal",
      configured: true,
      available: false,
      status: state,
      httpStatus: res.status || null,
      summary:
        state === "rate_limited"
          ? "VirusTotal quota/rate limit reached (HTTP 429). Retry later."
          : state === "permission_denied"
            ? `VirusTotal denied access (HTTP ${res.status}). Check API key permissions.`
            : `VirusTotal lookup failed (${res.status ? `HTTP ${res.status}` : res.error || "network error"}).`,
      evidence: { httpStatus: res.status || null },
      checkedAt,
    };
  }

  const attrs = ((res.data as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes) ?? {};
  const stats = (attrs.last_analysis_stats as Record<string, unknown> | undefined) ?? {};
  const malicious = typeof stats.malicious === "number" ? stats.malicious : 0;
  const suspicious = typeof stats.suspicious === "number" ? stats.suspicious : 0;
  const harmless = typeof stats.harmless === "number" ? stats.harmless : 0;
  const undetected = typeof stats.undetected === "number" ? stats.undetected : 0;
  const reputation = typeof attrs.reputation === "number" ? attrs.reputation : null;

  return {
    provider: "virustotal",
    configured: true,
    available: true,
    status: "connected",
    httpStatus: res.status,
    summary: `VirusTotal passive report: ${malicious} malicious, ${suspicious} suspicious, ${harmless} harmless, ${undetected} undetected.`,
    evidence: {
      malicious,
      suspicious,
      harmless,
      undetected,
      reputation,
      submittedPublicly: false,
    },
    checkedAt,
  };
}

/* ---------------- 2. Passive URLScan.io Search (NEVER submits private URLs publicly) ---------------- */
export async function lookupUrlScanPassive(domain: string): Promise<PassiveThreatLookupResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = process.env.URLSCAN_API_KEY?.trim();
  const cleanDomain = domain.trim().toLowerCase();
  if (!isValidPublicDomain(cleanDomain)) {
    return {
      provider: "urlscan",
      configured: Boolean(apiKey),
      available: false,
      status: "failed",
      httpStatus: null,
      summary: "Invalid or private domain blocked before querying URLScan.",
      evidence: {},
      checkedAt,
    };
  }

  const headers: Record<string, string> = apiKey ? { "API-Key": apiKey } : {};
  const url = `https://urlscan.io/api/v1/search/?q=${encodeURIComponent(`domain:${cleanDomain}`)}&size=5`;
  const res = await safeGetJson(url, headers, 7500);

  if (!res.ok) {
    const state = classifyHttpStatus(res.status);
    return {
      provider: "urlscan",
      configured: Boolean(apiKey),
      available: false,
      status: state,
      httpStatus: res.status || null,
      summary:
        state === "rate_limited"
          ? "URLScan rate limit reached (HTTP 429)."
          : state === "permission_denied"
            ? `URLScan denied access (HTTP ${res.status}). Check URLSCAN_API_KEY.`
            : `URLScan passive search failed (${res.status ? `HTTP ${res.status}` : res.error || "network error"}).`,
      evidence: { httpStatus: res.status || null, authenticated: Boolean(apiKey) },
      checkedAt,
    };
  }

  const results = Array.isArray((res.data as { results?: unknown })?.results)
    ? ((res.data as { results: Array<Record<string, unknown>> }).results)
    : [];
  const total = typeof (res.data as { total?: unknown })?.total === "number" ? (res.data as { total: number }).total : results.length;
  const maliciousHits = results.filter((r) => {
    const verdicts = r.verdicts as { overall?: { malicious?: boolean } } | undefined;
    return verdicts?.overall?.malicious === true;
  }).length;
  const latest = results[0];
  const latestTime = typeof (latest?.task as { time?: unknown } | undefined)?.time === "string"
    ? String((latest.task as { time: string }).time)
    : null;

  return {
    provider: "urlscan",
    configured: Boolean(apiKey),
    available: true,
    status: "connected",
    httpStatus: res.status,
    summary:
      total === 0
        ? "No prior public URLScan records found (passive search only — NOT submitted publicly)."
        : `URLScan passive search found ${total} historical public scan(s) (${maliciousHits} flagged malicious in top ${results.length}).`,
    evidence: {
      totalPublicScans: total,
      sampledScans: results.length,
      maliciousFlaggedInSample: maliciousHits,
      latestScanTime: latestTime,
      authenticated: Boolean(apiKey),
      submittedPublicly: false,
    },
    checkedAt,
  };
}

/* ---------------- 3. Safe Read-Only API Integration Health Probe (Cached 60s) ---------------- */
let probeCache: { expiresAt: number; results: ProviderEvidence[] } | null = null;

export async function probeThreatIntelApis(forceRefresh = false): Promise<{
  cached: boolean;
  checkedAt: string;
  providers: ProviderEvidence[];
}> {
  const now = Date.now();
  if (!forceRefresh && probeCache && now < probeCache.expiresAt) {
    return {
      cached: true,
      checkedAt: probeCache.results[0]?.checkedAt || new Date(now).toISOString(),
      providers: probeCache.results,
    };
  }

  const ts = new Date().toISOString();
  const vtKey = process.env.VIRUSTOTAL_API_KEY?.trim();
  const urlscanKey = process.env.URLSCAN_API_KEY?.trim();
  const abuseKey = process.env.ABUSEIPDB_API_KEY?.trim();
  const proxyKey = process.env.PROXYCHECK_API_KEY?.trim();
  const geminiReady = getGeminiClient() !== null;

  const [vtProbe, urlscanProbe, abuseProbe, proxyProbe] = await Promise.all([
    vtKey
      ? lookupVirusTotalPassive("1.1.1.1", "ip").then<ProviderEvidence>((r) => ({
          provider: "virustotal",
          label: "VirusTotal API v3",
          configured: true,
          status: r.status === "not_indexed" ? "connected" : r.status,
          httpStatus: r.httpStatus,
          summary: r.summary,
          evidence: r.evidence,
          checkedAt: r.checkedAt,
        }))
      : Promise.resolve<ProviderEvidence>({
          provider: "virustotal",
          label: "VirusTotal API v3",
          configured: false,
          status: "not_configured",
          httpStatus: null,
          summary: "VIRUSTOTAL_API_KEY not set in server environment.",
          evidence: {},
          checkedAt: ts,
        }),

    lookupUrlScanPassive("example.com").then<ProviderEvidence>((r) => ({
      provider: "urlscan",
      label: urlscanKey ? "URLScan.io API (Authenticated)" : "URLScan.io Search (Public)",
      configured: Boolean(urlscanKey),
      status: r.status === "not_indexed" ? "connected" : r.status,
      httpStatus: r.httpStatus,
      summary: r.summary,
      evidence: r.evidence,
      checkedAt: r.checkedAt,
    })),

    abuseKey
      ? safeGetJson(
          "https://api.abuseipdb.com/api/v2/check?ipAddress=1.1.1.1&maxAgeInDays=90",
          { Key: abuseKey },
          7000
        ).then<ProviderEvidence>((r) => {
          const st = r.ok ? "connected" : classifyHttpStatus(r.status);
          const payload = (r.data as { data?: Record<string, unknown> } | null)?.data;
          const evidence: Record<string, string | number | boolean | null> = r.ok
            ? {
                httpStatus: r.status,
                testIpScore:
                  typeof payload?.abuseConfidenceScore === "number" ? payload.abuseConfidenceScore : null,
              }
            : { httpStatus: r.status || null };
          return {
            provider: "abuseipdb",
            label: "AbuseIPDB API v2",
            configured: true,
            status: st,
            httpStatus: r.status || null,
            summary: r.ok
              ? `AbuseIPDB reachable (1.1.1.1 test confidence ${payload?.abuseConfidenceScore ?? "—"}%, ${payload?.totalReports ?? "—"} reports).`
              : st === "rate_limited"
                ? "AbuseIPDB rate limit/quota reached (HTTP 429)."
                : st === "permission_denied"
                  ? `AbuseIPDB denied access (HTTP ${r.status}).`
                  : `AbuseIPDB check failed (${r.status ? `HTTP ${r.status}` : r.error || "network error"}).`,
            evidence,
            checkedAt: new Date().toISOString(),
          };
        })
      : Promise.resolve<ProviderEvidence>({
          provider: "abuseipdb",
          label: "AbuseIPDB API v2",
          configured: false,
          status: "not_configured",
          httpStatus: null,
          summary: "ABUSEIPDB_API_KEY not set in server environment.",
          evidence: {},
          checkedAt: ts,
        }),

    safeGetJson(
      `https://proxycheck.io/v2/1.1.1.1?vpn=1&risk=1${proxyKey ? `&key=${encodeURIComponent(proxyKey)}` : ""}`,
      {},
      7000
    ).then<ProviderEvidence>((r) => {
      const apiStatus = (r.data as { status?: unknown } | null)?.status;
      const okLogical = r.ok && (apiStatus === "ok" || apiStatus === "warning");
      const st = okLogical ? "connected" : r.status === 429 ? "rate_limited" : classifyHttpStatus(r.status);
      return {
        provider: "proxycheck",
        label: proxyKey ? "ProxyCheck.io v2 (API Key)" : "ProxyCheck.io v2 (Public)",
        configured: Boolean(proxyKey),
        status: okLogical ? "connected" : r.ok ? "failed" : st,
        httpStatus: r.status || null,
        summary: okLogical
          ? `ProxyCheck reachable (status: ${String(apiStatus)}).`
          : `ProxyCheck check failed (${r.status ? `HTTP ${r.status}` : r.error || "api error"}).`,
        evidence: { httpStatus: r.status || null, apiStatus: typeof apiStatus === "string" ? apiStatus : null },
        checkedAt: new Date().toISOString(),
      };
    }),
  ]);

  const results: ProviderEvidence[] = [
    vtProbe,
    urlscanProbe,
    abuseProbe,
    proxyProbe,
    {
      provider: "dns_tls",
      label: "Node.js DNS & TLS Inspection",
      configured: true,
      status: "connected",
      httpStatus: null,
      summary: "Built-in read-only DNS (SPF/DMARC/MX/CAA) and public-IP TLS certificate inspection ready.",
      evidence: { localBuiltIn: true },
      checkedAt: ts,
    },
    {
      provider: "gemini",
      label: "Gemini Defensive Triage AI",
      configured: geminiReady,
      status: geminiReady ? "connected" : "not_configured",
      httpStatus: null,
      summary: geminiReady
        ? "Server-side GEMINI_API_KEY configured (live triage available; not pinged here to preserve quota)."
        : "GEMINI_API_KEY not configured; deterministic defensive checklists remain active.",
      evidence: { quotaPreserved: true },
      checkedAt: ts,
    },
  ];

  probeCache = { expiresAt: Date.now() + 60_000, results };
  return { cached: false, checkedAt: ts, providers: results };
}

/* ---------------- 4. Device, Transport, Config & Dependency Security Check ---------------- */
const SENSITIVE_DEPS = ["express", "vite", "dotenv", "@google/genai", "mammoth", "unpdf"] as const;

export function checkDeviceAndRuntimeSecurity(isSecureTransport: boolean): DeviceSecurityReport {
  const currentFingerprint = computeConfigFingerprint();
  const configBaselineChanged = currentFingerprint !== STARTUP_CONFIG_FINGERPRINT;

  let totalDependencies = 0;
  const flaggedPackages: Array<{ name: string; version: string; note: string }> = [];
  let checked = false;

  try {
    const pkgPath = path.resolve(process.cwd(), "package.json");
    const raw = fs.readFileSync(pkgPath, "utf8");
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    totalDependencies = Object.keys(deps).length;
    checked = true;

    for (const name of SENSITIVE_DEPS) {
      const ver = deps[name];
      if (!ver) continue;
      if (name === "express" && /^\^?4\./.test(ver)) {
        flaggedPackages.push({
          name,
          version: ver,
          note: "Express 4.x active (stable, plan Express 5 upgrade and run periodic npm/bun audit).",
        });
      }
      if (name === "mammoth" || name === "unpdf") {
        flaggedPackages.push({
          name,
          version: ver,
          note: "Parses untrusted uploaded documents — keep updated against parser advisories.",
        });
      }
    }
  } catch {
    checked = false;
  }

  const recommendations: string[] = [];
  if (!isSecureTransport) {
    recommendations.push(
      "Local HTTP detected in this request — always use HTTPS in production and on Android companion connections."
    );
  }
  if (configBaselineChanged) {
    recommendations.push(
      "Environment key presence changed since server startup — verify this configuration change was authorized by the owner."
    );
  }
  if (!process.env.ASURA_OWNER_RECOVERY_SECRET?.trim()) {
    recommendations.push(
      "Optional: set ASURA_OWNER_RECOVERY_SECRET (12+ chars) in server Secrets to enable PIN recovery."
    );
  }
  recommendations.push(
    "Android hardware checks (Keystore, root/Play Integrity, installed-app firewall) require running the native companion app on a physical Android device."
  );

  return {
    transportSecure: isSecureTransport,
    transportDetail: isSecureTransport
      ? "HTTPS/TLS transport confirmed via connection headers."
      : "Unencrypted HTTP (expected only on localhost; enforce HTTPS for remote access).",
    configBaselineChanged,
    configFingerprint: currentFingerprint,
    configDetail: configBaselineChanged
      ? `Config presence fingerprint drifted from ${STARTUP_CONFIG_FINGERPRINT} to ${currentFingerprint}.`
      : `Config presence fingerprint stable (${currentFingerprint}).`,
    storagePosture: {
      ownerTokensInMemoryOnly: true,
      rawImagesStored: false,
      secretsSentToFrontend: false,
      androidAllowBackupFalse: true,
      note: "Owner bearer tokens are held strictly in RAM (15-min TTL, cleared on lock/restart). No API keys or PINs are exposed to the browser.",
    },
    dependencyCheck: {
      checked,
      flaggedPackages,
      totalDependencies,
      note: checked
        ? "Static package.json version review only (run 'npm audit' or 'bun audit' in CI for live CVE advisory feeds)."
        : "Could not read package.json.",
    },
    recommendations,
    checkedAt: new Date().toISOString(),
  };
}
