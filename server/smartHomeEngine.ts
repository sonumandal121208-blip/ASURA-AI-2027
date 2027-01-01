import crypto from "node:crypto";
import { getProtectionState } from "./voiceAssistant.ts";

/* ---------------- Types ---------------- */
export type DeviceType =
  | "light"
  | "fan"
  | "plug"
  | "tv"
  | "ac"
  | "speaker"
  | "camera"
  | "lock"
  | "sensor"
  | "phone"
  | "tablet"
  | "computer";

export type DeviceConnectionState =
  | "verified_online"
  | "disconnected"
  | "unverified_manual"
  | "needs_hardware"
  | "permission_required";

export type SmartActionType =
  | "turn_on"
  | "turn_off"
  | "dim"
  | "set_brightness"
  | "set_speed"
  | "set_volume"
  | "set_temp"
  | "lock"
  | "unlock";

export type EcosystemPlatformId =
  | "home_assistant"
  | "smartthings"
  | "google_home_matter"
  | "tuya_smart"
  | "philips_hue"
  | "mqtt_broker"
  | "android_companion"
  | "desktop_client"
  | "manual_only";

export interface EcosystemIntegration {
  id: EcosystemPlatformId;
  label: string;
  category: "smart_home_hub" | "cloud_api" | "device_companion";
  configured: boolean;
  connectionVerified: boolean;
  status: "ready" | "needs_credentials" | "needs_hardware" | "needs_android_app";
  supportedDevices: DeviceType[];
  requiresOwnerAuth: boolean;
  detail: string;
}

export interface SmartDeviceSettings {
  brightness?: number; // 0-100
  speed?: number; // 0-5
  volume?: number; // 0-100
  temperature?: number; // 16-32 C
}

export interface SmartDevice {
  id: string;
  ownerId: string;
  name: string;
  room: string;
  type: DeviceType;
  platformId: EcosystemPlatformId;
  connectionState: DeviceConnectionState;
  sensitive: boolean;
  powerState: "on" | "off" | "unknown";
  settings: SmartDeviceSettings;
  lastVerifiedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SmartRoutineAction {
  deviceId: string;
  deviceName: string;
  action: SmartActionType;
  value?: number;
}

export interface SmartRoutine {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  enabled: boolean;
  scheduleType: "manual" | "daily" | "weekly" | "conditional";
  scheduleTime?: string;
  triggerCondition?: string;
  actions: SmartRoutineAction[];
  requiresOwnerApproval: boolean;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceHistoryEntry {
  id: string;
  deviceId: string | null;
  deviceName: string;
  action: string;
  status:
    | "blocked_unverified"
    | "needs_hardware"
    | "requires_owner"
    | "requires_confirmation"
    | "sent_live"
    | "disconnected"
    | "updated"
    | "failed";
  detail: string;
  actor: "owner" | "guest" | "voice" | "routine" | "system";
  timestamp: string;
}

export interface ParsedVoiceSmartCommand {
  matched: boolean;
  rawText: string;
  detectedLanguage: "hi" | "hinglish" | "en";
  intentType: "device_control" | "routine_run" | "unknown";
  action: SmartActionType | null;
  value: number | null;
  targetNameHint: string | null;
  matchedDevice: { id: string; name: string; room: string; type: DeviceType; sensitive: boolean; connectionState: DeviceConnectionState } | null;
  matchedRoutine: { id: string; name: string; enabled: boolean } | null;
  requiresConfirmation: boolean;
  requiresOwnerAuth: boolean;
  readbackEn: string;
  readbackHi: string;
  honestAvailabilityNote: string;
}

export const SMARTHOME_STORAGE_BACKEND = "in-memory-ephemeral";
export const SMARTHOME_PERSISTENT = false;

const DEFAULT_ROOMS = ["Living Room", "Bedroom", "Kitchen", "Office"];
const VALID_TYPES = new Set<DeviceType>([
  "light", "fan", "plug", "tv", "ac", "speaker", "camera", "lock", "sensor", "phone", "tablet", "computer",
]);
const SENSITIVE_TYPES = new Set<DeviceType>(["lock", "camera", "plug"]);

/* ---------------- In-Memory Stores (Per-Owner, Zero Fake Devices) ---------------- */
const devicesByOwner = new Map<string, SmartDevice[]>();
const roomsByOwner = new Map<string, string[]>();
const routinesByOwner = new Map<string, SmartRoutine[]>();
const historyByOwner = new Map<string, DeviceHistoryEntry[]>();

const MAX_DEVICES = 80;
const MAX_ROUTINES = 40;
const MAX_HISTORY = 60;

function getOwnerRooms(ownerId: string): string[] {
  let rooms = roomsByOwner.get(ownerId);
  if (!rooms) {
    rooms = [...DEFAULT_ROOMS];
    roomsByOwner.set(ownerId, rooms);
  }
  return rooms;
}

function getOwnerDevices(ownerId: string): SmartDevice[] {
  return devicesByOwner.get(ownerId) || [];
}

function getOwnerRoutines(ownerId: string): SmartRoutine[] {
  return routinesByOwner.get(ownerId) || [];
}

function addHistory(ownerId: string, entry: Omit<DeviceHistoryEntry, "id" | "timestamp">) {
  const rec: DeviceHistoryEntry = {
    id: `shh_${crypto.randomBytes(5).toString("hex")}`,
    ...entry,
    detail: entry.detail.slice(0, 260),
    timestamp: new Date().toISOString(),
  };
  const prev = historyByOwner.get(ownerId) || [];
  historyByOwner.set(ownerId, [rec, ...prev].slice(0, MAX_HISTORY));
  return rec;
}

/* ---------------- Authorized Ecosystem Integration Discovery ---------------- */
export function listEcosystemIntegrations(): EcosystemIntegration[] {
  const haConfigured = Boolean(process.env.HOME_ASSISTANT_URL?.trim() && process.env.HOME_ASSISTANT_TOKEN?.trim());
  const stConfigured = Boolean(process.env.SMARTTHINGS_TOKEN?.trim());
  const tuyaConfigured = Boolean(process.env.TUYA_CLIENT_ID?.trim());
  const hueConfigured = Boolean(process.env.HUE_BRIDGE_IP?.trim());
  const mqttConfigured = Boolean(process.env.MQTT_BROKER_URL?.trim());

  return [
    {
      id: "home_assistant",
      label: "Home Assistant (REST API)",
      category: "smart_home_hub",
      configured: haConfigured,
      connectionVerified: false,
      status: "needs_credentials",
      supportedDevices: ["light", "fan", "plug", "tv", "ac", "lock", "sensor", "speaker"],
      requiresOwnerAuth: true,
      detail: haConfigured
        ? "HOME_ASSISTANT_URL & token set server-side (live hub verification not active in preview)."
        : "Optional & intentionally unconfigured (HOME_ASSISTANT_URL / HOME_ASSISTANT_TOKEN).",
    },
    {
      id: "smartthings",
      label: "Samsung SmartThings API",
      category: "cloud_api",
      configured: stConfigured,
      connectionVerified: false,
      status: "needs_credentials",
      supportedDevices: ["light", "tv", "ac", "plug", "sensor", "lock"],
      requiresOwnerAuth: true,
      detail: stConfigured
        ? "SMARTTHINGS_TOKEN present server-side, but unverified (no live SmartThings handshake adapter active yet)."
        : "Optional — requires SMARTTHINGS_TOKEN server-side secret.",
    },
    {
      id: "google_home_matter",
      label: "Google Home / Matter Protocol",
      category: "smart_home_hub",
      configured: false,
      connectionVerified: false,
      status: "needs_hardware",
      supportedDevices: ["light", "plug", "tv", "ac", "lock", "sensor"],
      requiresOwnerAuth: true,
      detail: "Optional — requires a Matter-compatible border router/hub and official Android/Home SDK authorization.",
    },
    {
      id: "tuya_smart",
      label: "Tuya / Smart Life Cloud",
      category: "cloud_api",
      configured: tuyaConfigured,
      connectionVerified: false,
      status: "needs_credentials",
      supportedDevices: ["light", "fan", "plug", "ac", "camera"],
      requiresOwnerAuth: true,
      detail: tuyaConfigured
        ? "TUYA_CLIENT_ID present server-side, but unverified (token signing & live hub adapter required)."
        : "Optional — requires TUYA_CLIENT_ID & secret configured server-side.",
    },
    {
      id: "philips_hue",
      label: "Philips Hue Local Bridge",
      category: "smart_home_hub",
      configured: hueConfigured,
      connectionVerified: false,
      status: "needs_hardware",
      supportedDevices: ["light", "sensor", "plug"],
      requiresOwnerAuth: true,
      detail: hueConfigured
        ? "Bridge config set server-side (no LAN IP exposed; physical bridge pairing unverified)."
        : "Optional & intentionally unconfigured (HUE_BRIDGE_IP requires a physical Hue Bridge).",
    },
    {
      id: "mqtt_broker",
      label: "Private MQTT Broker",
      category: "smart_home_hub",
      configured: mqttConfigured,
      connectionVerified: false,
      status: "needs_credentials",
      supportedDevices: ["light", "fan", "plug", "sensor"],
      requiresOwnerAuth: true,
      detail: mqttConfigured
        ? "Broker env set server-side (URL kept private; live TLS telemetry not verified)."
        : "Optional & intentionally unconfigured (MQTT_BROKER_URL).",
    },
    {
      id: "android_companion",
      label: "Android Phone & Tablet",
      category: "device_companion",
      configured: false,
      connectionVerified: false,
      status: "needs_android_app",
      supportedDevices: ["phone", "tablet"],
      requiresOwnerAuth: true,
      detail: "Kotlin companion prepared in /android-companion/; physical device pairing required.",
    },
    {
      id: "desktop_client",
      label: "Computer / Desktop Client",
      category: "device_companion",
      configured: false,
      connectionVerified: false,
      status: "needs_hardware",
      supportedDevices: ["computer"],
      requiresOwnerAuth: true,
      detail: "Web preview manages settings only; OS-level desktop control requires a signed local companion agent.",
    },
  ];
}

/* ---------------- Authorized Discovery (Zero Unauthorized LAN Scanning) ---------------- */
export function runAuthorizedDiscovery(params: {
  ownerId: string;
  hasOwnerAuth: boolean;
  consentConfirmed: boolean;
}) {
  if (!params.hasOwnerAuth) {
    addHistory(params.ownerId, {
      deviceId: null,
      deviceName: "Discovery",
      action: "authorized_discovery",
      status: "requires_owner",
      detail: "Blocked discovery attempt without verified Owner PIN session.",
      actor: "guest",
    });
    return {
      ok: false as const,
      status: 403,
      error: "Verified Owner PIN session is required to run authorized device discovery.",
    };
  }
  if (!params.consentConfirmed) {
    return {
      ok: false as const,
      status: 403,
      error: "Explicit owner authorization checkbox is required before querying smart home integrations.",
    };
  }

  const integrations = listEcosystemIntegrations();
  const configuredCount = integrations.filter((i) => i.configured).length;

  addHistory(params.ownerId, {
    deviceId: null,
    deviceName: "Ecosystem Discovery",
    action: "authorized_discovery",
    status: configuredCount === 0 ? "needs_hardware" : "updated",
    detail:
      configuredCount === 0
        ? "No authorized smart home credentials configured. Zero local LAN scanning performed."
        : `Checked ${configuredCount} configured integration(s); live hub pairing still required to verify online devices.`,
    actor: "owner",
  });

  return {
    ok: true as const,
    status: configuredCount === 0 ? "no_authorized_integration" : "pairing_required",
    lanScanPerformed: false,
    discovered: [] as SmartDevice[],
    message:
      configuredCount === 0
        ? "No smart home platform credentials (Home Assistant, SmartThings, Tuya, Hue, or MQTT) are configured. ASURA never scans your private Wi-Fi/LAN without authorization. You can register devices manually for planning and routines."
        : "Integration credentials are present, but live hub handshake is not active in this web preview.",
    integrations,
  };
}

/* ---------------- Rooms Management ---------------- */
export function addSmartRoom(ownerId: string, name: string) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return { ok: false as const, status: 400, error: "Room name is required." };
  const rooms = getOwnerRooms(ownerId);
  if (rooms.some((r) => r.toLowerCase() === clean.toLowerCase())) {
    return { ok: false as const, status: 409, error: "Room already exists." };
  }
  if (rooms.length >= 24) return { ok: false as const, status: 400, error: "Room limit reached (24)." };
  rooms.push(clean);
  return { ok: true as const, rooms: [...rooms] };
}

export function removeSmartRoom(ownerId: string, roomName: string) {
  const rooms = getOwnerRooms(ownerId);
  const idx = rooms.findIndex((r) => r.toLowerCase() === roomName.trim().toLowerCase());
  if (idx === -1) return { ok: false as const, status: 404, error: "Room not found." };
  const devices = getOwnerDevices(ownerId);
  if (devices.some((d) => d.room.toLowerCase() === rooms[idx].toLowerCase())) {
    return {
      ok: false as const,
      status: 409,
      error: "Move or remove devices in this room before deleting the room.",
    };
  }
  rooms.splice(idx, 1);
  return { ok: true as const, rooms: [...rooms] };
}

/* ---------------- Device Registration & Editing ---------------- */
export function addManualDevice(params: {
  ownerId: string;
  name: string;
  room: string;
  type: string;
  platformId?: string;
  sensitive?: boolean;
}) {
  const name = params.name.trim().slice(0, 60);
  const room = params.room.trim().slice(0, 40) || "Living Room";
  const type: DeviceType = VALID_TYPES.has(params.type as DeviceType)
    ? (params.type as DeviceType)
    : "light";
  if (!name) return { ok: false as const, status: 400, error: "Device name is required." };

  const existing = getOwnerDevices(params.ownerId);
  if (existing.length >= MAX_DEVICES) {
    return { ok: false as const, status: 400, error: `Maximum device limit (${MAX_DEVICES}) reached.` };
  }

  const rooms = getOwnerRooms(params.ownerId);
  if (!rooms.some((r) => r.toLowerCase() === room.toLowerCase())) {
    rooms.push(room);
  }

  const platformId = (
    listEcosystemIntegrations().some((i) => i.id === params.platformId)
      ? params.platformId
      : "manual_only"
  ) as EcosystemPlatformId;

  const isSensitive = params.sensitive === true || SENSITIVE_TYPES.has(type);
  const now = new Date().toISOString();

  // Honest initial state: NEVER pretend a manually added device is online/connected!
  const connectionState: DeviceConnectionState =
    platformId === "manual_only" ? "unverified_manual" : "needs_hardware";

  const device: SmartDevice = {
    id: `dev_${crypto.randomBytes(6).toString("hex")}`,
    ownerId: params.ownerId,
    name,
    room,
    type,
    platformId,
    connectionState,
    sensitive: isSensitive,
    powerState: "unknown",
    settings:
      type === "light"
        ? { brightness: 75 }
        : type === "fan"
          ? { speed: 2 }
          : type === "tv" || type === "speaker"
            ? { volume: 30 }
            : type === "ac"
              ? { temperature: 24 }
              : {},
    lastVerifiedAt: null,
    lastError:
      platformId === "manual_only"
        ? "Manually registered only — link an authorized hub/API to verify live connection."
        : "Integration not yet paired or verified with physical hardware.",
    createdAt: now,
    updatedAt: now,
  };

  devicesByOwner.set(params.ownerId, [device, ...existing]);
  addHistory(params.ownerId, {
    deviceId: device.id,
    deviceName: device.name,
    action: "register_device",
    status: "updated",
    detail: `Registered "${device.name}" in ${device.room} (${connectionState}; not marked connected).`,
    actor: "owner",
  });

  return { ok: true as const, device };
}

export function updateDevice(params: {
  ownerId: string;
  deviceId: string;
  hasOwnerAuth: boolean;
  patch: {
    name?: string;
    room?: string;
    sensitive?: boolean;
    markDisconnected?: boolean;
  };
}) {
  const list = getOwnerDevices(params.ownerId);
  const idx = list.findIndex((d) => d.id === params.deviceId);
  if (idx === -1) return { ok: false as const, status: 404, error: "Device not found." };
  const current = list[idx];

  if (current.sensitive && !params.hasOwnerAuth) {
    return {
      ok: false as const,
      status: 403,
      error: "Verified Owner PIN session is required to modify sensitive devices.",
    };
  }

  const nextRoom = typeof params.patch.room === "string" && params.patch.room.trim()
    ? params.patch.room.trim().slice(0, 40)
    : current.room;
  const rooms = getOwnerRooms(params.ownerId);
  if (!rooms.some((r) => r.toLowerCase() === nextRoom.toLowerCase())) rooms.push(nextRoom);

  const updated: SmartDevice = {
    ...current,
    name: typeof params.patch.name === "string" && params.patch.name.trim()
      ? params.patch.name.trim().slice(0, 60)
      : current.name,
    room: nextRoom,
    sensitive: typeof params.patch.sensitive === "boolean" ? params.patch.sensitive : current.sensitive,
    connectionState: params.patch.markDisconnected ? "disconnected" : current.connectionState,
    powerState: params.patch.markDisconnected ? "unknown" : current.powerState,
    lastError: params.patch.markDisconnected
      ? "Marked disconnected by owner."
      : current.lastError,
    updatedAt: new Date().toISOString(),
  };

  const next = [...list];
  next[idx] = updated;
  devicesByOwner.set(params.ownerId, next);

  addHistory(params.ownerId, {
    deviceId: updated.id,
    deviceName: updated.name,
    action: params.patch.markDisconnected ? "disconnect" : "update_device",
    status: params.patch.markDisconnected ? "disconnected" : "updated",
    detail: params.patch.markDisconnected
      ? "Device disconnected (no live control active)."
      : `Updated "${updated.name}" (${updated.room}).`,
    actor: params.hasOwnerAuth ? "owner" : "system",
  });

  return { ok: true as const, device: updated };
}

export function removeDevice(ownerId: string, deviceId: string, hasOwnerAuth: boolean) {
  const list = getOwnerDevices(ownerId);
  const target = list.find((d) => d.id === deviceId);
  if (!target) return { ok: false as const, status: 404, error: "Device not found." };
  if (target.sensitive && !hasOwnerAuth) {
    return {
      ok: false as const,
      status: 403,
      error: "Verified Owner PIN session is required to remove sensitive devices.",
    };
  }
  devicesByOwner.set(ownerId, list.filter((d) => d.id !== deviceId));
  addHistory(ownerId, {
    deviceId: target.id,
    deviceName: target.name,
    action: "remove_device",
    status: "updated",
    detail: `Removed "${target.name}" from ecosystem list.`,
    actor: hasOwnerAuth ? "owner" : "system",
  });
  return { ok: true as const };
}

/* ---------------- Honest Device Control (Never Fakes Execution) ---------------- */
export function controlSmartDevice(params: {
  ownerId: string;
  deviceId: string;
  hasOwnerAuth: boolean;
  confirmed: boolean;
  action: SmartActionType;
  value?: number;
  actor?: "owner" | "guest" | "voice" | "routine";
}) {
  const device = getOwnerDevices(params.ownerId).find((d) => d.id === params.deviceId);
  if (!device) return { ok: false as const, status: 404, error: "Device not found." };

  const actor = params.actor ?? (params.hasOwnerAuth ? "owner" : "guest");
  const isSensitiveAction =
    device.sensitive ||
    params.action === "lock" ||
    params.action === "unlock" ||
    params.action === "turn_off";

  const protection = getProtectionState(params.hasOwnerAuth);
  if (protection.locked && isSensitiveAction) {
    return {
      ok: false as const,
      status: 423,
      error: "Self-Protection Mode is active. Unlock with Owner PIN before controlling devices.",
    };
  }

  if (device.sensitive && !params.hasOwnerAuth) {
    addHistory(params.ownerId, {
      deviceId: device.id,
      deviceName: device.name,
      action: params.action,
      status: "requires_owner",
      detail: `Blocked sensitive command "${params.action}" without verified Owner PIN.`,
      actor,
    });
    return {
      ok: false as const,
      status: 403,
      error: `Verified Owner PIN session is required to control sensitive device "${device.name}".`,
    };
  }

  if (!params.confirmed) {
    addHistory(params.ownerId, {
      deviceId: device.id,
      deviceName: device.name,
      action: params.action,
      status: "requires_confirmation",
      detail: `Awaiting explicit confirmation for "${params.action}" on "${device.name}".`,
      actor,
    });
    return {
      ok: false as const,
      status: 409,
      requiresConfirmation: true,
      confirmPrompt: `Confirm "${params.action.replace(/_/g, " ")}"${params.value !== undefined ? ` (${params.value})` : ""} on "${device.name}" (${device.room})?`,
      error: "Explicit confirmation required before executing device action.",
    };
  }

  // Strict honesty: NEVER claim a device turned on/off unless its connection is verified online!
  if (device.connectionState !== "verified_online") {
    const status = device.connectionState === "needs_hardware" ? "needs_hardware" : "blocked_unverified";
    const msg =
      device.connectionState === "disconnected"
        ? `"${device.name}" is disconnected. Reconnect an authorized integration before sending commands.`
        : `"${device.name}" has no verified live hub/device connection (${device.connectionState}). Command was NOT executed on physical hardware.`;
    addHistory(params.ownerId, {
      deviceId: device.id,
      deviceName: device.name,
      action: params.action,
      status,
      detail: msg,
      actor,
    });
    return {
      ok: false as const,
      status: 409,
      executed: false,
      connectionState: device.connectionState,
      error: msg,
    };
  }

  // If a future verified hub adapter sets connectionState = "verified_online", live dispatch hooks in here.
  return {
    ok: false as const,
    status: 501,
    executed: false,
    error: "No live hardware transport adapter is currently linked for verified dispatch.",
  };
}

/* ---------------- Hindi / English / Hinglish Voice Command Parser ---------------- */
export function parseSmartHomeVoiceCommand(ownerId: string, rawText: string): ParsedVoiceSmartCommand {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();
  const hasDevanagari = /[\u0900-\u097F]/.test(clean);
  const hasHinglish = /\b(karo|kardo|kar do|band|chalu|jalao|bujhao|dheemi|dim|kam|badhao|ki|ka|chalao)\b/i.test(lower);
  const detectedLanguage: "hi" | "hinglish" | "en" = hasDevanagari
    ? "hi"
    : hasHinglish
      ? "hinglish"
      : "en";

  const devices = getOwnerDevices(ownerId);
  const routines = getOwnerRoutines(ownerId);

  // Check routine match first
  const matchedRoutine =
    routines.find((r) => lower.includes(r.name.toLowerCase())) ||
    (lower.includes("good morning") ? routines.find((r) => r.name.toLowerCase().includes("morning")) : undefined) ||
    (lower.includes("good night") ? routines.find((r) => r.name.toLowerCase().includes("night")) : undefined) ||
    (lower.includes("away mode") ? routines.find((r) => r.name.toLowerCase().includes("away")) : undefined) ||
    null;

  if (matchedRoutine) {
    return {
      matched: true,
      rawText: clean,
      detectedLanguage,
      intentType: "routine_run",
      action: null,
      value: null,
      targetNameHint: matchedRoutine.name,
      matchedDevice: null,
      matchedRoutine: {
        id: matchedRoutine.id,
        name: matchedRoutine.name,
        enabled: matchedRoutine.enabled,
      },
      requiresConfirmation: true,
      requiresOwnerAuth: matchedRoutine.requiresOwnerApproval,
      readbackEn: `Run routine "${matchedRoutine.name}"? Hardware verification will be checked before any device action.`,
      readbackHi: `क्या आप रूटीन "${matchedRoutine.name}" चलाना चाहते हैं? केवल सत्यापित डिवाइस पर ही कमांड जाएगा।`,
      honestAvailabilityNote: "No unverified physical device will be claimed as switched.",
    };
  }

  // Extract numeric value (e.g. "dim to 30%", "speed 3", "24 degree")
  const numMatch = lower.match(/\b(\d{1,3})\s*(?:%|percent|degree|deg)?\b/);
  const extractedNum = numMatch ? Math.max(0, Math.min(100, Number(numMatch[1]))) : null;

  let action: SmartActionType | null = null;
  let value: number | null = extractedNum;
  if (/\b(dim|dheemi|dhimi|कम करो|धीमी)\b/i.test(lower)) {
    action = "dim";
    value = value ?? 30;
  } else if (/\b(speed|raftaar|गति|तेज़)\b/i.test(lower)) {
    action = "set_speed";
    value = value !== null ? Math.max(0, Math.min(5, value)) : 3;
  } else if (/\b(volume|awaaz|आवाज़)\b/i.test(lower)) {
    action = "set_volume";
    value = value ?? 40;
  } else if (/\b(temp|temperature|ac.*degree|तापमान)\b/i.test(lower)) {
    action = "set_temp";
    value = value !== null ? Math.max(16, Math.min(32, value)) : 24;
  } else if (/\b(unlock|kholo|अनलॉक)\b/i.test(lower)) {
    action = "unlock";
  } else if (/\b(lock|ताला)\b/i.test(lower)) {
    action = "lock";
  } else if (/\b(band\s*karo|band\s*kardo|turn\s*off|switch\s*off|off\s*karo|bujhao|बंद|बुझाओ)\b/i.test(lower)) {
    action = "turn_off";
  } else if (/\b(on\s*karo|on\s*kardo|chalu\s*karo|turn\s*on|switch\s*on|jalao|चालू|जलाओ|ऑन)\b/i.test(lower)) {
    action = "turn_on";
  }

  // Device type/name hint
  const typeHints: Array<{ type: DeviceType; re: RegExp; hint: string }> = [
    { type: "light", re: /\b(light|lights|bulb|lamp|batti|लाइट|बत्ती|बल्ब)\b/i, hint: "Light" },
    { type: "tv", re: /\b(tv|television|टीवी)\b/i, hint: "TV" },
    { type: "fan", re: /\b(fan|pankha|पंखा)\b/i, hint: "Fan" },
    { type: "ac", re: /\b(ac|air\s*conditioner|एसी)\b/i, hint: "AC" },
    { type: "plug", re: /\b(plug|socket|प्लग)\b/i, hint: "Plug" },
    { type: "speaker", re: /\b(speaker|स्पीकर)\b/i, hint: "Speaker" },
    { type: "lock", re: /\b(door\s*lock|lock|लॉक)\b/i, hint: "Lock" },
    { type: "camera", re: /\b(camera|cctv|कैमरा)\b/i, hint: "Camera" },
  ];

  const hintMatch = typeHints.find((h) => h.re.test(lower)) ?? null;
  const matchedDevice =
    devices.find((d) => lower.includes(d.name.toLowerCase())) ||
    (hintMatch ? devices.find((d) => d.type === hintMatch.type) : undefined) ||
    null;

  if (!action) {
    return {
      matched: false,
      rawText: clean,
      detectedLanguage,
      intentType: "unknown",
      action: null,
      value: null,
      targetNameHint: hintMatch?.hint ?? null,
      matchedDevice: matchedDevice
        ? {
            id: matchedDevice.id,
            name: matchedDevice.name,
            room: matchedDevice.room,
            type: matchedDevice.type,
            sensitive: matchedDevice.sensitive,
            connectionState: matchedDevice.connectionState,
          }
        : null,
      matchedRoutine: null,
      requiresConfirmation: false,
      requiresOwnerAuth: false,
      readbackEn: "I didn't recognize a smart home action. Try: 'ASURA, light on karo' or 'TV band karo'.",
      readbackHi: "मुझे कोई स्मार्ट होम कमांड नहीं मिला। कोशिश करें: 'ASURA, light on karo' या 'TV band karo'।",
      honestAvailabilityNote: "No command was executed.",
    };
  }

  const label = matchedDevice ? `${matchedDevice.name} (${matchedDevice.room})` : (hintMatch?.hint || "target device");
  const actionLabel = action.replace(/_/g, " ");
  const valStr = value !== null ? ` (${value})` : "";

  return {
    matched: true,
    rawText: clean,
    detectedLanguage,
    intentType: "device_control",
    action,
    value,
    targetNameHint: hintMatch?.hint ?? label,
    matchedDevice: matchedDevice
      ? {
          id: matchedDevice.id,
          name: matchedDevice.name,
          room: matchedDevice.room,
          type: matchedDevice.type,
          sensitive: matchedDevice.sensitive,
          connectionState: matchedDevice.connectionState,
        }
      : null,
    matchedRoutine: null,
    requiresConfirmation: true,
    requiresOwnerAuth: Boolean(matchedDevice?.sensitive || action === "lock" || action === "unlock"),
    readbackEn: matchedDevice
      ? `Confirm: ${actionLabel}${valStr} for ${label}?`
      : `Understood "${actionLabel}${valStr}" for ${label}, but no matching device is registered yet.`,
    readbackHi: matchedDevice
      ? `पुष्टि करें: ${label} के लिए "${actionLabel}${valStr}" करें?`
      : `"${actionLabel}${valStr}" समझ आया, पर अभी "${label}" पंजीकृत नहीं है।`,
    honestAvailabilityNote: matchedDevice
      ? matchedDevice.connectionState === "verified_online"
        ? "Device connection verified."
        : `Device is currently "${matchedDevice.connectionState}" — real hardware execution requires an authorized connected hub.`
      : "Register the device first or pair an authorized smart home hub.",
  };
}

/* ---------------- Smart Routines (Good Morning / Good Night / Away Mode / Custom) ---------------- */
export function createSmartRoutine(params: {
  ownerId: string;
  name: string;
  description?: string;
  scheduleType?: string;
  scheduleTime?: string;
  triggerCondition?: string;
  actions?: SmartRoutineAction[];
  requiresOwnerApproval?: boolean;
}) {
  const name = params.name.trim().slice(0, 60);
  if (!name) return { ok: false as const, status: 400, error: "Routine name is required." };
  const list = getOwnerRoutines(params.ownerId);
  if (list.length >= MAX_ROUTINES) {
    return { ok: false as const, status: 400, error: `Maximum routines limit (${MAX_ROUTINES}) reached.` };
  }
  const scheduleType: SmartRoutine["scheduleType"] =
    params.scheduleType === "daily" ||
    params.scheduleType === "weekly" ||
    params.scheduleType === "conditional"
      ? params.scheduleType
      : "manual";
  const now = new Date().toISOString();
  const routine: SmartRoutine = {
    id: `srtn_${crypto.randomBytes(5).toString("hex")}`,
    ownerId: params.ownerId,
    name,
    description: (params.description || "").trim().slice(0, 220),
    enabled: true,
    scheduleType,
    scheduleTime: params.scheduleTime?.trim().slice(0, 16) || undefined,
    triggerCondition: params.triggerCondition?.trim().slice(0, 120) || undefined,
    actions: Array.isArray(params.actions) ? params.actions.slice(0, 12) : [],
    requiresOwnerApproval: params.requiresOwnerApproval !== false,
    lastRunAt: null,
    lastRunStatus: null,
    createdAt: now,
    updatedAt: now,
  };
  routinesByOwner.set(params.ownerId, [routine, ...list]);
  return { ok: true as const, routine };
}

export function updateSmartRoutine(
  ownerId: string,
  routineId: string,
  patch: Partial<Pick<SmartRoutine, "name" | "description" | "enabled" | "scheduleType" | "scheduleTime" | "triggerCondition" | "actions">>
) {
  const list = getOwnerRoutines(ownerId);
  const idx = list.findIndex((r) => r.id === routineId);
  if (idx === -1) return { ok: false as const, status: 404, error: "Routine not found." };
  const cur = list[idx];
  const updated: SmartRoutine = {
    ...cur,
    name: typeof patch.name === "string" && patch.name.trim() ? patch.name.trim().slice(0, 60) : cur.name,
    description: typeof patch.description === "string" ? patch.description.trim().slice(0, 220) : cur.description,
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : cur.enabled,
    scheduleType:
      patch.scheduleType === "manual" ||
      patch.scheduleType === "daily" ||
      patch.scheduleType === "weekly" ||
      patch.scheduleType === "conditional"
        ? patch.scheduleType
        : cur.scheduleType,
    scheduleTime: typeof patch.scheduleTime === "string" ? patch.scheduleTime.trim().slice(0, 16) : cur.scheduleTime,
    triggerCondition:
      typeof patch.triggerCondition === "string" ? patch.triggerCondition.trim().slice(0, 120) : cur.triggerCondition,
    actions: Array.isArray(patch.actions) ? patch.actions.slice(0, 12) : cur.actions,
    updatedAt: new Date().toISOString(),
  };
  const next = [...list];
  next[idx] = updated;
  routinesByOwner.set(ownerId, next);
  return { ok: true as const, routine: updated };
}

export function deleteSmartRoutine(ownerId: string, routineId: string) {
  const list = getOwnerRoutines(ownerId);
  if (!list.some((r) => r.id === routineId)) {
    return { ok: false as const, status: 404, error: "Routine not found." };
  }
  routinesByOwner.set(ownerId, list.filter((r) => r.id !== routineId));
  return { ok: true as const };
}

export function runSmartRoutine(params: {
  ownerId: string;
  routineId: string;
  hasOwnerAuth: boolean;
  confirmed: boolean;
}) {
  const list = getOwnerRoutines(params.ownerId);
  const idx = list.findIndex((r) => r.id === params.routineId);
  if (idx === -1) return { ok: false as const, status: 404, error: "Routine not found." };
  const routine = list[idx];

  if (!routine.enabled) {
    return { ok: false as const, status: 409, error: `Routine "${routine.name}" is paused. Resume it first.` };
  }
  if (routine.requiresOwnerApproval && !params.hasOwnerAuth) {
    return {
      ok: false as const,
      status: 403,
      error: "Verified Owner PIN session is required to execute this routine.",
    };
  }
  if (!params.confirmed) {
    return {
      ok: false as const,
      status: 409,
      requiresConfirmation: true,
      confirmPrompt: `Confirm executing routine "${routine.name}" (${routine.actions.length} step(s))?`,
      error: "Explicit confirmation required.",
    };
  }

  // Honest execution: verify each device's actual online state
  const devices = getOwnerDevices(params.ownerId);
  const results = routine.actions.map((act) => {
    const dev = devices.find((d) => d.id === act.deviceId);
    if (!dev) {
      return { deviceName: act.deviceName, action: act.action, status: "missing_device" };
    }
    if (dev.connectionState !== "verified_online") {
      return { deviceName: dev.name, action: act.action, status: "skipped_unverified_hardware" };
    }
    return { deviceName: dev.name, action: act.action, status: "no_live_adapter" };
  });

  const now = new Date().toISOString();
  const statusNote =
    routine.actions.length === 0
      ? "completed_no_actions"
      : results.every((r) => r.status === "skipped_unverified_hardware")
        ? "blocked_no_verified_hardware"
        : "partial_unverified";

  list[idx] = { ...routine, lastRunAt: now, lastRunStatus: statusNote, updatedAt: now };
  routinesByOwner.set(params.ownerId, [...list]);

  addHistory(params.ownerId, {
    deviceId: null,
    deviceName: routine.name,
    action: "run_routine",
    status: "needs_hardware",
    detail: `Routine checked (${routine.actions.length} step(s)). Result: ${statusNote}. Zero unverified devices claimed switched.`,
    actor: "routine",
  });

  return {
    ok: true as const,
    routine: list[idx],
    statusNote,
    results,
    message:
      routine.actions.length === 0
        ? "Routine ran with 0 attached device actions. Add devices and pair a verified smart home hub."
        : "Checked routine steps honestly: no device had a verified live hardware connection, so zero physical switches were claimed.",
  };
}

/* ---------------- Dashboard Summary ---------------- */
export function getSmartHomeDashboard(ownerId: string, hasOwnerAuth: boolean) {
  const devices = getOwnerDevices(ownerId);
  const rooms = getOwnerRooms(ownerId);
  const routines = getOwnerRoutines(ownerId);
  const integrations = listEcosystemIntegrations();
  const history = historyByOwner.get(ownerId) || [];
  const protection = getProtectionState(hasOwnerAuth);

  const verifiedOnlineCount = devices.filter((d) => d.connectionState === "verified_online").length;
  const activeRoutinesCount = routines.filter((r) => r.enabled).length;
  const unconfiguredHubs = integrations.filter((i) => !i.configured).length;

  const pendingPermissions: Array<{ id: string; label: string; severity: "warn" | "info" }> = [];
  if (!hasOwnerAuth) {
    pendingPermissions.push({
      id: "owner_pin",
      label: protection.pinConfigured
        ? "Verify Owner PIN for sensitive device controls & authorized discovery."
        : "Configure Owner PIN in Owner & Security first.",
      severity: "warn",
    });
  }
  if (unconfiguredHubs > 0) {
    pendingPermissions.push({
      id: "integrations",
      label: `${unconfiguredHubs} smart home/device integration(s) need API credentials or physical hub pairing.`,
      severity: "info",
    });
  }

  return {
    counts: {
      verifiedOnline: verifiedOnlineCount,
      registeredDevices: devices.length,
      rooms: rooms.length,
      activeRoutines: activeRoutinesCount,
      pendingPermissions: pendingPermissions.length,
    },
    devices,
    rooms: rooms.map((name) => ({
      name,
      deviceCount: devices.filter((d) => d.room.toLowerCase() === name.toLowerCase()).length,
    })),
    routines,
    activeRoutines: routines.filter((r) => r.enabled),
    integrations,
    history,
    pendingPermissions,
    storage: {
      backend: SMARTHOME_STORAGE_BACKEND,
      persistent: SMARTHOME_PERSISTENT,
      lanScanEnabled: false,
      note: "Device registry, rooms, routines, and history live in session memory (cleared on server restart). Zero unauthorized LAN scanning is performed.",
    },
  };
}
