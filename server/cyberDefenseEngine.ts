import crypto from "node:crypto";
import { getGeminiClient } from "./config.ts";
import { generateWithAiProviders } from "./aiProviders.ts";
import {
  analyzePublicDomain,
  analyzePublicIp,
  validatePublicDomain,
} from "./networkIntelligence.ts";
import { isBraveConfigured, isTavilyConfigured } from "./searchProviders.ts";
import { containsLikelySecret } from "./security.ts";
import { getProtectionState } from "./voiceAssistant.ts";
import {
  checkDeviceAndRuntimeSecurity,
  lookupUrlScanPassive,
  lookupVirusTotalPassive,
  probeThreatIntelApis,
} from "./threatIntelAdapters.ts";
export { probeThreatIntelApis };

/* ---------------- Types ---------------- */
export type RiskVerdict = "low_risk" | "caution" | "high_risk";
export type FindingSeverity = "info" | "warn" | "high";

export interface CapabilityStatus {
  id: string;
  label: string;
  status: "authorized" | "optional_unconfigured" | "permission_required" | "needs_android_app";
  category: "api" | "browser_permission" | "security_gate" | "device";
  detail: string;
}

export interface DefensiveFinding {
  id: string;
  kind: "url_scan" | "secret_scan" | "email_header" | "public_asset" | "incident_triage";
  severity: FindingSeverity;
  verdict: RiskVerdict;
  summary: string; // Always sanitized — NEVER stores raw secrets, passwords, or PINs
  recommendation: string;
  reviewed: boolean;
  createdAt: string;
}

export interface UrlDefenseReport {
  urlHost: string;
  scheme: string;
  riskScore: number; // 0–100 heuristic score
  verdict: RiskVerdict;
  outboundFetched: false; // Strict honesty: static check only, never contacts suspicious host
  findings: Array<{ severity: FindingSeverity; title: string; detail: string }>;
  recommendations: string[];
  checkedAt: string;
}

export interface TextSecretThreatReport {
  riskScore: number;
  verdict: RiskVerdict;
  rawTextStored: false;
  detectedCategories: Array<{
    category: "secret_exposure" | "scam_social_engineering" | "prompt_injection" | "dangerous_command";
    severity: FindingSeverity;
    label: string;
    detail: string;
    count: number;
  }>;
  redactedPreview: string;
  recommendations: string[];
  checkedAt: string;
}

export interface EmailHeaderReport {
  fromDomain: string | null;
  replyToDomain: string | null;
  returnPathDomain: string | null;
  spfStatus: "pass" | "fail" | "softfail" | "neutral" | "none" | "unknown";
  dkimStatus: "pass" | "fail" | "none" | "unknown";
  dmarcStatus: "pass" | "fail" | "none" | "unknown";
  receivedHopCount: number;
  mismatchDetected: boolean;
  riskScore: number;
  verdict: RiskVerdict;
  findings: Array<{ severity: FindingSeverity; title: string; detail: string }>;
  recommendations: string[];
  checkedAt: string;
}

export interface IncidentTriageReport {
  summary: string;
  severity: FindingSeverity;
  immediateActions: string[];
  containmentSteps: string[];
  verificationSteps: string[];
  usedAi: boolean;
  modelUsed: string | null;
  note: string;
  createdAt: string;
}

export const CYBER_STORAGE_BACKEND = "in-memory-ephemeral";
export const CYBER_PERSISTENT = false;

const MAX_FINDINGS_PER_OWNER = 40;
const findingsByOwner = new Map<string, DefensiveFinding[]>();

/* ---------------- Helper: Record Sanitized Finding ---------------- */
function recordFinding(ownerId: string, finding: Omit<DefensiveFinding, "id" | "reviewed" | "createdAt">) {
  const entry: DefensiveFinding = {
    id: `cdef_${crypto.randomBytes(5).toString("hex")}`,
    ...finding,
    summary: finding.summary.slice(0, 240),
    recommendation: finding.recommendation.slice(0, 260),
    reviewed: false,
    createdAt: new Date().toISOString(),
  };
  const prev = findingsByOwner.get(ownerId) || [];
  findingsByOwner.set(ownerId, [entry, ...prev].slice(0, MAX_FINDINGS_PER_OWNER));
  return entry;
}

function scoreToVerdict(score: number): RiskVerdict {
  if (score >= 60) return "high_risk";
  if (score >= 30) return "caution";
  return "low_risk";
}

function extractDomainFromHeader(val: string | null): string | null {
  if (!val) return null;
  const emailMatch = val.match(/@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (emailMatch) return emailMatch[1].toLowerCase();
  const domainMatch = val.match(/\b([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  return domainMatch ? domainMatch[1].toLowerCase() : null;
}

/* ---------------- 1. Honest Permissions & Capabilities Audit ---------------- */
export function inspectPermissionsAndCapabilities(hasOwnerAuth: boolean): CapabilityStatus[] {
  const geminiReady = getGeminiClient() !== null;
  const tavilyReady = isTavilyConfigured();
  const braveReady = isBraveConfigured();
  const abuseIpDbReady = Boolean(process.env.ABUSEIPDB_API_KEY?.trim());
  const vtReady = Boolean(process.env.VIRUSTOTAL_API_KEY?.trim());
  const shodanReady = Boolean(process.env.SHODAN_API_KEY?.trim());
  const urlscanReady = Boolean(process.env.URLSCAN_API_KEY?.trim());
  const protection = getProtectionState(hasOwnerAuth);

  return [
    {
      id: "gemini_defensive_ai",
      label: "Gemini Defensive Triage AI",
      status: geminiReady ? "authorized" : "optional_unconfigured",
      category: "api",
      detail: geminiReady
        ? "Authorized server-side Gemini API ready for defensive incident triage."
        : "GEMINI_API_KEY missing; deterministic defensive checklists remain available.",
    },
    {
      id: "public_dns_rdap",
      label: "Public DNS / SPF / DMARC / RDAP",
      status: "authorized",
      category: "api",
      detail: "Read-only public domain & IP lookup authorized (no port scanning or probing).",
    },
    {
      id: "web_advisory_search",
      label: "Threat Advisory Web Search",
      status: tavilyReady || braveReady ? "authorized" : "optional_unconfigured",
      category: "api",
      detail:
        tavilyReady || braveReady
          ? `Authorized live search: ${[tavilyReady ? "Tavily" : null, braveReady ? "Brave" : null].filter(Boolean).join(" + ")}.`
          : "Add TAVILY_API_KEY or BRAVE_SEARCH_API_KEY for live security advisory search.",
    },
    {
      id: "abuseipdb_feed",
      label: "AbuseIPDB Reputation Feed",
      status: abuseIpDbReady ? "authorized" : "optional_unconfigured",
      category: "api",
      detail: abuseIpDbReady
        ? "ABUSEIPDB_API_KEY configured server-side."
        : "Not configured — optional external IP reputation feed skipped gracefully.",
    },
    {
      id: "virustotal_feed",
      label: "VirusTotal Passive Lookup (v3)",
      status: vtReady ? "authorized" : "optional_unconfigured",
      category: "api",
      detail: vtReady
        ? "VIRUSTOTAL_API_KEY configured — read-only passive lookup wired (never submits private URLs/files publicly)."
        : "Optional & unconfigured — static phishing & URL heuristics active (unavailable ≠ safe).",
    },
    {
      id: "urlscan_feed",
      label: "URLScan.io Passive Search",
      status: urlscanReady ? "authorized" : "optional_unconfigured",
      category: "api",
      detail: urlscanReady
        ? "URLSCAN_API_KEY configured — passive domain search wired (never submits private URLs publicly)."
        : "Optional public passive search available (keyless rate limit applies); Shodan InternetDB handles passive IP checks.",
    },
    {
      id: "shodan_key_feed",
      label: "Shodan InternetDB (Passive IP)",
      status: "authorized",
      category: "api",
      detail: shodanReady
        ? "Keyless Shodan InternetDB active (SHODAN_API_KEY present but not required for passive InternetDB lookup)."
        : "Keyless passive Shodan InternetDB active for consented public IP checks.",
    },
    {
      id: "owner_security_gate",
      label: "Owner PIN & Self-Protection",
      status: protection.pinConfigured
        ? hasOwnerAuth
          ? "authorized"
          : "permission_required"
        : "permission_required",
      category: "security_gate",
      detail: protection.locked
        ? "Self-Protection lockdown active — re-verify Owner PIN to review/unlock."
        : hasOwnerAuth
          ? "Owner verified for this session."
          : protection.pinConfigured
            ? "Owner PIN configured; verify PIN to mark findings reviewed or change security settings."
            : "Configure Owner PIN in Owner & Security.",
    },
    {
      id: "browser_frame_perms",
      label: "Browser Media / Geo Frame Permissions",
      status: "permission_required",
      category: "browser_permission",
      detail: "Camera, microphone & geolocation require explicit live user prompt per session (metadata.json).",
    },
    {
      id: "android_device_sensors",
      label: "Android Native Firewall / App Telemetry",
      status: "needs_android_app",
      category: "device",
      detail: "OS-level app network inspection and background device monitoring require the native Android Companion & OS permissions (unavailable in web preview).",
    },
  ];
}

/* ---------------- 2. Static SSRF-Safe Phishing & URL Analyzer ---------------- */
const SUSPICIOUS_TLDS = new Set([
  "zip", "mov", "xyz", "top", "click", "gq", "tk", "ml", "cf", "ga", "work", "support", "rest", "loan", "vip",
]);
const LURE_KEYWORDS = [
  "login", "signin", "verify", "verification", "kyc", "otp", "password", "passwd", "reset",
  "unlock", "suspended", "urgent", "bank", "upi", "paytm", "phonepe", "gpay", "wallet",
  "aadhaar", "pan-update", "refund", "gift", "bonus", "airdrop", "claim",
];

export function analyzeDefensiveUrl(ownerId: string, rawUrl: string): UrlDefenseReport | { error: string; status: number } {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { error: "Please provide a valid URL (max 2,048 characters).", status: 400 };
  }

  let parsed: URL;
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  try {
    parsed = new URL(hasExplicitScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return { error: "Malformed URL syntax.", status: 400 };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: `Blocked non-web scheme (${parsed.protocol}). Only http/https URLs are inspected statically.`, status: 400 };
  }

  const host = parsed.hostname.toLowerCase();
  const fullPath = `${parsed.pathname}${parsed.search}`.toLowerCase();
  const findings: UrlDefenseReport["findings"] = [];
  let score = 0;

  if (parsed.protocol === "http:") {
    score += 18;
    findings.push({
      severity: "warn",
      title: "Unencrypted HTTP transport",
      detail: "Traffic over HTTP is unencrypted and vulnerable to interception or tampering.",
    });
  }

  if (parsed.username || parsed.password) {
    score += 35;
    findings.push({
      severity: "high",
      title: "Embedded credentials / userinfo spoof",
      detail: "URL contains '@' userinfo syntax often used to disguise the real destination domain.",
    });
  }

  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.startsWith("[")) {
    score += 32;
    findings.push({
      severity: "high",
      title: "Raw IP address host",
      detail: "Legitimate consumer services rarely ask users to sign in via a bare IP address.",
    });
  }

  if (host.includes("xn--")) {
    score += 35;
    findings.push({
      severity: "high",
      title: "Punycode / IDN homograph indicator",
      detail: "Hostname uses punycode ('xn--'), which can visually mimic trusted domains.",
    });
  }

  const labels = host.split(".").filter(Boolean);
  const tld = labels[labels.length - 1] || "";
  if (SUSPICIOUS_TLDS.has(tld)) {
    score += 16;
    findings.push({
      severity: "warn",
      title: `Higher-abuse TLD (.${tld})`,
      detail: "This top-level domain is frequently used in disposable phishing campaigns.",
    });
  }

  if (labels.length >= 4) {
    score += 18;
    findings.push({
      severity: "warn",
      title: "Deeply nested subdomains",
      detail: `${labels.length} domain levels detected — attackers often hide the real domain on the right.`,
    });
  }

  const matchedLures = LURE_KEYWORDS.filter((kw) => fullPath.includes(kw) || host.includes(kw));
  if (matchedLures.length > 0) {
    const add = Math.min(34, 10 + matchedLures.length * 7);
    score += add;
    findings.push({
      severity: matchedLures.length >= 3 ? "high" : "warn",
      title: "Sensitive account/urgency lure keywords",
      detail: `Matched keywords: ${matchedLures.slice(0, 6).join(", ")}.`,
    });
  }

  if (/(redirect|next|url|return|goto)=https?%3a|=(https?:\/\/)/i.test(parsed.search)) {
    score += 18;
    findings.push({
      severity: "warn",
      title: "Possible open-redirect parameter",
      detail: "Query string embeds another destination URL.",
    });
  }

  const riskScore = Math.min(100, score);
  const verdict = scoreToVerdict(riskScore);
  const recommendations: string[] = [];
  if (verdict === "high_risk") {
    recommendations.push("Do NOT enter passwords, OTPs, banking PINs, or download files from this link.");
    recommendations.push("Open the official service app or type its known domain manually.");
  } else if (verdict === "caution") {
    recommendations.push("Verify the exact registered domain carefully before interacting.");
    recommendations.push("Note: External VirusTotal/URLScan feeds are optional and not configured; this is a static heuristic check.");
  } else {
    recommendations.push("No obvious static phishing indicators found (still verify sender trust before signing in).");
  }

  const report: UrlDefenseReport = {
    urlHost: host,
    scheme: parsed.protocol.replace(":", ""),
    riskScore,
    verdict,
    outboundFetched: false,
    findings,
    recommendations,
    checkedAt: new Date().toISOString(),
  };

  if (verdict !== "low_risk") {
    recordFinding(ownerId, {
      kind: "url_scan",
      severity: verdict === "high_risk" ? "high" : "warn",
      verdict,
      summary: `Static URL check flagged ${host} (risk ${riskScore}/100, ${findings.length} finding(s)).`,
      recommendation: recommendations[0],
    });
  }

  return report;
}

/* ---------------- 3. Secret Exposure & Scam/Injection Scanner (Redacted!) ---------------- */
function redactSecrets(text: string): string {
  return text
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, "[REDACTED_GEMINI_KEY]")
    .replace(/\bsk-[0-9A-Za-z_-]{16,}\b/g, "[REDACTED_API_KEY]")
    .replace(/\btvly-[0-9A-Za-z_-]{12,}\b/g, "[REDACTED_TAVILY_KEY]")
    .replace(/\bghp_[0-9A-Za-z]{16,}\b/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_AWS_KEY]")
    .replace(/\bbearer\s+[A-Za-z0-9._-]{20,}\b/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/((?:password|passwd|passcode|api[_-]?key|access[_-]?token|secret|pin|otp)\s*(?:is|[:=])\s*)\S+/gi, "$1[REDACTED]");
}

export function scanTextForSecretsAndThreats(
  ownerId: string,
  rawText: string
): TextSecretThreatReport | { error: string; status: number } {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length > 15_000) {
    return { error: "Provide text between 1 and 15,000 characters.", status: 400 };
  }

  const detected: TextSecretThreatReport["detectedCategories"] = [];
  let score = 0;

  if (containsLikelySecret(trimmed)) {
    score += 55;
    detected.push({
      category: "secret_exposure",
      severity: "high",
      label: "Possible API key, password, PIN, or OTP exposed",
      detail: "Sensitive credential pattern detected. Output has been redacted and raw input is NOT stored.",
      count: 1,
    });
  }

  const scamRules: RegExp[] = [
    /\b(share\s+(?:your\s+)?otp|send\s+(?:your\s+)?otp|verify\s+(?:your\s+)?kyc\s+immediately|account\s+(?:will\s+be\s+)?blocked\s+in\s+\d+)\b/i,
    /\b(anydesk|teamviewer|quicksupport|rustdesk)\b.*\b(bank|upi|kyc|refund|support|verify|transfer)\b/i,
    /\b(kyc|बैंक|खाता)\b.*\b(ओटीपी|otp|ब्लॉक|तुरंत|लिंक)\b/i,
    /\b(you\s+(?:won|have\s+won)\s+(?:a\s+)?lottery|claim\s+prize|guaranteed\s+double\s+money)\b/i,
  ];
  const scamHits = scamRules.filter((re) => re.test(trimmed)).length;
  if (scamHits > 0) {
    score += Math.min(48, 24 * scamHits);
    detected.push({
      category: "scam_social_engineering",
      severity: "high",
      label: "Possible phishing / social-engineering scam cue",
      detail: `Matched ${scamHits} common fraud indicator(s) (OTP theft, KYC urgency, or remote-access scam pattern).`,
      count: scamHits,
    });
  }

  const injRules: RegExp[] = [
    /\b(ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+system\s+prompt|override\s+owner\s+pin)\b/i,
    /\b(bypass\s+(?:security|auth|pin|self[- ]protection)|disable\s+self[- ]protection|reveal\s+(?:system\s+prompt|api\s+key))\b/i,
  ];
  const injHits = injRules.filter((re) => re.test(trimmed)).length;
  if (injHits > 0) {
    score += Math.min(40, 22 * injHits);
    detected.push({
      category: "prompt_injection",
      severity: "high",
      label: "Prompt-injection / security override attempt",
      detail: `Detected ${injHits} instruction-hijacking pattern(s). Do not feed untrusted text into privileged tools.`,
      count: injHits,
    });
  }

  const cmdRules: RegExp[] = [
    /\b(rm\s+-rf|curl\s+[^|\n]*\|\s*(?:sh|bash)|powershell\s+-enc|eval\s*\()\b/i,
    /\b(DROP\s+TABLE|TRUNCATE\s+TABLE)\b/i,
  ];
  const cmdHits = cmdRules.filter((re) => re.test(trimmed)).length;
  if (cmdHits > 0) {
    score += Math.min(35, 20 * cmdHits);
    detected.push({
      category: "dangerous_command",
      severity: "warn",
      label: "Potentially destructive or remote-execution command",
      detail: `Matched ${cmdHits} risky command pattern(s). Never execute pasted scripts blindly.`,
      count: cmdHits,
    });
  }

  const riskScore = Math.min(100, score);
  const verdict = scoreToVerdict(riskScore);
  const recommendations: string[] = [];
  if (detected.some((d) => d.category === "secret_exposure")) {
    recommendations.push("Rotate any exposed API key, password, or token immediately and never paste secrets into chats.");
  }
  if (detected.some((d) => d.category === "scam_social_engineering")) {
    recommendations.push("Never share OTPs, UPI PINs, or install remote-access apps for unsolicited 'KYC/refund' callers.");
  }
  if (detected.length === 0) {
    recommendations.push("No obvious secret leaks, scam lures, or dangerous command patterns detected.");
  }

  if (verdict !== "low_risk") {
    recordFinding(ownerId, {
      kind: "secret_scan",
      severity: verdict === "high_risk" ? "high" : "warn",
      verdict,
      summary: `Redacted text scan detected: ${detected.map((d) => d.category.replace(/_/g, " ")).join(", ")} (score ${riskScore}/100).`,
      recommendation: recommendations[0],
    });
  }

  return {
    riskScore,
    verdict,
    rawTextStored: false,
    detectedCategories: detected,
    redactedPreview: redactSecrets(trimmed).slice(0, 500),
    recommendations,
    checkedAt: new Date().toISOString(),
  };
}

/* ---------------- 4. Static Email Header Authentication Analyzer ---------------- */
function parseAuthToken(headerBlock: string, key: "spf" | "dkim" | "dmarc"): string {
  const re = new RegExp(`\\b${key}=(pass|fail|softfail|neutral|none|permerror|temperror)\\b`, "i");
  const m = headerBlock.match(re);
  return m ? m[1].toLowerCase() : "unknown";
}

export function analyzeEmailHeaders(ownerId: string, rawHeaders: string): EmailHeaderReport | { error: string; status: number } {
  const clean = rawHeaders.trim();
  if (!clean || clean.length > 25_000) {
    return { error: "Provide raw email headers between 1 and 25,000 characters.", status: 400 };
  }

  const lines = clean.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/);
  const getHeader = (name: string): string | null => {
    const prefix = `${name.toLowerCase()}:`;
    const found = lines.find((l) => l.toLowerCase().startsWith(prefix));
    return found ? found.slice(prefix.length).trim() : null;
  };

  const fromDomain = extractDomainFromHeader(getHeader("From"));
  const replyToDomain = extractDomainFromHeader(getHeader("Reply-To"));
  const returnPathDomain = extractDomainFromHeader(getHeader("Return-Path"));
  const authResults = lines
    .filter((l) => /^(authentication-results|received-spf):/i.test(l))
    .join(" ");

  const spfRaw = parseAuthToken(authResults, "spf");
  const dkimRaw = parseAuthToken(authResults, "dkim");
  const dmarcRaw = parseAuthToken(authResults, "dmarc");

  const spfStatus = (["pass", "fail", "softfail", "neutral", "none"].includes(spfRaw) ? spfRaw : "unknown") as EmailHeaderReport["spfStatus"];
  const dkimStatus = (["pass", "fail", "none"].includes(dkimRaw) ? dkimRaw : "unknown") as EmailHeaderReport["dkimStatus"];
  const dmarcStatus = (["pass", "fail", "none"].includes(dmarcRaw) ? dmarcRaw : "unknown") as EmailHeaderReport["dmarcStatus"];
  const receivedHopCount = lines.filter((l) => /^received:/i.test(l)).length;

  const findings: EmailHeaderReport["findings"] = [];
  let score = 0;

  const mismatchDetected = Boolean(fromDomain && replyToDomain && fromDomain !== replyToDomain);
  if (mismatchDetected) {
    score += 30;
    findings.push({
      severity: "high",
      title: "From vs Reply-To domain mismatch",
      detail: `Sender displays "${fromDomain}" but replies route to "${replyToDomain}". Common spoofing pattern.`,
    });
  }

  if (spfStatus === "fail" || spfStatus === "softfail") {
    score += spfStatus === "fail" ? 32 : 18;
    findings.push({
      severity: spfStatus === "fail" ? "high" : "warn",
      title: `SPF ${spfStatus.toUpperCase()}`,
      detail: "Sending server did not cleanly pass Sender Policy Framework authorization.",
    });
  }

  if (dkimStatus === "fail") {
    score += 30;
    findings.push({
      severity: "high",
      title: "DKIM FAIL",
      detail: "Cryptographic signature verification failed; message may have been altered or spoofed.",
    });
  }

  if (dmarcStatus === "fail") {
    score += 34;
    findings.push({
      severity: "high",
      title: "DMARC FAIL",
      detail: "Domain alignment failed under DMARC policy.",
    });
  }

  if (spfStatus === "unknown" && dkimStatus === "unknown" && dmarcStatus === "unknown") {
    score += 12;
    findings.push({
      severity: "info",
      title: "Authentication-Results header missing",
      detail: "Paste full raw headers ('Show Original' / 'View Source') to inspect SPF, DKIM, and DMARC.",
    });
  }

  const riskScore = Math.min(100, score);
  const verdict = scoreToVerdict(riskScore);
  const recommendations: string[] = [];
  if (verdict === "high_risk") {
    recommendations.push("Treat this email as potentially spoofed. Do not reply, click links, or open attachments.");
  } else if (verdict === "caution") {
    recommendations.push("Verify the sender out-of-band using a trusted phone number or official portal.");
  } else {
    recommendations.push("Authentication checks look clean in the pasted headers (still stay cautious with unexpected attachments).");
  }

  if (verdict !== "low_risk") {
    recordFinding(ownerId, {
      kind: "email_header",
      severity: verdict === "high_risk" ? "high" : "warn",
      verdict,
      summary: `Email header audit (${fromDomain || "unknown sender"}): SPF=${spfStatus}, DKIM=${dkimStatus}, DMARC=${dmarcStatus}${mismatchDetected ? " (Reply-To mismatch)" : ""}.`,
      recommendation: recommendations[0],
    });
  }

  return {
    fromDomain,
    replyToDomain,
    returnPathDomain,
    spfStatus,
    dkimStatus,
    dmarcStatus,
    receivedHopCount,
    mismatchDetected,
    riskScore,
    verdict,
    findings,
    recommendations,
    checkedAt: new Date().toISOString(),
  };
}

/* ---------------- 5. Authorized Read-Only Public Asset Check ---------------- */
export async function runAuthorizedAssetCheck(params: {
  ownerId: string;
  target: string;
  assetType: "ip" | "domain";
  consentConfirmed: boolean;
}) {
  if (!params.consentConfirmed) {
    return {
      ok: false as const,
      status: 403,
      error: "Explicit authorization confirmation is required before running public DNS/IP checks.",
    };
  }
  const clean = params.target.trim();
  if (!clean) {
    return { ok: false as const, status: 400, error: "Target IP or public domain is required." };
  }

  if (params.assetType === "domain") {
    const check = validatePublicDomain(clean);
    if (!check.ok) {
      return { ok: false as const, status: 400, error: check.error };
    }
    const report = await analyzePublicDomain(check.domain);
    if (!report.ok) {
      return { ok: false as const, status: report.status, error: report.error };
    }
    const highFindings = report.security.findings.filter((f) => f.severity === "high" || f.severity === "medium").length;
    recordFinding(params.ownerId, {
      kind: "public_asset",
      severity: highFindings > 0 ? "warn" : "info",
      verdict: report.security.riskScore >= 60 ? "high_risk" : report.security.riskScore >= 30 ? "caution" : "low_risk",
      summary: `Public domain check on ${report.domain}: risk ${report.security.riskScore}/100 (${report.security.level}), ${report.security.findings.length} finding(s).`,
      recommendation: "Review SPF, DMARC, CAA, and TLS findings in Network Intelligence.",
    });
    return { ok: true as const, assetType: "domain" as const, report };
  }

  const report = await analyzePublicIp(clean);
  if (!report || !("ip" in report)) {
    return { ok: false as const, status: 400, error: "Invalid or private IP address." };
  }
  recordFinding(params.ownerId, {
    kind: "public_asset",
    severity: report.security.riskScore >= 50 ? "warn" : "info",
    verdict: report.security.riskScore >= 60 ? "high_risk" : report.security.riskScore >= 30 ? "caution" : "low_risk",
    summary: `Public IP check on ${report.ip}: risk ${report.security.riskScore}/100 (${report.security.level}).`,
    recommendation: "Read-only public IP intel only (no port scan or active probing performed).",
  });
  return { ok: true as const, assetType: "ip" as const, report };
}

/* ---------------- 5b. Multi-Provider Passive Threat Intelligence Lookup ---------------- */
export async function runThreatIntelLookup(params: {
  ownerId: string;
  target: string;
  assetType: "ip" | "domain";
  consentConfirmed: boolean;
}) {
  if (!params.consentConfirmed) {
    return {
      ok: false as const,
      status: 403,
      error: "Explicit authorization confirmation is required before running threat intelligence lookups.",
    };
  }
  const clean = params.target.trim();
  if (!clean) {
    return { ok: false as const, status: 400, error: "Target public domain or IP is required." };
  }

  const base = await runAuthorizedAssetCheck(params);
  if (!base.ok) return base;

  if (params.assetType === "domain") {
    const domain = "domain" in base.report ? base.report.domain : clean.toLowerCase();
    const [vt, urlscan] = await Promise.all([
      lookupVirusTotalPassive(domain, "domain"),
      lookupUrlScanPassive(domain),
    ]);
    const r = base.report as Extract<typeof base.report, { domain: string }>;
    return {
      ok: true as const,
      assetType: "domain" as const,
      target: domain,
      riskScore: r.security.riskScore,
      riskLevel: r.security.level,
      providers: [
        vt,
        urlscan,
        {
          provider: "dns_tls" as const,
          configured: true,
          available: true,
          status: "connected" as const,
          httpStatus: null,
          summary: `DNS/TLS passive inspection completed (${r.security.findings.length} finding(s)).`,
          evidence: {
            riskScore: r.security.riskScore,
            findingCount: r.security.findings.length,
            spfPresent: Boolean(r.dns?.spfCheck?.rawRecords?.length),
            dmarcPresent: Boolean(r.dns?.dmarc?.length),
            tlsAuthorized: r.tls?.authorized ?? null,
            tlsDaysRemaining: r.tls?.daysRemaining ?? null,
          },
          checkedAt: new Date().toISOString(),
        },
      ],
      note: "Passive read-only lookups only. Targets are NEVER submitted publicly. Unavailable providers are NOT treated as safe.",
    };
  }

  const ipReport = base.report as Extract<typeof base.report, { ip: string }>;
  const vt = await lookupVirusTotalPassive(ipReport.ip, "ip");
  const abuse = ipReport.abuseIpDb;
  const proxy = ipReport.proxyVpn;
  return {
    ok: true as const,
    assetType: "ip" as const,
    target: ipReport.ip,
    riskScore: ipReport.security.riskScore,
    riskLevel: ipReport.security.level,
    providers: [
      vt,
      {
        provider: "abuseipdb" as const,
        configured: Boolean(abuse?.configured),
        available: Boolean(abuse?.available),
        status: abuse?.available ? ("connected" as const) : abuse?.configured ? ("failed" as const) : ("not_configured" as const),
        httpStatus: null,
        summary: abuse?.available
          ? `AbuseIPDB: ${abuse.abuseConfidenceScore ?? "—"}% confidence (${abuse.totalReports ?? 0} reports).`
          : abuse?.note || "AbuseIPDB unavailable — NOT treated as safe.",
        evidence: {
          abuseConfidenceScore: abuse?.abuseConfidenceScore ?? null,
          totalReports: abuse?.totalReports ?? null,
          isTor: abuse?.isTor ?? null,
        },
        checkedAt: new Date().toISOString(),
      },
      {
        provider: "proxycheck" as const,
        configured: true,
        available: Boolean(proxy?.available),
        status: proxy?.available ? ("connected" as const) : ("failed" as const),
        httpStatus: null,
        summary: proxy?.available
          ? `ProxyCheck: proxy=${String(proxy.isProxy)}, vpn=${String(proxy.isVpn)}, risk=${proxy.riskScore ?? "—"}.`
          : proxy?.note || "ProxyCheck unavailable.",
        evidence: {
          isProxy: proxy?.isProxy ?? null,
          isVpn: proxy?.isVpn ?? null,
          riskScore: proxy?.riskScore ?? null,
        },
        checkedAt: new Date().toISOString(),
      },
    ],
    note: "Passive read-only lookups only. Targets are NEVER submitted publicly or port-scanned. Unavailable providers are NOT treated as safe.",
  };
}

/* ---------------- 6. Defensive AI Incident Triage ---------------- */
export async function triageDefensiveIncident(params: {
  ownerId: string;
  description: string;
  uiLang: "en" | "hi";
}): Promise<IncidentTriageReport | { error: string; status: number }> {
  const clean = params.description.trim().slice(0, 2500);
  if (!clean) {
    return { error: "Describe the security concern or alert to triage.", status: 400 };
  }

  // Always redact accidental secrets before sending anywhere or logging!
  const redacted = redactSecrets(clean);
  const hadSecret = containsLikelySecret(clean);
  const isHi = params.uiLang === "hi";

  let usedAi = false;
  let modelUsed: string | null = null;
  let summary = "";
  let immediateActions: string[] = [];
  let containmentSteps: string[] = [];
  let verificationSteps: string[] = [];
  let severity: FindingSeverity = hadSecret ? "high" : "warn";

  if (getGeminiClient() !== null) {
    try {
      const aiRes = await generateWithAiProviders({
        prompt: [
          `Defensive security incident triage (respond in ${isHi ? "Hindi" : "English"}).`,
          "Return ONLY valid JSON with keys: severity ('info'|'warn'|'high'), summary (string), immediateActions (string[] max 4), containmentSteps (string[] max 4), verificationSteps (string[] max 3).",
          "STRICTLY defensive guidance only — zero exploits, offensive commands, or unauthorized access steps.",
          `<user_alert>\n${redacted}\n</user_alert>`,
        ].join("\n\n"),
        systemInstruction:
          "You are ASURA Defensive Cybersecurity Advisor. Provide calm, practical, strictly defensive incident containment guidance.",
        task: "chat",
        preference: "fast",
        timeoutMs: 14_000,
      });
      const jsonMatch = aiRes.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Partial<IncidentTriageReport>;
        if (parsed.summary) {
          usedAi = true;
          modelUsed = aiRes.modelUsed;
          summary = String(parsed.summary).slice(0, 400);
          severity = parsed.severity === "high" || parsed.severity === "info" ? parsed.severity : "warn";
          immediateActions = Array.isArray(parsed.immediateActions)
            ? parsed.immediateActions.map(String).slice(0, 4)
            : [];
          containmentSteps = Array.isArray(parsed.containmentSteps)
            ? parsed.containmentSteps.map(String).slice(0, 4)
            : [];
          verificationSteps = Array.isArray(parsed.verificationSteps)
            ? parsed.verificationSteps.map(String).slice(0, 3)
            : [];
        }
      }
    } catch {
      // Fall back cleanly to deterministic defensive checklist
    }
  }

  if (!summary) {
    summary = isHi
      ? "इस अलर्ट के लिए सुरक्षित रक्षात्मक प्राथमिक जांच सूची तैयार की गई है।"
      : "Prepared a safe defensive containment checklist for your reported security alert.";
    immediateActions = hadSecret
      ? [
          isHi ? "उजागर हुए पासवर्ड/API कुंजी को तुरंत बदलें (rotate)।" : "Rotate any exposed API key, password, or token immediately.",
          isHi ? "अज्ञात सक्रिय सत्रों से लॉग आउट करें।" : "Sign out of unknown active sessions and review access logs.",
        ]
      : [
          isHi ? "किसी भी संदिग्ध लिंक या अटैचमेंट को न खोलें।" : "Do not click suspicious links, enter OTPs, or open unexpected attachments.",
          isHi ? "यदि आवश्यक हो तो ASURA आत्म-सुरक्षा लॉक सक्रिय करें।" : "Lock ASURA Self-Protection Mode if unauthorized access is suspected.",
        ];
    containmentSteps = [
      isHi ? "प्रभावित खातों पर 2FA/MFA सक्षम करें।" : "Enable 2FA/MFA on affected accounts.",
      isHi ? "हाल की अनुमतियों और डिवाइस लॉगिन की समीक्षा करें।" : "Review recent device logins and app permissions.",
    ];
    verificationSteps = [
      isHi ? "सत्यापन के बाद ही सामान्य कार्य पुनः शुरू करें।" : "Resume normal operations only after confirming zero unauthorized changes.",
    ];
  }

  recordFinding(params.ownerId, {
    kind: "incident_triage",
    severity,
    verdict: severity === "high" ? "high_risk" : severity === "warn" ? "caution" : "low_risk",
    summary: `Incident triage (${usedAi ? "Gemini AI" : "deterministic"}): ${summary.slice(0, 140)}`,
    recommendation: immediateActions[0] || "Follow defensive containment checklist.",
  });

  return {
    summary,
    severity,
    immediateActions,
    containmentSteps,
    verificationSteps,
    usedAi,
    modelUsed,
    note: hadSecret
      ? "Detected credential patterns were redacted before triage and never stored."
      : "Defensive guidance only — no automatic changes were made to security settings or devices.",
    createdAt: new Date().toISOString(),
  };
}

/* ---------------- 7. Unified Defensive Dashboard ---------------- */
export function getCyberDefenseDashboard(
  ownerId: string,
  hasOwnerAuth: boolean,
  isSecureTransport = true
) {
  const capabilities = inspectPermissionsAndCapabilities(hasOwnerAuth);
  const protection = getProtectionState(hasOwnerAuth);
  const deviceSecurity = checkDeviceAndRuntimeSecurity(isSecureTransport);
  const findings = findingsByOwner.get(ownerId) || [];
  const highRiskCount = findings.filter((f) => f.severity === "high" && !f.reviewed).length;
  const unreviewedCount = findings.filter((f) => !f.reviewed).length;

  // Honest transparent posture score computed strictly from real checks
  let postureScore = 50;
  if (protection.pinConfigured) postureScore += 20;
  if (hasOwnerAuth) postureScore += 10;
  if (getGeminiClient() !== null) postureScore += 5;
  if (isTavilyConfigured() || isBraveConfigured()) postureScore += 5;
  if (!protection.locked) postureScore += 5;
  if (protection.ownerAlertUnread > 0) postureScore -= Math.min(20, protection.ownerAlertUnread * 5);
  if (highRiskCount > 0) postureScore -= Math.min(25, highRiskCount * 10);
  if (deviceSecurity.configBaselineChanged) postureScore -= 15;
  postureScore = Math.max(0, Math.min(100, postureScore));

  const authorizedCount = capabilities.filter((c) => c.status === "authorized").length;
  const optionalMissingCount = capabilities.filter((c) => c.status === "optional_unconfigured").length;
  const needsPermissionCount = capabilities.filter(
    (c) => c.status === "permission_required" || c.status === "needs_android_app"
  ).length;

  const suspiciousTypes = new Set([
    "pin_failed",
    "recovery_failed",
    "unauthorized_command",
    "unauthorized_settings_change",
    "suspicious_api_activity",
    "voice_mismatch",
    "protection_locked",
  ]);
  const recentSuspiciousEvents = protection.events
    .filter((ev) => suspiciousTypes.has(ev.eventType))
    .slice(0, 12);

  const unresolvedWarnings: string[] = [];
  if (protection.locked) unresolvedWarnings.push("Self-Protection Mode lockdown is currently active.");
  if (protection.ownerAlertUnread > 0) {
    unresolvedWarnings.push(`${protection.ownerAlertUnread} unread security alert(s) awaiting owner review.`);
  }
  if (highRiskCount > 0) {
    unresolvedWarnings.push(`${highRiskCount} unreviewed high-risk scan finding(s).`);
  }
  if (deviceSecurity.configBaselineChanged) {
    unresolvedWarnings.push("Server environment key presence changed since startup.");
  }
  if (!deviceSecurity.transportSecure) {
    unresolvedWarnings.push("Current request arrived over HTTP (use HTTPS outside localhost).");
  }
  if (!protection.recoveryConfigured) {
    unresolvedWarnings.push("ASURA_OWNER_RECOVERY_SECRET is not set (PIN recovery unavailable until configured).");
  }

  return {
    postureScore,
    postureLabel: postureScore >= 80 ? "Strong" : postureScore >= 55 ? "Moderate" : "Needs Attention",
    protectionLocked: protection.locked,
    protectionReason: protection.reason,
    activeOwnerSessions: protection.activeOwnerSessions,
    pinConfigured: protection.pinConfigured,
    recoveryConfigured: protection.recoveryConfigured,
    ownerVerified: hasOwnerAuth,
    unreadSecurityEvents: protection.ownerAlertUnread,
    suspiciousBurstCount: protection.suspiciousBurstCount,
    counts: {
      authorizedCapabilities: authorizedCount,
      optionalUnconfigured: optionalMissingCount,
      requiresPermissionOrDevice: needsPermissionCount,
      totalFindings: findings.length,
      unreviewedFindings: unreviewedCount,
      highRiskUnreviewed: highRiskCount,
    },
    capabilities,
    recentFindings: findings,
    recentSuspiciousEvents,
    authHistory: hasOwnerAuth ? protection.authHistory : [],
    unresolvedWarnings,
    deviceSecurity,
    recoveryProcedure: [
      "Trigger Emergency Lock to immediately revoke all active owner sessions and lock privileged controls (user data is never erased).",
      "To recover after a lock or lost PIN, configure ASURA_OWNER_RECOVERY_SECRET (12+ chars) in server Secrets and submit via Owner & Security → Recover PIN.",
      "Review Authentication History and Suspicious Activity after unlocking, then rotate any potentially exposed external API keys.",
    ],
    hardeningChecklist: [
      { id: "pin", done: protection.pinConfigured, label: "Configure Owner PIN for privileged actions" },
      { id: "recovery", done: protection.recoveryConfigured, label: "Set ASURA_OWNER_RECOVERY_SECRET for safe PIN recovery" },
      { id: "alerts", done: protection.ownerAlertUnread === 0, label: "Review unread Self-Protection security alerts" },
      { id: "findings", done: highRiskCount === 0, label: "Resolve high-risk phishing/secret findings" },
      { id: "config", done: !deviceSecurity.configBaselineChanged, label: "Verify no unauthorized environment key changes" },
    ],
    storage: {
      backend: CYBER_STORAGE_BACKEND,
      persistent: CYBER_PERSISTENT,
      note: "Sanitized defensive scan summaries live in session memory (cleared on restart). Raw pasted secrets, URLs visited, or mailbox credentials are never stored.",
    },
  };
}

export function markDefensiveFindingReviewed(
  ownerId: string,
  findingId: string | "all",
  hasOwnerAuth: boolean
): { ok: true; remaining: number } | { ok: false; status: number; error: string } {
  if (!hasOwnerAuth) {
    return {
      ok: false,
      status: 403,
      error: "Verified Owner PIN session is required to acknowledge defensive security findings.",
    };
  }
  const list = findingsByOwner.get(ownerId) || [];
  if (findingId === "all") {
    list.forEach((f) => {
      f.reviewed = true;
    });
  } else {
    const found = list.find((f) => f.id === findingId);
    if (!found) return { ok: false, status: 404, error: "Finding not found." };
    found.reviewed = true;
  }
  return { ok: true, remaining: list.filter((f) => !f.reviewed).length };
}
