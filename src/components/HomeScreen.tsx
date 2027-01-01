import {
  ArrowRight,
  AudioLines,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageSquare,
  Radar,
  Scale,
  Shield,
  ShieldCheck,
  Mic,
} from "lucide-react";
import { useState } from "react";
import type { TranslationDict } from "../lib/i18n";
import type { LiveChatStatus, ScreenId } from "../types";

interface HomeScreenProps {
  t: TranslationDict;
  liveStatus: LiveChatStatus;
  onNavigate: (screen: ScreenId) => void;
}

const HERO_IMAGE_PATH = "/src/assets/images/asura_hero_visual_1798448778773.jpg";

export function HomeScreen({ t, liveStatus, onNavigate }: HomeScreenProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const modules: Array<{
    id: ScreenId;
    title: string;
    desc: string;
    modeLabel: string;
    modeTone: "live" | "demo" | "local" | "secure";
    icon: typeof MessageSquare;
  }> = [
    {
      id: "chat",
      title: t.mod1Title,
      desc: t.mod1Desc,
      modeLabel: liveStatus.verified ? `LIVE · ${liveStatus.model}` : "Demo · Unverified",
      modeTone: liveStatus.verified ? "live" : "demo",
      icon: MessageSquare,
    },
    {
      id: "ocr",
      title: t.mod2Title,
      desc: t.mod2Desc,
      modeLabel: "Local Metadata · Demo OCR",
      modeTone: "demo",
      icon: ImageIcon,
    },
    {
      id: "voicevideo",
      title: t.mod3Title,
      desc: t.mod3Desc,
      modeLabel: "Browser API · Demo AI",
      modeTone: "local",
      icon: Mic,
    },
    {
      id: "links",
      title: t.mod4Title,
      desc: t.mod4Desc,
      modeLabel: "Local Heuristics",
      modeTone: "local",
      icon: Shield,
    },
    {
      id: "moderation",
      title: t.mod5Title,
      desc: t.mod5Desc,
      modeLabel: "Local Rules · Demo AI",
      modeTone: "local",
      icon: Scale,
    },
    {
      id: "gps",
      title: t.mod7Title,
      desc: t.mod7Desc,
      modeLabel: "Live GPS · Consent Only",
      modeTone: "live",
      icon: MapPin,
    },
    {
      id: "network",
      title: t.mod8Title,
      desc: t.mod8Desc,
      modeLabel: "Live Public APIs",
      modeTone: "live",
      icon: Radar,
    },
    {
      id: "assistant",
      title: t.mod9Title,
      desc: t.mod9Desc,
      modeLabel: "Dual-Mode · PIN Guard",
      modeTone: "live",
      icon: AudioLines,
    },
    {
      id: "admin",
      title: t.mod6Title,
      desc: t.mod6Desc,
      modeLabel: "Server-Verified Auth",
      modeTone: "secure",
      icon: Lock,
    },
  ];

  const toneClass = (tone: "live" | "demo" | "local" | "secure") => {
    if (tone === "live" || tone === "secure") return "text-emerald-300";
    if (tone === "local") return "text-cyan-300";
    return "text-purple-300";
  };

  return (
    <div className="space-y-6 animate-screen-enter">
      {/* Hero Showcase */}
      <section className="relative overflow-hidden rounded-2xl border border-[#00d4ff]/25 bg-[#090a12]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-9 lg:p-11 flex flex-col justify-center gap-5 relative z-10">
            <p className="text-xs sm:text-sm text-cyan-200/80 tracking-wide">
              {t.heroMeta}
            </p>
            <h2
              className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.12]"
              style={{ textWrap: "balance" }}
            >
              <span className="bg-gradient-to-r from-white via-[#00d4ff] to-[#a855f7] bg-clip-text text-transparent">
                {t.heroTitle}
              </span>
            </h2>
            <p className="text-[15px] sm:text-base text-slate-300 max-w-xl leading-relaxed">
              {t.heroDesc}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate("chat")}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 active:scale-[0.99] transition cursor-pointer whitespace-nowrap"
              >
                {t.heroOpenChat}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("links")}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] text-slate-100 font-medium text-sm hover:border-[#00d4ff]/50 hover:bg-[#00d4ff]/10 transition cursor-pointer whitespace-nowrap"
              >
                {t.heroCheckLink}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-[#050509] overflow-hidden">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="ASURA AI geometric obsidian glass privacy shield illuminated in electric blue and violet"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover object-center lg:h-full"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#a855f7]/20 via-[#050509] to-[#00d4ff]/20">
                <ShieldCheck className="w-20 h-20 text-[#00d4ff]/80" />
              </div>
            )}
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090a12] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#090a12] lg:via-[#090a12]/20 lg:to-transparent"
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* Privacy Charter */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3.5 text-sm text-emerald-100/90">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-emerald-200">{t.charterTitle}: </strong>
          {t.charterText}
        </p>
      </div>

      {/* 6 Modules Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onNavigate(mod.id)}
              className="group text-left rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 flex flex-col gap-3 hover:border-[#00d4ff]/45 hover:bg-[#10121e] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00d4ff]"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#a855f7]/20 to-[#00d4ff]/15 border border-[#00d4ff]/25 flex items-center justify-center text-[#00d4ff]">
                  <Icon className="w-5 h-5" />
                </div>
                <span className={`text-xs font-medium ${toneClass(mod.modeTone)}`}>
                  {mod.modeLabel}
                </span>
              </div>
              <h3 className="text-base font-semibold text-white">{mod.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed flex-1">{mod.desc}</p>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00d4ff] group-hover:translate-x-0.5 transition-transform">
                {t.openModule}
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
