import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { lookupPublicIpGeolocation, validatePublicIp } from "./ipGeolocation.ts";
import type { IpGeolocationResult } from "./ipGeolocation.ts";

/* ---------------- Types ---------------- */
export interface ProxyVpnIntel {
  available: boolean;
  source: string;
  isProxy: boolean | null;
  isVpn: boolean | null;
  connectionType: string | null;
  riskScore: number | null; // 0..100
  provider: string | null;
  organisation: string | null;
  range: string | null;
  note?: string;
}

export interface ThreatSurfaceIntel {
  available: boolean;
  source: string;
  openPorts: number[];
  hostnames: string[];
  tags: string[];
  vulns: string[];
  cpes: string[];
  note?: string;
}

export interface AbuseIpDbIntel {
  available: boolean;
  configured: boolean;
  source: string;
  abuseConfidenceScore: number | null;
  totalReports: number | null;
  lastReportedAt: string | null;
  usageType: string | null;
  isTor: boolean | null;
  note?: string;
}

export interface RipestatIntel {
  available: boolean;
  source: string;
  bgpPrefix: string | null;
  asns: string[];
  abuseContacts: string[];
  note?: string;
}

export type DnsVerificationStatus =
  | "verified_present"
  | "verified_absent"
  | "lookup_failed"
  | "unverified";

export interface DnsRecordCheck<T> {
  recordType: "TXT" | "SPF" | "DMARC" | "CAA";
  status: DnsVerificationStatus;
  source: string;
  checkedAt: string;
  rcode: number | null;
  error: string | null;
  rawRecords: string[];
  parsed: T;
}

export interface ParsedSpfRecord {
  raw: string;
  validStart: boolean;
  mechanisms: string[];
  includeDomains: string[];
  qualifier: string | null;
  allPolicy: "pass" | "neutral" | "softfail" | "hardfail" | "missing";
  redirect: string | null;
}

export interface ParsedDmarcRecord {
  raw: string;
  validStart: boolean;
  policy: string | null;
  subdomainPolicy: string | null;
  rua: string[];
  ruf: string[];
  percentage: number | null;
}

export interface ParsedCaaRecord {
  critical: number;
  tag: string;
  value: string;
  raw: string;
}

export interface SecurityFinding {
  severity: "info" | "low" | "medium" | "high";
  title: string;
  titleHi: string;
  detail: string;
  detailHi: string;
  verificationStatus?: DnsVerificationStatus;
  source?: string;
  checkedAt?: string;
  evidence?: string[];
  countedInScore?: boolean;
  scoreImpact?: number;
}

export interface NetworkSecurityAssessment {
  riskScore: number; // 0..100
  level: "low" | "moderate" | "elevated" | "high";
  levelLabel: string;
  levelLabelHi: string;
  findings: SecurityFinding[];
  verifiedChecksCount?: number;
  unverifiedChecksCount?: number;
  scoreBasis?: string;
  scoreBasisHi?: string;
}

export interface IpAnalysisReport {
  ok: true;
  targetType: "ip";
  ip: string;
  ipVersion: 4 | 6;
  checkedAt: string;
  confidenceScore: number; // 0..85 overall intelligence confidence
  confidenceLabel: string;
  geolocation: IpGeolocationResult | null;
  reverseDns: string[];
  proxyVpn: ProxyVpnIntel;
  threatSurface: ThreatSurfaceIntel;
  abuseIpDb: AbuseIpDbIntel;
  routing: RipestatIntel;
  security: NetworkSecurityAssessment;
  sourcesQueried: Array<{ name: string; status: "live" | "unavailable" | "unconfigured"; detail?: string }>;
  privacyNote: string;
  privacyNoteHi: string;
}

export interface DomainDnsRecords {
  a: string[];
  aaaa: string[];
  mx: Array<{ exchange: string; priority: number }>;
  ns: string[];
  cname: string[];
  txt: string[];
  txtCount: number;
  dmarc: string[];
  caa: Array<{ critical: number; issue?: string; issuewild?: string; iodef?: string; raw?: string }>;
  soa: { nsname: string; hostmaster: string; serial: number } | null;
  spfCheck: DnsRecordCheck<ParsedSpfRecord[]>;
  dmarcCheck: DnsRecordCheck<ParsedDmarcRecord[]>;
  caaCheck: DnsRecordCheck<ParsedCaaRecord[]>;
  txtCheck: DnsRecordCheck<{ totalCount: number; truncatedForDisplay: boolean }>;
}

export interface TlsInspectionResult {
  available: boolean;
  protocol: string | null;
  cipher: string | null;
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  authorized: boolean | null;
  sanCount: number | null;
  note?: string;
}

export interface DomainRdapResult {
  available: boolean;
  source: string;
  handle: string | null;
  registrar: string | null;
  status: string[];
  registeredAt: string | null;
  expiresAt: string | null;
  updatedAt: string | null;
  nameservers: string[];
  note?: string;
}

export interface DomainAnalysisReport {
  ok: true;
  targetType: "domain";
  domain: string;
  checkedAt: string;
  confidenceScore: number;
  confidenceLabel: string;
  dns: DomainDnsRecords;
  primaryIp: string | null;
  blockedPrivateResolution: boolean;
  geolocation: IpGeolocationResult | null;
  proxyVpn: ProxyVpnIntel | null;
  threatSurface: ThreatSurfaceIntel | null;
  routing: RipestatIntel | null;
  tls: TlsInspectionResult;
  rdap: DomainRdapResult;
  security: NetworkSecurityAssessment;
  sourcesQueried: Array<{ name: string; status: "live" | "unavailable" | "unconfigured"; detail?: string }>;
  privacyNote: string;
  privacyNoteHi: string;
}

/* ---------------- Helpers ---------------- */
async function fetchJsonWithTimeout(url: string, timeoutMs = 7000, headers?: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ASURA-AI-Network-Intelligence/1.0",
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false as const, status: res.status };
    }
    const data = await res.json();
    return { ok: true as const, status: res.status, data };
  } catch {
    return { ok: false as const, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ---------------- Verified DNS-over-HTTPS + Parsing Helpers ---------------- */
interface DoHAnswer {
  name?: string;
  type?: number;
  TTL?: number;
  data?: string;
}

interface DoHJsonResponse {
  Status?: number;
  Answer?: DoHAnswer[];
}

interface RawDnsQueryOutcome {
  ok: boolean;
  rcode: number | null;
  rawAnswers: string[];
  source: string;
  checkedAt: string;
  error: string | null;
}

const DNS_TYPE_CODES = {
  TXT: 16,
  CAA: 257,
} as const;

const DOH_ENDPOINTS: Array<{ name: string; buildUrl: (name: string, type: string) => string }> = [
  {
    name: "Cloudflare DoH (cloudflare-dns.com)",
    buildUrl: (name, type) =>
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
  },
  {
    name: "Google DoH (dns.google)",
    buildUrl: (name, type) =>
      `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
  },
];

function rcodeLabel(rcode: number | null): string {
  if (rcode === 0) return "NOERROR (0)";
  if (rcode === 1) return "FORMERR (1)";
  if (rcode === 2) return "SERVFAIL (2)";
  if (rcode === 3) return "NXDOMAIN (3)";
  if (rcode === 4) return "NOTIMP (4)";
  if (rcode === 5) return "REFUSED (5)";
  return rcode === null ? "UNKNOWN" : `RCODE ${rcode}`;
}

function unquoteDoHTxtData(data: string): string {
  const trimmed = data.trim();
  if (!trimmed) return "";
  // RFC 7208: TXT records may consist of one or more quoted character-strings separated by whitespace
  const parts: string[] = [];
  let i = 0;
  let matchedQuoted = false;
  while (i < trimmed.length) {
    while (i < trimmed.length && /\s/.test(trimmed[i])) i++;
    if (i >= trimmed.length) break;
    if (trimmed[i] === '"') {
      matchedQuoted = true;
      i++;
      let chunk = "";
      while (i < trimmed.length) {
        const ch = trimmed[i];
        if (ch === "\\" && i + 1 < trimmed.length) {
          chunk += trimmed[i + 1];
          i += 2;
        } else if (ch === '"') {
          i++;
          break;
        } else {
          chunk += ch;
          i++;
        }
      }
      parts.push(chunk);
    } else {
      // Unquoted fallback token
      let start = i;
      while (i < trimmed.length && !/\s/.test(trimmed[i])) i++;
      parts.push(trimmed.slice(start, i));
    }
  }
  return matchedQuoted ? parts.join("") : trimmed;
}

function decodeRfc3597CaaHex(data: string): ParsedCaaRecord | null {
  const m = data.trim().match(/^\\#\s+\d+\s+([0-9a-fA-F\s]+)$/);
  if (!m) return null;
  const hex = m[1].replace(/\s+/g, "");
  if (hex.length < 6 || hex.length % 2 !== 0) return null;
  try {
    const buf = Buffer.from(hex, "hex");
    const critical = buf[0];
    const tagLen = buf[1];
    if (2 + tagLen > buf.length) return null;
    const tag = buf.subarray(2, 2 + tagLen).toString("ascii").toLowerCase();
    const value = buf.subarray(2 + tagLen).toString("utf8");
    return {
      critical,
      tag,
      value,
      raw: `${critical} ${tag} "${value}"`,
    };
  } catch {
    return null;
  }
}

function parseCaaRawData(rawInput: string): ParsedCaaRecord | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const rfc3597 = decodeRfc3597CaaHex(trimmed);
  if (rfc3597) return rfc3597;

  const m = trimmed.match(/^(\d+)\s+([a-zA-Z0-9-]+)\s+(.*)$/);
  if (!m) return null;
  const critical = Number.parseInt(m[1], 10);
  const tag = m[2].toLowerCase();
  let value = m[3].trim();
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    value = value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return {
    critical: Number.isFinite(critical) ? critical : 0,
    tag,
    value,
    raw: trimmed,
  };
}

function parseSpfRecord(raw: string): ParsedSpfRecord {
  const normalized = raw.trim();
  const validStart = /^v=spf1(?:\s|$)/i.test(normalized);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const mechanisms = tokens.slice(1);
  const includeDomains: string[] = [];
  let redirect: string | null = null;
  let qualifier: string | null = null;
  let allPolicy: ParsedSpfRecord["allPolicy"] = "missing";

  for (const tok of mechanisms) {
    const lower = tok.toLowerCase();
    if (lower.startsWith("include:")) {
      const target = tok.slice("include:".length).trim();
      if (target) includeDomains.push(target);
    } else if (lower.startsWith("redirect=")) {
      const target = tok.slice("redirect=".length).trim();
      if (target) redirect = target;
    } else if (/^[+\-~?]?all$/i.test(tok)) {
      qualifier = tok.length === 4 ? tok[0] : "+";
      if (qualifier === "-") allPolicy = "hardfail";
      else if (qualifier === "~") allPolicy = "softfail";
      else if (qualifier === "?") allPolicy = "neutral";
      else allPolicy = "pass";
    }
  }

  return {
    raw: normalized,
    validStart,
    mechanisms,
    includeDomains,
    qualifier,
    allPolicy,
    redirect,
  };
}

function parseDmarcRecord(raw: string): ParsedDmarcRecord {
  const normalized = raw.trim();
  const validStart = /^v=dmarc1(?:\s|;|$)/i.test(normalized);
  const tags = normalized
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);

  let policy: string | null = null;
  let subdomainPolicy: string | null = null;
  const rua: string[] = [];
  const ruf: string[] = [];
  let percentage: number | null = null;

  for (const tag of tags) {
    const eq = tag.indexOf("=");
    if (eq === -1) continue;
    const key = tag.slice(0, eq).trim().toLowerCase();
    const val = tag.slice(eq + 1).trim();
    if (key === "p") policy = val.toLowerCase();
    else if (key === "sp") subdomainPolicy = val.toLowerCase();
    else if (key === "pct") {
      const parsedPct = Number.parseInt(val, 10);
      if (Number.isFinite(parsedPct)) percentage = parsedPct;
    } else if (key === "rua") {
      rua.push(
        ...val
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (key === "ruf") {
      ruf.push(
        ...val
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    }
  }

  return {
    raw: normalized,
    validStart,
    policy,
    subdomainPolicy,
    rua,
    ruf,
    percentage,
  };
}

async function queryDoH(name: string, type: "TXT" | "CAA"): Promise<RawDnsQueryOutcome> {
  const expectedTypeCode = DNS_TYPE_CODES[type];
  const errors: string[] = [];

  for (const endpoint of DOH_ENDPOINTS) {
    const checkedAt = new Date().toISOString();
    const res = await fetchJsonWithTimeout(
      endpoint.buildUrl(name, type),
      5000,
      { Accept: "application/dns-json" }
    );
    if (!res.ok) {
      errors.push(`${endpoint.name}: HTTP ${res.status || "network/timeout"}`);
      continue;
    }

    const body = res.data as DoHJsonResponse | null;
    const rcode = typeof body?.Status === "number" ? body.Status : null;

    if (rcode === 0 || rcode === 3) {
      const rawAnswers = Array.isArray(body?.Answer)
        ? body.Answer.filter((ans) => ans && ans.type === expectedTypeCode && typeof ans.data === "string").map(
            (ans) => String(ans.data)
          )
        : [];
      return {
        ok: true,
        rcode,
        rawAnswers,
        source: endpoint.name,
        checkedAt,
        error: null,
      };
    }

    errors.push(`${endpoint.name}: ${rcodeLabel(rcode)}`);
  }

  return {
    ok: false,
    rcode: null,
    rawAnswers: [],
    source: DOH_ENDPOINTS.map((e) => e.name).join(" -> "),
    checkedAt: new Date().toISOString(),
    error: errors.join("; ") || "All DoH resolvers failed.",
  };
}

async function resolveVerifiedTxt(domain: string): Promise<{
  status: DnsVerificationStatus;
  source: string;
  checkedAt: string;
  rcode: number | null;
  error: string | null;
  records: string[];
}> {
  const doh = await queryDoH(domain, "TXT");
  if (doh.ok) {
    const records = doh.rawAnswers.map(unquoteDoHTxtData).filter((s) => s.length > 0);
    return {
      status: records.length > 0 ? "verified_present" : "verified_absent",
      source: doh.source,
      checkedAt: doh.checkedAt,
      rcode: doh.rcode,
      error: null,
      records,
    };
  }

  // Fallback to Node.js system DNS resolver ONLY if both DoH endpoints fail
  const checkedAt = new Date().toISOString();
  try {
    const txtRaw = await withTimeout(
      dns.resolveTxt(domain),
      4500,
      null as string[][] | null
    );
    if (txtRaw === null) {
      return {
        status: "lookup_failed",
        source: "DoH failed; Node.js DNS fallback timed out",
        checkedAt,
        rcode: null,
        error: `${doh.error}; Node.js DNS TXT timed out`,
        records: [],
      };
    }
    const records = txtRaw.map((chunks) => chunks.join("")).filter((s) => s.length > 0);
    return {
      status: records.length > 0 ? "verified_present" : "verified_absent",
      source: "Node.js DNS (system resolver fallback)",
      checkedAt,
      rcode: 0,
      error: null,
      records,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || "DNS_ERROR";
    if (code === "ENOTFOUND" || code === "ENODATA") {
      return {
        status: "verified_absent",
        source: "Node.js DNS (system resolver fallback)",
        checkedAt,
        rcode: code === "ENOTFOUND" ? 3 : 0,
        error: null,
        records: [],
      };
    }
    return {
      status: "lookup_failed",
      source: "DoH + Node.js DNS fallback",
      checkedAt,
      rcode: null,
      error: `${doh.error}; Node.js DNS TXT error: ${code}`,
      records: [],
    };
  }
}

async function resolveVerifiedCaa(domain: string): Promise<DnsRecordCheck<ParsedCaaRecord[]>> {
  const doh = await queryDoH(domain, "CAA");
  if (doh.ok) {
    const parsed = doh.rawAnswers
      .map(parseCaaRawData)
      .filter((item): item is ParsedCaaRecord => item !== null);
    return {
      recordType: "CAA",
      status: parsed.length > 0 ? "verified_present" : "verified_absent",
      source: doh.source,
      checkedAt: doh.checkedAt,
      rcode: doh.rcode,
      error: null,
      rawRecords: doh.rawAnswers,
      parsed,
    };
  }

  // Fallback to Node.js DNS ONLY for positive CAA hits; NEVER trust stub ENODATA as absent for CAA
  const checkedAt = new Date().toISOString();
  try {
    const caaRaw = await withTimeout(
      dns.resolveCaa(domain),
      4500,
      null as Array<{ critical: number; issue?: string; issuewild?: string; iodef?: string }> | null
    );
    if (caaRaw && caaRaw.length > 0) {
      const parsed: ParsedCaaRecord[] = [];
      const rawRecords: string[] = [];
      for (const c of caaRaw) {
        if (c.issue !== undefined) {
          const raw = `${c.critical} issue "${c.issue}"`;
          parsed.push({ critical: c.critical, tag: "issue", value: c.issue, raw });
          rawRecords.push(raw);
        } else if (c.issuewild !== undefined) {
          const raw = `${c.critical} issuewild "${c.issuewild}"`;
          parsed.push({ critical: c.critical, tag: "issuewild", value: c.issuewild, raw });
          rawRecords.push(raw);
        } else if (c.iodef !== undefined) {
          const raw = `${c.critical} iodef "${c.iodef}"`;
          parsed.push({ critical: c.critical, tag: "iodef", value: c.iodef, raw });
          rawRecords.push(raw);
        }
      }
      if (parsed.length > 0) {
        return {
          recordType: "CAA",
          status: "verified_present",
          source: "Node.js DNS (system resolver fallback)",
          checkedAt,
          rcode: 0,
          error: null,
          rawRecords,
          parsed,
        };
      }
    }
    return {
      recordType: "CAA",
      status: "lookup_failed",
      source: "DoH failed; Node.js stub resolver cannot confirm CAA absence",
      checkedAt,
      rcode: null,
      error: `${doh.error}; refusing to report CAA absent from system stub resolver alone`,
      rawRecords: [],
      parsed: [],
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || "DNS_ERROR";
    return {
      recordType: "CAA",
      status: "lookup_failed",
      source: "DoH + Node.js DNS fallback",
      checkedAt,
      rcode: null,
      error: `${doh.error}; Node.js DNS CAA error: ${code}`,
      rawRecords: [],
      parsed: [],
    };
  }
}

export function validatePublicDomain(
  raw: unknown
): { ok: true; domain: string } | { ok: false; status: number; errorCode: string; error: string; errorHi: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_DOMAIN",
      error: "Please enter a valid public domain name (e.g. example.com).",
      errorHi: "कृपया एक मान्य सार्वजनिक डोमेन नाम दर्ज करें (जैसे example.com)।",
    };
  }

  let candidate = raw.trim().toLowerCase();
  // Strip URL scheme/path if pasted accidentally
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).hostname.toLowerCase();
    } catch {
      return {
        ok: false,
        status: 400,
        errorCode: "INVALID_DOMAIN",
        error: "Invalid domain format.",
        errorHi: "अमान्य डोमेन प्रारूप।",
      };
    }
  }
  candidate = candidate.replace(/\.$/, "");

  if (candidate.length > 253 || net.isIP(candidate) !== 0) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_DOMAIN",
      error: "Enter a hostname (like example.com). For raw IP addresses, use the IP Analysis mode.",
      errorHi: "कृपया एक डोमेन नाम दर्ज करें (जैसे example.com)। IP पते के लिए IP विश्लेषण मोड चुनें।",
    };
  }

  if (
    candidate === "localhost" ||
    candidate.endsWith(".localhost") ||
    candidate.endsWith(".local") ||
    candidate.endsWith(".internal") ||
    candidate.endsWith(".home.arpa")
  ) {
    return {
      ok: false,
      status: 400,
      errorCode: "PRIVATE_DOMAIN_BLOCKED",
      error: "Private, local, or internal hostnames cannot be inspected.",
      errorHi: "निजी, लोकल या आंतरिक होस्टनेम की जांच नहीं की जा सकती।",
    };
  }

  const labelRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (!labelRegex.test(candidate)) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_DOMAIN",
      error: "Invalid public domain format. Example: google.com or nic.in",
      errorHi: "अमान्य सार्वजनिक डोमेन प्रारूप। उदाहरण: google.com या nic.in",
    };
  }

  return { ok: true, domain: candidate };
}

/* ---------------- External Threat & Provider Lookups ---------------- */
async function lookupProxyCheck(ip: string): Promise<ProxyVpnIntel> {
  const apiKey = process.env.PROXYCHECK_API_KEY?.trim();
  const keyParam = apiKey ? `&key=${encodeURIComponent(apiKey)}` : "";
  const url = `https://proxycheck.io/v2/${encodeURIComponent(ip)}?vpn=1&asn=1&risk=1${keyParam}`;
  const res = await fetchJsonWithTimeout(url, 7000);
  if (!res.ok) {
    return {
      available: false,
      source: "proxycheck.io",
      isProxy: null,
      isVpn: null,
      connectionType: null,
      riskScore: null,
      provider: null,
      organisation: null,
      range: null,
      note: res.status === 429 ? "Daily quota reached on proxycheck.io" : "Service temporarily unavailable",
    };
  }
  const body = res.data as Record<string, unknown>;
  const entry = body?.[ip] as Record<string, unknown> | undefined;
  if (body?.status !== "ok" && body?.status !== "warning") {
    return {
      available: false,
      source: "proxycheck.io",
      isProxy: null,
      isVpn: null,
      connectionType: null,
      riskScore: null,
      provider: null,
      organisation: null,
      range: null,
      note: typeof body?.message === "string" ? body.message : "No record returned",
    };
  }
  if (!entry || typeof entry !== "object") {
    return {
      available: false,
      source: "proxycheck.io",
      isProxy: null,
      isVpn: null,
      connectionType: null,
      riskScore: null,
      provider: null,
      organisation: null,
      range: null,
      note: "IP entry not returned",
    };
  }
  const typeStr = typeof entry.type === "string" ? entry.type : null;
  const proxyFlag = entry.proxy === "yes" ? true : entry.proxy === "no" ? false : null;
  const isVpn =
    typeStr !== null ? /\bvpn\b/i.test(typeStr) || /\btor\b/i.test(typeStr) : proxyFlag === false ? false : null;

  return {
    available: true,
    source: apiKey ? "proxycheck.io (API key)" : "proxycheck.io (Public v2 API)",
    isProxy: proxyFlag,
    isVpn,
    connectionType: typeStr,
    riskScore: typeof entry.risk === "number" && Number.isFinite(entry.risk) ? Math.min(100, Math.max(0, entry.risk)) : null,
    provider: typeof entry.provider === "string" ? entry.provider : null,
    organisation: typeof entry.organisation === "string" ? entry.organisation : null,
    range: typeof entry.range === "string" ? entry.range : null,
  };
}

async function lookupShodanInternetDb(ip: string): Promise<ThreatSurfaceIntel> {
  const url = `https://internetdb.shodan.io/${encodeURIComponent(ip)}`;
  const res = await fetchJsonWithTimeout(url, 7000);
  if (res.status === 404) {
    return {
      available: true,
      source: "Shodan InternetDB (Passive Public Scan DB)",
      openPorts: [],
      hostnames: [],
      tags: [],
      vulns: [],
      cpes: [],
      note: "No open ports or indexed exposures found for this IP in Shodan InternetDB.",
    };
  }
  if (!res.ok) {
    return {
      available: false,
      source: "Shodan InternetDB",
      openPorts: [],
      hostnames: [],
      tags: [],
      vulns: [],
      cpes: [],
      note: "Shodan InternetDB temporarily unavailable.",
    };
  }
  const data = res.data as {
    ports?: unknown;
    hostnames?: unknown;
    tags?: unknown;
    vulns?: unknown;
    cpes?: unknown;
  };
  return {
    available: true,
    source: "Shodan InternetDB (Passive Public Scan DB)",
    openPorts: Array.isArray(data.ports) ? data.ports.filter((p): p is number => typeof p === "number").slice(0, 40) : [],
    hostnames: Array.isArray(data.hostnames) ? data.hostnames.filter((h): h is string => typeof h === "string").slice(0, 15) : [],
    tags: Array.isArray(data.tags) ? data.tags.filter((t): t is string => typeof t === "string").slice(0, 15) : [],
    vulns: Array.isArray(data.vulns) ? data.vulns.filter((v): v is string => typeof v === "string").slice(0, 25) : [],
    cpes: Array.isArray(data.cpes) ? data.cpes.filter((c): c is string => typeof c === "string").slice(0, 15) : [],
  };
}

async function lookupAbuseIpDb(ip: string): Promise<AbuseIpDbIntel> {
  const apiKey = process.env.ABUSEIPDB_API_KEY?.trim();
  if (!apiKey) {
    return {
      available: false,
      configured: false,
      source: "AbuseIPDB (Optional Server Secret)",
      abuseConfidenceScore: null,
      totalReports: null,
      lastReportedAt: null,
      usageType: null,
      isTor: null,
      note: "Add ABUSEIPDB_API_KEY in server Secrets to enable crowdsourced abuse reports.",
    };
  }
  const url = `https://api.abuseipdb.com/api/v2/check?ipAddress=${encodeURIComponent(ip)}&maxAgeInDays=90`;
  const res = await fetchJsonWithTimeout(url, 7000, { Key: apiKey });
  if (!res.ok) {
    return {
      available: false,
      configured: true,
      source: "AbuseIPDB API v2",
      abuseConfidenceScore: null,
      totalReports: null,
      lastReportedAt: null,
      usageType: null,
      isTor: null,
      note: res.status === 429 ? "AbuseIPDB quota reached." : "AbuseIPDB check failed.",
    };
  }
  const payload = (res.data as { data?: Record<string, unknown> })?.data ?? {};
  return {
    available: true,
    configured: true,
    source: "AbuseIPDB API v2 (90-day reports)",
    abuseConfidenceScore:
      typeof payload.abuseConfidenceScore === "number" ? payload.abuseConfidenceScore : null,
    totalReports: typeof payload.totalReports === "number" ? payload.totalReports : null,
    lastReportedAt: typeof payload.lastReportedAt === "string" ? payload.lastReportedAt : null,
    usageType: typeof payload.usageType === "string" ? payload.usageType : null,
    isTor: typeof payload.isTor === "boolean" ? payload.isTor : null,
  };
}

async function lookupRipestat(ip: string): Promise<RipestatIntel> {
  const [netRes, abuseRes] = await Promise.all([
    fetchJsonWithTimeout(`https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}`, 6500),
    fetchJsonWithTimeout(`https://stat.ripe.net/data/abuse-contact-finder/data.json?resource=${encodeURIComponent(ip)}`, 6500),
  ]);

  if (!netRes.ok && !abuseRes.ok) {
    return {
      available: false,
      source: "RIPEstat BGP & Abuse Registry",
      bgpPrefix: null,
      asns: [],
      abuseContacts: [],
      note: "RIPEstat registry temporarily unavailable.",
    };
  }

  const netData = (netRes.ok ? (netRes.data as { data?: { prefix?: string; asns?: string[] } })?.data : undefined) ?? {};
  const abuseData =
    (abuseRes.ok ? (abuseRes.data as { data?: { abuse_contacts?: string[] } })?.data : undefined) ?? {};

  return {
    available: true,
    source: "RIPEstat Public BGP & RIR Registry",
    bgpPrefix: typeof netData.prefix === "string" ? netData.prefix : null,
    asns: Array.isArray(netData.asns)
      ? netData.asns.filter((a): a is string => typeof a === "string").map((a) => (a.startsWith("AS") ? a : `AS${a}`)).slice(0, 6)
      : [],
    abuseContacts: Array.isArray(abuseData.abuse_contacts)
      ? abuseData.abuse_contacts.filter((e): e is string => typeof e === "string").slice(0, 4)
      : [],
  };
}

async function lookupReverseDns(ip: string): Promise<string[]> {
  return withTimeout(
    dns.reverse(ip).then((list) => list.slice(0, 8)).catch(() => []),
    3500,
    []
  );
}

/* ---------------- Security Assessment Engines ---------------- */
function assessIpSecurity(params: {
  proxyVpn: ProxyVpnIntel;
  threatSurface: ThreatSurfaceIntel;
  abuseIpDb: AbuseIpDbIntel;
}): NetworkSecurityAssessment {
  let score = 0;
  const findings: SecurityFinding[] = [];
  const { proxyVpn, threatSurface, abuseIpDb } = params;

  if (proxyVpn.isProxy) {
    score += 22;
    findings.push({
      severity: "medium",
      title: `Proxy / anonymizer detected (${proxyVpn.connectionType || "Proxy"})`,
      titleHi: `प्रॉक्सी / एनोनिमाइज़र मिला (${proxyVpn.connectionType || "Proxy"})`,
      detail: "Public threat intelligence flags this IP as routing through a proxy or VPN service.",
      detailHi: "सार्वजनिक डेटाबेस के अनुसार यह IP किसी प्रॉक्सी या VPN सेवा के माध्यम से जा रहा है।",
    });
  }
  if (proxyVpn.riskScore !== null && proxyVpn.riskScore >= 40) {
    score += Math.min(30, Math.round(proxyVpn.riskScore * 0.4));
    findings.push({
      severity: proxyVpn.riskScore >= 70 ? "high" : "medium",
      title: `Elevated proxycheck risk score (${proxyVpn.riskScore}/100)`,
      titleHi: `उच्च proxycheck जोखिम स्कोर (${proxyVpn.riskScore}/100)`,
      detail: "Higher historical risk score reported by proxycheck.io public intelligence.",
      detailHi: "proxycheck.io द्वारा इस IP के लिए अधिक ऐतिहासिक जोखिम स्कोर दर्ज किया गया है।",
    });
  }

  if (abuseIpDb.available && abuseIpDb.abuseConfidenceScore !== null && abuseIpDb.abuseConfidenceScore > 0) {
    score += Math.min(40, Math.round(abuseIpDb.abuseConfidenceScore * 0.45));
    findings.push({
      severity: abuseIpDb.abuseConfidenceScore >= 50 ? "high" : "medium",
      title: `AbuseIPDB reports: ${abuseIpDb.totalReports ?? 0} (${abuseIpDb.abuseConfidenceScore}% confidence)`,
      titleHi: `AbuseIPDB रिपोर्ट: ${abuseIpDb.totalReports ?? 0} (${abuseIpDb.abuseConfidenceScore}% स्कोर)`,
      detail: "Public abuse reports submitted within the last 90 days.",
      detailHi: "पिछले 90 दिनों में दर्ज की गई सार्वजनिक दुरुपयोग रिपोर्ट।",
    });
  }

  if (threatSurface.available) {
    if (threatSurface.vulns.length > 0) {
      score += Math.min(35, 15 + threatSurface.vulns.length * 5);
      findings.push({
        severity: "high",
        title: `${threatSurface.vulns.length} known CVE(s) indexed`,
        titleHi: `${threatSurface.vulns.length} ज्ञात CVE कमजोरियां मिलीं`,
        detail: `Shodan InternetDB lists: ${threatSurface.vulns.slice(0, 6).join(", ")}`,
        detailHi: `Shodan InternetDB सूची: ${threatSurface.vulns.slice(0, 6).join(", ")}`,
      });
    }
    const sensitivePorts = threatSurface.openPorts.filter((p) =>
      [21, 22, 23, 445, 1433, 3306, 3389, 5432, 5900, 6379, 27017].includes(p)
    );
    if (sensitivePorts.length > 0) {
      score += Math.min(20, sensitivePorts.length * 7);
      findings.push({
        severity: sensitivePorts.includes(23) || sensitivePorts.includes(3389) ? "high" : "medium",
        title: `Exposed admin/database port(s): ${sensitivePorts.join(", ")}`,
        titleHi: `संवेदनशील पोर्ट खुले: ${sensitivePorts.join(", ")}`,
        detail: "Indexed public services on remote-access or database ports increase attack surface.",
        detailHi: "रिमोट-एक्सेस या डेटाबेस पोर्ट खुले होने से सुरक्षा जोखिम बढ़ सकता है।",
      });
    }
    const riskyTags = threatSurface.tags.filter((t) =>
      ["malware", "botnet", "compromised", "tor", "honeypot", "ransomware", "doublepulsar"].includes(t.toLowerCase())
    );
    if (riskyTags.length > 0) {
      score += 30;
      findings.push({
        severity: "high",
        title: `Threat tags present: ${riskyTags.join(", ")}`,
        titleHi: `जोखिम टैग मौजूद: ${riskyTags.join(", ")}`,
        detail: "Shodan InternetDB tagged this host with sensitive threat indicators.",
        detailHi: "Shodan InternetDB ने इस होस्ट पर संवेदनशील जोखिम टैग दर्ज किए हैं।",
      });
    }
  }

  score = Math.min(100, Math.max(0, score));
  if (findings.length === 0) {
    findings.push({
      severity: "info",
      title: "No critical flags in queried public databases",
      titleHi: "जांचे गए सार्वजनिक डेटाबेस में कोई गंभीर चेतावनी नहीं",
      detail: "Always verify context—absence of public flags does not guarantee total safety.",
      detailHi: "संदर्भ की पुष्टि करें—सार्वजनिक चेतावनी न होने का अर्थ पूर्ण सुरक्षा नहीं है।",
    });
  }

  const level: NetworkSecurityAssessment["level"] =
    score >= 70 ? "high" : score >= 40 ? "elevated" : score >= 15 ? "moderate" : "low";
  const levelMap: Record<NetworkSecurityAssessment["level"], { en: string; hi: string }> = {
    low: { en: "Low Risk Signals", hi: "कम जोखिम संकेत" },
    moderate: { en: "Moderate Caution", hi: "मध्यम सावधानी" },
    elevated: { en: "Elevated Risk", hi: "बढ़ा हुआ जोखिम" },
    high: { en: "High Risk Signals", hi: "उच्च जोखिम संकेत" },
  };

  const checkedAt = new Date().toISOString();
  const normalizedFindings: SecurityFinding[] = findings.map((f) => ({
    ...f,
    verificationStatus: f.verificationStatus ?? "verified_present",
    source: f.source ?? "Public Threat Intelligence APIs",
    checkedAt: f.checkedAt ?? checkedAt,
    countedInScore: f.countedInScore ?? true,
  }));

  return {
    riskScore: score,
    level,
    levelLabel: levelMap[level].en,
    levelLabelHi: levelMap[level].hi,
    findings: normalizedFindings,
    verifiedChecksCount: normalizedFindings.filter((f) => f.countedInScore !== false).length,
    unverifiedChecksCount: normalizedFindings.filter((f) => f.countedInScore === false).length,
  };
}

function assessDomainSecurity(params: {
  dnsRecords: DomainDnsRecords;
  tlsResult: TlsInspectionResult;
  ipAssessment: NetworkSecurityAssessment | null;
}): NetworkSecurityAssessment {
  let score = 0;
  let verifiedChecksCount = 0;
  let unverifiedChecksCount = 0;
  const findings: SecurityFinding[] = [];
  const { dnsRecords, tlsResult, ipAssessment } = params;
  const { spfCheck, dmarcCheck, caaCheck, txtCheck } = dnsRecords;
  const tlsCheckedAt = new Date().toISOString();

  // 1. SPF Assessment (strictly from verified full TXT query)
  if (spfCheck.status === "verified_present" && spfCheck.parsed.length > 0) {
    verifiedChecksCount += 1;
    if (spfCheck.parsed.length > 1) {
      score += 10;
      findings.push({
        severity: "medium",
        title: `Multiple SPF records detected (${spfCheck.parsed.length} records — RFC 7208 PermError risk)`,
        titleHi: `एक से अधिक SPF रिकॉर्ड मिले (${spfCheck.parsed.length} रिकॉर्ड — RFC 7208 त्रुटि जोखिम)`,
        detail: "RFC 7208 allows only one v=spf1 record per domain. Receivers may return PermError and fail SPF checks.",
        detailHi: "RFC 7208 के अनुसार एक डोमेन पर केवल एक ही v=spf1 रिकॉर्ड होना चाहिए।",
        verificationStatus: "verified_present",
        source: spfCheck.source,
        checkedAt: spfCheck.checkedAt,
        evidence: spfCheck.rawRecords,
        countedInScore: true,
        scoreImpact: 10,
      });
    } else {
      const spf = spfCheck.parsed[0];
      if (spf.allPolicy === "pass") {
        score += 14;
        findings.push({
          severity: "medium",
          title: "Overly permissive SPF policy (+all)",
          titleHi: "अत्यधिक खुली SPF नीति (+all)",
          detail: "The +all mechanism authorizes any server on the internet to send email as this domain.",
          detailHi: "+all नियम किसी भी सर्वर को इस डोमेन के नाम से ईमेल भेजने की अनुमति देता है।",
          verificationStatus: "verified_present",
          source: spfCheck.source,
          checkedAt: spfCheck.checkedAt,
          evidence: spfCheck.rawRecords,
          countedInScore: true,
          scoreImpact: 14,
        });
      } else if (spf.allPolicy === "neutral") {
        score += 4;
        findings.push({
          severity: "low",
          title: "Weak SPF policy (?all neutral)",
          titleHi: "कमजोर SPF नीति (?all neutral)",
          detail: `Verified SPF record with ${spf.includeDomains.length} include(s), but ?all does not restrict unauthorized senders.`,
          detailHi: "SPF रिकॉर्ड मिला, पर ?all अनधिकृत प्रेषकों को नहीं रोकता।",
          verificationStatus: "verified_present",
          source: spfCheck.source,
          checkedAt: spfCheck.checkedAt,
          evidence: spfCheck.rawRecords,
          countedInScore: true,
          scoreImpact: 4,
        });
      } else {
        const policyDesc =
          spf.allPolicy === "hardfail"
            ? "strict -all (hardfail)"
            : spf.allPolicy === "softfail"
              ? "~all (softfail)"
              : spf.redirect
                ? `redirect=${spf.redirect}`
                : "no terminal all mechanism";
        findings.push({
          severity: "info",
          title: `SPF record verified (${policyDesc})`,
          titleHi: `SPF रिकॉर्ड सत्यापित (${policyDesc})`,
          detail: `Found 1 v=spf1 record among ${txtCheck.parsed.totalCount} TXT record(s)${spf.includeDomains.length > 0 ? ` · includes: ${spf.includeDomains.join(", ")}` : ""}.`,
          detailHi: `${txtCheck.parsed.totalCount} TXT रिकॉर्ड्स में 1 सत्यापित v=spf1 रिकॉर्ड मिला।`,
          verificationStatus: "verified_present",
          source: spfCheck.source,
          checkedAt: spfCheck.checkedAt,
          evidence: spfCheck.rawRecords,
          countedInScore: true,
          scoreImpact: 0,
        });
      }
    }
  } else if (spfCheck.status === "verified_absent") {
    verifiedChecksCount += 1;
    score += 12;
    findings.push({
      severity: "low",
      title: "SPF record confirmed absent",
      titleHi: "SPF रिकॉर्ड अनुपस्थित पुष्टि हुई",
      detail: `Confirmed via ${spfCheck.source} (${rcodeLabel(spfCheck.rcode)}): 0 records starting with v=spf1 across all ${txtCheck.parsed.totalCount} TXT record(s).`,
      detailHi: `${spfCheck.source} द्वारा पुष्टि: कुल ${txtCheck.parsed.totalCount} TXT रिकॉर्ड्स में कोई v=spf1 रिकॉर्ड नहीं मिला।`,
      verificationStatus: "verified_absent",
      source: spfCheck.source,
      checkedAt: spfCheck.checkedAt,
      evidence: [
        `DNS Response: ${rcodeLabel(spfCheck.rcode)} · TXT records inspected: ${txtCheck.parsed.totalCount} · Matching v=spf1: 0`,
      ],
      countedInScore: true,
      scoreImpact: 12,
    });
  } else {
    unverifiedChecksCount += 1;
    findings.push({
      severity: "info",
      title: "SPF check unverified (DNS lookup failed)",
      titleHi: "SPF जांच असत्यापित (DNS लुकअप विफल)",
      detail: "DNS TXT query failed, so SPF is NOT reported as missing and is excluded from the risk score.",
      detailHi: "DNS TXT लुकअप विफल होने के कारण SPF को अनुपस्थित नहीं माना गया और स्कोर में नहीं जोड़ा गया।",
      verificationStatus: "lookup_failed",
      source: spfCheck.source,
      checkedAt: spfCheck.checkedAt,
      evidence: [spfCheck.error || "Unknown DNS lookup failure."],
      countedInScore: false,
      scoreImpact: 0,
    });
  }

  // 2. DMARC Assessment (strictly from verified _dmarc.<domain> TXT query)
  if (dmarcCheck.status === "verified_present" && dmarcCheck.parsed.length > 0) {
    verifiedChecksCount += 1;
    const dmarc = dmarcCheck.parsed[0];
    if (dmarc.policy === "none") {
      score += 4;
      findings.push({
        severity: "low",
        title: "DMARC record verified (monitoring only: p=none)",
        titleHi: "DMARC रिकॉर्ड सत्यापित (केवल मॉनिटरिंग: p=none)",
        detail: "DMARC is present but set to p=none, which reports spoofing without quarantining or rejecting messages.",
        detailHi: "DMARC मौजूद है पर p=none होने के कारण नकली ईमेल ब्लॉक नहीं होते।",
        verificationStatus: "verified_present",
        source: dmarcCheck.source,
        checkedAt: dmarcCheck.checkedAt,
        evidence: dmarcCheck.rawRecords,
        countedInScore: true,
        scoreImpact: 4,
      });
    } else {
      findings.push({
        severity: "info",
        title: `DMARC policy verified (${dmarc.policy ? `p=${dmarc.policy}` : "active"})`,
        titleHi: `DMARC नीति सत्यापित (${dmarc.policy ? `p=${dmarc.policy}` : "सक्रिय"})`,
        detail: `Receiving mail servers can enforce alignment policy for this domain${dmarc.percentage !== null ? ` (pct=${dmarc.percentage}%)` : ""}.`,
        detailHi: "मेल सर्वर इस डोमेन के विरुद्ध सत्यापित DMARC नीति लागू कर सकते हैं।",
        verificationStatus: "verified_present",
        source: dmarcCheck.source,
        checkedAt: dmarcCheck.checkedAt,
        evidence: dmarcCheck.rawRecords,
        countedInScore: true,
        scoreImpact: 0,
      });
    }
  } else if (dmarcCheck.status === "verified_absent") {
    verifiedChecksCount += 1;
    score += 12;
    findings.push({
      severity: "low",
      title: "DMARC policy (_dmarc) confirmed absent",
      titleHi: "DMARC नीति (_dmarc) अनुपस्थित पुष्टि हुई",
      detail: `Confirmed via ${dmarcCheck.source} (${rcodeLabel(dmarcCheck.rcode)}): no v=DMARC1 record published.`,
      detailHi: `${dmarcCheck.source} द्वारा पुष्टि: कोई v=DMARC1 रिकॉर्ड प्रकाशित नहीं है।`,
      verificationStatus: "verified_absent",
      source: dmarcCheck.source,
      checkedAt: dmarcCheck.checkedAt,
      evidence: [`DNS Response: ${rcodeLabel(dmarcCheck.rcode)} · _dmarc TXT matching v=DMARC1: 0`],
      countedInScore: true,
      scoreImpact: 12,
    });
  } else {
    unverifiedChecksCount += 1;
    findings.push({
      severity: "info",
      title: "DMARC check unverified (DNS lookup failed)",
      titleHi: "DMARC जांच असत्यापित (DNS लुकअप विफल)",
      detail: "DNS query for _dmarc failed, so DMARC is NOT reported as missing and is excluded from the risk score.",
      detailHi: "_dmarc DNS लुकअप विफल होने के कारण इसे अनुपस्थित नहीं माना गया और स्कोर में नहीं जोड़ा गया।",
      verificationStatus: "lookup_failed",
      source: dmarcCheck.source,
      checkedAt: dmarcCheck.checkedAt,
      evidence: [dmarcCheck.error || "Unknown DNS lookup failure."],
      countedInScore: false,
      scoreImpact: 0,
    });
  }

  // 3. CAA Assessment (strictly from DoH-verified CAA response)
  if (caaCheck.status === "verified_present" && caaCheck.parsed.length > 0) {
    verifiedChecksCount += 1;
    const issuers = caaCheck.parsed
      .filter((r) => r.tag === "issue" || r.tag === "issuewild")
      .map((r) => r.value.split(";")[0].trim())
      .filter(Boolean);
    const uniqueIssuers = Array.from(new Set(issuers));
    findings.push({
      severity: "info",
      title: `CAA certificate restriction verified (${caaCheck.parsed.length} record${caaCheck.parsed.length === 1 ? "" : "s"})`,
      titleHi: `CAA प्रमाणपत्र प्रतिबंध सत्यापित (${caaCheck.parsed.length} रिकॉर्ड)`,
      detail: `Authorized CAs restricted via DNS CAA${uniqueIssuers.length > 0 ? `: ${uniqueIssuers.slice(0, 6).join(", ")}` : ""}.`,
      detailHi: "DNS CAA द्वारा अधिकृत प्रमाणपत्र जारीकर्ता (CA) सीमित किए गए हैं।",
      verificationStatus: "verified_present",
      source: caaCheck.source,
      checkedAt: caaCheck.checkedAt,
      evidence: caaCheck.rawRecords,
      countedInScore: true,
      scoreImpact: 0,
    });
  } else if (caaCheck.status === "verified_absent") {
    verifiedChecksCount += 1;
    score += 5;
    findings.push({
      severity: "info",
      title: "CAA record confirmed absent",
      titleHi: "CAA प्रमाणपत्र रिकॉर्ड अनुपस्थित पुष्टि हुई",
      detail: `Optional hardening confirmed absent via ${caaCheck.source} (${rcodeLabel(caaCheck.rcode)}): 0 CAA records returned.`,
      detailHi: `${caaCheck.source} द्वारा पुष्टि: कोई CAA रिकॉर्ड नहीं मिला (वैकल्पिक सुरक्षा)।`,
      verificationStatus: "verified_absent",
      source: caaCheck.source,
      checkedAt: caaCheck.checkedAt,
      evidence: [`DNS Response: ${rcodeLabel(caaCheck.rcode)} · CAA records returned: 0`],
      countedInScore: true,
      scoreImpact: 5,
    });
  } else {
    unverifiedChecksCount += 1;
    findings.push({
      severity: "info",
      title: "CAA check unverified (DNS lookup failed)",
      titleHi: "CAA जांच असत्यापित (DNS लुकअप विफल)",
      detail: "Could not confirm CAA records from an authoritative DoH resolver; excluded from the risk score.",
      detailHi: "विश्वसनीय DoH रिज़ॉल्वर से CAA की पुष्टि नहीं हो सकी; स्कोर से बाहर रखा गया।",
      verificationStatus: "lookup_failed",
      source: caaCheck.source,
      checkedAt: caaCheck.checkedAt,
      evidence: [caaCheck.error || "Unknown DNS lookup failure."],
      countedInScore: false,
      scoreImpact: 0,
    });
  }

  // 4. TLS Certificate Verification
  if (!tlsResult.available) {
    unverifiedChecksCount += 1;
    findings.push({
      severity: "info",
      title: "HTTPS / TLS certificate check unverified",
      titleHi: "पोर्ट 443 पर HTTPS / TLS प्रमाणपत्र जांच असत्यापित",
      detail: `${tlsResult.note || "Could not complete a TLS handshake on port 443."} Excluded from risk score because TLS state could not be verified.`,
      detailHi: `${tlsResult.note || "पोर्ट 443 पर TLS हैंडशेक पूरा नहीं हो सका।"} असत्यापित होने के कारण स्कोर में शामिल नहीं।`,
      verificationStatus: "lookup_failed",
      source: "Direct TLS Handshake (Port 443)",
      checkedAt: tlsCheckedAt,
      evidence: [tlsResult.note || "TLS handshake did not complete."],
      countedInScore: false,
      scoreImpact: 0,
    });
  } else {
    verifiedChecksCount += 1;
    const tlsEvidence = [
      `Protocol: ${tlsResult.protocol || "unknown"} · Cipher: ${tlsResult.cipher || "unknown"}`,
      `Issuer: ${tlsResult.issuer || "unknown"} · Authorized: ${String(tlsResult.authorized)}`,
      `Valid To: ${tlsResult.validTo || "unknown"} (${tlsResult.daysRemaining ?? "?"} days remaining)`,
    ];
    if (tlsResult.authorized === false) {
      score += 28;
      findings.push({
        severity: "high",
        title: "TLS certificate chain not trusted",
        titleHi: "TLS प्रमाणपत्र अविश्वसनीय है",
        detail: "The certificate presented on port 443 failed standard trust validation.",
        detailHi: "पोर्ट 443 पर प्रस्तुत प्रमाणपत्र मानक सत्यापन में विफल रहा।",
        verificationStatus: "verified_present",
        source: "Direct TLS Handshake (Port 443)",
        checkedAt: tlsCheckedAt,
        evidence: tlsEvidence,
        countedInScore: true,
        scoreImpact: 28,
      });
    } else if (tlsResult.daysRemaining !== null && tlsResult.daysRemaining < 14) {
      const impact = tlsResult.daysRemaining < 0 ? 35 : 15;
      score += impact;
      findings.push({
        severity: tlsResult.daysRemaining < 0 ? "high" : "medium",
        title:
          tlsResult.daysRemaining < 0
            ? "TLS certificate expired"
            : `TLS certificate expiring soon (${tlsResult.daysRemaining} days)`,
        titleHi:
          tlsResult.daysRemaining < 0
            ? "TLS प्रमाणपत्र समाप्त हो गया है"
            : `TLS प्रमाणपत्र जल्द समाप्त होगा (${tlsResult.daysRemaining} दिन)`,
        detail: "Prompt certificate renewal prevents browser security warnings.",
        detailHi: "ब्राउज़र चेतावनी से बचने के लिए प्रमाणपत्र समय पर नवीनीकृत करें।",
        verificationStatus: "verified_present",
        source: "Direct TLS Handshake (Port 443)",
        checkedAt: tlsCheckedAt,
        evidence: tlsEvidence,
        countedInScore: true,
        scoreImpact: impact,
      });
    } else {
      findings.push({
        severity: "info",
        title: `TLS certificate verified (${tlsResult.protocol || "TLS"}, ${tlsResult.daysRemaining ?? "?"} days left)`,
        titleHi: `TLS प्रमाणपत्र सत्यापित (${tlsResult.protocol || "TLS"}, ${tlsResult.daysRemaining ?? "?"} दिन शेष)`,
        detail: `Trusted certificate chain verified on port 443 (${tlsResult.issuer || "CA verified"}).`,
        detailHi: "पोर्ट 443 पर विश्वसनीय TLS प्रमाणपत्र श्रृंखला सत्यापित हुई।",
        verificationStatus: "verified_present",
        source: "Direct TLS Handshake (Port 443)",
        checkedAt: tlsCheckedAt,
        evidence: tlsEvidence,
        countedInScore: true,
        scoreImpact: 0,
      });
    }
  }

  // 5. Verified IP Threat Intelligence Signals
  if (ipAssessment && ipAssessment.riskScore > 0) {
    score = Math.min(100, score + Math.round(ipAssessment.riskScore * 0.5));
    for (const f of ipAssessment.findings) {
      if (f.severity !== "info") {
        if (f.countedInScore !== false) verifiedChecksCount += 1;
        else unverifiedChecksCount += 1;
        findings.push(f);
      }
    }
  }

  score = Math.min(100, Math.max(0, score));
  const level: NetworkSecurityAssessment["level"] =
    score >= 70 ? "high" : score >= 40 ? "elevated" : score >= 15 ? "moderate" : "low";
  const levelMap: Record<NetworkSecurityAssessment["level"], { en: string; hi: string }> = {
    low: { en: "Good Security Posture", hi: "अच्छी सुरक्षा स्थिति" },
    moderate: { en: "Moderate Gaps", hi: "मध्यम कमियां" },
    elevated: { en: "Elevated Exposure", hi: "बढ़ा हुआ जोखिम" },
    high: { en: "High Risk Signals", hi: "उच्च जोखिम संकेत" },
  };

  return {
    riskScore: score,
    level,
    levelLabel: levelMap[level].en,
    levelLabelHi: levelMap[level].hi,
    findings,
    verifiedChecksCount,
    unverifiedChecksCount,
    scoreBasis: `Calculated strictly from ${verifiedChecksCount} verified check(s)${unverifiedChecksCount > 0 ? ` · ${unverifiedChecksCount} unverified check(s) excluded` : ""}.`,
    scoreBasisHi: `स्कोर केवल ${verifiedChecksCount} सत्यापित जांचों पर आधारित है${unverifiedChecksCount > 0 ? ` · ${unverifiedChecksCount} असत्यापित जांचें बाहर रखी गईं` : ""}।`,
  };
}

/* ---------------- TLS Inspection directly on Verified Public IP ---------------- */
function inspectTlsOnVerifiedIp(domain: string, verifiedPublicIp: string): Promise<TlsInspectionResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: TlsInspectionResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const socket = tls.connect({
      host: verifiedPublicIp,
      port: 443,
      servername: domain,
      rejectUnauthorized: false,
      timeout: 4500,
    });

    socket.setTimeout(4500, () => {
      socket.destroy();
      finish({
        available: false,
        protocol: null,
        cipher: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        authorized: null,
        sanCount: null,
        note: "TLS connection timed out on port 443.",
      });
    });

    socket.once("secureConnect", () => {
      try {
        const cert = socket.getPeerCertificate();
        const protocol = socket.getProtocol() || null;
        const cipher = socket.getCipher()?.name || null;
        const authorized = socket.authorized;
        const validFrom = cert?.valid_from ? new Date(cert.valid_from).toISOString() : null;
        const validTo = cert?.valid_to ? new Date(cert.valid_to).toISOString() : null;
        const daysRemaining = validTo
          ? Math.floor((new Date(validTo).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          : null;
        const sanRaw = typeof cert?.subjectaltname === "string" ? cert.subjectaltname : "";
        const sanCount = sanRaw ? sanRaw.split(",").filter(Boolean).length : null;
        const rawIssuer = cert?.issuer?.O ?? cert?.issuer?.CN ?? null;
        const issuer = Array.isArray(rawIssuer) ? (rawIssuer[0] ?? null) : rawIssuer;
        const rawSubject = cert?.subject?.CN ?? null;
        const subject = Array.isArray(rawSubject) ? (rawSubject[0] ?? null) : rawSubject;

        socket.end();
        finish({
          available: true,
          protocol,
          cipher,
          issuer,
          subject,
          validFrom,
          validTo,
          daysRemaining,
          authorized,
          sanCount,
        });
      } catch {
        socket.destroy();
        finish({
          available: false,
          protocol: null,
          cipher: null,
          issuer: null,
          subject: null,
          validFrom: null,
          validTo: null,
          daysRemaining: null,
          authorized: null,
          sanCount: null,
          note: "Unable to read TLS certificate details.",
        });
      }
    });

    socket.once("error", () => {
      socket.destroy();
      finish({
        available: false,
        protocol: null,
        cipher: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        authorized: null,
        sanCount: null,
        note: "Host refused TLS connection on port 443.",
      });
    });
  });
}

/* ---------------- Authoritative Domain RDAP (selected public TLD registries) ---------------- */
function getDomainRdapUrl(domain: string): { url: string; label: string } | null {
  const parts = domain.split(".");
  const tld = parts[parts.length - 1];
  if (tld === "com" || tld === "net") {
    return {
      url: `https://rdap.verisign.com/${tld}/v1/domain/${encodeURIComponent(domain)}`,
      label: "Verisign RDAP Registry",
    };
  }
  if (tld === "org") {
    return {
      url: `https://rdap.publicinterestregistry.org/rdap/domain/${encodeURIComponent(domain)}`,
      label: "PIR (.org) RDAP Registry",
    };
  }
  if (tld === "in") {
    return {
      url: `https://rdap.registry.in/domain/${encodeURIComponent(domain)}`,
      label: "NIXI (.in) RDAP Registry",
    };
  }
  return null;
}

async function lookupDomainRdap(domain: string): Promise<DomainRdapResult> {
  const target = getDomainRdapUrl(domain);
  if (!target) {
    return {
      available: false,
      source: "RDAP Registry",
      handle: null,
      registrar: null,
      status: [],
      registeredAt: null,
      expiresAt: null,
      updatedAt: null,
      nameservers: [],
      note: "Direct RDAP registry endpoint not mapped for this TLD.",
    };
  }

  const res = await fetchJsonWithTimeout(target.url, 6500);
  if (!res.ok) {
    return {
      available: false,
      source: target.label,
      handle: null,
      registrar: null,
      status: [],
      registeredAt: null,
      expiresAt: null,
      updatedAt: null,
      nameservers: [],
      note: res.status === 404 ? "Domain not found in RDAP registry." : "RDAP registry temporarily unreachable.",
    };
  }

  const data = res.data as {
    handle?: string;
    status?: string[];
    events?: Array<{ eventAction?: string; eventDate?: string }>;
    nameservers?: Array<{ ldhName?: string }>;
    entities?: Array<{ roles?: string[]; vcardArray?: unknown[] }>;
  };

  let registeredAt: string | null = null;
  let expiresAt: string | null = null;
  let updatedAt: string | null = null;
  for (const ev of data.events ?? []) {
    if (ev.eventAction === "registration" && typeof ev.eventDate === "string") registeredAt = ev.eventDate;
    if (ev.eventAction === "expiration" && typeof ev.eventDate === "string") expiresAt = ev.eventDate;
    if (ev.eventAction === "last changed" && typeof ev.eventDate === "string") updatedAt = ev.eventDate;
  }

  let registrar: string | null = null;
  for (const entity of data.entities ?? []) {
    if (Array.isArray(entity.roles) && entity.roles.includes("registrar") && Array.isArray(entity.vcardArray)) {
      const card = entity.vcardArray[1];
      if (Array.isArray(card)) {
        const fnField = card.find((f) => Array.isArray(f) && f[0] === "fn");
        if (Array.isArray(fnField) && typeof fnField[3] === "string") {
          registrar = fnField[3];
        }
      }
    }
  }

  return {
    available: true,
    source: target.label,
    handle: typeof data.handle === "string" ? data.handle : null,
    registrar,
    status: Array.isArray(data.status) ? data.status.filter((s): s is string => typeof s === "string").slice(0, 6) : [],
    registeredAt,
    expiresAt,
    updatedAt,
    nameservers: Array.isArray(data.nameservers)
      ? data.nameservers
          .map((n) => (typeof n?.ldhName === "string" ? n.ldhName.toLowerCase() : ""))
          .filter(Boolean)
          .slice(0, 6)
      : [],
  };
}

/* ---------------- Public Entrypoints ---------------- */
export async function analyzePublicIp(
  rawIp: unknown
): Promise<IpAnalysisReport | { ok: false; status: number; errorCode: string; error: string; errorHi: string }> {
  const checked = validatePublicIp(rawIp);
  if (!checked.ok) return checked;
  const { ip, version } = checked;

  const [geoRes, proxyVpn, threatSurface, abuseIpDb, routing, reverseDns] = await Promise.all([
    lookupPublicIpGeolocation(ip),
    lookupProxyCheck(ip),
    lookupShodanInternetDb(ip),
    lookupAbuseIpDb(ip),
    lookupRipestat(ip),
    lookupReverseDns(ip),
  ]);

  const geolocation = geoRes.ok ? geoRes : null;
  const security = assessIpSecurity({ proxyVpn, threatSurface, abuseIpDb });

  const sourcesQueried: IpAnalysisReport["sourcesQueried"] = [
    {
      name: geolocation?.dataSourceLabel || "ipwho.is / ipapi.co",
      status: geolocation ? "live" : "unavailable",
    },
    { name: proxyVpn.source, status: proxyVpn.available ? "live" : "unavailable", detail: proxyVpn.note },
    { name: threatSurface.source, status: threatSurface.available ? "live" : "unavailable", detail: threatSurface.note },
    { name: routing.source, status: routing.available ? "live" : "unavailable", detail: routing.note },
    {
      name: abuseIpDb.source,
      status: abuseIpDb.available ? "live" : abuseIpDb.configured ? "unavailable" : "unconfigured",
      detail: abuseIpDb.note,
    },
    { name: "DNS Reverse Lookup (PTR)", status: "live" },
  ];

  const liveCount = sourcesQueried.filter((s) => s.status === "live").length;
  const confidenceScore = Math.min(82, Math.max(15, liveCount * 15));
  const confidenceLabel =
    confidenceScore >= 65 ? "High (Multi-Source Network Intel)" : confidenceScore >= 40 ? "Moderate" : "Low (Partial)";

  return {
    ok: true,
    targetType: "ip",
    ip,
    ipVersion: version,
    checkedAt: new Date().toISOString(),
    confidenceScore,
    confidenceLabel,
    geolocation,
    reverseDns,
    proxyVpn,
    threatSurface,
    abuseIpDb,
    routing,
    security,
    sourcesQueried,
    privacyNote:
      "Public network intelligence only. Approximate IP location reflects ISP routing hubs—never street addresses or private device GPS. Targets are not logged.",
    privacyNoteHi:
      "केवल सार्वजनिक नेटवर्क जानकारी। अनुमानित IP स्थान ISP राउटिंग हब दिखाता है—निजी डिवाइस GPS या सटीक पता नहीं। जांच की गई IP सहेजी नहीं जाती।",
  };
}

export async function analyzePublicDomain(
  rawDomain: unknown
): Promise<DomainAnalysisReport | { ok: false; status: number; errorCode: string; error: string; errorHi: string }> {
  const checked = validatePublicDomain(rawDomain);
  if (!checked.ok) return checked;
  const { domain } = checked;

  const [a, aaaa, mx, ns, cname, soa, txtOutcome, dmarcOutcome, caaCheck, rdap] = await Promise.all([
    withTimeout(dns.resolve4(domain).catch(() => []), 4000, [] as string[]),
    withTimeout(dns.resolve6(domain).catch(() => []), 4000, [] as string[]),
    withTimeout(dns.resolveMx(domain).catch(() => []), 4000, []),
    withTimeout(dns.resolveNs(domain).catch(() => []), 4000, [] as string[]),
    withTimeout(dns.resolveCname(domain).catch(() => []), 4000, [] as string[]),
    withTimeout(dns.resolveSoa(domain).catch(() => null), 4000, null),
    resolveVerifiedTxt(domain),
    resolveVerifiedTxt(`_dmarc.${domain}`),
    resolveVerifiedCaa(domain),
    lookupDomainRdap(domain),
  ]);

  // Extract ALL v=spf1 records BEFORE any display cap so SPF is never dropped
  const allTxt = txtOutcome.records;
  const spfRawMatches = allTxt.filter((t) => /^v=spf1(?:\s|$)/i.test(t.trim()));
  const parsedSpf = spfRawMatches.map(parseSpfRecord);

  const spfCheck: DnsRecordCheck<ParsedSpfRecord[]> = {
    recordType: "SPF",
    status:
      txtOutcome.status === "lookup_failed"
        ? "lookup_failed"
        : parsedSpf.length > 0
          ? "verified_present"
          : "verified_absent",
    source: txtOutcome.source,
    checkedAt: txtOutcome.checkedAt,
    rcode: txtOutcome.rcode,
    error: txtOutcome.error,
    rawRecords: spfRawMatches,
    parsed: parsedSpf,
  };

  const MAX_TXT_DISPLAY = 60;
  const displayTxt = allTxt.slice(0, MAX_TXT_DISPLAY);
  // Ensure every SPF record appears in the display slice even if domain publishes >60 TXT records
  for (const spfRaw of spfRawMatches) {
    if (!displayTxt.includes(spfRaw)) displayTxt.push(spfRaw);
  }

  const txtCheck: DnsRecordCheck<{ totalCount: number; truncatedForDisplay: boolean }> = {
    recordType: "TXT",
    status: txtOutcome.status,
    source: txtOutcome.source,
    checkedAt: txtOutcome.checkedAt,
    rcode: txtOutcome.rcode,
    error: txtOutcome.error,
    rawRecords: displayTxt,
    parsed: {
      totalCount: allTxt.length,
      truncatedForDisplay: allTxt.length > displayTxt.length,
    },
  };

  const dmarcRawMatches = dmarcOutcome.records.filter((t) => /^v=dmarc1(?:\s|;|$)/i.test(t.trim()));
  const parsedDmarc = dmarcRawMatches.map(parseDmarcRecord);
  const dmarcCheck: DnsRecordCheck<ParsedDmarcRecord[]> = {
    recordType: "DMARC",
    status:
      dmarcOutcome.status === "lookup_failed"
        ? "lookup_failed"
        : parsedDmarc.length > 0
          ? "verified_present"
          : "verified_absent",
    source: dmarcOutcome.source,
    checkedAt: dmarcOutcome.checkedAt,
    rcode: dmarcOutcome.rcode,
    error: dmarcOutcome.error,
    rawRecords: dmarcRawMatches,
    parsed: parsedDmarc,
  };

  const dnsRecords: DomainDnsRecords = {
    a: a.slice(0, 12),
    aaaa: aaaa.slice(0, 12),
    mx: mx.sort((x, y) => x.priority - y.priority).slice(0, 10),
    ns: ns.slice(0, 10),
    cname: cname.slice(0, 6),
    txt: displayTxt,
    txtCount: allTxt.length,
    dmarc: dmarcRawMatches,
    caa: caaCheck.parsed.map((c) => ({
      critical: c.critical,
      ...(c.tag === "issue" ? { issue: c.value } : {}),
      ...(c.tag === "issuewild" ? { issuewild: c.value } : {}),
      ...(c.tag === "iodef" ? { iodef: c.value } : {}),
      raw: c.raw,
    })),
    soa: soa ? { nsname: soa.nsname, hostmaster: soa.hostmaster, serial: soa.serial } : null,
    spfCheck,
    dmarcCheck,
    caaCheck,
    txtCheck,
  };

  // Validate resolved IP strictly before ANY outbound IP/TLS connection (prevents DNS-rebinding SSRF)
  const firstCandidate = dnsRecords.a[0] || dnsRecords.aaaa[0] || null;
  let primaryIp: string | null = null;
  let blockedPrivateResolution = false;

  if (firstCandidate) {
    const checkIp = validatePublicIp(firstCandidate);
    if (checkIp.ok) {
      primaryIp = checkIp.ip;
    } else {
      blockedPrivateResolution = true;
    }
  }

  let geolocation: IpGeolocationResult | null = null;
  let proxyVpn: ProxyVpnIntel | null = null;
  let threatSurface: ThreatSurfaceIntel | null = null;
  let routing: RipestatIntel | null = null;
  let tlsResult: TlsInspectionResult = {
    available: false,
    protocol: null,
    cipher: null,
    issuer: null,
    subject: null,
    validFrom: null,
    validTo: null,
    daysRemaining: null,
    authorized: null,
    sanCount: null,
    note: blockedPrivateResolution
      ? "Skipped: domain resolved to a private/reserved IP address."
      : "Skipped: no public A/AAAA IP address resolved.",
  };

  if (primaryIp) {
    const [geoRes, pVpn, shodan, ripe, tlsCheck] = await Promise.all([
      lookupPublicIpGeolocation(primaryIp),
      lookupProxyCheck(primaryIp),
      lookupShodanInternetDb(primaryIp),
      lookupRipestat(primaryIp),
      inspectTlsOnVerifiedIp(domain, primaryIp),
    ]);
    geolocation = geoRes.ok ? geoRes : null;
    proxyVpn = pVpn;
    threatSurface = shodan;
    routing = ripe;
    tlsResult = tlsCheck;
  }

  const ipSecurity =
    proxyVpn && threatSurface
      ? assessIpSecurity({
          proxyVpn,
          threatSurface,
          abuseIpDb: {
            available: false,
            configured: false,
            source: "AbuseIPDB",
            abuseConfidenceScore: null,
            totalReports: null,
            lastReportedAt: null,
            usageType: null,
            isTor: null,
          },
        })
      : null;

  const security = assessDomainSecurity({
    dnsRecords,
    tlsResult,
    ipAssessment: ipSecurity,
  });

  const sourcesQueried: DomainAnalysisReport["sourcesQueried"] = [
    {
      name: `Verified TXT/SPF (${spfCheck.source})`,
      status: spfCheck.status === "lookup_failed" ? "unavailable" : "live",
      detail: `${spfCheck.status} · ${allTxt.length} TXT record(s) inspected`,
    },
    {
      name: `Verified DMARC (${dmarcCheck.source})`,
      status: dmarcCheck.status === "lookup_failed" ? "unavailable" : "live",
      detail: dmarcCheck.status,
    },
    {
      name: `Verified CAA (${caaCheck.source})`,
      status: caaCheck.status === "lookup_failed" ? "unavailable" : "live",
      detail: `${caaCheck.status} · ${caaCheck.parsed.length} record(s)`,
    },
    { name: "Public DNS Resolution (A/AAAA/MX/NS/CNAME/SOA)", status: "live" },
    { name: "TLS Certificate Handshake (Port 443)", status: tlsResult.available ? "live" : "unavailable", detail: tlsResult.note },
    { name: rdap.source, status: rdap.available ? "live" : "unavailable", detail: rdap.note },
    ...(primaryIp
      ? [
          {
            name: geolocation?.dataSourceLabel || "ipwho.is / ipapi.co",
            status: (geolocation ? "live" : "unavailable") as "live" | "unavailable",
          },
          {
            name: proxyVpn?.source || "proxycheck.io",
            status: (proxyVpn?.available ? "live" : "unavailable") as "live" | "unavailable",
          },
          {
            name: threatSurface?.source || "Shodan InternetDB",
            status: (threatSurface?.available ? "live" : "unavailable") as "live" | "unavailable",
          },
          {
            name: routing?.source || "RIPEstat BGP Registry",
            status: (routing?.available ? "live" : "unavailable") as "live" | "unavailable",
          },
        ]
      : []),
  ];

  const liveCount = sourcesQueried.filter((s) => s.status === "live").length;
  const confidenceScore = Math.min(90, Math.max(25, liveCount * 14));
  const confidenceLabel =
    confidenceScore >= 70 ? "High (Multi-Source Public Intel)" : confidenceScore >= 45 ? "Moderate" : "Low (Partial)";

  return {
    ok: true,
    targetType: "domain",
    domain,
    checkedAt: new Date().toISOString(),
    confidenceScore,
    confidenceLabel,
    dns: dnsRecords,
    primaryIp,
    blockedPrivateResolution,
    geolocation,
    proxyVpn,
    threatSurface,
    routing,
    tls: tlsResult,
    rdap,
    security,
    sourcesQueried,
    privacyNote:
      "Passive public DNS, RDAP, TLS handshake, and public threat-DB analysis only. Private/internal DNS resolutions are blocked immediately.",
    privacyNoteHi:
      "केवल सार्वजनिक DNS, RDAP, TLS और थ्रेट डेटाबेस जांच। निजी/आंतरिक IP पर जाने वाले डोमेन तुरंत अवरुद्ध किए जाते हैं।",
  };
}
