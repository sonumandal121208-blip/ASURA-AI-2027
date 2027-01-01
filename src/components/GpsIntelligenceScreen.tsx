import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from "@vis.gl/react-google-maps";
import {
  Check,
  Clock,
  Copy,
  Crosshair,
  History,
  Link2,
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
  Square,
  Trash2,
  Eye,
  AlertTriangle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Language } from "../types";
import type { TranslationDict } from "../lib/i18n";
import { ApproximateLocationPanel } from "./ApproximateLocationPanel";
import type { ApproxMapRegion } from "./ApproximateLocationPanel";

interface GpsFix {
  lat: number;
  lng: number;
  accuracy: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
}

interface SharedSessionInfo {
  shareId: string;
  label: string;
  lat: number;
  lng: number;
  accuracy: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  updatedAt: string;
  expiresAt: string;
}

interface ActiveOwnShare {
  shareId: string;
  ownerSecret: string;
  shareUrl: string;
  expiresAt: string;
  label: string;
}

interface GpsIntelligenceScreenProps {
  t: TranslationDict;
  lang: Language;
  initialShareId?: string | null;
  onLog: (entry: string) => void;
}

const HISTORY_STORAGE_KEY = "asura_gps_history_v1";
const MAX_HISTORY_ITEMS = 50;
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

function extractShareId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get("gpsShare");
    if (param) return param.trim();
  } catch {
    // Plain ID pasted
  }
  return trimmed;
}

function describeAccuracy(meters: number): { label: string; tone: string } {
  if (meters <= 20) return { label: "High precision", tone: "text-emerald-300" };
  if (meters <= 100) return { label: "Moderate", tone: "text-cyan-300" };
  return { label: "Coarse / Approximate", tone: "text-amber-300" };
}

function formatCoord(value: number): string {
  return value.toFixed(6);
}

interface MapViewportSyncProps {
  fix: GpsFix | null;
  title: string;
  subtitle: string;
  accent: "cyan" | "purple";
  panTrigger: number;
}

function MapOverlayController({ fix, title, subtitle, accent, panTrigger }: MapViewportSyncProps) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  const lat = fix?.lat ?? null;
  const lng = fix?.lng ?? null;
  const accuracy = fix?.accuracy ?? null;

  useEffect(() => {
    if (!map || lat === null || lng === null) return;
    map.panTo({ lat, lng });
    const currentZoom = map.getZoom() ?? 2;
    if (currentZoom < 14 || panTrigger > 0) {
      map.setZoom(accuracy !== null && accuracy > 500 ? 13 : 16);
    }
  }, [map, lat, lng, accuracy, panTrigger]);

  useEffect(() => {
    if (!map || lat === null || lng === null || accuracy === null) {
      if (circleRef.current) {
        circleRef.current.setMap(null);
      }
      return;
    }

    const strokeColor = accent === "purple" ? "#a855f7" : "#00d4ff";
    if (!circleRef.current) {
      circleRef.current = new google.maps.Circle({
        map,
        center: { lat, lng },
        radius: Math.max(5, Math.min(accuracy, 20000)),
        fillColor: strokeColor,
        fillOpacity: 0.14,
        strokeColor,
        strokeOpacity: 0.55,
        strokeWeight: 1.5,
      });
    } else {
      circleRef.current.setMap(map);
      circleRef.current.setCenter({ lat, lng });
      circleRef.current.setRadius(Math.max(5, Math.min(accuracy, 20000)));
      circleRef.current.setOptions({ strokeColor, fillColor: strokeColor });
    }
  }, [map, lat, lng, accuracy, accent]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  if (!fix) return null;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: fix.lat, lng: fix.lng }}
        onClick={() => setInfoOpen(true)}
        title={title}
      >
        <div className="relative flex items-center justify-center">
          <span
            className={`absolute w-9 h-9 rounded-full animate-ping opacity-35 ${
              accent === "purple" ? "bg-[#a855f7]" : "bg-[#00d4ff]"
            }`}
          />
          <span
            className={`relative w-4 h-4 rounded-full border-2 border-[#050509] shadow-lg ${
              accent === "purple" ? "bg-[#a855f7]" : "bg-[#00d4ff]"
            }`}
          />
        </div>
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="text-[#050509] text-xs space-y-1 p-0.5">
            <p className="font-bold text-sm">{title}</p>
            <p className="font-mono">
              {formatCoord(fix.lat)}, {formatCoord(fix.lng)}
            </p>
            <p>{subtitle}</p>
            <p className="text-slate-600">{new Date(fix.timestamp).toLocaleString()}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface ApproxRegionOverlayProps {
  region: ApproxMapRegion | null;
}

function getZoomForRadiusMeters(radiusMeters: number): number {
  if (radiusMeters >= 300_000) return 5;
  if (radiusMeters >= 180_000) return 6;
  if (radiusMeters >= 90_000) return 7;
  if (radiusMeters >= 40_000) return 8;
  return 9;
}

function ApproxRegionOverlay({ region }: ApproxRegionOverlayProps) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  const lat = region?.lat ?? null;
  const lng = region?.lng ?? null;
  const radius = region?.radiusMeters ?? null;
  const kind = region?.kind ?? null;

  useEffect(() => {
    if (!map || lat === null || lng === null || radius === null) return;
    map.panTo({ lat, lng });
    // Intentionally cap zoom at regional scale so approximate data never implies street precision
    map.setZoom(getZoomForRadiusMeters(radius));
  }, [map, lat, lng, radius]);

  useEffect(() => {
    if (!map || lat === null || lng === null || radius === null || !kind) {
      if (circleRef.current) {
        circleRef.current.setMap(null);
      }
      return;
    }

    const color = kind === "telecom_circle" ? "#f59e0b" : "#a855f7";
    if (!circleRef.current) {
      circleRef.current = new google.maps.Circle({
        map,
        center: { lat, lng },
        radius,
        fillColor: color,
        fillOpacity: 0.14,
        strokeColor: color,
        strokeOpacity: 0.8,
        strokeWeight: 2,
      });
    } else {
      circleRef.current.setMap(map);
      circleRef.current.setCenter({ lat, lng });
      circleRef.current.setRadius(radius);
      circleRef.current.setOptions({ strokeColor: color, fillColor: color });
    }
  }, [map, lat, lng, radius, kind]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  if (!region) return null;

  const isTelecom = region.kind === "telecom_circle";

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: region.lat, lng: region.lng }}
        onClick={() => setInfoOpen(true)}
        title={region.title}
      >
        <div
          className={`px-2 py-1 rounded-md border text-[10px] font-bold tracking-wide shadow-lg whitespace-nowrap ${
            isTelecom
              ? "bg-amber-950/95 border-amber-400 text-amber-200"
              : "bg-purple-950/95 border-purple-400 text-purple-200"
          }`}
        >
          {isTelecom ? "CIRCLE" : "IP REGION"}
        </div>
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="text-[#050509] text-xs space-y-1 p-0.5">
            <p className="font-bold text-sm">{region.title}</p>
            <p>{region.subtitle}</p>
            <p className="text-slate-600">
              Radius: ~{Math.round(region.radiusMeters / 1000)} km · Confidence:{" "}
              {region.confidenceScore}%
            </p>
            <p className="text-amber-700 font-medium">{region.warning}</p>
            <p className="text-[11px] text-slate-500">{region.dataSourceLabel}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function GpsIntelligenceScreen({
  t,
  lang,
  initialShareId,
  onLog,
}: GpsIntelligenceScreenProps) {
  const [mode, setMode] = useState<"own" | "viewer" | "approx">(
    initialShareId ? "viewer" : "own"
  );
  const [approxRegion, setApproxRegion] = useState<ApproxMapRegion | null>(null);

  // Own real-time GPS state — strictly null until user explicitly clicks & grants permission
  const [currentFix, setCurrentFix] = useState<GpsFix | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [watching, setWatching] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [panTrigger, setPanTrigger] = useState(0);
  const watchIdRef = useRef<number | null>(null);

  // Explicit opt-in location history (OFF by default, strictly local device storage)
  const [historyEnabled, setHistoryEnabled] = useState(false);
  const [history, setHistory] = useState<GpsFix[]>([]);
  const historyEnabledRef = useRef(false);

  // Consent-based live sharing state
  const [shareConsent, setShareConsent] = useState(false);
  const [shareLabel, setShareLabel] = useState("");
  const [shareDuration, setShareDuration] = useState<number>(30);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [activeShare, setActiveShare] = useState<ActiveOwnShare | null>(null);
  const [copied, setCopied] = useState(false);
  const activeShareRef = useRef<ActiveOwnShare | null>(null);

  // Shared location viewer state
  const [viewerInput, setViewerInput] = useState(initialShareId || "");
  const [viewerShareId, setViewerShareId] = useState<string | null>(initialShareId || null);
  const [viewerSession, setViewerSession] = useState<SharedSessionInfo | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);

  useEffect(() => {
    historyEnabledRef.current = historyEnabled;
  }, [historyEnabled]);

  useEffect(() => {
    activeShareRef.current = activeShare;
  }, [activeShare]);

  // Clean up geolocation watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const pushFixToActiveShare = useCallback(async (fix: GpsFix) => {
    const share = activeShareRef.current;
    if (!share) return;
    try {
      const res = await fetch(`/api/gps/share/${encodeURIComponent(share.shareId)}/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Share-Owner-Token": share.ownerSecret,
        },
        body: JSON.stringify({ fix }),
      });
      if (res.status === 404) {
        setActiveShare(null);
        setShareError("Share link expired or was stopped.");
      }
    } catch {
      // Transient network errors do not generate fake updates
    }
  }, []);

  const applyVerifiedFix = useCallback(
    (pos: GeolocationPosition, recenter: boolean) => {
      const fix: GpsFix = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
        altitude: pos.coords.altitude !== null ? Number(pos.coords.altitude.toFixed(1)) : null,
        speed: pos.coords.speed !== null ? Number(pos.coords.speed.toFixed(1)) : null,
        heading: pos.coords.heading !== null ? Number(pos.coords.heading.toFixed(0)) : null,
        timestamp: pos.timestamp || Date.now(),
      };
      setCurrentFix(fix);
      setGpsError(null);
      if (recenter) setPanTrigger((n) => n + 1);

      if (historyEnabledRef.current) {
        setHistory((prev) => {
          const next = [fix, ...prev].slice(0, MAX_HISTORY_ITEMS);
          try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Storage quota full or blocked
          }
          return next;
        });
      }

      if (activeShareRef.current) {
        void pushFixToActiveShare(fix);
      }
    },
    [pushFixToActiveShare]
  );

  const mapGeoError = (err: GeolocationPositionError): string => {
    if (err.code === err.PERMISSION_DENIED) {
      return "Location permission was denied. Enable location access in your browser or phone settings to use GPS Intelligence.";
    }
    if (err.code === err.POSITION_UNAVAILABLE) {
      return "Your device could not determine a real GPS position right now. Try moving outdoors or enabling device location services.";
    }
    if (err.code === err.TIMEOUT) {
      return "GPS request timed out waiting for a location fix. Please try again.";
    }
    return "Unable to retrieve device location.";
  };

  const requestSingleLocation = () => {
    if (!("geolocation" in navigator)) {
      setGpsError("Your browser does not support the Geolocation API.");
      return;
    }
    setRequesting(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRequesting(false);
        applyVerifiedFix(pos, true);
        onLog("Verified single GPS fix obtained (user consented)");
      },
      (err) => {
        setRequesting(false);
        setGpsError(mapGeoError(err));
        onLog("GPS permission/fix failed");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const startLiveWatch = () => {
    if (!("geolocation" in navigator)) {
      setGpsError("Your browser does not support the Geolocation API.");
      return;
    }
    if (watchIdRef.current !== null) return;
    setGpsError(null);
    setWatching(true);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        applyVerifiedFix(pos, false);
      },
      (err) => {
        setGpsError(mapGeoError(err));
        setWatching(false);
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 2000 }
    );
    watchIdRef.current = id;
    onLog("Started live browser GPS watch");
  };

  const stopLiveWatch = () => {
    if (watchIdRef.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setWatching(false);
    onLog("Stopped live browser GPS watch");
  };

  const toggleHistory = (next: boolean) => {
    setHistoryEnabled(next);
    if (next) {
      try {
        const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as GpsFix[];
          if (Array.isArray(parsed)) setHistory(parsed.slice(0, MAX_HISTORY_ITEMS));
        }
      } catch {
        setHistory([]);
      }
      onLog("Opt-in local GPS history enabled");
    } else {
      onLog("Opt-in local GPS history paused");
    }
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
    onLog("Cleared local GPS history");
  };

  const handleCreateShare = async () => {
    if (!currentFix || !shareConsent || shareBusy) return;
    setShareBusy(true);
    setShareError(null);
    try {
      const res = await fetch("/api/gps/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: true,
          label: shareLabel.trim() || "Shared live location",
          durationMinutes: shareDuration,
          fix: currentFix,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.shareId || !data.ownerSecret) {
        setShareError(data.error || "Unable to create live share link.");
        return;
      }
      const shareUrl = `${window.location.origin}${data.sharePath}`;
      setActiveShare({
        shareId: data.shareId,
        ownerSecret: data.ownerSecret,
        shareUrl,
        expiresAt: data.session?.expiresAt || "",
        label: data.session?.label || "Shared live location",
      });
      onLog(`Started consent-based GPS share (${shareDuration}m)`);
      if (!watching) {
        startLiveWatch();
      }
    } catch {
      setShareError("Network error while creating share link.");
    } finally {
      setShareBusy(false);
    }
  };

  const handleStopShare = async () => {
    const share = activeShare;
    if (!share) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await fetch(`/api/gps/share/${encodeURIComponent(share.shareId)}`, {
        method: "DELETE",
        headers: { "X-Share-Owner-Token": share.ownerSecret },
      });
    } catch {
      // Proceed to clear local UI state
    } finally {
      setActiveShare(null);
      setShareConsent(false);
      setShareBusy(false);
      onLog("Stopped and revoked live GPS share link");
    }
  };

  const handleCopyShareUrl = async () => {
    if (!activeShare) return;
    try {
      await navigator.clipboard.writeText(activeShare.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setShareError("Copy blocked by browser. Select and copy the link manually.");
    }
  };

  // Shared link viewer polling (real backend data only)
  const fetchSharedSession = useCallback(async (id: string) => {
    setViewerLoading(true);
    try {
      const res = await fetch(`/api/gps/share/${encodeURIComponent(id)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.session) {
        setViewerSession(null);
        setViewerError(data.error || "This share link is stopped or expired.");
        return;
      }
      setViewerSession(data.session as SharedSessionInfo);
      setViewerError(null);
    } catch {
      setViewerError("Network error while checking shared location.");
    } finally {
      setViewerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== "viewer" || !viewerShareId) return;
    void fetchSharedSession(viewerShareId);
    const interval = window.setInterval(() => {
      void fetchSharedSession(viewerShareId);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [mode, viewerShareId, fetchSharedSession]);

  const handleOpenViewer = (e: FormEvent) => {
    e.preventDefault();
    const extracted = extractShareId(viewerInput);
    if (!extracted) {
      setViewerError("Enter a valid ASURA GPS share link or share ID.");
      return;
    }
    setViewerError(null);
    setViewerShareId(extracted);
    setMode("viewer");
  };

  const activeFix: GpsFix | null =
    mode === "viewer"
      ? viewerSession
        ? {
            lat: viewerSession.lat,
            lng: viewerSession.lng,
            accuracy: viewerSession.accuracy,
            altitude: viewerSession.altitude,
            speed: viewerSession.speed,
            heading: viewerSession.heading,
            timestamp: viewerSession.timestamp,
          }
        : null
      : currentFix;

  const quality = activeFix ? describeAccuracy(activeFix.accuracy) : null;

  return (
    <div className="animate-screen-enter space-y-5">
      {/* Header & Mode Switch */}
      <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <MapPin className="w-6 h-6 text-[#00d4ff]" />
              {mode === "approx" ? t.approxTitle : t.gpsTitle}
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              {mode === "approx" ? t.approxSub : t.gpsSub}
            </p>
          </div>
          <div className="inline-flex flex-wrap rounded-xl border border-white/15 bg-[#05060b] p-1 self-start sm:self-auto gap-0.5">
            <button
              type="button"
              onClick={() => setMode("own")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "own"
                  ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {t.gpsTabOwn}
            </button>
            <button
              type="button"
              onClick={() => setMode("viewer")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "viewer"
                  ? "bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {t.gpsTabViewer}
            </button>
            <button
              type="button"
              onClick={() => setMode("approx")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "approx"
                  ? "bg-gradient-to-r from-amber-400 to-[#a855f7] text-[#050509]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {t.gpsTabApprox}
            </button>
          </div>
        </div>

        {/* Privacy & Consent Charter */}
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-xs sm:text-sm text-emerald-100/95 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>{mode === "approx" ? t.approxCharter : t.gpsPrivacyNote}</p>
        </div>

        {/* Primary Controls */}
        {mode === "own" ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={requestSingleLocation}
              disabled={requesting}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
              {requesting ? t.gpsGettingBtn : t.gpsGetBtn}
            </button>

            {!watching ? (
              <button
                type="button"
                onClick={startLiveWatch}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl border border-[#00d4ff]/40 bg-[#00d4ff]/10 text-[#00d4ff] font-medium text-sm hover:bg-[#00d4ff]/20 transition cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                {t.gpsWatchStartBtn}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopLiveWatch}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl border border-amber-500/45 bg-amber-500/15 text-amber-200 font-medium text-sm hover:bg-amber-500/25 transition cursor-pointer"
              >
                <Square className="w-4 h-4" />
                {t.gpsWatchStopBtn}
              </button>
            )}

            {watching && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live GPS active
              </span>
            )}
          </div>
        ) : mode === "viewer" ? (
          <form onSubmit={handleOpenViewer} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={viewerInput}
              onChange={(e) => setViewerInput(e.target.value)}
              placeholder="Paste share link (https://.../?gpsShare=...) or Share ID"
              className="flex-1 min-h-[44px] rounded-xl border border-white/15 bg-[#05060b] px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff]"
            />
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              {t.gpsOpenViewerBtn}
            </button>
          </form>
        ) : null}

        {mode === "own" && gpsError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <p>{gpsError}</p>
          </div>
        )}

        {mode === "viewer" && viewerError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>{viewerError}</p>
          </div>
        )}
      </div>

      {/* Verified Telemetry Metrics (GPS & Shared View) */}
      {mode !== "approx" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
            <p className="text-xs text-slate-400">{t.gpsLat}</p>
            <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-white tabular-nums">
              {activeFix ? formatCoord(activeFix.lat) : "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
            <p className="text-xs text-slate-400">{t.gpsLng}</p>
            <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-white tabular-nums">
              {activeFix ? formatCoord(activeFix.lng) : "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
            <p className="text-xs text-slate-400">{t.gpsAcc}</p>
            <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-white tabular-nums">
              {activeFix ? `±${activeFix.accuracy} m` : "—"}
            </p>
            {quality && <p className={`text-[11px] font-medium mt-0.5 ${quality.tone}`}>{quality.label}</p>}
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-4">
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {t.gpsTime}
            </p>
            <p className="mt-1 font-mono text-sm sm:text-base font-semibold text-white tabular-nums">
              {activeFix ? new Date(activeFix.timestamp).toLocaleTimeString() : "—"}
            </p>
            {activeFix && (
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {new Date(activeFix.timestamp).toLocaleDateString()}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Interactive Google Map */}
      <div className="relative rounded-2xl border border-[#00d4ff]/25 bg-[#05060b] overflow-hidden">
        {MAPS_API_KEY ? (
          <div className="h-[340px] sm:h-[420px] w-full">
            <APIProvider apiKey={MAPS_API_KEY} libraries={["marker"]} language={lang}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                colorScheme="DARK"
                defaultCenter={{ lat: 20.5937, lng: 78.9629 }}
                defaultZoom={mode === "approx" ? 4 : 3}
                gestureHandling="greedy"
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                className="w-full h-full"
              >
                {mode !== "approx" ? (
                  <MapOverlayController
                    fix={activeFix}
                    title={
                      mode === "viewer" && viewerSession
                        ? viewerSession.label
                        : "Your Verified GPS Location"
                    }
                    subtitle={
                      activeFix ? `Accuracy: ±${activeFix.accuracy} m` : ""
                    }
                    accent={mode === "viewer" ? "purple" : "cyan"}
                    panTrigger={panTrigger}
                  />
                ) : (
                  <ApproxRegionOverlay region={approxRegion} />
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="h-[300px] w-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <Navigation className="w-8 h-8 text-[#00d4ff]/70" />
            <p className="text-sm font-semibold text-white">Interactive map key unavailable</p>
            <p className="text-xs text-slate-400 max-w-md">
              Lookups and GPS coordinates still work normally. Add{" "}
              <code className="text-cyan-300">VITE_GOOGLE_MAPS_API_KEY</code> to display the live
              map tiles.
            </p>
          </div>
        )}

        {mode === "approx" && approxRegion && MAPS_API_KEY && (
          <div className="pointer-events-none absolute top-3 left-3 right-3 sm:right-auto rounded-lg border border-amber-400/50 bg-[#05060b]/92 backdrop-blur-md px-3 py-1.5 text-[11px] font-bold tracking-wide text-amber-300">
            {t.approxNotGpsBadge} · {approxRegion.confidenceScore}%
          </div>
        )}

        {mode !== "approx" && !activeFix && MAPS_API_KEY && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-xl border border-white/15 bg-[#05060b]/90 backdrop-blur-md px-4 py-3 text-center">
            <p className="text-sm font-semibold text-white">
              {mode === "viewer"
                ? viewerLoading
                  ? "Checking shared link..."
                  : t.gpsViewerTitle
                : t.gpsNoFixTitle}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              {mode === "viewer" ? t.gpsViewerSub : t.gpsNoFixSub}
            </p>
          </div>
        )}

        {mode === "approx" && !approxRegion && MAPS_API_KEY && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-xl border border-white/15 bg-[#05060b]/90 backdrop-blur-md px-4 py-3 text-center">
            <p className="text-sm font-semibold text-white">{t.approxMapHintTitle}</p>
            <p className="text-xs text-slate-400 mt-0.5">{t.approxMapHintSub}</p>
          </div>
        )}
      </div>

      {/* Extra Verified Sensor Info when available */}
      {mode !== "approx" && activeFix && (activeFix.altitude !== null || activeFix.speed !== null) && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 px-1 font-mono tabular-nums">
          {activeFix.altitude !== null && <span>Altitude: {activeFix.altitude} m</span>}
          {activeFix.speed !== null && <span>Speed: {(activeFix.speed * 3.6).toFixed(1)} km/h</span>}
          {activeFix.heading !== null && <span>Heading: {activeFix.heading}°</span>}
        </div>
      )}

      {/* Approximate Location Intelligence Module */}
      {mode === "approx" && (
        <ApproximateLocationPanel
          t={t}
          lang={lang}
          activeRegion={approxRegion}
          onSelectRegion={setApproxRegion}
          onLog={onLog}
        />
      )}

      {/* Consent-Based Sharing & Opt-In History (Owner Mode Only) */}
      {mode === "own" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Live Location Sharing Panel */}
          <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#a855f7]" />
                {t.gpsShareTitle}
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{t.gpsShareSub}</p>
            </div>

            {!activeShare ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={shareLabel}
                    onChange={(e) => setShareLabel(e.target.value)}
                    maxLength={60}
                    placeholder="Optional label (e.g. Evening walk)"
                    className="min-h-[42px] rounded-xl border border-white/15 bg-[#05060b] px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#a855f7]"
                  />
                  <select
                    value={shareDuration}
                    onChange={(e) => setShareDuration(Number(e.target.value))}
                    aria-label="Share duration"
                    className="min-h-[42px] rounded-xl border border-white/15 bg-[#05060b] px-3.5 text-sm text-white focus:outline-none focus:border-[#a855f7]"
                  >
                    <option value={15}>Auto-expire in 15 min</option>
                    <option value={30}>Auto-expire in 30 min</option>
                    <option value={60}>Auto-expire in 60 min</option>
                  </select>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer leading-relaxed">
                  <input
                    type="checkbox"
                    checked={shareConsent}
                    onChange={(e) => setShareConsent(e.target.checked)}
                    className="mt-0.5 accent-[#a855f7] w-4 h-4 shrink-0"
                  />
                  <span>{t.gpsShareConsent}</span>
                </label>

                <button
                  type="button"
                  onClick={handleCreateShare}
                  disabled={!currentFix || !shareConsent || shareBusy}
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 disabled:opacity-40 transition cursor-pointer"
                >
                  <Link2 className="w-4 h-4" />
                  {shareBusy ? "Creating secure link..." : t.gpsShareCreateBtn}
                </button>
                {!currentFix && (
                  <p className="text-[11px] text-amber-300">
                    Get a real GPS fix first before creating a live sharing link.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#a855f7]/35 bg-[#a855f7]/[0.08] p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Sharing live ({activeShare.label})
                  </span>
                  {activeShare.expiresAt && (
                    <span className="text-slate-300 font-mono">
                      Expires {new Date(activeShare.expiresAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activeShare.shareUrl}
                    className="flex-1 min-h-[40px] rounded-lg border border-white/15 bg-[#05060b] px-3 font-mono text-xs text-cyan-200"
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="min-h-[40px] px-3.5 rounded-lg border border-white/20 bg-white/[0.06] text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? t.gpsCopied : t.gpsCopyLinkBtn}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleStopShare}
                  disabled={shareBusy}
                  className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-red-500/45 bg-red-500/15 text-red-200 text-sm font-semibold hover:bg-red-500/25 transition cursor-pointer"
                >
                  <Square className="w-4 h-4" />
                  {t.gpsShareStopBtn}
                </button>
              </div>
            )}

            {shareError && <p className="text-xs text-red-300">{shareError}</p>}
          </section>

          {/* Explicit Opt-In Local History Panel */}
          <section className="rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-[#00d4ff]" />
                  {t.gpsHistoryTitle}
                </h3>
                <label className="mt-2 inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={historyEnabled}
                    onChange={(e) => toggleHistory(e.target.checked)}
                    className="accent-[#00d4ff] w-4 h-4 shrink-0"
                  />
                  <span>{t.gpsHistoryToggle}</span>
                </label>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:border-red-400/50 hover:text-red-200 transition cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.gpsHistoryClearBtn}
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-slate-400 rounded-xl border border-white/[0.07] bg-[#05060b]/70 p-4 leading-relaxed">
                {t.gpsHistoryEmpty}
              </p>
            ) : (
              <div className="max-h-[210px] overflow-y-auto divide-y divide-white/[0.07] rounded-xl border border-white/10 bg-[#05060b]/80">
                {history.map((item, idx) => (
                  <button
                    key={`${item.timestamp}-${idx}`}
                    type="button"
                    onClick={() => {
                      setCurrentFix(item);
                      setPanTrigger((n) => n + 1);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-white/[0.04] transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-slate-200 tabular-nums truncate">
                        {formatCoord(item.lat)}, {formatCoord(item.lng)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(item.timestamp).toLocaleString()}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-cyan-300 whitespace-nowrap tabular-nums">
                      ±{item.accuracy}m
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
