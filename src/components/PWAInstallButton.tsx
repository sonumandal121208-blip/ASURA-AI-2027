import { Download, WifiOff, X } from "lucide-react";
import { useState } from "react";
import type { Language } from "../types";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface Props {
  lang: Language;
}

export function PWAInstallButton({ lang }: Props) {
  const isHi = lang === "hi";
  const { isInstallable, isInstalled, isIOS, isAndroid, isSecureContextOk, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Never display install button if already running standalone
  if (isInstalled) return null;

  // Real Chromium/Android/Desktop native install flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 text-xs font-semibold hover:bg-cyan-500/25 transition whitespace-nowrap cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isHi ? "ऐप इंस्टॉल करें" : "Install App"}</span>
      </button>
    );
  }

  // Honest manual guide button for iOS Safari / Android browsers where beforeinstallprompt isn't fired yet
  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 text-xs font-medium hover:bg-white/[0.08] transition whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-cyan-300" />
          <span className="hidden sm:inline">{isHi ? "इंस्टॉल गाइड" : "Install"}</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-cyan-400/30 bg-[#0b0d17] p-5 space-y-3 text-xs text-slate-200 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  {isIOS
                    ? isHi
                      ? "iPhone / iPad पर इंस्टॉल करें"
                      : "Install ASURA on iPhone / iPad"
                    : isHi
                      ? "Android पर PWA इंस्टॉल करें"
                      : "Install ASURA on Android"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close"
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Tap the <strong>Share</strong> button in Safari.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Confirm to launch ASURA AI in standalone mode.</li>
                </ol>
              ) : (
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Open this HTTPS URL in <strong>Chrome</strong> on Android.</li>
                  <li>Tap the three-dot menu (⋮) and choose <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
                  <li>Note: PWA mode does not enable background wake-word or OS app control (requires the native Kotlin companion app).</li>
                </ol>
              )}
              {!isSecureContextOk && (
                <p className="rounded-lg border border-amber-400/35 bg-amber-950/40 p-2 text-[11px] text-amber-200">
                  HTTPS is required for service worker installation and microphone permissions.
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 rounded-lg border border-white/15 bg-white/[0.06] text-xs font-semibold text-white hover:bg-white/[0.1] cursor-pointer"
              >
                {isHi ? "बंद करें" : "Close"}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ lang }: Props) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300/40 bg-amber-950/95 px-3 py-1.5 text-xs font-medium text-amber-100 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300" />
      <span>
        {lang === "hi"
          ? "ऑफ़लाइन मोड — केवल कैश्ड UI उपलब्ध है।"
          : "Offline — API calls unavailable; cached shell active."}
      </span>
    </div>
  );
}
