import { AlertTriangle, CheckCircle2, Scale } from "lucide-react";
import { useState } from "react";
import { scanModerationText } from "../lib/demoHelpers";
import type { TranslationDict } from "../lib/i18n";
import type { ModerationFlag } from "../types";

interface ModerationScreenProps {
  t: TranslationDict;
  onLog: (entry: string) => void;
}

export function ModerationScreen({ t, onLog }: ModerationScreenProps) {
  const [text, setText] = useState("");
  const [flags, setFlags] = useState<ModerationFlag[] | null>(null);

  const runScan = (sample: string) => {
    setText(sample);
    if (!sample.trim()) {
      setFlags(null);
      return;
    }
    const found = scanModerationText(sample);
    setFlags(found);
    onLog(`Content moderation scan completed (${found.length} flags)`);
  };

  return (
    <div className="animate-screen-enter rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold text-white">{t.modTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.modSub}</p>
        </div>
        <span className="text-xs font-medium text-cyan-300 whitespace-nowrap">
          Local Rules · Demo AI
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => runScan("Happy to share my privacy tips with everyone today!")}
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 transition cursor-pointer"
        >
          {t.modSampleClean}
        </button>
        <button
          type="button"
          onClick={() =>
            runScan(
              "Call me on 9876543210 or email alex.demo@example.com for free lottery prize click now!"
            )
          }
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 transition cursor-pointer"
        >
          {t.modSampleLeak}
        </button>
      </div>

      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t.modPlaceholder}
        className="w-full rounded-xl border border-white/15 bg-[#05060b] p-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
      />

      <button
        type="button"
        onClick={() => runScan(text)}
        disabled={!text.trim()}
        className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
      >
        <Scale className="w-4 h-4" />
        {t.checkContentBtn}
      </button>

      {flags !== null && (
        <div className="border-t border-white/10 pt-5 space-y-3">
          {flags.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <p>
                <strong className="font-semibold text-emerald-200">{t.modSafeTitle}: </strong>
                {t.modSafeText}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-white tabular-nums">
                Findings ({flags.length})
              </h3>
              <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
                {flags.map((flag, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-4 px-4 py-3 text-sm"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          flag.severity === "danger" ? "text-red-400" : "text-amber-400"
                        }`}
                      />
                      <span className="text-slate-200 leading-relaxed">
                        <strong className="font-semibold text-white">{flag.type}: </strong>
                        {flag.message}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 uppercase ${
                        flag.severity === "danger" ? "text-red-300" : "text-amber-300"
                      }`}
                    >
                      Flag
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
