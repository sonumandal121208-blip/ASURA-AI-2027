import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Info,
  Map as MapIcon,
  Phone,
  RadioTower,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import type { TranslationDict } from "../lib/i18n";

export interface ApproxMapRegion {
  kind: "telecom_circle" | "ip_region";
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  confidenceScore: number;
  dataSourceLabel: string;
  warning: string;
}

interface TelecomCircleItem {
  id: string;
  name: string;
  nameHi: string;
  category: "Metro" | "A" | "B" | "C";
  statesCovered: string;
  statesCoveredHi: string;
  approxCenter: { lat: number; lng: number };
  approxRadiusMeters: number;
}

interface TelecomCitation {
  title: string;
  url: string;
  snippet: string;
  provider: "tavily" | "brave";
}

interface PhoneIntelResponse {
  ok: boolean;
  validation: {
    valid: boolean;
    reason?: string;
    reasonHi?: string;
    category: string;
    normalizedE164?: string;
    maskedDisplay?: string;
    prefix4?: string;
    seriesDigit?: string;
    seriesNote?: string;
    seriesNoteHi?: string;
    looksLikePlaceholder?: boolean;
  };
  lookupPerformed: boolean;
  privacyNote: string;
  privacyNoteHi: string;
  allocationStatus:
    | "matched"
    | "inconclusive"
    | "not_requested"
    | "provider_unavailable"
    | "invalid_number";
  originalCircle: TelecomCircleItem | null;
  originalOperators: string[];
  confidenceScore: number;
  confidenceLabel: string;
  dataSourceLabel: string;
  citations: TelecomCitation[];
  mnpWarning: string;
  mnpWarningHi: string;
  checkedAt: string;
  error?: string;
}

interface IpIntelResponse {
  ok: true;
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
  granularity: "city" | "region" | "country" | "unknown";
  confidenceScore: number;
  confidenceLabel: string;
  dataSourceLabel: string;
  limitationsNote: string;
  limitationsNoteHi: string;
  checkedAt: string;
}

interface ApproximateLocationPanelProps {
  t: TranslationDict;
  lang: Language;
  activeRegion: ApproxMapRegion | null;
  onSelectRegion: (region: ApproxMapRegion | null) => void;
  onLog: (entry: string) => void;
}

function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function ConfidenceMeter({
  score,
  label,
  tone,
  title,
}: {
  score: number;
  label: string;
  tone: "amber" | "purple" | "slate";
  title: string;
}) {
  const barClass =
    tone === "amber"
      ? "bg-amber-400"
      : tone === "purple"
        ? "bg-[#a855f7]"
        : "bg-slate-500";
  const textClass =
    tone === "amber"
      ? "text-amber-300"
      : tone === "purple"
        ? "text-purple-300"
        : "text-slate-300";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="text-slate-400">{title}</span>
        <span className={`font-semibold font-mono tabular-nums ${textClass}`}>
          {score}% · {label}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
        />
      </div>
    </div>
  );
}

export function ApproximateLocationPanel({
  t,
  lang,
  activeRegion,
  onSelectRegion,
  onLog,
}: ApproximateLocationPanelProps) {
  // Phone lookup state
  const [phoneInput, setPhoneInput] = useState("");
  const [lookupPublicPrefix, setLookupPublicPrefix] = useState(true);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneResult, setPhoneResult] = useState<PhoneIntelResponse | null>(null);

  // IP lookup state
  const [ipInput, setIpInput] = useState("");
  const [ipConsent, setIpConsent] = useState(false);
  const [ipLoading, setIpLoading] = useState(false);
  const [ipError, setIpError] = useState<string | null>(null);
  const [ipResult, setIpResult] = useState<IpIntelResponse | null>(null);

  // Official 22 telecom circles directory
  const [circles, setCircles] = useState<TelecomCircleItem[]>([]);
  const [circleFilter, setCircleFilter] = useState<"ALL" | "Metro" | "A" | "B" | "C">("ALL");

  useEffect(() => {
    let active = true;
    fetch("/api/location-intel/circles")
      .then((res) => res.json())
      .then((data: { ok?: boolean; circles?: TelecomCircleItem[] }) => {
        if (active && data.ok && Array.isArray(data.circles)) {
          setCircles(data.circles);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const showCircleOnMap = (
    circle: TelecomCircleItem,
    confidenceScore: number,
    sourceLabel: string
  ) => {
    const circleName = lang === "hi" ? circle.nameHi : circle.name;
    const states = lang === "hi" ? circle.statesCoveredHi : circle.statesCovered;
    onSelectRegion({
      kind: "telecom_circle",
      title: `${circleName} (${lang === "hi" ? "ऐतिहासिक सर्किल" : "Historical Circle"})`,
      subtitle: `${states} · ${lang === "hi" ? "वर्तमान GPS लोकेशन नहीं" : "Not current GPS location"}`,
      lat: circle.approxCenter.lat,
      lng: circle.approxCenter.lng,
      radiusMeters: circle.approxRadiusMeters,
      confidenceScore,
      dataSourceLabel: sourceLabel,
      warning:
        lang === "hi"
          ? "MNP के कारण मूल टेलीकॉम सर्किल वर्तमान स्थान से अलग हो सकता है।"
          : "Due to MNP, original telecom circle may differ from current location.",
    });
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (phoneLoading) return;
    setPhoneLoading(true);
    setPhoneError(null);
    try {
      const res = await fetch("/api/location-intel/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phoneInput,
          lookupPublicAllocation: lookupPublicPrefix,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as PhoneIntelResponse;
      if (!res.ok || !data.ok) {
        setPhoneError(data.error || (lang === "hi" ? "जांच विफल रही।" : "Lookup failed."));
        return;
      }
      setPhoneResult(data);
      if (data.originalCircle) {
        showCircleOnMap(data.originalCircle, data.confidenceScore, data.dataSourceLabel);
      } else {
        onSelectRegion(null);
      }
      onLog(
        `Indian mobile check: ${data.validation.valid ? "valid" : "invalid"} (${data.allocationStatus})`
      );
    } catch {
      setPhoneError(
        lang === "hi" ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।" : "Network error. Please try again."
      );
    } finally {
      setPhoneLoading(false);
    }
  };

  const applyIpResult = (data: IpIntelResponse) => {
    setIpResult(data);
    if (data.approxCoords) {
      const place = [data.city, data.region, data.country].filter(Boolean).join(", ");
      onSelectRegion({
        kind: "ip_region",
        title: `${place || data.ip} (${lang === "hi" ? "अनुमानित IP क्षेत्र" : "IP Estimate"})`,
        subtitle: `${data.isp || data.org || "ISP unknown"} · ${
          lang === "hi" ? "सटीक GPS नहीं" : "Approximate routing hub"
        }`,
        lat: data.approxCoords.lat,
        lng: data.approxCoords.lng,
        radiusMeters: data.approxRadiusMeters || 28_000,
        confidenceScore: data.confidenceScore,
        dataSourceLabel: data.dataSourceLabel,
        warning: lang === "hi" ? data.limitationsNoteHi : data.limitationsNote,
      });
    } else {
      onSelectRegion(null);
    }
  };

  const handleIpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ipConsent || ipLoading) return;
    setIpLoading(true);
    setIpError(null);
    try {
      const res = await fetch("/api/location-intel/ip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: ipInput, consent: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setIpError(
          (lang === "hi" && data.errorHi) ||
            data.error ||
            (lang === "hi" ? "IP जांच विफल रही।" : "IP geolocation lookup failed.")
        );
        return;
      }
      applyIpResult(data as IpIntelResponse);
      onLog(`Approximate IP lookup completed via ${data.dataSourceLabel}`);
    } catch {
      setIpError(
        lang === "hi" ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।" : "Network error. Please try again."
      );
    } finally {
      setIpLoading(false);
    }
  };

  const handleMyPublicIp = async () => {
    if (!ipConsent || ipLoading) return;
    setIpLoading(true);
    setIpError(null);
    try {
      const res = await fetch("/api/location-intel/my-ip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setIpError(
          (lang === "hi" && data.errorHi) ||
            data.error ||
            (lang === "hi" ? "सार्वजनिक IP नहीं मिला।" : "Unable to detect public IP.")
        );
        return;
      }
      setIpInput(data.ip || "");
      applyIpResult(data as IpIntelResponse);
      onLog("User requested own public IP approximate lookup");
    } catch {
      setIpError(
        lang === "hi" ? "नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।" : "Network error. Please try again."
      );
    } finally {
      setIpLoading(false);
    }
  };

  const filteredCircles =
    circleFilter === "ALL" ? circles : circles.filter((c) => c.category === circleFilter);

  return (
    <div className="space-y-5">
      {/* Data Distinction Legend (Historical vs IP vs GPS) */}
      <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Info className="w-4 h-4 text-[#00d4ff]" />
            {t.approxDistinctionTitle}
          </h3>
          {activeRegion && (
            <button
              type="button"
              onClick={() => onSelectRegion(null)}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.1] transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              {t.approxClearRegionBtn}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3 space-y-1">
            <p className="font-semibold text-amber-300 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              {t.approxHistLabel}
            </p>
            <p className="text-slate-300 leading-relaxed">{t.approxHistDesc}</p>
          </div>
          <div className="rounded-xl border border-[#a855f7]/35 bg-[#a855f7]/[0.07] p-3 space-y-1">
            <p className="font-semibold text-purple-300 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#a855f7]" />
              {t.approxIpEstLabel}
            </p>
            <p className="text-slate-300 leading-relaxed">{t.approxIpEstDesc}</p>
          </div>
          <div className="rounded-xl border border-[#00d4ff]/35 bg-[#00d4ff]/[0.07] p-3 space-y-1">
            <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00d4ff]" />
              {t.approxLiveGpsLabel}
            </p>
            <p className="text-slate-300 leading-relaxed">{t.approxLiveGpsDesc}</p>
          </div>
        </div>
      </section>

      {/* Main Two-Column Lookups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Indian Mobile Validation & Public Telecom Circle Allocation */}
        <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-amber-400" />
              {t.approxPhoneTitle}
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{t.approxPhoneSub}</p>
          </div>

          <form onSubmit={handlePhoneSubmit} className="space-y-3">
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder={t.approxPhonePlaceholder}
              maxLength={25}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={lookupPublicPrefix}
                onChange={(e) => setLookupPublicPrefix(e.target.checked)}
                className="mt-0.5 accent-amber-400 w-4 h-4 shrink-0"
              />
              <span>{t.approxPhonePublicToggle}</span>
            </label>
            <button
              type="submit"
              disabled={phoneLoading || !phoneInput.trim()}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {phoneLoading ? t.approxCheckingBtn : t.approxPhoneCheckBtn}
            </button>
          </form>

          {phoneError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <p>{phoneError}</p>
            </div>
          )}

          {phoneResult && (
            <div className="rounded-xl border border-white/12 bg-[#05060b]/90 p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {phoneResult.validation.valid ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300">
                        {lang === "hi" ? "मान्य भारतीय मोबाइल प्रारूप" : "Valid Indian Mobile Format"}
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      <span className="text-red-300">
                        {lang === "hi" ? "अमान्य / गैर-मोबाइल नंबर" : "Invalid / Non-Mobile Number"}
                      </span>
                    </>
                  )}
                </div>
                {phoneResult.validation.maskedDisplay && (
                  <span className="font-mono text-slate-300 tabular-nums">
                    {phoneResult.validation.maskedDisplay}
                  </span>
                )}
              </div>

              {!phoneResult.validation.valid ? (
                <p className="text-slate-300 leading-relaxed">
                  {lang === "hi" ? phoneResult.validation.reasonHi : phoneResult.validation.reason}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                      <p className="text-[11px] text-slate-400">
                        {lang === "hi" ? "सार्वजनिक प्रीफ़िक्स ब्लॉक" : "Public Prefix Block"}
                      </p>
                      <p className="font-mono text-sm font-semibold text-amber-300 mt-0.5">
                        {phoneResult.validation.prefix4}XXXXXX
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                      <p className="text-[11px] text-slate-400">
                        {lang === "hi" ? "DoT श्रृंखला" : "DoT Series"}
                      </p>
                      <p className="font-mono text-sm font-semibold text-white mt-0.5">
                        {phoneResult.validation.seriesDigit}xxx
                      </p>
                    </div>
                  </div>

                  <p className="text-slate-400 leading-relaxed">
                    {lang === "hi"
                      ? phoneResult.validation.seriesNoteHi
                      : phoneResult.validation.seriesNote}
                  </p>

                  {phoneResult.validation.looksLikePlaceholder && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
                      {lang === "hi"
                        ? "चेतावनी: यह एक सामान्य टेस्ट/उदाहरण पैटर्न जैसा नंबर लगता है।"
                        : "Notice: This matches a common repeating or placeholder example pattern."}
                    </div>
                  )}

                  {phoneResult.originalCircle ? (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.07] p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] uppercase tracking-wide text-amber-300/90 font-semibold">
                            {lang === "hi"
                              ? "मूल ऐतिहासिक टेलीकॉम सर्किल"
                              : "Original Historical Telecom Circle"}
                          </p>
                          <p className="text-sm font-bold text-white mt-0.5">
                            {lang === "hi"
                              ? phoneResult.originalCircle.nameHi
                              : phoneResult.originalCircle.name}
                          </p>
                          <p className="text-[11px] text-slate-300">
                            {lang === "hi"
                              ? phoneResult.originalCircle.statesCoveredHi
                              : phoneResult.originalCircle.statesCovered}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-amber-200 border border-amber-400/30 rounded px-2 py-0.5 shrink-0">
                          {phoneResult.originalCircle.category}
                        </span>
                      </div>
                      {phoneResult.originalOperators.length > 0 && (
                        <p className="text-[11px] text-slate-300">
                          <span className="text-slate-400">
                            {lang === "hi" ? "मूल आवंटित ऑपरेटर: " : "Historical Operator(s): "}
                          </span>
                          <span className="font-medium text-white">
                            {phoneResult.originalOperators.join(", ")}
                          </span>
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          showCircleOnMap(
                            phoneResult.originalCircle!,
                            phoneResult.confidenceScore,
                            phoneResult.dataSourceLabel
                          )
                        }
                        className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        {lang === "hi" ? "मैप पर सर्किल क्षेत्र दिखाएं" : "Center Circle Region on Map"}
                      </button>
                    </div>
                  ) : (
                    phoneResult.lookupPerformed && (
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-slate-300">
                        {phoneResult.error
                          ? phoneResult.error
                          : lang === "hi"
                            ? `प्रीफ़िक्स ${phoneResult.validation.prefix4} के लिए कोई विश्वसनीय सार्वजनिक टेलीकॉम सर्किल मिलान नहीं मिला। कोई स्थान अनुमानित या गढ़ा नहीं गया।`
                            : `No conclusive public telecom circle allocation matched prefix ${phoneResult.validation.prefix4}. No region was fabricated.`}
                      </div>
                    )
                  )}

                  <ConfidenceMeter
                    score={phoneResult.confidenceScore}
                    label={phoneResult.confidenceLabel}
                    tone={phoneResult.originalCircle ? "amber" : "slate"}
                    title={t.approxConfidence}
                  />

                  <p className="text-[11px] text-slate-400">
                    <span className="text-slate-500">{t.approxDataSource}:</span>{" "}
                    <span className="text-slate-200">{phoneResult.dataSourceLabel}</span>
                  </p>

                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.05] p-2.5 text-[11px] text-amber-100/90 leading-relaxed">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{lang === "hi" ? phoneResult.mnpWarningHi : phoneResult.mnpWarning}</span>
                  </div>

                  {phoneResult.citations.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-semibold text-slate-300">
                        {lang === "hi" ? "सार्वजनिक संदर्भ स्रोत:" : "Public Reference Sources:"}
                      </p>
                      <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1">
                        {phoneResult.citations.map((cite, idx) => {
                          const href = safeHref(cite.url);
                          if (!href) return null;
                          return (
                            <a
                              key={`${href}-${idx}`}
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-cyan-300 hover:bg-white/[0.06] transition"
                            >
                              <span className="truncate">{cite.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-emerald-300/85 flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{lang === "hi" ? phoneResult.privacyNoteHi : phoneResult.privacyNote}</span>
                  </p>
                </>
              )}
            </div>
          )}
        </section>

        {/* 2. Approximate IP Geolocation (Lawful Use Only) */}
        <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#a855f7]" />
              {t.approxIpTitle}
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{t.approxIpSub}</p>
          </div>

          <form onSubmit={handleIpSubmit} className="space-y-3">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder={t.approxIpPlaceholder}
              maxLength={64}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#a855f7]"
            />

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={ipConsent}
                onChange={(e) => setIpConsent(e.target.checked)}
                className="mt-0.5 accent-[#a855f7] w-4 h-4 shrink-0"
              />
              <span>{t.approxIpConsent}</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="submit"
                disabled={ipLoading || !ipConsent || !ipInput.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {ipLoading ? t.approxCheckingBtn : t.approxIpLookupBtn}
              </button>
              <button
                type="button"
                onClick={handleMyPublicIp}
                disabled={ipLoading || !ipConsent}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[#a855f7]/45 bg-[#a855f7]/10 text-purple-200 font-medium text-sm hover:bg-[#a855f7]/20 disabled:opacity-45 transition cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                {t.approxMyIpBtn}
              </button>
            </div>
          </form>

          {ipError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <p>{ipError}</p>
            </div>
          )}

          {ipResult && (
            <div className="rounded-xl border border-white/12 bg-[#05060b]/90 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-purple-300">
                  {ipResult.ip}
                </span>
                <span className="text-[11px] font-mono text-slate-400 border border-white/10 rounded px-2 py-0.5">
                  IPv{ipResult.ipVersion} · {ipResult.granularity}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[11px] text-slate-400">
                    {lang === "hi" ? "अनुमानित शहर / क्षेत्र" : "Approx. City / Region"}
                  </p>
                  <p className="font-medium text-white mt-0.5">
                    {[ipResult.city, ipResult.region].filter(Boolean).join(", ") || "—"}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[11px] text-slate-400">
                    {lang === "hi" ? "देश / समय क्षेत्र" : "Country / Timezone"}
                  </p>
                  <p className="font-medium text-white mt-0.5">
                    {ipResult.country || "—"}
                    {ipResult.timezone ? ` (${ipResult.timezone})` : ""}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 col-span-2">
                  <p className="text-[11px] text-slate-400">
                    {lang === "hi" ? "ISP / संगठन / ASN" : "ISP / Organization / ASN"}
                  </p>
                  <p className="font-medium text-white mt-0.5">
                    {ipResult.isp || ipResult.org || "—"}
                    {ipResult.asn ? ` · ${ipResult.asn}` : ""}
                  </p>
                </div>
              </div>

              {ipResult.approxCoords && (
                <button
                  type="button"
                  onClick={() => applyIpResult(ipResult)}
                  className="text-[11px] font-semibold text-purple-300 hover:text-purple-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  {lang === "hi"
                    ? `मैप पर अनुमानित क्षेत्र दिखाएं (±${Math.round(ipResult.approxRadiusMeters / 1000)} km)`
                    : `Center Approx. Region on Map (±${Math.round(ipResult.approxRadiusMeters / 1000)} km)`}
                </button>
              )}

              <ConfidenceMeter
                score={ipResult.confidenceScore}
                label={ipResult.confidenceLabel}
                tone="purple"
                title={t.approxConfidence}
              />

              <p className="text-[11px] text-slate-400">
                <span className="text-slate-500">{t.approxDataSource}:</span>{" "}
                <span className="text-slate-200">{ipResult.dataSourceLabel}</span>
              </p>

              <div className="flex items-start gap-2 rounded-lg border border-[#a855f7]/30 bg-[#a855f7]/[0.06] p-2.5 text-[11px] text-purple-100/90 leading-relaxed">
                <AlertTriangle className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span>{lang === "hi" ? ipResult.limitationsNoteHi : ipResult.limitationsNote}</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Browse Official 22 Indian Telecom Circles */}
      <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <RadioTower className="w-4 h-4 text-amber-400" />
              {t.approxCirclesTitle}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{t.approxCirclesSub}</p>
          </div>
          <div className="inline-flex flex-wrap gap-1.5">
            {(["ALL", "Metro", "A", "B", "C"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCircleFilter(cat)}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  circleFilter === cat
                    ? "bg-amber-400/20 border border-amber-400/50 text-amber-200"
                    : "border border-white/10 bg-[#05060b] text-slate-400 hover:text-white"
                }`}
              >
                {cat === "ALL" ? (lang === "hi" ? "सभी (22)" : "All (22)") : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[280px] overflow-y-auto pr-1">
          {filteredCircles.map((circle) => (
            <button
              key={circle.id}
              type="button"
              onClick={() =>
                showCircleOnMap(
                  circle,
                  0,
                  "India DoT 22 Licensed Service Areas (Public Reference)"
                )
              }
              className="text-left rounded-xl border border-white/10 bg-[#05060b]/80 p-3 hover:border-amber-400/50 hover:bg-amber-500/[0.04] transition cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white truncate">
                  {lang === "hi" ? circle.nameHi : circle.name}
                </p>
                <span className="text-[10px] font-mono text-amber-300 border border-amber-400/30 rounded px-1.5 py-0.5 shrink-0">
                  {circle.category}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                {lang === "hi" ? circle.statesCoveredHi : circle.statesCovered}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
