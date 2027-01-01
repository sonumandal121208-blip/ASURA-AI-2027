import { AlertTriangle, CheckCircle2, Shield, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { analyzeUrlHeuristics } from "../lib/demoHelpers";
import type { TranslationDict } from "../lib/i18n";
import type { UrlAnalysisResult } from "../types";

interface LinkSafetyScreenProps {
  t: TranslationDict;
  onLog: (entry: string) => void;
}

export function LinkSafetyScreen({ t, onLog }: LinkSafetyScreenProps) {
  const [urlInput, setUrlInput] = useState("");
  const [result, setResult] = useState<UrlAnalysisResult | null>(null);
  const [invalid, setInvalid] = useState(false);

  const runCheck = (candidate: string) => {
    setUrlInput(candidate);
    const trimmed = candidate.trim();
    if (!trimmed) {
      setResult(null);
      setInvalid(false);
      return;
    }
    const analysis = analyzeUrlHeuristics(trimmed);
    if (!analysis) {
      setResult(null);
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setResult(analysis);
    onLog(`Checked URL heuristics: ${analysis.host} (score ${analysis.riskScore})`);
  };

  return (
    <div className="animate-screen-enter rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold text-white">{t.linkTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.linkSub}</p>
        </div>
        <span className="text-xs font-medium text-cyan-300 whitespace-nowrap">
          Local Heuristics · Blacklist Demo
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => runCheck("https://www.wikipedia.org")}
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 transition cursor-pointer"
        >
          {t.testSafeLink}
        </button>
        <button
          type="button"
          onClick={() => runCheck("http://192.168.1.50/kyc-urgent-verify/login.php")}
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 transition cursor-pointer"
        >
          {t.testRiskyLink}
        </button>
        <button
          type="button"
          onClick={() => runCheck("https://xn--pypal-4ve.com/account-update")}
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 transition cursor-pointer"
        >
          {t.testPunyLink}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runCheck(urlInput);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://example.com/..."
          className="flex-1 min-h-[46px] rounded-xl border border-white/15 bg-[#05060b] px-4 text-sm text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
        />
        <button
          type="submit"
          className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 transition cursor-pointer whitespace-nowrap"
        >
          <Shield className="w-4 h-4" />
          {t.analyzeUrlBtn}
        </button>
      </form>

      {invalid && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {t.linkInvalid}
        </div>
      )}

      {result && (
        <div className="border-t border-white/10 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-400">Parsed domain</p>
              <p className="font-mono text-sm sm:text-base text-[#00d4ff] break-all">
                {result.host}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-400 tabular-nums">
                Risk score: {result.riskScore}
              </p>
              <p
                className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                  result.verdict === "high"
                    ? "text-red-300"
                    : result.verdict === "caution"
                    ? "text-amber-300"
                    : "text-emerald-300"
                }`}
              >
                {result.verdict === "high" ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : result.verdict === "caution" ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {result.verdict === "high"
                  ? "High Risk — Do Not Trust"
                  : result.verdict === "caution"
                  ? "Caution — Verify Source"
                  : "Low Risk (Heuristic Pass)"}
              </p>
            </div>
          </div>

          <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
            {result.findings.map((finding, idx) => (
              <li
                key={idx}
                className="flex items-start justify-between gap-4 px-4 py-3 text-sm"
              >
                <span className="text-slate-200 leading-relaxed">{finding.text}</span>
                <span
                  className={`text-xs font-semibold shrink-0 uppercase ${
                    finding.level === "danger"
                      ? "text-red-300"
                      : finding.level === "warn"
                      ? "text-amber-300"
                      : "text-emerald-300"
                  }`}
                >
                  {finding.level}
                </span>
              </li>
            ))}
          </ul>

          <p className="text-xs text-slate-400">{t.linkDisclaimer}</p>
        </div>
      )}
    </div>
  );
}
