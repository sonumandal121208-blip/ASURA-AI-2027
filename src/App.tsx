import {
  AudioLines,
  Home,
  Image as ImageIcon,
  Lock,
  MapPin,
  Menu,
  MessageSquare,
  Mic,
  Radar,
  Scale,
  Shield,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AdminScreen } from "./components/AdminScreen";
import { ChatScreen } from "./components/ChatScreen";
import { GpsIntelligenceScreen } from "./components/GpsIntelligenceScreen";
import { HomeScreen } from "./components/HomeScreen";
import { LinkSafetyScreen } from "./components/LinkSafetyScreen";
import { ModerationScreen } from "./components/ModerationScreen";
import { NetworkIntelligenceScreen } from "./components/NetworkIntelligenceScreen";
import { OcrScreen } from "./components/OcrScreen";
import { PersonalAssistantScreen } from "./components/PersonalAssistantScreen";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import { VoiceVideoScreen } from "./components/VoiceVideoScreen";
import { translations } from "./lib/i18n";
import type { Language, LiveChatStatus, ScreenId } from "./types";

export default function App() {
  const [lang, setLang] = useState<Language>("en");
  const [initialGpsShareId] = useState<string | null>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get("gpsShare");
      return param && /^[a-zA-Z0-9_-]{16,64}$/.test(param) ? param : null;
    } catch {
      return null;
    }
  });
  const [activeScreen, setActiveScreen] = useState<ScreenId>(() =>
    initialGpsShareId ? "gps" : "home"
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveChatStatus>({
    verified: false,
    model: "gemini-3.5-flash-lite",
    verifiedAt: null,
  });
  const [auditLogs, setAuditLogs] = useState<string[]>(() => [
    `[${new Date().toLocaleTimeString()}] ASURA AI initialized (Chat unverified until tested)`,
  ]);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  const t = translations[lang];

  const addLog = useCallback((entry: string) => {
    const ts = new Date().toLocaleTimeString();
    setAuditLogs((prev) => [`[${ts}] ${entry}`, ...prev].slice(0, 30));
  }, []);

  const navigate = useCallback(
    (screen: ScreenId) => {
      setActiveScreen(screen);
      setDrawerOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      addLog(`Opened module: ${screen}`);
    },
    [addLog]
  );

  const switchLang = (next: Language) => {
    setLang(next);
    addLog(`Language switched to ${next.toUpperCase()}`);
  };

  const navItems: Array<{ id: ScreenId; label: string; icon: typeof Home }> = [
    { id: "home", label: t.navHome, icon: Home },
    { id: "assistant", label: t.navAssistant, icon: AudioLines },
    { id: "chat", label: t.navChat, icon: MessageSquare },
    { id: "ocr", label: t.navOcr, icon: ImageIcon },
    { id: "voicevideo", label: t.navVoiceVideo, icon: Mic },
    { id: "links", label: t.navLinks, icon: Shield },
    { id: "moderation", label: t.navMod, icon: Scale },
    { id: "gps", label: t.navGps, icon: MapPin },
    { id: "network", label: t.navNetwork, icon: Radar },
    { id: "admin", label: t.navAdmin, icon: Lock },
  ];

  const mobileTabs: Array<{ id: ScreenId; label: string; icon: typeof Home }> = [
    { id: "home", label: t.mHome, icon: Home },
    { id: "chat", label: t.mChat, icon: MessageSquare },
    { id: "ocr", label: t.mOcr, icon: ImageIcon },
    { id: "links", label: t.mLinks, icon: Shield },
  ];

  return (
    <div className="min-h-screen flex bg-[#050509] text-[#f4f6fb]">
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex w-[264px] shrink-0 flex-col border-r border-white/10 bg-[#080910]/95 backdrop-blur-md p-5 sticky top-0 h-screen z-30"
        aria-label="Main navigation"
      >
        <button
          type="button"
          onClick={() => navigate("home")}
          className="flex items-center gap-3 pb-5 mb-5 border-b border-white/[0.08] text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#a855f7] to-[#00d4ff] text-[#050509] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
            A
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold tracking-wide bg-gradient-to-r from-white via-[#00d4ff] to-[#a855f7] bg-clip-text text-transparent whitespace-nowrap">
              ASURA AI
            </p>
            <p className="text-xs text-slate-400 truncate">{t.brandTag}</p>
          </div>
        </button>

        <nav className="flex-1 flex flex-col gap-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`min-h-[44px] w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors text-left cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-[#a855f7]/20 to-[#00d4ff]/15 text-white border border-[#00d4ff]/35"
                    : "text-slate-400 border border-transparent hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? "text-[#00d4ff]" : "text-slate-400"}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-white/[0.08] text-xs text-emerald-300/90 leading-snug">
          <p>{t.zeroDataNote}</p>
          <p className="text-slate-500 mt-1">{t.noFaceIdNote}</p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{" "}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{" "}
              for instructions to update your account.
            </span>
          </div>
        )}
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 border-b border-white/[0.08] bg-[#050509]/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate("home")}
              className="lg:hidden font-display text-base font-extrabold tracking-wide text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              ASURA AI
            </button>
            <span className="hidden lg:inline text-sm text-slate-400 whitespace-nowrap truncate">
              {liveStatus.verified ? t.chatLiveTop : t.chatUnverifiedTop}
              <span aria-hidden="true" className="mx-2 text-slate-600">
                ·
              </span>
              {t.noFaceIdNote}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} />
            <div
              className="inline-flex items-center rounded-lg border border-white/15 bg-white/[0.04] p-0.5 shrink-0"
              role="group"
              aria-label="Language switcher"
            >
              <button
                type="button"
                onClick={() => switchLang("en")}
                className={`min-h-[32px] px-3 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                  lang === "en"
                    ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => switchLang("hi")}
                className={`min-h-[32px] px-3 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                  lang === "hi"
                    ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10">
          {activeScreen === "home" && (
            <HomeScreen t={t} liveStatus={liveStatus} onNavigate={navigate} />
          )}
          {activeScreen === "assistant" && (
            <PersonalAssistantScreen lang={lang} onLog={addLog} onNavigateScreen={navigate} />
          )}
          {activeScreen === "chat" && (
            <ChatScreen
              t={t}
              lang={lang}
              liveStatus={liveStatus}
              onLiveStatusChange={setLiveStatus}
              onLog={addLog}
            />
          )}
          {activeScreen === "ocr" && <OcrScreen t={t} onLog={addLog} />}
          {activeScreen === "voicevideo" && (
            <VoiceVideoScreen t={t} lang={lang} onLog={addLog} />
          )}
          {activeScreen === "links" && <LinkSafetyScreen t={t} onLog={addLog} />}
          {activeScreen === "moderation" && <ModerationScreen t={t} onLog={addLog} />}
          {activeScreen === "gps" && (
            <GpsIntelligenceScreen
              t={t}
              lang={lang}
              initialShareId={initialGpsShareId}
              onLog={addLog}
            />
          )}
          {activeScreen === "network" && (
            <NetworkIntelligenceScreen t={t} lang={lang} onLog={addLog} />
          )}
          {activeScreen === "admin" && (
            <AdminScreen
              t={t}
              liveStatus={liveStatus}
              auditLogs={auditLogs}
              onClearLogs={() => setAuditLogs([])}
              onLog={addLog}
            />
          )}
        </main>
      </div>

      {/* Android / Mobile Bottom Navigation (compact, thumb-friendly) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[64px] border-t border-white/10 bg-[#080910]/95 backdrop-blur-md grid grid-cols-5 items-center pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile navigation"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeScreen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition cursor-pointer ${
                active ? "text-[#00d4ff]" : "text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition cursor-pointer ${
            ["assistant", "voicevideo", "moderation", "gps", "network", "admin"].includes(activeScreen)
              ? "text-[#a855f7]"
              : "text-slate-400"
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>{t.mMore}</span>
        </button>
      </nav>

      {/* Mobile Slide-Up More Drawer */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[#00d4ff]/30 bg-[#0c0e18] p-5 pb-8 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3" />
            <div className="flex items-center justify-between pb-2">
              <strong className="font-display text-base text-white">{t.moreTitle}</strong>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t.closeLabel}
                className="min-h-[40px] min-w-[40px] rounded-lg border border-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {navItems
              .filter((item) => ["assistant", "voicevideo", "moderation", "gps", "network", "admin"].includes(item.id))
              .map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`min-h-[48px] w-full flex items-center gap-3 px-4 rounded-xl text-sm font-medium transition cursor-pointer ${
                      active
                        ? "bg-gradient-to-r from-[#a855f7]/20 to-[#00d4ff]/15 text-white border border-[#00d4ff]/35"
                        : "text-slate-200 border border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#00d4ff]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      )}
      <OfflineIndicator lang={lang} />
    </div>
  );
}
