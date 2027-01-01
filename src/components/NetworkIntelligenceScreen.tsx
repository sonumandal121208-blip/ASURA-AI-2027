import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from "@vis.gl/react-google-maps";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Globe,
  Lock,
  Network,
  Radar,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { TranslationDict } from "../lib/i18n";
import type { Language } from "../types";

interface GeoData {
  ip: string;
  ipVersion: 4 | 6;
  city: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  timezone: string | null;
  isp: string | null;
  org: string | null;
  asn: string | null;
  approxCoords: { lat: number; lng: number } | null;
  approxRadiusMeters: number;
  granularity: string;
  confidenceScore: number;
  confidenceLabel: string;
  dataSourceLabel: string;
  limitationsNote: string;
  limitationsNoteHi: string;
}

interface ProxyVpnIntel {
  available: boolean;
  source: string;
  isProxy: boolean | null;
  isVpn: boolean | null;
  connectionType: string | null;
  riskScore: number | null;
  provider: string | null;
  organisation: string | null;
  range: string | null;
  note?: string;
}

interface ThreatSurfaceIntel {
  available: boolean;
  source: string;
  openPorts: number[];
  hostnames: string[];
  tags: string[];
  vulns: string[];
  cpes: string[];
  note?: string;
}

interface AbuseIpDbIntel {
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

interface RipestatIntel {
  available: boolean;
  source: string;
  bgpPrefix: string | null;
  asns: string[];
  abuseContacts: string[];
  note?: string;
}

type DnsVerificationStatus =
  | "verified_present"
  | "verified_absent"
  | "lookup_failed"
  | "unverified";

interface DnsRecordCheck<T> {
  recordType: "TXT" | "SPF" | "DMARC" | "CAA";
  status: DnsVerificationStatus;
  source: string;
  checkedAt: string;
  rcode: number | null;
  error: string | null;
  rawRecords: string[];
  parsed: T;
}

interface ParsedSpfRecord {
  raw: string;
  validStart: boolean;
  mechanisms: string[];
  includeDomains: string[];
  qualifier: string | null;
  allPolicy: "pass" | "neutral" | "softfail" | "hardfail" | "missing";
  redirect: string | null;
}

interface ParsedDmarcRecord {
  raw: string;
  validStart: boolean;
  policy: string | null;
  subdomainPolicy: string | null;
  rua: string[];
  ruf: string[];
  percentage: number | null;
}

interface ParsedCaaRecord {
  critical: number;
  tag: string;
  value: string;
  raw: string;
}

interface SecurityFinding {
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

interface SecurityAssessment {
  riskScore: number;
  level: "low" | "moderate" | "elevated" | "high";
  levelLabel: string;
  levelLabelHi: string;
  findings: SecurityFinding[];
  verifiedChecksCount?: number;
  unverifiedChecksCount?: number;
  scoreBasis?: string;
  scoreBasisHi?: string;
}

interface SourceStatus {
  name: string;
  status: "live" | "unavailable" | "unconfigured";
  detail?: string;
}

interface IpReport {
  ok: true;
  targetType: "ip";
  ip: string;
  ipVersion: 4 | 6;
  checkedAt: string;
  confidenceScore: number;
  confidenceLabel: string;
  geolocation: GeoData | null;
  reverseDns: string[];
  proxyVpn: ProxyVpnIntel;
  threatSurface: ThreatSurfaceIntel;
  abuseIpDb: AbuseIpDbIntel;
  routing: RipestatIntel;
  security: SecurityAssessment;
  sourcesQueried: SourceStatus[];
  privacyNote: string;
  privacyNoteHi: string;
}

interface DomainReport {
  ok: true;
  targetType: "domain";
  domain: string;
  checkedAt: string;
  confidenceScore: number;
  confidenceLabel: string;
  dns: {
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
    spfCheck?: DnsRecordCheck<ParsedSpfRecord[]>;
    dmarcCheck?: DnsRecordCheck<ParsedDmarcRecord[]>;
    caaCheck?: DnsRecordCheck<ParsedCaaRecord[]>;
    txtCheck?: DnsRecordCheck<{ totalCount: number; truncatedForDisplay: boolean }>;
  };
  primaryIp: string | null;
  blockedPrivateResolution: boolean;
  geolocation: GeoData | null;
  proxyVpn: ProxyVpnIntel | null;
  threatSurface: ThreatSurfaceIntel | null;
  routing: RipestatIntel | null;
  tls: {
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
  };
  rdap: {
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
  };
  security: SecurityAssessment;
  sourcesQueried: SourceStatus[];
  privacyNote: string;
  privacyNoteHi: string;
}

interface NetworkIntelligenceScreenProps {
  t: TranslationDict;
  lang: Language;
  onLog: (entry: string) => void;
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

function getRegionZoom(radiusMeters: number): number {
  if (radiusMeters >= 300_000) return 5;
  if (radiusMeters >= 120_000) return 6;
  if (radiusMeters >= 50_000) return 8;
  return 9;
}

function NetRegionOverlay({ geo }: { geo: GeoData | null }) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  const lat = geo?.approxCoords?.lat ?? null;
  const lng = geo?.approxCoords?.lng ?? null;
  const radius = geo?.approxRadiusMeters ?? 28_000;

  useEffect(() => {
    if (!map || lat === null || lng === null) return;
    map.panTo({ lat, lng });
    map.setZoom(getRegionZoom(radius));
  }, [map, lat, lng, radius]);

  useEffect(() => {
    if (!map || lat === null || lng === null) {
      if (circleRef.current) circleRef.current.setMap(null);
      return;
    }
    if (!circleRef.current) {
      circleRef.current = new google.maps.Circle({
        map,
        center: { lat, lng },
        radius: Math.max(5_000, radius),
        fillColor: "#a855f7",
        fillOpacity: 0.16,
        strokeColor: "#00d4ff",
        strokeOpacity: 0.8,
        strokeWeight: 2,
      });
    } else {
      circleRef.current.setMap(map);
      circleRef.current.setCenter({ lat, lng });
      circleRef.current.setRadius(Math.max(5_000, radius));
    }
  }, [map, lat, lng, radius]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  if (!geo?.approxCoords) return null;

  const place = [geo.city, geo.region, geo.country].filter(Boolean).join(", ");

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={geo.approxCoords}
        onClick={() => setInfoOpen(true)}
        title={place || geo.ip}
      >
        <div className="px-2 py-1 rounded-md border border-[#00d4ff] bg-[#0b0c14]/95 text-[10px] font-bold text-[#00d4ff] shadow-lg whitespace-nowrap">
          IP HUB
        </div>
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={() => setInfoOpen(false)}>
          <div className="text-[#050509] text-xs space-y-1 p-0.5">
            <p className="font-bold text-sm">{place || geo.ip}</p>
            <p className="font-mono">{geo.ip}</p>
            <p>{geo.isp || geo.org || "ISP unknown"}</p>
            <p className="text-amber-700 font-medium">
              Approximate ISP routing region (~{Math.round(radius / 1000)} km) — not device GPS.
            </p>
            <p className="text-[11px] text-slate-500">{geo.dataSourceLabel}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function severityStyle(sev: SecurityFinding["severity"]): string {
  if (sev === "high") return "border-red-500/35 bg-red-500/10 text-red-200";
  if (sev === "medium") return "border-amber-500/35 bg-amber-500/10 text-amber-100";
  if (sev === "low") return "border-cyan-500/30 bg-cyan-500/[0.07] text-cyan-100";
  return "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-100";
}

function riskTone(level: SecurityAssessment["level"]): string {
  if (level === "high") return "text-red-300";
  if (level === "elevated") return "text-orange-300";
  if (level === "moderate") return "text-amber-300";
  return "text-emerald-300";
}

function verificationBadgeMeta(status: DnsVerificationStatus | undefined, lang: Language): {
  label: string;
  className: string;
} {
  if (status === "verified_present") {
    return {
      label: lang === "hi" ? "सत्यापित मौजूद" : "Verified Present",
      className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
    };
  }
  if (status === "verified_absent") {
    return {
      label: lang === "hi" ? "सत्यापित अनुपस्थित" : "Verified Absent",
      className: "border-amber-500/40 bg-amber-500/15 text-amber-200",
    };
  }
  if (status === "lookup_failed") {
    return {
      label: lang === "hi" ? "लुकअप विफल" : "Lookup Failed",
      className: "border-red-500/40 bg-red-500/15 text-red-200",
    };
  }
  return {
    label: lang === "hi" ? "असत्यापित" : "Unverified",
    className: "border-slate-500/40 bg-slate-500/15 text-slate-300",
  };
}

function formatIsoTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function NetworkIntelligenceScreen({ t, lang, onLog }: NetworkIntelligenceScreenProps) {
  const [tab, setTab] = useState<"ip" | "domain">("ip");
  const [ipInput, setIpInput] = useState("");
  const [domainInput, setDomainInput] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ipReport, setIpReport] = useState<IpReport | null>(null);
  const [domainReport, setDomainReport] = useState<DomainReport | null>(null);

  const activeReport = tab === "ip" ? ipReport : domainReport;
  const activeGeo = activeReport?.geolocation ?? null;

  const runIpAnalysis = async (targetIp: string, useMyIp = false) => {
    if (!consent || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(useMyIp ? "/api/network-intel/my-ip" : "/api/network-intel/ip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(useMyIp ? { consent: true } : { ip: targetIp, consent: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError((lang === "hi" && data.errorHi) || data.error || "IP analysis failed.");
        return;
      }
      setIpReport(data as IpReport);
      if (useMyIp && data.ip) setIpInput(data.ip);
      onLog(`Network Intel analyzed public IP (${data.sourcesQueried?.filter((s: SourceStatus) => s.status === "live").length ?? 0} live sources)`);
    } catch {
      setError(lang === "hi" ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।" : "Network error. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  const runDomainAnalysis = async (targetDomain: string) => {
    if (!consent || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/network-intel/domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: targetDomain, consent: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError((lang === "hi" && data.errorHi) || data.error || "Domain analysis failed.");
        return;
      }
      setDomainReport(data as DomainReport);
      onLog(`Network Intel analyzed domain (${data.domain})`);
    } catch {
      setError(lang === "hi" ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।" : "Network error. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (tab === "ip") {
      void runIpAnalysis(ipInput);
    } else {
      void runDomainAnalysis(domainInput);
    }
  };

  const renderSecurityAndSources = (report: IpReport | DomainReport) => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#a855f7]" />
            {lang === "hi" ? "नेटवर्क सुरक्षा विश्लेषण" : "Network Security Assessment"}
          </h3>
          <span className={`font-mono text-sm font-bold tabular-nums ${riskTone(report.security.level)}`}>
            {report.security.riskScore}/100 ·{" "}
            {lang === "hi" ? report.security.levelLabelHi : report.security.levelLabel}
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              report.security.level === "high"
                ? "bg-red-400"
                : report.security.level === "elevated"
                  ? "bg-orange-400"
                  : report.security.level === "moderate"
                    ? "bg-amber-400"
                    : "bg-emerald-400"
            }`}
            style={{ width: `${Math.max(4, report.security.riskScore)}%` }}
          />
        </div>
        {(report.security.scoreBasis || report.security.scoreBasisHi) && (
          <p className="text-[11px] text-slate-400 font-mono">
            {lang === "hi" ? report.security.scoreBasisHi || report.security.scoreBasis : report.security.scoreBasis}
          </p>
        )}
        <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
          {report.security.findings.map((f, idx) => {
            const badge = f.verificationStatus ? verificationBadgeMeta(f.verificationStatus, lang) : null;
            return (
              <div key={idx} className={`rounded-xl border p-3 text-xs space-y-1.5 ${severityStyle(f.severity)}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold leading-snug">{lang === "hi" ? f.titleHi : f.title}</p>
                  {badge && (
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wide shrink-0 ${badge.className}`}>
                      {badge.label}
                    </span>
                  )}
                </div>
                <p className="opacity-90 leading-relaxed">{lang === "hi" ? f.detailHi : f.detail}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-300/80 font-mono">
                  {f.source && <span>{lang === "hi" ? "स्रोत" : "Source"}: {f.source}</span>}
                  {f.checkedAt && <span>{lang === "hi" ? "समय" : "Checked"}: {formatIsoTime(f.checkedAt)}</span>}
                  {f.countedInScore !== undefined && (
                    <span className={f.countedInScore ? "text-cyan-300" : "text-amber-300"}>
                      {f.countedInScore
                        ? lang === "hi"
                          ? `स्कोर में शामिल (${f.scoreImpact && f.scoreImpact > 0 ? `+${f.scoreImpact}` : "0"})`
                          : `Counted in score (${f.scoreImpact && f.scoreImpact > 0 ? `+${f.scoreImpact}` : "0"})`
                        : lang === "hi"
                          ? "स्कोर से बाहर (असत्यापित)"
                          : "Excluded (unverified)"}
                    </span>
                  )}
                </div>
                {f.evidence && f.evidence.length > 0 && (
                  <pre className="mt-1 rounded-lg border border-white/10 bg-[#05060b]/85 px-2.5 py-2 text-[10px] leading-relaxed text-slate-200 font-mono whitespace-pre-wrap break-all overflow-x-auto">
                    {f.evidence.join("\n")}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-[#00d4ff]" />
            {t.netSourcesTitle}
          </h3>
          <span className="font-mono text-xs text-cyan-300 tabular-nums">
            {t.netConfidence}: {report.confidenceScore}%
          </span>
        </div>
        <div className="space-y-2">
          {report.sourcesQueried.map((src, idx) => (
            <div
              key={`${src.name}-${idx}`}
              className="rounded-xl border border-white/[0.08] bg-[#05060b]/80 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <p className="text-slate-200 font-medium truncate">{src.name}</p>
                {src.detail && <p className="text-[11px] text-slate-400 mt-0.5">{src.detail}</p>}
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                  src.status === "live"
                    ? "text-emerald-300"
                    : src.status === "unconfigured"
                      ? "text-slate-400"
                      : "text-amber-300"
                }`}
              >
                {src.status}
              </span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400 flex items-start gap-1.5 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
          <span>{lang === "hi" ? report.privacyNoteHi : report.privacyNote}</span>
        </p>
      </section>
    </div>
  );

  const renderSharedThreatCards = (
    proxyVpn: ProxyVpnIntel | null,
    threatSurface: ThreatSurfaceIntel | null,
    routing: RipestatIntel | null,
    abuseIpDb: AbuseIpDbIntel | null
  ) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {/* VPN & Proxy Detection */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
        <h4 className="text-sm font-semibold text-white flex items-center gap-2">
          <Wifi className="w-4 h-4 text-[#a855f7]" />
          {lang === "hi" ? "VPN और प्रॉक्सी पहचान" : "VPN & Proxy Detection"}
        </h4>
        {proxyVpn?.available ? (
          <div className="space-y-1.5 text-slate-300">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">{lang === "hi" ? "प्रॉक्सी" : "Proxy"}:</span>
              <span className={proxyVpn.isProxy ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
                {proxyVpn.isProxy === null ? "Unknown" : proxyVpn.isProxy ? "Detected" : "Not detected"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">VPN / Anonymizer:</span>
              <span className={proxyVpn.isVpn ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
                {proxyVpn.isVpn === null ? "Unknown" : proxyVpn.isVpn ? "Detected" : "Not detected"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">{lang === "hi" ? "कनेक्शन प्रकार" : "Type"}:</span>
              <span className="text-white">{proxyVpn.connectionType || "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">{lang === "hi" ? "जोखिम स्कोर" : "Risk Score"}:</span>
              <span className="font-mono text-white">{proxyVpn.riskScore !== null ? `${proxyVpn.riskScore}/100` : "—"}</span>
            </div>
            {proxyVpn.range && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">CIDR:</span>
                <span className="font-mono text-cyan-300">{proxyVpn.range}</span>
              </div>
            )}
            <p className="text-[11px] text-slate-500 pt-1">{proxyVpn.source}</p>
          </div>
        ) : (
          <p className="text-slate-400">{proxyVpn?.note || "Unavailable"}</p>
        )}
      </div>

      {/* Shodan InternetDB Threat Surface */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
        <h4 className="text-sm font-semibold text-white flex items-center gap-2">
          <Server className="w-4 h-4 text-[#00d4ff]" />
          {lang === "hi" ? "खुले पोर्ट और CVE (सार्वजनिक DB)" : "Open Ports & CVEs (Public DB)"}
        </h4>
        {threatSurface?.available ? (
          <div className="space-y-2 text-slate-300">
            <div>
              <p className="text-slate-400">{lang === "hi" ? "अनुक्रमित पोर्ट" : "Indexed Ports"}:</p>
              <p className="font-mono text-white mt-0.5">
                {threatSurface.openPorts.length > 0 ? threatSurface.openPorts.join(", ") : "None indexed"}
              </p>
            </div>
            <div>
              <p className="text-slate-400">{lang === "hi" ? "ज्ञात CVEs" : "Known CVEs"}:</p>
              <p className={`font-mono mt-0.5 ${threatSurface.vulns.length > 0 ? "text-red-300 font-semibold" : "text-emerald-300"}`}>
                {threatSurface.vulns.length > 0 ? threatSurface.vulns.slice(0, 8).join(", ") : "None listed"}
              </p>
            </div>
            {threatSurface.tags.length > 0 && (
              <div>
                <p className="text-slate-400">Tags:</p>
                <p className="font-mono text-purple-300 mt-0.5">{threatSurface.tags.join(", ")}</p>
              </div>
            )}
            <p className="text-[11px] text-slate-500 pt-1">{threatSurface.source}</p>
          </div>
        ) : (
          <p className="text-slate-400">{threatSurface?.note || "Unavailable"}</p>
        )}
      </div>

      {/* RIPEstat BGP & Abuse Contacts (+ Optional AbuseIPDB) */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
        <h4 className="text-sm font-semibold text-white flex items-center gap-2">
          <Network className="w-4 h-4 text-emerald-400" />
          {lang === "hi" ? "BGP रूटिंग और दुरुपयोग संपर्क" : "BGP Routing & Abuse Intel"}
        </h4>
        {routing?.available ? (
          <div className="space-y-1.5 text-slate-300">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">BGP Prefix:</span>
              <span className="font-mono text-cyan-300">{routing.bgpPrefix || "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Origin ASN:</span>
              <span className="font-mono text-white">{routing.asns.join(", ") || "—"}</span>
            </div>
            <div>
              <p className="text-slate-400">{lang === "hi" ? "Abuse संपर्क" : "Public Abuse Contact"}:</p>
              <p className="font-mono text-slate-200 break-all mt-0.5">
                {routing.abuseContacts.join(", ") || "—"}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">{routing.source}</p>
          </div>
        ) : (
          <p className="text-slate-400">{routing?.note || "Unavailable"}</p>
        )}
        {abuseIpDb && (
          <div className="border-t border-white/[0.08] pt-2 mt-2 text-[11px]">
            {abuseIpDb.available ? (
              <p className="text-slate-200">
                AbuseIPDB: <strong className="font-mono">{abuseIpDb.abuseConfidenceScore}%</strong> ({abuseIpDb.totalReports} reports)
              </p>
            ) : (
              <p className="text-slate-500">{abuseIpDb.source}: {abuseIpDb.note}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="animate-screen-enter space-y-5">
      {/* Header & Input Card */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <Radar className="w-6 h-6 text-[#00d4ff]" />
              {t.netTitle}
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">{t.netSub}</p>
          </div>
          <div className="inline-flex rounded-xl border border-white/15 bg-[#05060b] p-1 self-start sm:self-auto gap-0.5">
            <button
              type="button"
              onClick={() => { setTab("ip"); setError(null); }}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "ip"
                  ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {t.netTabIp}
            </button>
            <button
              type="button"
              onClick={() => { setTab("domain"); setError(null); }}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "domain"
                  ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {t.netTabDomain}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-xs sm:text-sm text-emerald-100/95 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>{t.netCharter}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={tab === "ip" ? ipInput : domainInput}
              onChange={(e) => (tab === "ip" ? setIpInput(e.target.value) : setDomainInput(e.target.value))}
              placeholder={tab === "ip" ? t.netIpPlaceholder : t.netDomainPlaceholder}
              maxLength={255}
              className="flex-1 min-h-[46px] rounded-xl border border-white/15 bg-[#05060b] px-4 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
            />
            <button
              type="submit"
              disabled={loading || !consent || !(tab === "ip" ? ipInput.trim() : domainInput.trim())}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {loading ? t.netAnalyzingBtn : t.netAnalyzeBtn}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 accent-[#00d4ff] w-4 h-4 shrink-0"
              />
              <span>{t.netConsent}</span>
            </label>

            {tab === "ip" && (
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => { setIpInput("1.1.1.1"); if (consent) void runIpAnalysis("1.1.1.1"); }}
                  className="min-h-[34px] px-3 rounded-lg border border-white/15 bg-white/[0.04] text-xs text-slate-200 hover:border-[#00d4ff]/50 transition cursor-pointer"
                >
                  {t.netSampleBtn}
                </button>
                <button
                  type="button"
                  disabled={loading || !consent}
                  onClick={() => void runIpAnalysis("", true)}
                  className="min-h-[34px] px-3 rounded-lg border border-[#a855f7]/45 bg-[#a855f7]/10 text-xs font-medium text-purple-200 hover:bg-[#a855f7]/20 disabled:opacity-45 transition cursor-pointer"
                >
                  {t.netMyIpBtn}
                </button>
              </div>
            )}
          </div>
        </form>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}
      </div>

      {/* Top Metrics & Map (shown when a report is loaded or ready) */}
      {activeReport && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
              <p className="text-xs text-slate-400">{tab === "ip" ? "Public IP" : "Resolved IP"}</p>
              <p className="mt-1 font-mono text-sm sm:text-base font-semibold text-white truncate">
                {tab === "ip"
                  ? ipReport?.ip
                  : domainReport?.primaryIp || (domainReport?.blockedPrivateResolution ? "Private (Blocked)" : "—")}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
              <p className="text-xs text-slate-400">ISP / Provider</p>
              <p className="mt-1 text-sm font-semibold text-white truncate">
                {activeGeo?.isp || activeGeo?.org || "—"}
              </p>
              {activeGeo?.asn && <p className="text-[11px] font-mono text-cyan-300 mt-0.5">{activeGeo.asn}</p>}
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
              <p className="text-xs text-slate-400">{lang === "hi" ? "अनुमानित क्षेत्र" : "Approx. Region"}</p>
              <p className="mt-1 text-sm font-semibold text-white truncate">
                {activeGeo ? [activeGeo.city, activeGeo.countryCode].filter(Boolean).join(", ") || "—" : "—"}
              </p>
              {activeGeo?.timezone && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{activeGeo.timezone}</p>}
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
              <p className="text-xs text-slate-400">{t.netRiskScore}</p>
              <p className={`mt-1 font-mono text-base font-bold tabular-nums ${riskTone(activeReport.security.level)}`}>
                {activeReport.security.riskScore}/100
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">{activeReport.confidenceLabel}</p>
            </div>
          </div>

          {/* Interactive Approximate IP Region Map */}
          <div className="relative rounded-2xl border border-[#a855f7]/30 bg-[#05060b] overflow-hidden">
            {MAPS_API_KEY ? (
              <div className="h-[300px] sm:h-[360px] w-full">
                <APIProvider apiKey={MAPS_API_KEY} libraries={["marker"]} language={lang}>
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    colorScheme="DARK"
                    defaultCenter={{ lat: 20.5937, lng: 78.9629 }}
                    defaultZoom={3}
                    gestureHandling="greedy"
                    internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                    className="w-full h-full"
                  >
                    <NetRegionOverlay geo={activeGeo} />
                  </GoogleMap>
                </APIProvider>
              </div>
            ) : (
              <div className="h-[220px] flex flex-col items-center justify-center p-6 text-center gap-2">
                <Globe className="w-8 h-8 text-[#a855f7]/70" />
                <p className="text-sm font-semibold text-white">Interactive map key unavailable</p>
                <p className="text-xs text-slate-400">Add VITE_GOOGLE_MAPS_API_KEY to render map tiles.</p>
              </div>
            )}
            {activeGeo?.approxCoords && MAPS_API_KEY && (
              <div className="pointer-events-none absolute top-3 left-3 rounded-lg border border-[#a855f7]/50 bg-[#05060b]/92 px-3 py-1.5 text-[11px] font-bold tracking-wide text-purple-200">
                {t.approxNotGpsBadge} · ±{Math.round(activeGeo.approxRadiusMeters / 1000)} km
              </div>
            )}
          </div>
        </>
      )}

      {/* IP Report Details */}
      {tab === "ip" && ipReport && (
        <div className="space-y-5">
          {renderSharedThreatCards(
            ipReport.proxyVpn,
            ipReport.threatSurface,
            ipReport.routing,
            ipReport.abuseIpDb
          )}
          {ipReport.reverseDns.length > 0 && (
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 text-xs space-y-2">
              <h4 className="text-sm font-semibold text-white">Reverse DNS (PTR)</h4>
              <p className="font-mono text-cyan-200 break-all">{ipReport.reverseDns.join(" · ")}</p>
            </section>
          )}
          {renderSecurityAndSources(ipReport)}
        </div>
      )}

      {/* Domain & DNS Report Details */}
      {tab === "domain" && domainReport && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* TLS Certificate */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                {lang === "hi" ? "TLS / SSL प्रमाणपत्र जांच" : "TLS / SSL Certificate Inspection"}
              </h4>
              {domainReport.tls.available ? (
                <div className="space-y-1.5 text-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Chain Valid:</span>
                    <span className={domainReport.tls.authorized ? "text-emerald-300 font-semibold inline-flex items-center gap-1" : "text-red-300 font-semibold"}>
                      {domainReport.tls.authorized && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {domainReport.tls.authorized ? "Trusted" : "Untrusted"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Protocol:</span>
                    <span className="font-mono text-white">{domainReport.tls.protocol || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Issuer:</span>
                    <span className="text-white truncate max-w-[60%] text-right">{domainReport.tls.issuer || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Expires In:</span>
                    <span className={`font-mono ${domainReport.tls.daysRemaining !== null && domainReport.tls.daysRemaining < 14 ? "text-amber-300" : "text-emerald-300"}`}>
                      {domainReport.tls.daysRemaining !== null ? `${domainReport.tls.daysRemaining} days` : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Cipher:</span>
                    <span className="font-mono text-slate-200 truncate max-w-[60%]">{domainReport.tls.cipher || "—"}</span>
                  </div>
                </div>
              ) : (
                <p className="text-slate-400">{domainReport.tls.note || "Unavailable"}</p>
              )}
            </section>

            {/* RDAP Registration */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-2.5 text-xs">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#00d4ff]" />
                {lang === "hi" ? "RDAP डोमेन पंजीकरण" : "Domain RDAP Registration"}
              </h4>
              {domainReport.rdap.available ? (
                <div className="space-y-1.5 text-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Registrar:</span>
                    <span className="text-white text-right truncate max-w-[65%]">{domainReport.rdap.registrar || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Registered:</span>
                    <span className="font-mono text-white">
                      {domainReport.rdap.registeredAt ? new Date(domainReport.rdap.registeredAt).toLocaleDateString() : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Expires:</span>
                    <span className="font-mono text-white">
                      {domainReport.rdap.expiresAt ? new Date(domainReport.rdap.expiresAt).toLocaleDateString() : "—"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 pt-1">{domainReport.rdap.source}</p>
                </div>
              ) : (
                <p className="text-slate-400">{domainReport.rdap.note || "Unavailable"}</p>
              )}
            </section>
          </div>

          {/* Live DNS Records Grid */}
          <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3 text-xs">
            <h4 className="text-sm font-semibold text-white">
              {lang === "hi" ? "लाइव DNS रिकॉर्ड्स" : "Live Public DNS Records"}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1">
                <p className="font-semibold text-cyan-300">A / AAAA</p>
                <p className="font-mono text-slate-200 break-all">
                  {[...domainReport.dns.a, ...domainReport.dns.aaaa].join("\n") || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1">
                <p className="font-semibold text-purple-300">NS (Nameservers)</p>
                <p className="font-mono text-slate-200 break-all">
                  {domainReport.dns.ns.join(", ") || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1">
                <p className="font-semibold text-emerald-300">MX (Mail Exchange)</p>
                <p className="font-mono text-slate-200 break-all">
                  {domainReport.dns.mx.map((m) => `${m.priority} ${m.exchange}`).join(", ") || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1.5 md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-amber-300">SPF (v=spf1)</p>
                  {domainReport.dns.spfCheck && (() => {
                    const b = verificationBadgeMeta(domainReport.dns.spfCheck.status, lang);
                    return <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${b.className}`}>{b.label}</span>;
                  })()}
                </div>
                {domainReport.dns.spfCheck?.status === "verified_present" ? (
                  <>
                    <p className="font-mono text-slate-200 break-all whitespace-pre-wrap">
                      {domainReport.dns.spfCheck.rawRecords.join("\n")}
                    </p>
                    {domainReport.dns.spfCheck.parsed[0] && (
                      <p className="text-[10px] text-cyan-300/90 font-mono">
                        Policy: {domainReport.dns.spfCheck.parsed[0].allPolicy}
                        {domainReport.dns.spfCheck.parsed[0].includeDomains.length > 0
                          ? ` · Includes (${domainReport.dns.spfCheck.parsed[0].includeDomains.length}): ${domainReport.dns.spfCheck.parsed[0].includeDomains.join(", ")}`
                          : ""}
                      </p>
                    )}
                  </>
                ) : domainReport.dns.spfCheck?.status === "lookup_failed" ? (
                  <p className="text-red-300 font-mono break-all">
                    {lang === "hi" ? "DNS लुकअप विफल — SPF अनुपस्थित नहीं माना गया" : "DNS lookup failed — SPF NOT reported as missing"}
                    {domainReport.dns.spfCheck.error ? ` (${domainReport.dns.spfCheck.error})` : ""}
                  </p>
                ) : (
                  <p className="text-slate-400 font-mono">
                    {lang === "hi" ? "सत्यापित: कोई v=spf1 रिकॉर्ड नहीं मिला" : "Verified absent: 0 v=spf1 records in TXT response"}
                  </p>
                )}
                {domainReport.dns.spfCheck && (
                  <p className="text-[10px] text-slate-500 font-mono">
                    {domainReport.dns.spfCheck.source} · {formatIsoTime(domainReport.dns.spfCheck.checkedAt)}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1">
                <p className="font-semibold text-slate-300">{lang === "hi" ? "कुल TXT रिकॉर्ड्स" : "TXT Total Count"}</p>
                <p className="font-mono text-white text-sm">
                  {domainReport.dns.txtCount ?? domainReport.dns.txt.length} {lang === "hi" ? "रिकॉर्ड्स" : "records"}
                </p>
                {domainReport.dns.txtCheck?.parsed.truncatedForDisplay && (
                  <p className="text-[10px] text-slate-400">
                    {lang === "hi"
                      ? `सभी ${domainReport.dns.txtCount} रिकॉर्ड्स SPF हेतु जांचे गए (${domainReport.dns.txt.length} दिखाए गए)`
                      : `All ${domainReport.dns.txtCount} inspected for SPF (${domainReport.dns.txt.length} shown)`}
                  </p>
                )}
                {domainReport.dns.txtCheck && (
                  <p className="text-[10px] text-slate-500 font-mono">
                    {domainReport.dns.txtCheck.source}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1.5 md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-sky-300">DMARC (_dmarc)</p>
                  {domainReport.dns.dmarcCheck && (() => {
                    const b = verificationBadgeMeta(domainReport.dns.dmarcCheck.status, lang);
                    return <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${b.className}`}>{b.label}</span>;
                  })()}
                </div>
                {domainReport.dns.dmarcCheck?.status === "lookup_failed" ? (
                  <p className="text-red-300 font-mono break-all">
                    {lang === "hi" ? "DNS लुकअप विफल — DMARC अनुपस्थित नहीं माना गया" : "DNS lookup failed — DMARC NOT reported as missing"}
                  </p>
                ) : domainReport.dns.dmarc.length > 0 ? (
                  <p className="font-mono text-slate-200 break-all whitespace-pre-wrap">
                    {domainReport.dns.dmarc.join("\n")}
                  </p>
                ) : (
                  <p className="text-slate-400 font-mono">
                    {lang === "hi" ? "सत्यापित: कोई DMARC रिकॉर्ड नहीं मिला" : "Verified absent: no v=DMARC1 record"}
                  </p>
                )}
                {domainReport.dns.dmarcCheck && (
                  <p className="text-[10px] text-slate-500 font-mono">
                    {domainReport.dns.dmarcCheck.source} · {formatIsoTime(domainReport.dns.dmarcCheck.checkedAt)}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#05060b]/80 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-fuchsia-300">CAA</p>
                  {domainReport.dns.caaCheck && (() => {
                    const b = verificationBadgeMeta(domainReport.dns.caaCheck.status, lang);
                    return <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${b.className}`}>{b.label}</span>;
                  })()}
                </div>
                {domainReport.dns.caaCheck?.status === "lookup_failed" ? (
                  <p className="text-red-300 font-mono break-all">
                    {lang === "hi" ? "DNS लुकअप विफल — CAA अनुपस्थित नहीं माना गया" : "DNS lookup failed — CAA NOT reported as missing"}
                  </p>
                ) : domainReport.dns.caaCheck && domainReport.dns.caaCheck.rawRecords.length > 0 ? (
                  <pre className="font-mono text-[11px] text-slate-200 break-all whitespace-pre-wrap max-h-28 overflow-y-auto">
                    {domainReport.dns.caaCheck.rawRecords.join("\n")}
                  </pre>
                ) : domainReport.dns.caa.length > 0 ? (
                  <pre className="font-mono text-[11px] text-slate-200 break-all whitespace-pre-wrap max-h-28 overflow-y-auto">
                    {domainReport.dns.caa.map((c) => c.raw || `${c.critical} ${c.issue || c.issuewild || c.iodef || ""}`).join("\n")}
                  </pre>
                ) : (
                  <p className="text-slate-400 font-mono">
                    {lang === "hi" ? "सत्यापित: कोई CAA रिकॉर्ड नहीं मिला" : "Verified absent: 0 CAA records"}
                  </p>
                )}
                {domainReport.dns.caaCheck && (
                  <p className="text-[10px] text-slate-500 font-mono">
                    {domainReport.dns.caaCheck.source} · {formatIsoTime(domainReport.dns.caaCheck.checkedAt)}
                  </p>
                )}
              </div>
            </div>
          </section>

          {domainReport.primaryIp &&
            renderSharedThreatCards(
              domainReport.proxyVpn,
              domainReport.threatSurface,
              domainReport.routing,
              null
            )}
          {renderSecurityAndSources(domainReport)}
        </div>
      )}
    </div>
  );
}
