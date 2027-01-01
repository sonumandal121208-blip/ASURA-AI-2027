import crypto from "node:crypto";

export interface GpsFixInput {
  lat: number;
  lng: number;
  accuracy: number;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  timestamp: number;
}

export interface GpsShareSession {
  shareId: string;
  ownerSecretHash: string;
  label: string;
  lat: number;
  lng: number;
  accuracy: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  updatedAt: string;
  createdAt: string;
  expiresAtMs: number;
  expiresAt: string;
}

export interface PublicGpsShareView {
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

const MAX_SHARE_SESSIONS = 200;
const MIN_DURATION_MIN = 5;
const MAX_DURATION_MIN = 60;
const shareSessions = new Map<string, GpsShareSession>();

function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

function safeHashEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [id, session] of shareSessions.entries()) {
    if (now >= session.expiresAtMs) {
      shareSessions.delete(id);
    }
  }
  if (shareSessions.size > MAX_SHARE_SESSIONS) {
    const oldest = Array.from(shareSessions.entries()).sort(
      (a, b) => a[1].expiresAtMs - b[1].expiresAtMs
    );
    for (let i = 0; i < oldest.length - MAX_SHARE_SESSIONS; i++) {
      shareSessions.delete(oldest[i][0]);
    }
  }
}

export function isValidShareId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[a-zA-Z0-9_-]{16,64}$/.test(raw);
}

export function validateGpsFix(raw: unknown): { ok: true; fix: GpsFixInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "GPS coordinates payload is required." };
  }
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  const accuracy = Number(obj.accuracy);
  const timestamp = Number(obj.timestamp);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: "Latitude must be a finite number between -90 and 90." };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, error: "Longitude must be a finite number between -180 and 180." };
  }
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 500_000) {
    return { ok: false, error: "Accuracy must be a valid non-negative number in meters." };
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return { ok: false, error: "A valid GPS timestamp is required." };
  }

  const altitude =
    obj.altitude === null || obj.altitude === undefined || !Number.isFinite(Number(obj.altitude))
      ? null
      : Number(obj.altitude);
  const speed =
    obj.speed === null || obj.speed === undefined || !Number.isFinite(Number(obj.speed))
      ? null
      : Math.max(0, Number(obj.speed));
  const heading =
    obj.heading === null || obj.heading === undefined || !Number.isFinite(Number(obj.heading))
      ? null
      : Number(obj.heading);

  return {
    ok: true,
    fix: {
      lat,
      lng,
      accuracy,
      altitude,
      speed,
      heading,
      timestamp,
    },
  };
}

export function createGpsShareSession(options: {
  fix: GpsFixInput;
  label?: string;
  durationMinutes?: number;
}): {
  shareId: string;
  ownerSecret: string;
  view: PublicGpsShareView;
} {
  pruneExpiredSessions();

  const shareId = crypto.randomBytes(18).toString("base64url");
  const ownerSecret = crypto.randomBytes(24).toString("base64url");
  const duration = Math.max(
    MIN_DURATION_MIN,
    Math.min(MAX_DURATION_MIN, Math.round(options.durationMinutes ?? 30))
  );
  const now = Date.now();
  const expiresAtMs = now + duration * 60 * 1000;
  const nowIso = new Date(now).toISOString();
  const cleanLabel = (options.label || "Shared live location").trim().slice(0, 60) || "Shared live location";

  const session: GpsShareSession = {
    shareId,
    ownerSecretHash: hashSecret(ownerSecret),
    label: cleanLabel,
    lat: options.fix.lat,
    lng: options.fix.lng,
    accuracy: options.fix.accuracy,
    altitude: options.fix.altitude ?? null,
    speed: options.fix.speed ?? null,
    heading: options.fix.heading ?? null,
    timestamp: options.fix.timestamp,
    updatedAt: nowIso,
    createdAt: nowIso,
    expiresAtMs,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };

  shareSessions.set(shareId, session);

  return {
    shareId,
    ownerSecret,
    view: toPublicView(session),
  };
}

function toPublicView(session: GpsShareSession): PublicGpsShareView {
  return {
    shareId: session.shareId,
    label: session.label,
    lat: session.lat,
    lng: session.lng,
    accuracy: session.accuracy,
    altitude: session.altitude,
    speed: session.speed,
    heading: session.heading,
    timestamp: session.timestamp,
    updatedAt: session.updatedAt,
    expiresAt: session.expiresAt,
  };
}

export function getPublicGpsShare(shareId: string): PublicGpsShareView | null {
  pruneExpiredSessions();
  const session = shareSessions.get(shareId);
  if (!session || Date.now() >= session.expiresAtMs) {
    shareSessions.delete(shareId);
    return null;
  }
  return toPublicView(session);
}

export function updateGpsShareSession(
  shareId: string,
  ownerSecret: string,
  fix: GpsFixInput
): { ok: true; view: PublicGpsShareView } | { ok: false; status: number; error: string } {
  pruneExpiredSessions();
  const session = shareSessions.get(shareId);
  if (!session || Date.now() >= session.expiresAtMs) {
    shareSessions.delete(shareId);
    return { ok: false, status: 404, error: "Share session expired or stopped." };
  }
  if (!ownerSecret || !safeHashEqual(hashSecret(ownerSecret), session.ownerSecretHash)) {
    return { ok: false, status: 403, error: "Invalid owner token for this share session." };
  }

  session.lat = fix.lat;
  session.lng = fix.lng;
  session.accuracy = fix.accuracy;
  session.altitude = fix.altitude ?? null;
  session.speed = fix.speed ?? null;
  session.heading = fix.heading ?? null;
  session.timestamp = fix.timestamp;
  session.updatedAt = new Date().toISOString();

  return { ok: true, view: toPublicView(session) };
}

export function stopGpsShareSession(
  shareId: string,
  ownerSecret: string
): { ok: true } | { ok: false; status: number; error: string } {
  pruneExpiredSessions();
  const session = shareSessions.get(shareId);
  if (!session) {
    return { ok: true }; // Already stopped or expired
  }
  if (!ownerSecret || !safeHashEqual(hashSecret(ownerSecret), session.ownerSecretHash)) {
    return { ok: false, status: 403, error: "Invalid owner token for this share session." };
  }
  shareSessions.delete(shareId);
  return { ok: true };
}

export function getActiveGpsShareCount(): number {
  pruneExpiredSessions();
  return shareSessions.size;
}
