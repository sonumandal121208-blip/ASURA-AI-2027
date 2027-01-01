import crypto from "node:crypto";
import { containsLikelySecret, detectSensitiveMemoryContent } from "./security.ts";

/**
 * Legacy categories kept for full backward compatibility with Phase 5 callers,
 * plus the 6 canonical Phase 9 Personal Intelligence categories.
 */
export type LegacyMemoryCategory = "preference" | "note" | "goal" | "project";
export type Phase9MemoryCategory =
  | "owner_preferences"
  | "conversation_context"
  | "projects_goals"
  | "tasks_routines"
  | "voice_persona_prefs"
  | "device_preferences";

export type MemoryCategory = LegacyMemoryCategory | Phase9MemoryCategory;
export type MemoryConfidence = "confirmed" | "uncertain";
export type ProjectStatus = "active" | "paused" | "completed";

export const CANONICAL_MEMORY_CATEGORIES: Array<{
  id: Phase9MemoryCategory;
  label: string;
  labelHi: string;
}> = [
  { id: "owner_preferences", label: "Owner Preferences", labelHi: "मालिक प्राथमिकताएँ" },
  { id: "conversation_context", label: "Conversation Context", labelHi: "संवाद संदर्भ" },
  { id: "projects_goals", label: "Projects & Goals", labelHi: "प्रोजेक्ट व लक्ष्य" },
  { id: "tasks_routines", label: "Tasks & Routines", labelHi: "कार्य व रूटीन" },
  { id: "voice_persona_prefs", label: "Voice & Persona Preferences", labelHi: "आवाज़ व पर्सोना" },
  { id: "device_preferences", label: "Device Preferences", labelHi: "डिवाइस प्राथमिकताएँ" },
];

export function normalizeCategory(raw: unknown): Phase9MemoryCategory {
  switch (raw) {
    case "owner_preferences":
    case "preference":
      return "owner_preferences";
    case "conversation_context":
    case "note":
      return "conversation_context";
    case "projects_goals":
    case "project":
    case "goal":
      return "projects_goals";
    case "tasks_routines":
      return "tasks_routines";
    case "voice_persona_prefs":
      return "voice_persona_prefs";
    case "device_preferences":
      return "device_preferences";
    default:
      return "conversation_context";
  }
}

export function isValidMemoryCategory(raw: unknown): raw is MemoryCategory {
  return (
    raw === "preference" ||
    raw === "note" ||
    raw === "goal" ||
    raw === "project" ||
    raw === "owner_preferences" ||
    raw === "conversation_context" ||
    raw === "projects_goals" ||
    raw === "tasks_routines" ||
    raw === "voice_persona_prefs" ||
    raw === "device_preferences"
  );
}

export interface MemoryItem {
  id: string;
  content: string;
  category: Phase9MemoryCategory;
  source: "manual" | "assistant_approved";
  confidence: MemoryConfidence;
  isPrivate: boolean;
  projectKey?: string;
  projectStatus?: ProjectStatus;
  lastStep?: string;
  sensitiveApproved?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectContextSnapshot {
  projectKey: string;
  name: string;
  status: ProjectStatus;
  lastConfirmedStep: string;
  nextSuggestedStep: string;
  updatedAt: string;
}

interface UserMemoryBucket {
  consentGranted: boolean;
  collectionPaused: boolean;
  activeProjectKey: string;
  items: MemoryItem[];
  projectContexts: Map<string, ProjectContextSnapshot>;
  updatedAt: number;
}

/**
 * Explicit-consent Personal Intelligence memory store.
 * Bounded in-memory session storage (never saves passwords, PINs, OTPs, or API keys).
 * Private memories are strictly filtered behind verified Owner authentication.
 */
export const MEMORY_STORAGE_BACKEND = "in-memory-ephemeral";
export const MEMORY_PERSISTENT = false;

const MAX_USERS = 200;
const MAX_ITEMS_PER_USER = 100;
const MAX_PROJECTS_PER_USER = 20;
const memoryBuckets = new Map<string, UserMemoryBucket>();

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has",
  "had", "not", "but", "you", "your", "can", "will", "about", "what", "when", "where", "which",
  "who", "how", "why", "mein", "hai", "hain", "mera", "meri", "mere", "kya", "kaise", "aur",
]);

function getOrCreateBucket(ownerId: string): UserMemoryBucket {
  let bucket = memoryBuckets.get(ownerId);
  if (!bucket) {
    if (memoryBuckets.size >= MAX_USERS) {
      const oldest = Array.from(memoryBuckets.entries()).sort(
        (a, b) => a[1].updatedAt - b[1].updatedAt
      )[0];
      if (oldest) memoryBuckets.delete(oldest[0]);
    }
    bucket = {
      consentGranted: false,
      collectionPaused: false,
      activeProjectKey: "general",
      items: [],
      projectContexts: new Map(),
      updatedAt: Date.now(),
    };
    memoryBuckets.set(ownerId, bucket);
  }
  bucket.updatedAt = Date.now();
  return bucket;
}

function cleanProjectKey(raw?: string): string {
  const cleaned = (raw || "general")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 40);
  return cleaned || "general";
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/* ---------------- State & Controls ---------------- */
export function getMemoryState(ownerId: string, hasOwnerAuth: boolean = false) {
  const bucket = getOrCreateBucket(ownerId);
  const visibleItems = bucket.items.filter((i) => !i.isPrivate || hasOwnerAuth);
  const hiddenPrivateCount = bucket.items.length - visibleItems.length;
  const categoryCounts: Record<Phase9MemoryCategory, number> = {
    owner_preferences: 0,
    conversation_context: 0,
    projects_goals: 0,
    tasks_routines: 0,
    voice_persona_prefs: 0,
    device_preferences: 0,
  };
  for (const item of visibleItems) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  return {
    consentGranted: bucket.consentGranted,
    collectionPaused: bucket.collectionPaused,
    activeProjectKey: bucket.activeProjectKey,
    items: [...visibleItems],
    hiddenPrivateCount,
    categoryCounts,
    categories: CANONICAL_MEMORY_CATEGORIES,
    projectContexts: Array.from(bucket.projectContexts.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    ),
    storageBackend: MEMORY_STORAGE_BACKEND,
    persistent: MEMORY_PERSISTENT,
  };
}

export function setMemoryConsent(ownerId: string, consentGranted: boolean, hasOwnerAuth: boolean = false) {
  const bucket = getOrCreateBucket(ownerId);
  bucket.consentGranted = consentGranted;
  if (!consentGranted) {
    // Revoking consent clears saved memories and project contexts immediately
    bucket.items = [];
    bucket.projectContexts.clear();
    bucket.collectionPaused = false;
  }
  return getMemoryState(ownerId, hasOwnerAuth);
}

export function setMemoryCollectionPaused(ownerId: string, paused: boolean, hasOwnerAuth: boolean = false) {
  const bucket = getOrCreateBucket(ownerId);
  bucket.collectionPaused = paused;
  return getMemoryState(ownerId, hasOwnerAuth);
}

export function inspectMemorySafety(content: string): {
  blockedSecret: boolean;
  sensitive: boolean;
  reasons: string[];
} {
  if (containsLikelySecret(content)) {
    return { blockedSecret: true, sensitive: true, reasons: ["password, PIN, OTP, or API key"] };
  }
  const check = detectSensitiveMemoryContent(content);
  return { blockedSecret: false, sensitive: check.sensitive, reasons: check.reasons };
}

/* ---------------- CRUD Operations ---------------- */
export function addMemoryItem(
  ownerId: string,
  content: string,
  category: MemoryCategory = "conversation_context",
  options?: {
    source?: "manual" | "assistant_approved";
    allowSensitive?: boolean;
    confidence?: MemoryConfidence;
    isPrivate?: boolean;
    hasOwnerAuth?: boolean;
    projectKey?: string;
    projectStatus?: ProjectStatus;
    lastStep?: string;
  }
): MemoryItem {
  const bucket = getOrCreateBucket(ownerId);
  if (!bucket.consentGranted) {
    throw Object.assign(
      new Error("Memory consent is required before saving any item."),
      { status: 403, code: "CONSENT_REQUIRED" }
    );
  }
  if (bucket.collectionPaused) {
    throw Object.assign(
      new Error("Memory collection is currently paused. Resume collection before saving new memories."),
      { status: 409, code: "COLLECTION_PAUSED" }
    );
  }
  const isPrivate = Boolean(options?.isPrivate);
  if (isPrivate && !options?.hasOwnerAuth) {
    throw Object.assign(
      new Error("Owner PIN verification is required before saving private memories."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }
  const safety = inspectMemorySafety(content);
  if (safety.blockedSecret) {
    throw Object.assign(
      new Error("Cannot save passwords, PINs, OTPs, private keys, or API keys in memory."),
      { status: 400, code: "SECRET_DETECTED" }
    );
  }
  if (safety.sensitive && !options?.allowSensitive) {
    throw Object.assign(
      new Error(
        `This memory contains sensitive details (${safety.reasons.join(", ")}). Explicit permission is required before saving.`
      ),
      { status: 409, code: "SENSITIVE_CONFIRMATION_REQUIRED", reasons: safety.reasons }
    );
  }

  const normalizedCat = normalizeCategory(category);
  const now = new Date().toISOString();
  const projectKey = options?.projectKey ? cleanProjectKey(options.projectKey) : undefined;
  const item: MemoryItem = {
    id: `mem_${crypto.randomBytes(6).toString("hex")}`,
    content: content.trim().slice(0, 600),
    category: normalizedCat,
    source: options?.source ?? "manual",
    confidence: options?.confidence === "uncertain" ? "uncertain" : "confirmed",
    isPrivate,
    projectKey,
    projectStatus: options?.projectStatus,
    lastStep: options?.lastStep ? options.lastStep.trim().slice(0, 200) : undefined,
    sensitiveApproved: safety.sensitive ? true : undefined,
    createdAt: now,
    updatedAt: now,
  };

  bucket.items = [item, ...bucket.items].slice(0, MAX_ITEMS_PER_USER);

  // Automatically sync project context if this is a projects_goals item with projectKey
  if (projectKey && projectKey !== "general" && normalizedCat === "projects_goals") {
    upsertProjectContext(ownerId, {
      projectKey,
      name: projectKey.replace(/_/g, " "),
      status: options?.projectStatus || "active",
      lastConfirmedStep: item.lastStep || item.content.slice(0, 140),
      nextSuggestedStep: "",
    });
  }

  return item;
}

export function updateMemoryItem(
  ownerId: string,
  itemId: string,
  updates: {
    content?: string;
    category?: MemoryCategory;
    allowSensitive?: boolean;
    confidence?: MemoryConfidence;
    isPrivate?: boolean;
    hasOwnerAuth?: boolean;
    projectKey?: string;
    projectStatus?: ProjectStatus;
    lastStep?: string;
  }
): MemoryItem {
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket || !bucket.consentGranted) {
    throw Object.assign(new Error("Memory consent is required."), {
      status: 403,
      code: "CONSENT_REQUIRED",
    });
  }
  const idx = bucket.items.findIndex((i) => i.id === itemId);
  if (idx === -1) {
    throw Object.assign(new Error("Memory item not found."), { status: 404, code: "NOT_FOUND" });
  }
  const existing = bucket.items[idx];
  if ((existing.isPrivate || updates.isPrivate) && !updates.hasOwnerAuth) {
    throw Object.assign(
      new Error("Owner PIN verification is required to edit private memories."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }
  const nextContent = typeof updates.content === "string" ? updates.content.trim().slice(0, 600) : existing.content;
  if (!nextContent) {
    throw Object.assign(new Error("Memory content cannot be empty."), { status: 400, code: "EMPTY" });
  }

  const safety = inspectMemorySafety(nextContent);
  if (safety.blockedSecret) {
    throw Object.assign(
      new Error("Cannot save passwords, PINs, OTPs, private keys, or API keys in memory."),
      { status: 400, code: "SECRET_DETECTED" }
    );
  }
  if (safety.sensitive && !updates.allowSensitive && !existing.sensitiveApproved) {
    throw Object.assign(
      new Error(
        `This edit includes sensitive details (${safety.reasons.join(", ")}). Explicit permission is required.`
      ),
      { status: 409, code: "SENSITIVE_CONFIRMATION_REQUIRED", reasons: safety.reasons }
    );
  }

  const updated: MemoryItem = {
    ...existing,
    content: nextContent,
    category: updates.category ? normalizeCategory(updates.category) : existing.category,
    confidence: updates.confidence ?? existing.confidence,
    isPrivate: typeof updates.isPrivate === "boolean" ? updates.isPrivate : existing.isPrivate,
    projectKey: updates.projectKey !== undefined ? cleanProjectKey(updates.projectKey) : existing.projectKey,
    projectStatus: updates.projectStatus ?? existing.projectStatus,
    lastStep: updates.lastStep !== undefined ? updates.lastStep.trim().slice(0, 200) : existing.lastStep,
    sensitiveApproved: safety.sensitive ? true : undefined,
    updatedAt: new Date().toISOString(),
  };
  bucket.items[idx] = updated;
  bucket.updatedAt = Date.now();
  return updated;
}

export function deleteMemoryItem(
  ownerId: string,
  itemId: string,
  hasOwnerAuth: boolean = false
): boolean {
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket) return false;
  const target = bucket.items.find((i) => i.id === itemId);
  if (!target) return false;
  if (target.isPrivate && !hasOwnerAuth) {
    throw Object.assign(
      new Error("Owner PIN verification is required to delete a private memory."),
      { status: 403, code: "OWNER_REQUIRED" }
    );
  }
  const before = bucket.items.length;
  bucket.items = bucket.items.filter((i) => i.id !== itemId);
  bucket.updatedAt = Date.now();
  return bucket.items.length < before;
}

export function wipeMemory(ownerId: string, hasOwnerAuth: boolean = false) {
  const bucket = memoryBuckets.get(ownerId);
  if (bucket) {
    if (hasOwnerAuth) {
      bucket.items = [];
      bucket.projectContexts.clear();
    } else {
      // Guest wipe removes non-private memories without touching owner-protected private entries
      bucket.items = bucket.items.filter((i) => i.isPrivate);
      bucket.projectContexts.clear();
    }
    bucket.activeProjectKey = "general";
    bucket.updatedAt = Date.now();
  }
  return getMemoryState(ownerId, hasOwnerAuth);
}

/* ---------------- Separate Project Contexts & Continuity ---------------- */
export function upsertProjectContext(
  ownerId: string,
  input: {
    projectKey: string;
    name?: string;
    status?: ProjectStatus;
    lastConfirmedStep?: string;
    nextSuggestedStep?: string;
    setActive?: boolean;
  }
): ProjectContextSnapshot {
  const bucket = getOrCreateBucket(ownerId);
  const key = cleanProjectKey(input.projectKey);
  const existing = bucket.projectContexts.get(key);
  const lastStep = (input.lastConfirmedStep ?? existing?.lastConfirmedStep ?? "").trim().slice(0, 220);
  const nextStep = (input.nextSuggestedStep ?? existing?.nextSuggestedStep ?? "").trim().slice(0, 220);

  if (containsLikelySecret(lastStep) || containsLikelySecret(nextStep)) {
    throw Object.assign(new Error("Project context rejected: secret-like text detected."), {
      status: 400,
      code: "SECRET_DETECTED",
    });
  }

  const snapshot: ProjectContextSnapshot = {
    projectKey: key,
    name: (input.name || existing?.name || key).trim().slice(0, 80),
    status: input.status || existing?.status || "active",
    lastConfirmedStep: lastStep,
    nextSuggestedStep: nextStep,
    updatedAt: new Date().toISOString(),
  };

  if (bucket.projectContexts.size >= MAX_PROJECTS_PER_USER && !bucket.projectContexts.has(key)) {
    const oldest = Array.from(bucket.projectContexts.entries()).sort((a, b) =>
      a[1].updatedAt.localeCompare(b[1].updatedAt)
    )[0];
    if (oldest) bucket.projectContexts.delete(oldest[0]);
  }
  bucket.projectContexts.set(key, snapshot);
  if (input.setActive) bucket.activeProjectKey = key;
  return snapshot;
}

export function setActiveProjectContext(ownerId: string, projectKey: string): string {
  const bucket = getOrCreateBucket(ownerId);
  const key = cleanProjectKey(projectKey);
  bucket.activeProjectKey = key;
  return key;
}

export function deleteProjectContext(ownerId: string, projectKey: string): boolean {
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket) return false;
  const key = cleanProjectKey(projectKey);
  const deleted = bucket.projectContexts.delete(key);
  if (bucket.activeProjectKey === key) bucket.activeProjectKey = "general";
  return deleted;
}

/* ---------------- Smart Search & Relevance Recall ---------------- */
export function searchMemories(
  ownerId: string,
  options: {
    query?: string;
    category?: string;
    projectKey?: string;
    hasOwnerAuth?: boolean;
    limit?: number;
  }
): MemoryItem[] {
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket) return [];
  const hasOwnerAuth = Boolean(options.hasOwnerAuth);
  const catFilter =
    options.category && options.category !== "ALL" && isValidMemoryCategory(options.category)
      ? normalizeCategory(options.category)
      : null;
  const projFilter = options.projectKey && options.projectKey !== "ALL" ? cleanProjectKey(options.projectKey) : null;
  const qTokens = options.query ? tokenize(options.query) : [];

  const filtered = bucket.items.filter((item) => {
    if (item.isPrivate && !hasOwnerAuth) return false;
    if (catFilter && item.category !== catFilter) return false;
    if (projFilter && item.projectKey !== projFilter) return false;
    return true;
  });

  if (qTokens.length === 0) {
    return filtered.slice(0, options.limit ?? 30);
  }

  return filtered
    .map((item) => {
      const hay = `${item.category} ${item.projectKey || ""} ${item.content} ${item.lastStep || ""}`.toLowerCase();
      let score = 0;
      for (const tok of qTokens) {
        if (hay.includes(tok)) score += 1;
      }
      if (item.confidence === "confirmed") score += 0.25;
      if (item.projectKey && item.projectKey === bucket.activeProjectKey) score += 0.5;
      return { item, score };
    })
    .filter((entry) => entry.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit ?? 15)
    .map((entry) => entry.item);
}

export function getContinuitySummary(ownerId: string | null | undefined, hasOwnerAuth: boolean = false) {
  if (!ownerId) return null;
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket || !bucket.consentGranted) return null;
  const activeProject = bucket.projectContexts.get(bucket.activeProjectKey) || null;
  const unfinishedProjects = Array.from(bucket.projectContexts.values())
    .filter((p) => p.status !== "completed")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const prefs = bucket.items.filter(
    (i) =>
      (!i.isPrivate || hasOwnerAuth) &&
      (i.category === "owner_preferences" ||
        i.category === "voice_persona_prefs" ||
        i.category === "device_preferences")
  );
  return {
    activeProject,
    unfinishedProjects,
    preferenceCount: prefs.length,
    collectionPaused: bucket.collectionPaused,
  };
}

/**
 * Smart Recall context block injected into the AI Brain prompt.
 * Prioritizes preferences + active project continuity + query-relevant memories.
 * Distinguishes confirmed vs uncertain entries and never leaks private memories without Owner auth.
 */
export function buildMemoryContextBlock(
  ownerId: string | null | undefined,
  maxItems = 15,
  query?: string,
  hasOwnerAuth: boolean = false
): string {
  if (!ownerId) return "";
  const bucket = memoryBuckets.get(ownerId);
  if (!bucket || !bucket.consentGranted) return "";

  const visible = bucket.items.filter((i) => !i.isPrivate || hasOwnerAuth);
  const relevant = query ? searchMemories(ownerId, { query, hasOwnerAuth, limit: 8 }) : [];
  const alwaysInclude = visible.filter(
    (i) =>
      i.category === "owner_preferences" ||
      i.category === "voice_persona_prefs" ||
      i.category === "device_preferences" ||
      (i.projectKey && i.projectKey === bucket.activeProjectKey)
  );

  const seen = new Set<string>();
  const combined: MemoryItem[] = [];
  for (const item of [...relevant, ...alwaysInclude, ...visible]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
    if (combined.length >= maxItems) break;
  }

  const sections: string[] = [];

  if (bucket.projectContexts.size > 0) {
    const active = bucket.projectContexts.get(bucket.activeProjectKey);
    const unfinished = Array.from(bucket.projectContexts.values())
      .filter((p) => p.status !== "completed")
      .slice(0, 5);
    if (active || unfinished.length > 0) {
      const pLines = unfinished.map(
        (p) =>
          `- [${p.projectKey === bucket.activeProjectKey ? "ACTIVE " : ""}${p.status.toUpperCase()}] ${p.name}: Last confirmed step = "${p.lastConfirmedStep || "Not recorded"}"${
            p.nextSuggestedStep ? ` | Next = "${p.nextSuggestedStep}"` : ""
          }`
      );
      sections.push(`Tracked Project Contexts (use accurately for "continue", "next", "where did we stop?"):\n${pLines.join("\n")}`);
    }
  }

  if (combined.length > 0) {
    const lines = combined.map(
      (item) =>
        `- [${item.category} | ${item.confidence.toUpperCase()}${item.isPrivate ? " | PRIVATE" : ""}${
          item.projectKey ? ` | project:${item.projectKey}` : ""
        }] ${item.content}`
    );
    sections.push(
      `User-Approved Memories (do NOT ask again for CONFIRMED facts listed here; treat UNCERTAIN items cautiously and NEVER invent missing memories):\n${lines.join("\n")}`
    );
  }

  return sections.join("\n\n");
}
