import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import {
  EMBEDDING_MODEL,
  PRIMARY_MODEL,
  TTS_MODEL,
  getGeminiAudioClient,
  getGeminiClient,
  isGeminiConfigured,
  mapGeminiError,
} from "./server/config.ts";
import {
  createRateLimiter,
  isValidOpaqueId,
  sanitizeText,
} from "./server/security.ts";
import {
  getModelHealthStats,
  getProviderRegistry,
  routeModel,
} from "./server/modelRouter.ts";
import type { LatencyPreference } from "./server/modelRouter.ts";
import {
  buildIntelligenceSystemInstruction,
  executeRoutedInteraction,
} from "./server/intelligenceEngine.ts";
import {
  planResearchQueries,
  runWorldKnowledgeQuery,
} from "./server/worldKnowledge.ts";
import type { WorldSearchProviderChoice } from "./server/worldKnowledge.ts";
import {
  getSearchProviderStatus,
  isBraveConfigured,
  isTavilyConfigured,
} from "./server/searchProviders.ts";
import {
  answerWithKnowledgeRag,
  deleteDocumentForViewer,
  getLibraryStats,
  ingestDocument,
  listDocumentsForViewer,
  searchKnowledgeBase,
  vectorStore,
} from "./server/knowledgeRag.ts";
import { parseUploadedDocumentBuffer } from "./server/docParser.ts";
import {
  createKnowledgeMonitor,
  deleteKnowledgeMonitor,
  deleteSavedReport,
  getResearchDashboard,
  listKnowledgeMonitors,
  listSavedReports,
  markMonitorAlertRead,
  runClaimFactCheck,
  runDeepResearch,
  saveResearchReport,
  startResearchMonitorScheduler,
  summarizeResource,
  updateKnowledgeMonitorStatus,
} from "./server/researchEngine.ts";
import {
  analyzeVisualAsset,
  deleteVisualMemory,
  getVisionDashboard,
  listVisualMemories,
  saveVisualObservation,
} from "./server/visionEngine.ts";
import type { CameraFacing, VisionAnalysisMode, VisionSourceType } from "./server/visionEngine.ts";
import {
  addSkillFeedback,
  createCustomSkill,
  deleteCustomSkill,
  discoverAuthorizedTools,
  getSkillsDashboard,
  importSkillFromDocument,
  importSkillFromResearch,
  runSkillInSandbox,
  updateCustomSkill,
} from "./server/skillsEngine.ts";
import {
  analyzeDefensiveUrl,
  analyzeEmailHeaders,
  getCyberDefenseDashboard,
  inspectPermissionsAndCapabilities,
  markDefensiveFindingReviewed,
  probeThreatIntelApis,
  runAuthorizedAssetCheck,
  runThreatIntelLookup,
  scanTextForSecretsAndThreats,
  triageDefensiveIncident,
} from "./server/cyberDefenseEngine.ts";
import {
  addManualDevice,
  addSmartRoom,
  controlSmartDevice,
  createSmartRoutine,
  deleteSmartRoutine,
  getSmartHomeDashboard,
  listEcosystemIntegrations,
  parseSmartHomeVoiceCommand,
  removeDevice,
  removeSmartRoom,
  runAuthorizedDiscovery,
  runSmartRoutine,
  updateDevice,
  updateSmartRoutine,
} from "./server/smartHomeEngine.ts";
import type { SmartActionType, SmartRoutineAction } from "./server/smartHomeEngine.ts";
import { verifyAnswer } from "./server/verificationEngine.ts";
import {
  MEMORY_PERSISTENT,
  MEMORY_STORAGE_BACKEND,
  addMemoryItem,
  deleteMemoryItem,
  deleteProjectContext,
  getContinuitySummary,
  getMemoryState,
  inspectMemorySafety,
  isValidMemoryCategory,
  searchMemories,
  setActiveProjectContext,
  setMemoryCollectionPaused,
  setMemoryConsent,
  updateMemoryItem,
  upsertProjectContext,
  wipeMemory,
} from "./server/memoryStore.ts";
import type { MemoryCategory, MemoryConfidence, ProjectStatus } from "./server/memoryStore.ts";
import {
  generateExecutionPlan,
  getBrainSystemStatus,
  runBrainConversation,
} from "./server/brainEngine.ts";
import type { PersonalityBehaviorConfig } from "./server/brainEngine.ts";
import type { AiProviderId } from "./server/aiProviders.ts";
import {
  applyTaskAction,
  createTask,
  deleteTask,
  listTasks,
} from "./server/taskCenter.ts";
import type { TaskStepStatus } from "./server/taskCenter.ts";
import {
  cancelWorkflowRun,
  createWorkflow,
  decideRunApproval,
  deleteWorkflow,
  getAutomationDashboard,
  markNotificationRead,
  parseNaturalLanguageWorkflow,
  startAutomationScheduler,
  startWorkflowRun,
  updateNotificationPrefs,
  updateWorkflow,
  validateWorkflowDraft,
} from "./server/automationEngine.ts";
import { AGENT_REGISTRY, runAgent } from "./server/agentFramework.ts";
import type { AgentId } from "./server/agentFramework.ts";
import { runMultiAgentTeam } from "./server/multiAgentOrchestrator.ts";
import {
  createGpsShareSession,
  getActiveGpsShareCount,
  getPublicGpsShare,
  isValidShareId,
  stopGpsShareSession,
  updateGpsShareSession,
  validateGpsFix,
} from "./server/gpsShareStore.ts";
import {
  INDIAN_TELECOM_CIRCLES,
  lookupIndianNumberIntelligence,
} from "./server/indianTelecomIntel.ts";
import { lookupPublicIpGeolocation, validatePublicIp } from "./server/ipGeolocation.ts";
import {
  analyzePublicDomain,
  analyzePublicIp,
} from "./server/networkIntelligence.ts";
import {
  OWNER_IDENTITY,
  acknowledgeOwnerAlerts,
  activateSelfProtection,
  analyzeAssistantVisualFrame,
  enrollOwnerAcousticProfile,
  enrollOwnerFaceDescriptors,
  generateEnrollmentChallenges,
  generateVerificationChallenge,
  getProtectionState,
  getPublicFaceEnrollmentStatus,
  getPublicLastVerificationStatus,
  handleAssistantConversation,
  isSuspiciousBearerHeader,
  recordUnauthorizedSettingsAttempt,
  recoverOwnerPinWithSecret,
  resetOwnerBiometrics,
  revokeOwnerToken,
  runOwnerEnrollmentVerificationTest,
  setupOwnerPin,
  synthesizeAssistantSpeech,
  validateOwnerToken,
  verifyOwnerPinAndIssueToken,
} from "./server/voiceAssistant.ts";
import type { AssistantMode, CallerRole } from "./server/voiceAssistant.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self)");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
const defaultJsonParser = express.json({ limit: "1mb" });
const uploadJsonParser = express.json({ limit: "8mb" });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    req.path === "/api/research/library/upload" ||
    req.path === "/api/vision/analyze" ||
    req.path === "/api/skills/import-doc"
  ) {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

const chatLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  label: "AI chat",
});
const coreLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  label: "ASURA core API",
});
const authLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
  label: "admin authentication",
});
const gpsLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 40,
  label: "GPS live sharing",
});
const approxIntelLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  label: "Approximate Location Intelligence",
});
const networkIntelLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  label: "Network Intelligence",
});
const assistantLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  label: "Personal Voice Assistant",
});
const recoveryLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: 5,
  label: "Owner PIN recovery",
});

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";

/* ---------------- Ephemeral session state (in-memory, privacy-first) ---------------- */
interface StoredSessionSteps {
  steps: unknown[];
  updatedAt: number;
}

const chatSessions = new Map<string, StoredSessionSteps>();
const MAX_CHAT_SESSIONS = 100;
const CHAT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

let lastVerifiedLiveAt: string | null = null;

function pruneOldChatSessions() {
  const now = Date.now();
  for (const [id, entry] of chatSessions.entries()) {
    if (now - entry.updatedAt > CHAT_SESSION_TTL_MS) {
      chatSessions.delete(id);
    }
  }
  if (chatSessions.size > MAX_CHAT_SESSIONS) {
    const oldest = Array.from(chatSessions.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (let i = 0; i < oldest.length - MAX_CHAT_SESSIONS; i++) {
      chatSessions.delete(oldest[i][0]);
    }
  }
}

/* ---------------- Protected Admin Authentication (no exposed secrets) ---------------- */
const TOKEN_SIGNING_SECRET = crypto.randomBytes(32);
const activeAdminTokens = new Map<string, number>();
const ADMIN_TOKEN_TTL_MS = 4 * 60 * 60 * 1000;

let claimedAdminHash: string | null = null;
let claimedAdminSalt: string | null = null;

let adminFailedAttempts = 0;
let adminLockoutUntil = 0;

function getEnvAdminPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length >= 4 ? val : null;
}

function hashPasscode(passcode: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passcode, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString("hex"));
    });
  });
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function issueAdminToken(): string {
  const nonce = crypto.randomBytes(24).toString("hex");
  const issuedAt = Date.now().toString();
  const payload = `${nonce}.${issuedAt}`;
  const sig = crypto
    .createHmac("sha256", TOKEN_SIGNING_SECRET)
    .update(payload)
    .digest("hex");
  const token = `${payload}.${sig}`;
  activeAdminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
  return token;
}

function verifyAdminToken(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, error: "Authentication required." });
    return;
  }
  const token = header.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    res.status(401).json({ ok: false, error: "Invalid session token." });
    return;
  }
  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = crypto
    .createHmac("sha256", TOKEN_SIGNING_SECRET)
    .update(payload)
    .digest("hex");

  if (!safeEqualStrings(parts[2], expectedSig)) {
    res.status(401).json({ ok: false, error: "Invalid session signature." });
    return;
  }

  const expiresAt = activeAdminTokens.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    activeAdminTokens.delete(token);
    res.status(401).json({ ok: false, error: "Session expired. Please sign in again." });
    return;
  }
  next();
}

/* ---------------- Chat Health Endpoint (never exposes secrets) ---------------- */
app.get("/api/chat/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    keyConfigured: isGeminiConfigured(),
    model: PRIMARY_MODEL,
    verified: lastVerifiedLiveAt !== null,
    lastVerifiedLiveAt,
  });
});

/* ---------------- Chat API Route (Interactions API, store: false) ---------------- */
app.post("/api/chat", chatLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      mode: "demo",
      verified: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Add your key in Settings > Secrets to enable LIVE mode.",
    });
    return;
  }

  const body = (req.body ?? {}) as {
    message?: unknown;
    history?: unknown;
    sessionId?: unknown;
    uiLang?: unknown;
    probe?: unknown;
  };

  const uiLang = body.uiLang === "hi" ? "hi" : "en";

  try {
    // Explicit connection verification probe — never fakes LIVE status
    if (body.probe === true) {
      const probeRoute = routeModel({
        prompt: "Reply with the single word: ONLINE",
        task: "chat",
        preference: "fast",
      });
      const { interaction: probeInteraction, modelUsed, latencyMs } =
        await executeRoutedInteraction(ai, {
          route: probeRoute,
          input: "Reply with the single word: ONLINE",
        });

      const probeText = (probeInteraction.output_text || "").trim();
      if (!probeText) {
        res.status(502).json({
          ok: false,
          mode: "demo",
          verified: false,
          errorCode: "EMPTY_MODEL_RESPONSE",
          error: "Gemini returned an empty verification response.",
        });
        return;
      }

      lastVerifiedLiveAt = new Date().toISOString();
      console.log(`[ASURA Chat] Probe verified via ${modelUsed} in ${latencyMs}ms`);
      res.json({
        ok: true,
        mode: "live",
        verified: true,
        model: modelUsed,
        probeText,
        latencyMs,
        verifiedAt: lastVerifiedLiveAt,
      });
      return;
    }

    if (typeof body.message !== "string" || !body.message.trim()) {
      res.status(400).json({
        ok: false,
        mode: "demo",
        verified: false,
        errorCode: "INVALID_MESSAGE",
        error: "Message cannot be empty.",
      });
      return;
    }

    const message = body.message.trim();
    if (message.length > 4000) {
      res.status(400).json({
        ok: false,
        mode: "demo",
        verified: false,
        errorCode: "MESSAGE_TOO_LONG",
        error: "Message exceeds the 4,000 character limit.",
      });
      return;
    }

    // Manage opaque server-side session for multi-turn step replay (keeps store: false for privacy)
    const rawSessionId = typeof body.sessionId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(body.sessionId)
      ? body.sessionId
      : crypto.randomUUID();

    const safeHistory: Array<{ role: "user" | "model"; text: string }> = Array.isArray(body.history)
      ? body.history
          .filter(
            (item): item is { role: "user" | "model"; text: string } =>
              Boolean(item) &&
              typeof item === "object" &&
              ((item as { role?: unknown }).role === "user" || (item as { role?: unknown }).role === "model") &&
              typeof (item as { text?: unknown }).text === "string" &&
              ((item as { text: string }).text.trim().length > 0)
          )
          .slice(-24)
          .map((turn) => ({
            role: turn.role,
            text: turn.text.slice(0, 4000),
          }))
      : [];

    pruneOldChatSessions();
    const cachedSession = chatSessions.get(rawSessionId);

    let inputPayload: unknown;
    if (cachedSession && cachedSession.steps.length > 0 && safeHistory.length > 0) {
      inputPayload = [
        ...cachedSession.steps,
        { type: "user_input", content: [{ type: "text", text: message }] },
      ];
    } else if (safeHistory.length > 0) {
      inputPayload = [
        ...safeHistory.map((turn) => ({
          type: turn.role === "user" ? "user_input" : "model_output",
          content: [{ type: "text", text: turn.text }],
        })),
        { type: "user_input", content: [{ type: "text", text: message }] },
      ];
    } else {
      inputPayload = message;
    }

    const route = routeModel({ prompt: message, preference: "fast" });
    const enhancedSystemInstruction = [
      buildIntelligenceSystemInstruction(route.task, uiLang, false),
      "Note: If asked about your capabilities inside the ASURA AI app, be honest that live AI chat, web grounding, embeddings RAG, and specialized agents are wired on the backend, while OCR text extraction and video scene analysis remain local demos.",
    ].join(" ");

    const { interaction, modelUsed, latencyMs, usedFallback } =
      await executeRoutedInteraction(ai, {
        route,
        input: inputPayload as Parameters<typeof ai.interactions.create>[0]["input"],
        systemInstruction: enhancedSystemInstruction,
      });

    const reply = (interaction.output_text || "").trim();
    if (!reply) {
      res.status(502).json({
        ok: false,
        mode: "demo",
        verified: false,
        errorCode: "EMPTY_MODEL_RESPONSE",
        error: "Gemini returned an empty response. Please try rephrasing your question.",
      });
      return;
    }

    // Store full stateless replay steps in bounded server RAM keyed by opaque session ID
    const prevSteps = cachedSession && safeHistory.length > 0 ? cachedSession.steps : [];
    const nextSteps = [
      ...prevSteps,
      { type: "user_input", content: [{ type: "text", text: message }] },
      ...(Array.isArray(interaction.steps)
        ? interaction.steps
        : [{ type: "model_output", content: [{ type: "text", text: reply }] }]),
    ].slice(-48);

    chatSessions.set(rawSessionId, { steps: nextSteps, updatedAt: Date.now() });
    lastVerifiedLiveAt = new Date().toISOString();
    console.log(`[ASURA Chat] Reply via ${modelUsed} in ${latencyMs}ms`);

    res.json({
      ok: true,
      mode: "live",
      verified: true,
      model: modelUsed,
      sessionId: rawSessionId,
      reply,
      latencyMs,
      verifiedAt: lastVerifiedLiveAt,
      routing: {
        task: route.task,
        selectedModel: route.model,
        modelUsed,
        usedFallback,
        costTier: route.costTier,
      },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error(`[ASURA Chat] Error ${mapped.errorCode} (HTTP ${mapped.status})`);
    res.status(mapped.status).json({
      ok: false,
      mode: "demo",
      verified: false,
      errorCode: mapped.errorCode,
      error: mapped.message,
    });
  }
});

app.post("/api/chat/reset", (req: Request, res: Response) => {
  const sessionId = (req.body as { sessionId?: unknown } | undefined)?.sessionId;
  if (typeof sessionId === "string") {
    chatSessions.delete(sessionId);
  }
  res.json({ ok: true });
});

/* ---------------- Super ASURA Phase 1: Advanced Intelligence Core Routes ---------------- */
app.get("/api/core/status", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    phase: 2,
    geminiConfigured: isGeminiConfigured(),
    providers: getProviderRegistry(),
    modelHealth: getModelHealthStats(),
    worldKnowledge: {
      enabled: isGeminiConfigured(),
      primarySearchProvider: "tavily",
      fallbackSearchProvider: "brave",
      tavilyConfigured: isTavilyConfigured(),
      braveConfigured: isBraveConfigured(),
      liveSearchReady: isTavilyConfigured() || isBraveConfigured(),
      liveSearchTool: "tavily",
      urlContextTool: "url_context",
      searchProviders: getSearchProviderStatus(),
      queryPlanningEnabled: true,
      temporalSeparationEnabled: true,
      exponentialBackoffEnabled: true,
    },
    knowledgeRag: {
      embeddingModel: EMBEDDING_MODEL,
      storageBackend: vectorStore.backendName,
      persistent: vectorStore.persistent,
      hybridRetrieval: true,
      sectionAwareChunking: true,
      documentCount: vectorStore.listDocuments().length,
      chunkCount: vectorStore.getAllChunks().length,
    },
    multiAgent: {
      orchestrationEndpoint: "/api/core/team/run",
      collaborationEnabled: true,
      crossCheckingEnabled: true,
      specialistCount: Object.keys(AGENT_REGISTRY).length,
    },
    agents: Object.values(AGENT_REGISTRY),
    verification: {
      enabled: isGeminiConfigured(),
      structuredJsonAudit: true,
    },
    memory: {
      consentRequired: true,
      storageBackend: MEMORY_STORAGE_BACKEND,
      persistent: MEMORY_PERSISTENT,
    },
    security: {
      apiKeysServerSideOnly: true,
      rateLimitingEnabled: true,
      ssrfProtectionEnabled: true,
      secretRedactionEnabled: true,
    },
  });
});

app.post("/api/core/route", coreLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { prompt?: unknown; task?: unknown; preference?: unknown };
  const prompt = sanitizeText(body.prompt, 4000);
  if (!prompt) {
    res.status(400).json({ ok: false, error: "Prompt is required (max 4,000 characters)." });
    return;
  }
  const preference: LatencyPreference =
    body.preference === "fast" || body.preference === "deep" ? body.preference : "balanced";
  const task = typeof body.task === "string" ? body.task : undefined;
  res.json({ ok: true, decision: routeModel({ prompt, task, preference }) });
});

app.post("/api/core/world-search/plan", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(15_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Query planning requires Gemini access.",
    });
    return;
  }
  const body = (req.body ?? {}) as { query?: unknown; uiLang?: unknown };
  const query = sanitizeText(body.query, 1500);
  if (!query) {
    res.status(400).json({ ok: false, error: "Query is required (max 1,500 characters)." });
    return;
  }
  const plan = await planResearchQueries(ai, query, body.uiLang === "hi" ? "hi" : "en");
  res.json({ ok: true, plan });
});

app.post("/api/core/world-search", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(25_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Live web grounding is unavailable.",
    });
    return;
  }
  const body = (req.body ?? {}) as {
    query?: unknown;
    urls?: unknown;
    uiLang?: unknown;
    useWebSearch?: unknown;
    planQueries?: unknown;
    provider?: unknown;
  };
  const query = sanitizeText(body.query, 2000);
  if (!query) {
    res.status(400).json({ ok: false, error: "Query is required (max 2,000 characters)." });
    return;
  }
  const urls = Array.isArray(body.urls)
    ? body.urls.filter((u): u is string => typeof u === "string").slice(0, 5)
    : undefined;
  const provider: WorldSearchProviderChoice =
    body.provider === "gemini" || body.provider === "tavily" || body.provider === "brave"
      ? body.provider
      : "auto";

  try {
    const result = await runWorldKnowledgeQuery(ai, {
      query,
      urls,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      useWebSearch: body.useWebSearch !== false,
      planQueries: typeof body.planQueries === "boolean" ? body.planQueries : undefined,
      provider,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as {
      status?: number;
      code?: string;
      message?: string;
      quotaStatus?: string;
      docsUrl?: string;
      retryAttempts?: number;
      alternativeProvidersAvailable?: string[];
      queryPlan?: unknown;
      setupHint?: string;
    };
    if (custom?.code === "WORLD_SEARCH_QUOTA_ERROR") {
      res.status(429).json({
        ok: false,
        errorCode: custom.code,
        quotaStatus: custom.quotaStatus || "quota_exhausted",
        error: custom.message,
        docsUrl: custom.docsUrl,
        retryAttempts: custom.retryAttempts ?? 1,
        alternativeProvidersAvailable: custom.alternativeProvidersAvailable ?? [],
        ...(custom.queryPlan ? { queryPlan: custom.queryPlan } : {}),
        setupHint: custom.setupHint,
      });
      return;
    }
    if (
      custom?.code === "UNSAFE_URL" ||
      custom?.code === "NO_KNOWLEDGE_TOOL" ||
      custom?.code === "PROVIDER_NOT_CONFIGURED" ||
      custom?.code === "SEARCH_PROVIDER_NOT_CONFIGURED" ||
      custom?.code?.startsWith("TAVILY_") ||
      custom?.code?.startsWith("BRAVE_")
    ) {
      res.status(custom.status || 400).json({
        ok: false,
        errorCode: custom.code,
        error: custom.message,
        ...(custom.docsUrl ? { docsUrl: custom.docsUrl } : {}),
        ...(custom.setupHint ? { setupHint: custom.setupHint } : {}),
        ...(typeof custom.retryAttempts === "number" ? { retryAttempts: custom.retryAttempts } : {}),
        ...(custom.quotaStatus ? { quotaStatus: custom.quotaStatus } : {}),
      });
      return;
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.get("/api/core/knowledge/docs", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    storageBackend: vectorStore.backendName,
    persistent: vectorStore.persistent,
    embeddingModel: EMBEDDING_MODEL,
    documents: vectorStore.listDocuments(),
  });
});

app.post("/api/core/knowledge/ingest", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(25_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Embeddings require Gemini API access.",
    });
    return;
  }
  const body = (req.body ?? {}) as {
    title?: unknown;
    content?: unknown;
    sourceType?: unknown;
  };
  const title = sanitizeText(body.title, 120);
  const content = sanitizeText(body.content, 20_000);
  if (!title || !content) {
    res.status(400).json({
      ok: false,
      error: "Both title (max 120 chars) and content (max 20,000 chars) are required.",
    });
    return;
  }
  const sourceType =
    body.sourceType === "markdown" || body.sourceType === "note" ? body.sourceType : undefined;
  try {
    const result = await ingestDocument(ai, { title, content, sourceType });
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    if (custom?.code === "SECRET_DETECTED" || custom?.code === "EMPTY_DOCUMENT") {
      res.status(custom.status || 400).json({ ok: false, errorCode: custom.code, error: custom.message });
      return;
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.post("/api/core/knowledge/search", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(20_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Vector search requires Gemini embeddings.",
    });
    return;
  }
  const body = (req.body ?? {}) as { query?: unknown; topK?: unknown };
  const query = sanitizeText(body.query, 1000);
  if (!query) {
    res.status(400).json({ ok: false, error: "Search query is required." });
    return;
  }
  const topK = typeof body.topK === "number" ? body.topK : 4;
  try {
    const result = await searchKnowledgeBase(ai, query, topK);
    res.json({ ok: true, ...result });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.post("/api/core/knowledge/ask", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(25_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Grounded document Q&A requires Gemini access.",
    });
    return;
  }
  const body = (req.body ?? {}) as { query?: unknown; topK?: unknown; uiLang?: unknown };
  const query = sanitizeText(body.query, 2000);
  if (!query) {
    res.status(400).json({ ok: false, error: "Question query is required (max 2,000 chars)." });
    return;
  }
  const topK = typeof body.topK === "number" ? body.topK : 5;
  try {
    const result = await answerWithKnowledgeRag(ai, {
      query,
      topK,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.delete("/api/core/knowledge/docs/:docId", coreLimiter, (req: Request, res: Response) => {
  const docId = String(req.params.docId || "");
  if (!isValidOpaqueId(docId)) {
    res.status(400).json({ ok: false, error: "Invalid document ID." });
    return;
  }
  const deleted = vectorStore.deleteDocument(docId);
  res.json({ ok: true, deleted });
});

app.get("/api/core/agents", (_req: Request, res: Response) => {
  res.json({ ok: true, agents: Object.values(AGENT_REGISTRY) });
});

app.post("/api/core/team/run", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(25_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Multi-agent collaboration requires Gemini API access.",
    });
    return;
  }
  const body = (req.body ?? {}) as {
    prompt?: unknown;
    uiLang?: unknown;
    agents?: unknown;
    urls?: unknown;
    provider?: unknown;
    verify?: unknown;
  };
  const prompt = sanitizeText(body.prompt, 4000);
  if (!prompt) {
    res.status(400).json({ ok: false, error: "Task prompt is required (max 4,000 chars)." });
    return;
  }
  const urls = Array.isArray(body.urls)
    ? body.urls.filter((u): u is string => typeof u === "string").slice(0, 5)
    : undefined;
  const provider: WorldSearchProviderChoice =
    body.provider === "gemini" || body.provider === "tavily" || body.provider === "brave"
      ? body.provider
      : "auto";
  try {
    const result = await runMultiAgentTeam(ai, {
      prompt,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      agents: body.agents,
      urls,
      provider,
      enableVerification: body.verify !== false,
      hasIndexedDocs: vectorStore.listDocuments().length > 0,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.post("/api/core/agents/run", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(25_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server. Live agents require Gemini API access.",
    });
    return;
  }
  const body = (req.body ?? {}) as {
    agent?: unknown;
    prompt?: unknown;
    uiLang?: unknown;
    permissions?: unknown;
    urls?: unknown;
    candidateAnswer?: unknown;
    planQueries?: unknown;
    provider?: unknown;
  };
  if (typeof body.agent !== "string" || !(body.agent in AGENT_REGISTRY)) {
    res.status(400).json({ ok: false, error: "Invalid agent identifier." });
    return;
  }
  const prompt = sanitizeText(body.prompt, 4000);
  if (!prompt) {
    res.status(400).json({ ok: false, error: "Agent prompt is required." });
    return;
  }
  const provider: WorldSearchProviderChoice =
    body.provider === "gemini" || body.provider === "tavily" || body.provider === "brave"
      ? body.provider
      : "auto";
  try {
    const result = await runAgent(ai, {
      agentId: body.agent as AgentId,
      prompt,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      requestedPermissions: body.permissions,
      urls: Array.isArray(body.urls)
        ? body.urls.filter((u): u is string => typeof u === "string").slice(0, 5)
        : undefined,
      candidateAnswer: typeof body.candidateAnswer === "string" ? body.candidateAnswer.slice(0, 4000) : undefined,
      planQueries: typeof body.planQueries === "boolean" ? body.planQueries : undefined,
      provider,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as {
      status?: number;
      code?: string;
      message?: string;
      quotaStatus?: string;
      docsUrl?: string;
      retryAttempts?: number;
      alternativeProvidersAvailable?: string[];
      setupHint?: string;
    };
    if (custom?.code === "WORLD_SEARCH_QUOTA_ERROR") {
      res.status(429).json({
        ok: false,
        errorCode: custom.code,
        quotaStatus: custom.quotaStatus || "quota_exhausted",
        error: custom.message,
        docsUrl: custom.docsUrl,
        retryAttempts: custom.retryAttempts ?? 1,
        alternativeProvidersAvailable: custom.alternativeProvidersAvailable ?? [],
        setupHint: custom.setupHint,
      });
      return;
    }
    if (
      custom?.code === "PERMISSION_REQUIRED" ||
      custom?.code === "UNSAFE_URL" ||
      custom?.code === "PROVIDER_NOT_CONFIGURED" ||
      custom?.code === "SEARCH_PROVIDER_NOT_CONFIGURED" ||
      custom?.code?.startsWith("TAVILY_") ||
      custom?.code?.startsWith("BRAVE_")
    ) {
      res.status(custom.status || 400).json({
        ok: false,
        errorCode: custom.code,
        error: custom.message,
        ...(custom.docsUrl ? { docsUrl: custom.docsUrl } : {}),
        ...(custom.setupHint ? { setupHint: custom.setupHint } : {}),
      });
      return;
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

app.post("/api/core/verify", coreLimiter, async (req: Request, res: Response) => {
  const ai = getGeminiClient(20_000);
  if (!ai) {
    res.status(503).json({
      ok: false,
      errorCode: "MISSING_API_KEY",
      error: "GEMINI_API_KEY is missing on the server.",
    });
    return;
  }
  const body = (req.body ?? {}) as { question?: unknown; answer?: unknown; sources?: unknown };
  const question = sanitizeText(body.question, 2000);
  const answer = sanitizeText(body.answer, 6000);
  if (!question || !answer) {
    res.status(400).json({ ok: false, error: "Both question and answer are required." });
    return;
  }
  const sources = Array.isArray(body.sources)
    ? body.sources.slice(0, 8).map((s) => {
        const obj = (s ?? {}) as { title?: unknown; url?: unknown; snippet?: unknown };
        return {
          title: typeof obj.title === "string" ? obj.title.slice(0, 120) : undefined,
          url: typeof obj.url === "string" ? obj.url.slice(0, 300) : undefined,
          snippet: typeof obj.snippet === "string" ? obj.snippet.slice(0, 600) : undefined,
        };
      })
    : undefined;

  try {
    const report = await verifyAnswer(ai, { question, answer, sources });
    res.json({ ok: true, report });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

function resolveMemoryOwner(req: Request): string | null {
  const raw = req.headers["x-memory-owner"] ?? (req.query?.ownerId as unknown) ?? (req.body as { ownerId?: unknown } | undefined)?.ownerId;
  return isValidOpaqueId(raw) ? raw : null;
}

app.get("/api/core/memory", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({
    ok: true,
    ...getMemoryState(ownerId, hasOwnerAuth),
    continuity: getContinuitySummary(ownerId, hasOwnerAuth),
  });
});

app.post("/api/core/memory/consent", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const granted = (req.body as { consentGranted?: unknown } | undefined)?.consentGranted === true;
  res.json({ ok: true, ...setMemoryConsent(ownerId, granted, hasOwnerAuth) });
});

app.post("/api/core/memory/pause", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const paused = (req.body as { paused?: unknown } | undefined)?.paused === true;
  res.json({ ok: true, ...setMemoryCollectionPaused(ownerId, paused, hasOwnerAuth) });
});

app.post("/api/core/memory/search", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as { query?: unknown; category?: unknown; projectKey?: unknown; limit?: unknown };
  const items = searchMemories(ownerId, {
    query: typeof body.query === "string" ? body.query : undefined,
    category: typeof body.category === "string" ? body.category : undefined,
    projectKey: typeof body.projectKey === "string" ? body.projectKey : undefined,
    hasOwnerAuth,
    limit: typeof body.limit === "number" ? Math.min(50, Math.max(1, body.limit)) : 30,
  });
  res.json({ ok: true, items });
});

app.post("/api/core/memory/check", coreLimiter, (req: Request, res: Response) => {
  const content = sanitizeText((req.body as { content?: unknown } | undefined)?.content, 600);
  if (!content) {
    res.status(400).json({ ok: false, error: "Memory content is required." });
    return;
  }
  res.json({ ok: true, ...inspectMemorySafety(content) });
});

app.post("/api/core/memory", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as {
    content?: unknown;
    category?: unknown;
    source?: unknown;
    allowSensitive?: unknown;
    confidence?: unknown;
    isPrivate?: unknown;
    projectKey?: unknown;
    projectStatus?: unknown;
    lastStep?: unknown;
  };
  const content = sanitizeText(body.content, 600);
  if (!content) {
    res.status(400).json({ ok: false, error: "Memory content is required (max 600 chars)." });
    return;
  }
  if (body.isPrivate === true && !hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/core/memory (private)", true);
  }
  const category: MemoryCategory = isValidMemoryCategory(body.category)
    ? body.category
    : "conversation_context";
  const source = body.source === "assistant_approved" ? "assistant_approved" : "manual";
  const confidence: MemoryConfidence = body.confidence === "uncertain" ? "uncertain" : "confirmed";
  const projectStatus: ProjectStatus | undefined =
    body.projectStatus === "active" || body.projectStatus === "paused" || body.projectStatus === "completed"
      ? body.projectStatus
      : undefined;

  try {
    const item = addMemoryItem(ownerId, content, category, {
      source,
      allowSensitive: body.allowSensitive === true,
      confidence,
      isPrivate: body.isPrivate === true,
      hasOwnerAuth,
      projectKey: typeof body.projectKey === "string" ? body.projectKey : undefined,
      projectStatus,
      lastStep: typeof body.lastStep === "string" ? body.lastStep : undefined,
    });
    res.status(201).json({ ok: true, item });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string; reasons?: string[] };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
      reasons: custom.reasons,
    });
  }
});

app.patch("/api/core/memory/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const itemId = String(req.params.id || "");
  if (!isValidOpaqueId(itemId)) {
    res.status(400).json({ ok: false, error: "Invalid memory item ID." });
    return;
  }
  const body = (req.body ?? {}) as {
    content?: unknown;
    category?: unknown;
    allowSensitive?: unknown;
    confidence?: unknown;
    isPrivate?: unknown;
    projectKey?: unknown;
    projectStatus?: unknown;
    lastStep?: unknown;
  };
  const content = typeof body.content === "string" ? sanitizeText(body.content, 600) ?? "" : undefined;
  const category: MemoryCategory | undefined = isValidMemoryCategory(body.category)
    ? body.category
    : undefined;
  const confidence: MemoryConfidence | undefined =
    body.confidence === "confirmed" || body.confidence === "uncertain" ? body.confidence : undefined;
  const projectStatus: ProjectStatus | undefined =
    body.projectStatus === "active" || body.projectStatus === "paused" || body.projectStatus === "completed"
      ? body.projectStatus
      : undefined;

  try {
    const item = updateMemoryItem(ownerId, itemId, {
      content,
      category,
      allowSensitive: body.allowSensitive === true,
      confidence,
      isPrivate: typeof body.isPrivate === "boolean" ? body.isPrivate : undefined,
      hasOwnerAuth,
      projectKey: typeof body.projectKey === "string" ? body.projectKey : undefined,
      projectStatus,
      lastStep: typeof body.lastStep === "string" ? body.lastStep : undefined,
    });
    res.json({ ok: true, item });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string; reasons?: string[] };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
      reasons: custom.reasons,
    });
  }
});

app.post("/api/core/memory/projects", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const body = (req.body ?? {}) as {
    projectKey?: unknown;
    name?: unknown;
    status?: unknown;
    lastConfirmedStep?: unknown;
    nextSuggestedStep?: unknown;
    setActive?: unknown;
  };
  if (typeof body.projectKey !== "string" || !body.projectKey.trim()) {
    res.status(400).json({ ok: false, error: "projectKey is required." });
    return;
  }
  try {
    const project = upsertProjectContext(ownerId, {
      projectKey: body.projectKey,
      name: typeof body.name === "string" ? body.name : undefined,
      status:
        body.status === "paused" || body.status === "completed" ? body.status : "active",
      lastConfirmedStep: typeof body.lastConfirmedStep === "string" ? body.lastConfirmedStep : undefined,
      nextSuggestedStep: typeof body.nextSuggestedStep === "string" ? body.nextSuggestedStep : undefined,
      setActive: body.setActive === true,
    });
    res.status(201).json({ ok: true, project });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({ ok: false, errorCode: custom.code, error: custom.message });
  }
});

app.post("/api/core/memory/projects/active", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const key = setActiveProjectContext(ownerId, String((req.body as { projectKey?: unknown } | undefined)?.projectKey || "general"));
  res.json({ ok: true, activeProjectKey: key });
});

app.delete("/api/core/memory/projects/:key", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const deleted = deleteProjectContext(ownerId, String(req.params.key || ""));
  res.json({ ok: true, deleted });
});

app.delete("/api/core/memory/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const itemId = String(req.params.id || "");
  if (!isValidOpaqueId(itemId)) {
    res.status(400).json({ ok: false, error: "Invalid memory item ID." });
    return;
  }
  try {
    const deleted = deleteMemoryItem(ownerId, itemId, hasOwnerAuth);
    res.json({ ok: true, deleted });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 403).json({ ok: false, errorCode: custom.code, error: custom.message });
  }
});

app.delete("/api/core/memory", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, ...wipeMemory(ownerId, hasOwnerAuth) });
});

/* ---------------- Consent-Based GPS Live Sharing Routes (ephemeral, no tracking) ---------------- */
app.post("/api/gps/share", gpsLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    consent?: unknown;
    label?: unknown;
    durationMinutes?: unknown;
    fix?: unknown;
  };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "CONSENT_REQUIRED",
      error: "Explicit user consent is required to start live location sharing.",
    });
    return;
  }
  const validated = validateGpsFix(body.fix);
  if (!validated.ok) {
    res.status(400).json({ ok: false, errorCode: "INVALID_GPS_FIX", error: validated.error });
    return;
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : undefined;
  const durationMinutes =
    typeof body.durationMinutes === "number" ? body.durationMinutes : 30;

  const created = createGpsShareSession({
    fix: validated.fix,
    label,
    durationMinutes,
  });

  res.status(201).json({
    ok: true,
    shareId: created.shareId,
    ownerSecret: created.ownerSecret,
    sharePath: `/?gpsShare=${created.shareId}`,
    session: created.view,
  });
});

app.get("/api/gps/share/:shareId", gpsLimiter, (req: Request, res: Response) => {
  const shareId = String(req.params.shareId || "");
  if (!isValidShareId(shareId)) {
    res.status(400).json({ ok: false, errorCode: "INVALID_SHARE_ID", error: "Invalid share link ID." });
    return;
  }
  const view = getPublicGpsShare(shareId);
  if (!view) {
    res.status(404).json({
      ok: false,
      active: false,
      errorCode: "SHARE_NOT_FOUND",
      error: "This location share link has been stopped or expired.",
    });
    return;
  }
  res.json({ ok: true, active: true, session: view });
});

app.post("/api/gps/share/:shareId/update", gpsLimiter, (req: Request, res: Response) => {
  const shareId = String(req.params.shareId || "");
  if (!isValidShareId(shareId)) {
    res.status(400).json({ ok: false, errorCode: "INVALID_SHARE_ID", error: "Invalid share link ID." });
    return;
  }
  const body = (req.body ?? {}) as { ownerSecret?: unknown; fix?: unknown };
  const ownerSecret =
    String(req.headers["x-share-owner-token"] || "").trim() ||
    (typeof body.ownerSecret === "string" ? body.ownerSecret.trim() : "");
  const validated = validateGpsFix(body.fix);
  if (!validated.ok) {
    res.status(400).json({ ok: false, errorCode: "INVALID_GPS_FIX", error: validated.error });
    return;
  }
  const updated = updateGpsShareSession(shareId, ownerSecret, validated.fix);
  if (!updated.ok) {
    res.status(updated.status).json({ ok: false, error: updated.error });
    return;
  }
  res.json({ ok: true, active: true, session: updated.view });
});

app.delete("/api/gps/share/:shareId", gpsLimiter, (req: Request, res: Response) => {
  const shareId = String(req.params.shareId || "");
  if (!isValidShareId(shareId)) {
    res.status(400).json({ ok: false, errorCode: "INVALID_SHARE_ID", error: "Invalid share link ID." });
    return;
  }
  const ownerSecret =
    String(req.headers["x-share-owner-token"] || "").trim() ||
    (typeof (req.body as { ownerSecret?: unknown } | undefined)?.ownerSecret === "string"
      ? String((req.body as { ownerSecret: string }).ownerSecret).trim()
      : "");
  const stopped = stopGpsShareSession(shareId, ownerSecret);
  if (!stopped.ok) {
    res.status(stopped.status).json({ ok: false, error: stopped.error });
    return;
  }
  res.json({ ok: true, active: false, stopped: true });
});

/* ---------------- Approximate Location Intelligence Routes (no live fabrication) ---------------- */
app.get("/api/location-intel/circles", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    total: INDIAN_TELECOM_CIRCLES.length,
    circles: INDIAN_TELECOM_CIRCLES.map((c) => ({
      id: c.id,
      name: c.name,
      nameHi: c.nameHi,
      category: c.category,
      statesCovered: c.statesCovered,
      statesCoveredHi: c.statesCoveredHi,
      approxCenter: c.approxCenter,
      approxRadiusMeters: c.approxRadiusMeters,
    })),
    dataSourceLabel: "India DoT 22 Licensed Service Areas (Public Telecom Reference)",
  });
});

app.post("/api/location-intel/phone", approxIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { phone?: unknown; lookupPublicAllocation?: unknown };
  const rawPhone = typeof body.phone === "string" ? body.phone.slice(0, 40) : "";
  const lookupPublic = body.lookupPublicAllocation !== false;

  try {
    const result = await lookupIndianNumberIntelligence(rawPhone, lookupPublic);
    res.json({ ok: true, ...result });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: "TELECOM_LOOKUP_ERROR",
      error: "Unable to complete telecom prefix lookup right now. Please try again.",
    });
  }
});

app.post("/api/location-intel/ip", approxIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { ip?: unknown; consent?: unknown };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "LAWFUL_USE_CONSENT_REQUIRED",
      error: "Please confirm you own this IP address or have lawful authorization before running a lookup.",
      errorHi: "लुकअप चलाने से पहले पुष्टि करें कि यह IP पता आपका है या आपके पास वैध अनुमति है।",
    });
    return;
  }

  const result = await lookupPublicIpGeolocation(body.ip);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/location-intel/my-ip", approxIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { consent?: unknown };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "LAWFUL_USE_CONSENT_REQUIRED",
      error: "Explicit confirmation is required to look up your own public IP address.",
      errorHi: "अपने सार्वजनिक IP पते को जांचने के लिए स्पष्ट पुष्टि आवश्यक है।",
    });
    return;
  }

  const forwarded = req.headers["x-forwarded-for"];
  const candidateIp =
    (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
    req.ip ||
    req.socket?.remoteAddress ||
    "";

  const check = validatePublicIp(candidateIp);
  if (!check.ok) {
    res.status(400).json({
      ok: false,
      errorCode: check.errorCode,
      error:
        "No public IP address was detected on this connection (local/private network detected). You can enter a public IP manually instead.",
      errorHi:
        "इस कनेक्शन पर कोई सार्वजनिक IP पता नहीं मिला (लोकल/निजी नेटवर्क)। आप इसके बजाय मैन्युअल रूप से एक सार्वजनिक IP दर्ज कर सकते हैं।",
    });
    return;
  }

  const result = await lookupPublicIpGeolocation(check.ip);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

/* ---------------- Advanced Network Intelligence Routes (real public APIs, lawful use) ---------------- */
app.get("/api/network-intel/status", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    providers: {
      geolocation: { name: "ipwho.is + ipapi.co fallback", configured: true, requiresKey: false },
      vpnProxy: {
        name: "proxycheck.io v2",
        configured: true,
        apiKeyEnhanced: Boolean(process.env.PROXYCHECK_API_KEY?.trim()),
      },
      threatSurface: { name: "Shodan InternetDB", configured: true, requiresKey: false },
      routingRegistry: { name: "RIPEstat BGP & Abuse Contact Finder", configured: true, requiresKey: false },
      dnsAndTls: { name: "Node.js DNS + Direct Public-IP TLS Inspection", configured: true, requiresKey: false },
      domainRdap: { name: "Verisign / PIR / NIXI RDAP", configured: true, requiresKey: false },
      abuseIpDb: {
        name: "AbuseIPDB API v2",
        configured: Boolean(process.env.ABUSEIPDB_API_KEY?.trim()),
        requiresKey: true,
        envVar: "ABUSEIPDB_API_KEY",
      },
    },
  });
});

app.post("/api/network-intel/ip", networkIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { ip?: unknown; consent?: unknown };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "LAWFUL_USE_CONSENT_REQUIRED",
      error: "Please confirm you own or have lawful authorization to analyze this public IP address.",
      errorHi: "कृपया पुष्टि करें कि यह सार्वजनिक IP पता आपका है या आपके पास इसके विश्लेषण की वैध अनुमति है।",
    });
    return;
  }
  const result = await analyzePublicIp(body.ip);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/network-intel/domain", networkIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { domain?: unknown; consent?: unknown };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "LAWFUL_USE_CONSENT_REQUIRED",
      error: "Please confirm you have lawful authorization to inspect public records for this domain.",
      errorHi: "कृपया पुष्टि करें कि आपके पास इस डोमेन के सार्वजनिक रिकॉर्ड जांचने की वैध अनुमति है।",
    });
    return;
  }
  const result = await analyzePublicDomain(body.domain);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/network-intel/my-ip", networkIntelLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { consent?: unknown };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      errorCode: "LAWFUL_USE_CONSENT_REQUIRED",
      error: "Explicit confirmation is required to analyze your own public IP address.",
      errorHi: "अपने स्वयं के सार्वजनिक IP पते की जांच के लिए स्पष्ट पुष्टि आवश्यक है।",
    });
    return;
  }
  const forwarded = req.headers["x-forwarded-for"];
  const candidateIp =
    (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
    req.ip ||
    req.socket?.remoteAddress ||
    "";
  const check = validatePublicIp(candidateIp);
  if (!check.ok) {
    res.status(400).json({
      ok: false,
      errorCode: check.errorCode,
      error:
        "No public IP address was detected on this connection (local/private network detected). Enter a public IP manually to analyze it.",
      errorHi:
        "इस कनेक्शन पर कोई सार्वजनिक IP पता नहीं मिला (लोकल/निजी नेटवर्क)। विश्लेषण के लिए एक सार्वजनिक IP मैन्युअल रूप से दर्ज करें।",
    });
    return;
  }
  const result = await analyzePublicIp(check.ip);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

/* ---------------- ASURA Personal Voice Assistant Routes (Dual-Mode + Owner Guard) ---------------- */
app.get("/api/assistant/status", (req: Request, res: Response) => {
  const isOwner = validateOwnerToken(req.headers.authorization);
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    model: PRIMARY_MODEL,
    ttsConfigured: isGeminiConfigured(),
    ttsModel: TTS_MODEL,
    callerRole: isOwner ? "owner" : "guest",
    androidCompanionConnected: false,
    protection: getProtectionState(isOwner),
  });
});

app.post("/api/assistant/owner/setup-pin", authLimiter, async (req: Request, res: Response) => {
  const pin = (req.body as { pin?: unknown } | undefined)?.pin;
  const result = await setupOwnerPin(pin);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.get("/api/assistant/owner/identity", (_req: Request, res: Response) => {
  const prot = getProtectionState(false);
  res.json({
    ok: true,
    ownerIdentity: {
      name: OWNER_IDENTITY.OWNER_NAME,
      role: OWNER_IDENTITY.OWNER_ROLE,
      title: OWNER_IDENTITY.OWNER_TITLE,
      immutable: true,
    },
    voiceRecognition: {
      enrolled: prot.voiceProfileEnrolled,
      sampleCount: prot.voiceSampleCount,
      updatedAt: prot.voiceProfileUpdatedAt,
      method: prot.voiceMethod,
      standaloneAdminAuthAllowed: false,
    },
    faceRecognition: getPublicFaceEnrollmentStatus(),
    lastVerification: getPublicLastVerificationStatus(),
    persistence: {
      ownerIdentityPersistent: true,
      biometricTemplatesPersistent: false,
      note: "DHANUK owner identity is permanently locked in server code. Enrollment templates stay strictly server-side in RAM (zero raw audio/photos stored; cleared on server restart).",
    },
  });
});

app.get("/api/assistant/owner/enrollment-challenges", assistantLimiter, (req: Request, res: Response) => {
  const langParam = req.query.lang === "hi" ? "hi" : "en";
  const purpose = req.query.purpose === "verify" ? "verify" : "enroll";
  if (purpose === "verify") {
    res.json({
      ok: true,
      purpose: "verify",
      challenge: generateVerificationChallenge(langParam),
      note: "Read aloud to capture an acoustic sample. Speech-to-text is NEVER used as proof of identity.",
    });
    return;
  }
  res.json({
    ok: true,
    purpose: "enroll",
    challenges: generateEnrollmentChallenges(5, langParam),
    note: "Read all 5 distinct sentences aloud to capture diverse acoustic speech energy. Speech-to-text is NEVER used as proof of identity.",
  });
});

app.post("/api/assistant/owner/test-verification", authLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    acousticProfile?: unknown;
    faceDescriptor?: unknown;
  };
  const isOwnerSession = validateOwnerToken(req.headers.authorization);
  const result = runOwnerEnrollmentVerificationTest({
    acousticProfile: body.acousticProfile,
    faceDescriptor: body.faceDescriptor,
    isOwnerSession,
  });
  res.json(result);
});

app.post("/api/assistant/owner/verify", authLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    pin?: unknown;
    unlockProtection?: unknown;
    acousticProfile?: unknown;
    faceDescriptor?: unknown;
  };
  const result = await verifyOwnerPinAndIssueToken({
    pin: body.pin,
    unlockProtection: body.unlockProtection === true,
    acousticProfile: body.acousticProfile,
    faceDescriptor: body.faceDescriptor,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/assistant/owner/recover", recoveryLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    recoverySecret?: unknown;
    newPin?: unknown;
    unlockProtection?: unknown;
  };
  const result = await recoverOwnerPinWithSecret({
    recoverySecret: body.recoverySecret,
    newPin: body.newPin,
    unlockProtection: body.unlockProtection === true,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/assistant/owner/logout", (req: Request, res: Response) => {
  revokeOwnerToken(req.headers.authorization);
  res.json({ ok: true, callerRole: "guest", protection: getProtectionState(false) });
});

app.post("/api/assistant/owner/enroll-voice", assistantLimiter, (req: Request, res: Response) => {
  if (!validateOwnerToken(req.headers.authorization)) {
    const state = recordUnauthorizedSettingsAttempt(
      "POST /api/assistant/owner/enroll-voice",
      isSuspiciousBearerHeader(req.headers.authorization)
    );
    res.status(401).json({
      ok: false,
      error: "Owner PIN verification (DHANUK) is required to enroll or update voice samples.",
      state,
    });
    return;
  }
  if (getProtectionState(false).locked) {
    res.status(423).json({
      ok: false,
      error: "Self-Protection Mode is active. Unlock with Owner PIN before updating voice reference.",
    });
    return;
  }
  const body = (req.body ?? {}) as { profile?: unknown; samples?: unknown };
  const input = Array.isArray(body.samples) && body.samples.length > 0 ? body.samples : body.profile;
  const result = enrollOwnerAcousticProfile(input);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/assistant/owner/enroll-face", assistantLimiter, (req: Request, res: Response) => {
  if (!validateOwnerToken(req.headers.authorization)) {
    const state = recordUnauthorizedSettingsAttempt(
      "POST /api/assistant/owner/enroll-face",
      isSuspiciousBearerHeader(req.headers.authorization)
    );
    res.status(401).json({
      ok: false,
      error: "Owner PIN verification (DHANUK) is required to enroll face descriptors.",
      state,
    });
    return;
  }
  if (getProtectionState(false).locked) {
    res.status(423).json({
      ok: false,
      error: "Self-Protection Mode is active. Unlock with Owner PIN before updating face enrollment.",
    });
    return;
  }
  const body = (req.body ?? {}) as { descriptors?: unknown; source?: unknown };
  const source = body.source === "external_descriptor" ? "external_descriptor" : "android_sdk";
  const result = enrollOwnerFaceDescriptors(body.descriptors, source);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json({ ok: true, sampleCount: result.sampleCount, enrolledAt: result.enrolledAt, state: getProtectionState(true) });
});

app.post("/api/assistant/owner/reset-biometrics", assistantLimiter, (req: Request, res: Response) => {
  if (!validateOwnerToken(req.headers.authorization)) {
    const state = recordUnauthorizedSettingsAttempt(
      "POST /api/assistant/owner/reset-biometrics",
      isSuspiciousBearerHeader(req.headers.authorization)
    );
    res.status(401).json({
      ok: false,
      error: "Owner PIN verification (DHANUK) is required to clear biometric enrollment templates.",
      state,
    });
    return;
  }
  const state = resetOwnerBiometrics();
  res.json({ ok: true, state });
});

app.post("/api/assistant/protection/lock", assistantLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { reason?: unknown };
  const isOwner = validateOwnerToken(req.headers.authorization);
  const customReason = sanitizeText(body.reason, 200);
  const state = activateSelfProtection(
    customReason || "Self-Protection Mode manually activated. Sensitive actions are locked.",
    customReason || "आत्म-सुरक्षा मोड मैन्युअल रूप से सक्रिय किया गया। संवेदनशील कार्य लॉक हैं।",
    isOwner ? "owner" : "guest"
  );
  res.json({ ok: true, state });
});

app.post("/api/assistant/protection/ack-alerts", assistantLimiter, (req: Request, res: Response) => {
  if (!validateOwnerToken(req.headers.authorization)) {
    const state = recordUnauthorizedSettingsAttempt(
      "POST /api/assistant/protection/ack-alerts",
      isSuspiciousBearerHeader(req.headers.authorization)
    );
    res.status(401).json({
      ok: false,
      error: "Owner verification required to review and clear alerts.",
      state,
    });
    return;
  }
  res.json({ ok: true, state: acknowledgeOwnerAlerts() });
});

app.post("/api/assistant/converse", assistantLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    message?: unknown;
    mode?: unknown;
    voiceId?: unknown;
    uiLang?: unknown;
    history?: unknown;
  };
  const message = sanitizeText(body.message, 2000);
  if (!message) {
    res.status(400).json({ ok: false, error: "Message cannot be empty (max 2,000 characters)." });
    return;
  }
  const requestedMode: AssistantMode = body.mode === "original" ? "original" : "normal";
  const voiceId = typeof body.voiceId === "string" ? body.voiceId.slice(0, 40) : undefined;
  const uiLang = body.uiLang === "hi" ? "hi" : "en";
  const hasValidOwner = validateOwnerToken(req.headers.authorization);
  if (!hasValidOwner && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/assistant/converse", true);
  }
  const callerRole: CallerRole = hasValidOwner ? "owner" : "guest";
  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: "user" | "model"; text: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            ((item as { role?: unknown }).role === "user" || (item as { role?: unknown }).role === "model") &&
            typeof (item as { text?: unknown }).text === "string"
        )
        .slice(-12)
        .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 1200) }))
    : [];

  const memoryOwnerId = resolveMemoryOwner(req);
  const rawBehavior = (req.body as { personalityConfig?: unknown } | undefined)?.personalityConfig;
  const personalityConfig: Partial<PersonalityBehaviorConfig> | undefined =
    rawBehavior && typeof rawBehavior === "object"
      ? (rawBehavior as Partial<PersonalityBehaviorConfig>)
      : undefined;

  try {
    const ai = getGeminiClient(16_000);
    const result = await handleAssistantConversation(ai, {
      message,
      requestedMode,
      voiceId,
      uiLang,
      callerRole,
      history,
      memoryOwnerId,
      personalityConfig,
    });
    res.json(result);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({
      ok: false,
      errorCode: mapped.errorCode,
      error: mapped.message,
    });
  }
});

/* ---------------- Phase 5: Advanced AI Brain, Multi-Provider & Task Center Routes ---------------- */
function parsePersonalityBehavior(raw: unknown): Partial<PersonalityBehaviorConfig> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const out: Partial<PersonalityBehaviorConfig> = {};
  if (obj.verbosity === "concise" || obj.verbosity === "balanced" || obj.verbosity === "detailed") {
    out.verbosity = obj.verbosity;
  }
  if (obj.warmth === "gentle" || obj.warmth === "balanced" || obj.warmth === "bold") {
    out.warmth = obj.warmth;
  }
  if (
    obj.languagePreference === "auto" ||
    obj.languagePreference === "hi" ||
    obj.languagePreference === "en" ||
    obj.languagePreference === "hinglish"
  ) {
    out.languagePreference = obj.languagePreference;
  }
  if (
    obj.followUpStyle === "minimal_questions" ||
    obj.followUpStyle === "balanced" ||
    obj.followUpStyle === "confirm_before_action"
  ) {
    out.followUpStyle = obj.followUpStyle;
  }
  return out;
}

function parsePreferredProvider(raw: unknown): AiProviderId | "auto" {
  if (raw === "google-gemini" || raw === "openai-compatible" || raw === "anthropic-compatible") {
    return raw;
  }
  return "auto";
}

/* ---------------- PHASE 10: Command Center & Unified Status Aggregator ---------------- */
app.get("/api/command-center/status", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const geminiReady = getGeminiClient() !== null;
  const tavilyReady = isTavilyConfigured();
  const braveReady = isBraveConfigured();
  const searchReady = tavilyReady || braveReady;

  const protection = getProtectionState(hasOwnerAuth);
  const memory = getMemoryState(ownerId, hasOwnerAuth);
  const automation = getAutomationDashboard(ownerId);
  const research = getResearchDashboard(ownerId, hasOwnerAuth);
  const vision = getVisionDashboard(ownerId, hasOwnerAuth, geminiReady);
  const activeGpsShares = getActiveGpsShareCount();

  // Unified Activity Center (real runs, real failures, security events, research, vision)
  const activity: Array<{
    id: string;
    category: "automation" | "security" | "research" | "vision" | "system";
    status: "completed" | "failed" | "pending_approval" | "alert" | "info";
    title: string;
    detail: string;
    timestamp: string;
  }> = [];

  for (const run of automation.runs.slice(0, 8)) {
    const failedStepErr = run.steps.find((s) => s.status === "failed" && s.error)?.error;
    const status =
      run.status === "completed"
        ? "completed"
        : run.status === "failed" || run.status === "cancelled"
          ? "failed"
          : run.status === "awaiting_approval"
            ? "pending_approval"
            : "info";
    activity.push({
      id: `act_auto_${run.id}`,
      category: "automation",
      status,
      title: run.workflowName || "Automation Run",
      detail: failedStepErr || run.finalSummary || `Status: ${run.status}`,
      timestamp: run.finishedAt || run.startedAt,
    });
  }

  for (const ev of (protection.events || []).slice(0, 8)) {
    activity.push({
      id: `act_sec_${ev.id}`,
      category: "security",
      status: ev.severity === "alert" || ev.severity === "warn" ? "alert" : "info",
      title: ev.eventType.replace(/_/g, " "),
      detail: ev.message,
      timestamp: ev.ts,
    });
  }

  for (const rep of research.recentResearch.slice(0, 5)) {
    activity.push({
      id: `act_res_${rep.id}`,
      category: "research",
      status: "completed",
      title: rep.title,
      detail: `${rep.sources.length} source(s) · Reliability ${rep.reliabilityScore}/100 (${rep.providerUsed})`,
      timestamp: rep.createdAt,
    });
  }

  for (const v of vision.processingHistory.slice(0, 5)) {
    activity.push({
      id: `act_vis_${v.id}`,
      category: "vision",
      status: "completed",
      title: `Vision (${v.sourceType} · ${v.analysisMode})`,
      detail: v.summary.slice(0, 140),
      timestamp: v.createdAt,
    });
  }

  activity.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Unified Notification Center (automation + research monitors + security alerts)
  const notifications: Array<{
    id: string;
    channel: "task" | "security" | "research" | "system";
    title: string;
    message: string;
    read: boolean;
    timestamp: string;
    source: "automation" | "research" | "security";
  }> = [];

  for (const n of automation.notifications.slice(0, 15)) {
    notifications.push({
      id: n.id,
      channel: "task",
      title: n.title,
      message: n.message,
      read: n.read,
      timestamp: n.createdAt,
      source: "automation",
    });
  }

  for (const rn of research.notifications.slice(0, 10)) {
    notifications.push({
      id: rn.id,
      channel: "research",
      title: rn.topic,
      message: rn.message,
      read: rn.read,
      timestamp: rn.createdAt,
      source: "research",
    });
  }

  if (protection.ownerAlertUnread > 0) {
    notifications.push({
      id: "sec_unread_summary",
      channel: "security",
      title: "Owner Security Alerts",
      message: `${protection.ownerAlertUnread} unread security event(s) require owner review.`,
      read: false,
      timestamp: protection.lockedAt || new Date().toISOString(),
      source: "security",
    });
  }

  notifications.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  res.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    serverModules: {
      aiBrain: {
        status: geminiReady ? "Ready" : "Offline",
        detail: geminiReady ? "Google Gemini API configured server-side" : "GEMINI_API_KEY not configured",
      },
      voiceAssistant: {
        status: geminiReady ? "Ready" : "Offline",
        detail: geminiReady
          ? "Gemini TTS + browser Speech fallback available"
          : "Gemini key missing; browser speech only",
      },
      gpsIntelligence: {
        status: "Ready",
        detail: `Consent-only sharing (${activeGpsShares} active) + 4-digit prefix circle intel`,
        activeShares: activeGpsShares,
      },
      networkIntelligence: {
        status: "Ready",
        detail: "Live public IP, ASN, ISP & reverse DNS lookup ready",
      },
      dnsSecurity: {
        status: "Ready",
        detail: "Live A/AAAA/MX/NS/SPF/DMARC/CAA & RDAP analysis ready",
      },
      cameraVisionBackend: {
        status: geminiReady ? "Ready" : "Offline",
        detail: geminiReady
          ? "Multimodal analysis + Hindi/English OCR ready (requires live user permission)"
          : "GEMINI_API_KEY required for image analysis",
      },
      memoryEngine: {
        status: !memory.consentGranted
          ? "Permission Required"
          : memory.collectionPaused
            ? "Paused"
            : "Ready",
        detail: `${memory.items.length} saved record(s) across 6 categories (in-memory session)`,
        count: memory.items.length,
        consentGranted: memory.consentGranted,
        paused: memory.collectionPaused,
      },
      researchEngine: {
        status: searchReady ? "Ready" : "Offline",
        detail: searchReady
          ? `Live search: ${[tavilyReady ? "Tavily" : null, braveReady ? "Brave" : null].filter(Boolean).join(" + ")} · ${research.knowledgeSources.library.documentCount} library doc(s)`
          : "Add TAVILY_API_KEY or BRAVE_SEARCH_API_KEY in Settings > Secrets",
        docsCount: research.knowledgeSources.library.documentCount,
        liveSearchReady: searchReady,
      },
      automationEngine: {
        status: "Ready",
        detail: `${automation.counts.activeAutomations} active workflow(s) · ${automation.counts.pendingApprovals} pending approval(s)`,
        pendingApprovals: automation.counts.pendingApprovals,
        activeAutomations: automation.counts.activeAutomations,
      },
      ownerSecurity: {
        status: protection.locked
          ? "Locked"
          : protection.pinConfigured
            ? "Ready"
            : "Setup Required",
        detail: protection.locked
          ? protection.reason || "Self-protection lock active"
          : hasOwnerAuth
            ? "Owner verified for this session"
            : protection.pinConfigured
              ? "PIN configured (verify to unlock owner controls)"
              : "Set Owner PIN in Owner & Security",
        locked: protection.locked,
        pinConfigured: protection.pinConfigured,
        verified: hasOwnerAuth,
        unreadAlerts: protection.ownerAlertUnread,
      },
    },
    activity: activity.slice(0, 20),
    notifications: notifications.slice(0, 25),
    unreadNotifications: notifications.filter((n) => !n.read).length,
    notificationPrefs: automation.prefs,
    pendingApprovals: automation.counts.pendingApprovals,
    skillsSummary: (() => {
      const sk = getSkillsDashboard(ownerId);
      return {
        installedCount: sk.skillPerformance.enabledCount,
        pendingCount: sk.skillPerformance.pendingCount,
        totalRuns: sk.skillPerformance.totalRuns,
        successRate: sk.skillPerformance.successRate,
      };
    })(),
    cyberSummary: (() => {
      const cy = getCyberDefenseDashboard(ownerId, hasOwnerAuth);
      return {
        postureScore: cy.postureScore,
        postureLabel: cy.postureLabel,
        unreviewedFindings: cy.counts.unreviewedFindings,
        authorizedCapabilities: cy.counts.authorizedCapabilities,
      };
    })(),
    smartHomeSummary: (() => {
      const sh = getSmartHomeDashboard(ownerId, hasOwnerAuth);
      return {
        verifiedOnline: sh.counts.verifiedOnline,
        registeredDevices: sh.counts.registeredDevices,
        activeRoutines: sh.counts.activeRoutines,
        pendingPermissions: sh.counts.pendingPermissions,
      };
    })(),
  });
});

/* ---------------- PHASE 14: Smart Home & Device Ecosystem ---------------- */
const VALID_SMART_ACTIONS = new Set<SmartActionType>([
  "turn_on",
  "turn_off",
  "dim",
  "set_brightness",
  "set_speed",
  "set_volume",
  "set_temp",
  "lock",
  "unlock",
]);
const DEVICE_ID_RE = /^dev_[a-f0-9]{12}$/;
const ROUTINE_ID_RE = /^srtn_[a-f0-9]{10}$/;

function sanitizeRoutineActions(raw: unknown): SmartRoutineAction[] {
  if (!Array.isArray(raw)) return [];
  const out: SmartRoutineAction[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const deviceId = typeof rec.deviceId === "string" ? rec.deviceId.trim() : "";
    const deviceName = typeof rec.deviceName === "string" ? rec.deviceName.trim().slice(0, 60) : "Device";
    const action = typeof rec.action === "string" ? rec.action : "";
    if (!DEVICE_ID_RE.test(deviceId) || !VALID_SMART_ACTIONS.has(action as SmartActionType)) continue;
    const value =
      typeof rec.value === "number" && Number.isFinite(rec.value)
        ? Math.max(0, Math.min(100, Math.round(rec.value)))
        : undefined;
    out.push({ deviceId, deviceName, action: action as SmartActionType, value });
  }
  return out;
}

app.get("/api/smart-home/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, ...getSmartHomeDashboard(ownerId, hasOwnerAuth) });
});

app.get("/api/smart-home/integrations", coreLimiter, (_req: Request, res: Response) => {
  res.json({ ok: true, integrations: listEcosystemIntegrations(), lanScanPerformed: false });
});

app.post("/api/smart-home/discover", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const consentConfirmed = req.body?.consentConfirmed === true;
  const result = runAuthorizedDiscovery({ ownerId, hasOwnerAuth, consentConfirmed });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("POST /api/smart-home/discover", true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/smart-home/devices", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = addManualDevice({
    ownerId,
    name: typeof body.name === "string" ? body.name : "",
    room: typeof body.room === "string" ? body.room : "Living Room",
    type: typeof body.type === "string" ? body.type : "light",
    platformId: typeof body.platformId === "string" ? body.platformId : "manual_only",
    sensitive: body.sensitive === true,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.patch("/api/smart-home/devices/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const deviceId = String(req.params.id || "");
  if (!DEVICE_ID_RE.test(deviceId)) {
    res.status(400).json({ ok: false, error: "Invalid device ID format." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = updateDevice({
    ownerId,
    deviceId,
    hasOwnerAuth,
    patch: {
      name: typeof body.name === "string" ? body.name : undefined,
      room: typeof body.room === "string" ? body.room : undefined,
      sensitive: typeof body.sensitive === "boolean" ? body.sensitive : undefined,
      markDisconnected: body.markDisconnected === true,
    },
  });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("PATCH /api/smart-home/devices/:id", true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.delete("/api/smart-home/devices/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const deviceId = String(req.params.id || "");
  if (!DEVICE_ID_RE.test(deviceId)) {
    res.status(400).json({ ok: false, error: "Invalid device ID format." });
    return;
  }
  const result = removeDevice(ownerId, deviceId, hasOwnerAuth);
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("DELETE /api/smart-home/devices/:id", true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/smart-home/devices/:id/control", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const deviceId = String(req.params.id || "");
  if (!DEVICE_ID_RE.test(deviceId)) {
    res.status(400).json({ ok: false, error: "Invalid device ID format." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawAction = typeof body.action === "string" ? body.action : "";
  if (!VALID_SMART_ACTIONS.has(rawAction as SmartActionType)) {
    res.status(400).json({ ok: false, error: "Unsupported smart home action." });
    return;
  }
  const value =
    typeof body.value === "number" && Number.isFinite(body.value)
      ? Math.max(0, Math.min(100, Math.round(body.value)))
      : undefined;
  const actor =
    body.actor === "voice" || body.actor === "routine" || body.actor === "owner" || body.actor === "guest"
      ? body.actor
      : undefined;
  const result = controlSmartDevice({
    ownerId,
    deviceId,
    hasOwnerAuth,
    confirmed: body.confirmed === true,
    action: rawAction as SmartActionType,
    value,
    actor,
  });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("POST /api/smart-home/devices/:id/control", true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/smart-home/rooms", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const name = typeof req.body?.name === "string" ? req.body.name : "";
  const result = addSmartRoom(ownerId, name);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.delete("/api/smart-home/rooms/:name", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  let roomName = "";
  try {
    roomName = decodeURIComponent(String(req.params.name || ""));
  } catch {
    res.status(400).json({ ok: false, error: "Invalid room name encoding." });
    return;
  }
  const result = removeSmartRoom(ownerId, roomName);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/smart-home/voice-parse", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const text = typeof req.body?.text === "string" ? req.body.text.slice(0, 300) : "";
  if (!text.trim()) {
    res.status(400).json({ ok: false, error: "Voice command text is required." });
    return;
  }
  const parsed = parseSmartHomeVoiceCommand(ownerId, text);
  res.json({ ok: true, parsed });
});

app.post("/api/smart-home/routines", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = createSmartRoutine({
    ownerId,
    name: typeof body.name === "string" ? body.name : "",
    description: typeof body.description === "string" ? body.description : undefined,
    scheduleType: typeof body.scheduleType === "string" ? body.scheduleType : "manual",
    scheduleTime: typeof body.scheduleTime === "string" ? body.scheduleTime : undefined,
    triggerCondition: typeof body.triggerCondition === "string" ? body.triggerCondition : undefined,
    actions: sanitizeRoutineActions(body.actions),
    requiresOwnerApproval: body.requiresOwnerApproval !== false,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.patch("/api/smart-home/routines/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const routineId = String(req.params.id || "");
  if (!ROUTINE_ID_RE.test(routineId)) {
    res.status(400).json({ ok: false, error: "Invalid routine ID format." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = updateSmartRoutine(ownerId, routineId, {
    name: typeof body.name === "string" ? body.name : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    scheduleType:
      body.scheduleType === "manual" ||
      body.scheduleType === "daily" ||
      body.scheduleType === "weekly" ||
      body.scheduleType === "conditional"
        ? body.scheduleType
        : undefined,
    scheduleTime: typeof body.scheduleTime === "string" ? body.scheduleTime : undefined,
    triggerCondition: typeof body.triggerCondition === "string" ? body.triggerCondition : undefined,
    actions: body.actions !== undefined ? sanitizeRoutineActions(body.actions) : undefined,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.delete("/api/smart-home/routines/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const routineId = String(req.params.id || "");
  if (!ROUTINE_ID_RE.test(routineId)) {
    res.status(400).json({ ok: false, error: "Invalid routine ID format." });
    return;
  }
  const result = deleteSmartRoutine(ownerId, routineId);
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.post("/api/smart-home/routines/:id/run", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const routineId = String(req.params.id || "");
  if (!ROUTINE_ID_RE.test(routineId)) {
    res.status(400).json({ ok: false, error: "Invalid routine ID format." });
    return;
  }
  const result = runSmartRoutine({
    ownerId,
    routineId,
    hasOwnerAuth,
    confirmed: req.body?.confirmed === true,
  });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("POST /api/smart-home/routines/:id/run", true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

/* ---------------- PHASE 15/Audit: Final Integration Readiness & Live Probe ---------------- */
type ApiVerifyState =
  | "connected"
  | "configured_unverified"
  | "optional_unconfigured"
  | "not_configured"
  | "failed"
  | "permission_denied";

interface ApiCheckEntry {
  id: string;
  label: string;
  configured: boolean;
  optional: boolean;
  required: boolean;
  verificationState: ApiVerifyState;
  note: string;
}

let lastLiveApiProbe: Record<string, { state: ApiVerifyState; note: string; checkedAt: string }> = {};

app.get("/api/readiness", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const geminiReady = isGeminiConfigured();
  const tavilyReady = isTavilyConfigured();
  const braveReady = isBraveConfigured();
  const searchReady = tavilyReady || braveReady;
  const proxyCheckReady = Boolean(process.env.PROXYCHECK_API_KEY?.trim());
  const abuseIpDbReady = Boolean(process.env.ABUSEIPDB_API_KEY?.trim());
  const virusTotalReady = Boolean(process.env.VIRUSTOTAL_API_KEY?.trim());
  const shodanReady = Boolean(process.env.SHODAN_API_KEY?.trim());
  const urlScanReady = Boolean(process.env.URLSCAN_API_KEY?.trim());
  const mapsReady = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim());
  const ownerPinEnv = Boolean(process.env.ASURA_OWNER_PIN?.trim());
  const recoveryEnv = Boolean(process.env.ASURA_OWNER_RECOVERY_SECRET?.trim() && process.env.ASURA_OWNER_RECOVERY_SECRET.trim().length >= 12);
  const haReady = Boolean(process.env.HOME_ASSISTANT_URL?.trim() && process.env.HOME_ASSISTANT_TOKEN?.trim());
  const hueReady = Boolean(process.env.HUE_BRIDGE_IP?.trim());
  const mqttReady = Boolean(process.env.MQTT_BROKER_URL?.trim());
  const stReady = Boolean(process.env.SMARTTHINGS_TOKEN?.trim());
  const tuyaReady = Boolean(process.env.TUYA_CLIENT_ID?.trim());

  const stateFor = (id: string, configured: boolean, optional: boolean): ApiVerifyState => {
    const probed = lastLiveApiProbe[id];
    if (probed) return probed.state;
    if (!configured) return optional ? "optional_unconfigured" : "not_configured";
    return "configured_unverified";
  };

  const protection = getProtectionState(hasOwnerAuth);
  const smartDash = getSmartHomeDashboard(ownerId, hasOwnerAuth);
  const skillsDash = getSkillsDashboard(ownerId);
  const cyberDash = getCyberDefenseDashboard(ownerId, hasOwnerAuth);

  const apiChecks: ApiCheckEntry[] = [
    {
      id: "gemini",
      label: "Gemini AI (Chat / Vision / TTS)",
      configured: geminiReady,
      optional: false,
      required: true,
      verificationState: lastLiveApiProbe.gemini?.state ?? (geminiReady ? (lastVerifiedLiveAt ? "connected" : "configured_unverified") : "not_configured"),
      note: lastLiveApiProbe.gemini?.note ?? (geminiReady ? `Model: ${PRIMARY_MODEL}${lastVerifiedLiveAt ? " (verified via live chat)" : " (click Verify Live APIs)"}` : "Set GEMINI_API_KEY server-side."),
    },
    {
      id: "tavily",
      label: "Tavily Web Search",
      configured: tavilyReady,
      optional: true,
      required: false,
      verificationState: stateFor("tavily", tavilyReady, true),
      note: lastLiveApiProbe.tavily?.note ?? (tavilyReady ? "Key present server-side (unverified until live probe)." : "Optional web research provider."),
    },
    {
      id: "brave",
      label: "Brave Web Search",
      configured: braveReady,
      optional: true,
      required: false,
      verificationState: stateFor("brave", braveReady, true),
      note: lastLiveApiProbe.brave?.note ?? (braveReady ? "Key present server-side (unverified until live probe)." : "Optional fallback search provider."),
    },
    {
      id: "abuseipdb",
      label: "AbuseIPDB Threat Intel",
      configured: abuseIpDbReady,
      optional: true,
      required: false,
      verificationState: stateFor("abuseipdb", abuseIpDbReady, true),
      note: lastLiveApiProbe.abuseipdb?.note ?? (abuseIpDbReady ? "Key present server-side (unverified until live probe)." : "Optional IP reputation feed."),
    },
    {
      id: "proxycheck",
      label: "ProxyCheck.io VPN/Proxy Intel",
      configured: proxyCheckReady,
      optional: true,
      required: false,
      verificationState: stateFor("proxycheck", proxyCheckReady, true),
      note: lastLiveApiProbe.proxycheck?.note ?? (proxyCheckReady ? "Key present server-side (unverified until live probe)." : "Optional quota enhancer; free tier works without key."),
    },
    {
      id: "virustotal",
      label: "VirusTotal API",
      configured: virusTotalReady,
      optional: true,
      required: false,
      verificationState: virusTotalReady ? "configured_unverified" : "optional_unconfigured",
      note: virusTotalReady ? "Key present server-side; outbound VirusTotal client adapter not wired yet." : "Optional & unconfigured.",
    },
    {
      id: "shodan",
      label: "Shodan API",
      configured: shodanReady,
      optional: true,
      required: false,
      verificationState: shodanReady ? "configured_unverified" : "optional_unconfigured",
      note: shodanReady ? "Key present server-side; authenticated Shodan adapter not wired (keyless InternetDB used)." : "Optional & unconfigured (keyless InternetDB works).",
    },
    {
      id: "urlscan",
      label: "URLScan.io API",
      configured: urlScanReady,
      optional: true,
      required: false,
      verificationState: urlScanReady ? "configured_unverified" : "optional_unconfigured",
      note: urlScanReady ? "Key present server-side; outbound URLScan adapter not wired yet." : "Optional & unconfigured.",
    },
    {
      id: "maps",
      label: "Google Maps Platform",
      configured: mapsReady,
      optional: true,
      required: false,
      verificationState: mapsReady ? "configured_unverified" : "optional_unconfigured",
      note: mapsReady ? "Browser key configured (map rendering depends on browser & quota)." : "Optional — fallback coordinates view active.",
    },
    {
      id: "owner_pin_env",
      label: "ASURA_OWNER_PIN (Env)",
      configured: ownerPinEnv,
      optional: true,
      required: false,
      verificationState: ownerPinEnv ? "connected" : "optional_unconfigured",
      note: ownerPinEnv ? "Server env PIN active (never exposed to browser)." : "Optional — first-run scrypt PIN setup used instead.",
    },
    {
      id: "owner_recovery",
      label: "ASURA_OWNER_RECOVERY_SECRET",
      configured: recoveryEnv,
      optional: true,
      required: false,
      verificationState: recoveryEnv ? "connected" : "optional_unconfigured",
      note: recoveryEnv ? "Configured (12+ chars; server-only)." : "Optional — set 12+ char secret to enable PIN recovery.",
    },
    {
      id: "home_assistant",
      label: "Home Assistant (HOME_ASSISTANT_URL/TOKEN)",
      configured: haReady,
      optional: true,
      required: false,
      verificationState: haReady ? "configured_unverified" : "optional_unconfigured",
      note: haReady ? "Set server-side (live hub pairing not active)." : "Optional & intentionally unconfigured.",
    },
    {
      id: "philips_hue",
      label: "Philips Hue (HUE_BRIDGE_IP)",
      configured: hueReady,
      optional: true,
      required: false,
      verificationState: hueReady ? "configured_unverified" : "optional_unconfigured",
      note: hueReady ? "Set server-side (no LAN IP exposed; physical bridge required)." : "Optional & intentionally unconfigured.",
    },
    {
      id: "mqtt_broker",
      label: "MQTT Broker (MQTT_BROKER_URL)",
      configured: mqttReady,
      optional: true,
      required: false,
      verificationState: mqttReady ? "configured_unverified" : "optional_unconfigured",
      note: mqttReady ? "Set server-side (live TLS broker not verified)." : "Optional & intentionally unconfigured.",
    },
    {
      id: "smartthings",
      label: "Samsung SmartThings (SMARTTHINGS_TOKEN)",
      configured: stReady,
      optional: true,
      required: false,
      verificationState: stReady ? "configured_unverified" : "optional_unconfigured",
      note: stReady ? "Token present server-side; live handshake adapter not active yet." : "Optional & unconfigured.",
    },
    {
      id: "tuya_smart",
      label: "Tuya / Smart Life (TUYA_CLIENT_ID)",
      configured: tuyaReady,
      optional: true,
      required: false,
      verificationState: tuyaReady ? "configured_unverified" : "optional_unconfigured",
      note: tuyaReady ? "Client ID present server-side; token signing adapter not active yet." : "Optional & unconfigured.",
    },
  ];

  const connectedCount = apiChecks.filter((c) => c.verificationState === "connected").length;
  const categories = {
    fullyTested: [
      { id: "command_center", label: "Unified Command Center & 16-Module Status", detail: "Aggregates real server module states, activity, and notifications." },
      { id: "owner_security", label: "Owner PIN, Role Guard & Self-Protection Mode", detail: "scrypt hashing, HMAC sessions, lockout, and 401/403 enforcement verified." },
      { id: "smart_home_logic", label: "Smart Home Logic, Voice Parsing & Confirmation", detail: "Manual devices, disconnect, Hinglish commands, routines, and PIN gates verified." },
      { id: "cyber_defense", label: "Cyber Defense (URL / Secret / Header Audits)", detail: `Posture score ${cyberDash.postureScore}/100; SSRF & scheme guards verified.` },
      { id: "skills_lab", label: "Skills Library, Sandbox & Safety Blocks", detail: `${skillsDash.skillPerformance.enabledCount} enabled skill(s); never claims self-training.` },
      { id: "personas", label: "Persona Studio & Emotion Engine", detail: "8 voices, 8 appearances, 8 themes, 7 built-in personas, 13 emotion states." },
    ],
    workingWithLimitations: [
      { id: "ephemeral_storage", label: "In-Memory Server Storage", detail: "Memories, automation, research, vision history, skills, cyber findings, and smart home registry reset on server restart." },
      { id: "tts_fallback", label: "Voice Playback & Sync", detail: "Uses Gemini TTS when available; falls back to browser Web Speech API (numeric pitch/rate sync varies by OS)." },
      { id: "vision_web", label: "Vision & Bilingual OCR", detail: "Works on uploaded images/screenshots; live camera stays manual/consent-only." },
      { id: "automation_scheduler", label: "Automation & Routine Schedules", detail: "Timers run only while the server process is awake (no background cloud cron)." },
    ],
    permissionRequired: [
      { id: "mic_perm", label: "Microphone Access (Browser/OS)", detail: "Required for Hindi/English/Hinglish speech recognition." },
      { id: "cam_perm", label: "Camera Access (Browser/OS)", detail: "Required only when capturing live user-approved frames." },
      { id: "gps_perm", label: "Location / GPS Consent", detail: "Never reads location without explicit user opt-in." },
      { id: "owner_auth_session", label: "Verified Owner PIN Session", detail: hasOwnerAuth ? "Owner session currently verified." : protection.pinConfigured ? "Required for sensitive smart home, cyber ack, and admin actions." : "Configure Owner PIN in Owner & Security tab." },
    ],
    androidAppRequired: [
      { id: "wake_word", label: 'Background "Hey ASURA" Wake Word', detail: "Requires physical Android device + Porcupine/openWakeWord engine integrated." },
      { id: "app_control", label: "Open Installed Apps, Alarms & Dialer", detail: "Web preview detects intents only; native Intents live in /android-companion/." },
      { id: "biometric", label: "Android BiometricPrompt", detail: "Requires compiled Kotlin companion app on Android 13/14/15." },
      { id: "mediaprojection", label: "OS Screen Sharing (MediaProjection)", detail: "Consented single-frame Kotlin scaffold prepared; not active in web browser." },
      { id: "battery_os", label: "Native BatteryManager Telemetry", detail: "Unavailable in sandboxed web container without companion bridge." },
    ],
    apiConfigRequired: apiChecks
      .filter((c) => c.verificationState === "not_configured" || c.verificationState === "optional_unconfigured" || c.verificationState === "configured_unverified")
      .map((c) => ({ id: c.id, label: c.label, detail: c.note })),
    notTested: [
      { id: "android_compile", label: "Android Companion Gradle Build & APK", detail: "No Android SDK/Gradle or physical phone in this web container." },
      { id: "smart_hardware", label: "Physical Smart Home Hardware Dispatch", detail: `0 verified online devices (${smartDash.counts.registeredDevices} manual/unverified).` },
      { id: "screen_capture_hw", label: "Real-Time MediaProjection & CameraX", detail: "Must be verified on a physical Android 13/14/15 device." },
      { id: "desktop_agent", label: "OS-Level Desktop Companion Client", detail: "Signed local desktop agent not yet built." },
    ],
    knownIssues: [
      { id: "rate_limit_burst", label: "Shared Core API Rate Limit (25 req/min)", detail: "Rapid parallel tab switches or burst tests can trigger HTTP 429 briefly." },
      { id: "browser_stt", label: "Web Speech Recognition Browser Support", detail: "SpeechRecognition API varies across Chromium, Safari, and Firefox; text fallback provided." },
      { id: "no_persistent_db", label: "Server Restart Clears Ephemeral State", detail: "Connect a persistent database before multi-device production deployment." },
    ],
  };

  res.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    serverTime: new Date().toISOString(),
    summary: {
      totalModules: 16,
      geminiConfigured: geminiReady,
      webSearchConfigured: searchReady,
      ownerPinConfigured: protection.pinConfigured,
      ownerVerified: hasOwnerAuth,
      protectionLocked: protection.locked,
      connectedApis: connectedCount,
      configuredApis: apiChecks.filter((c) => c.configured).length,
      totalApis: apiChecks.length,
    },
    apiChecks,
    categories,
  });
});

app.post("/api/audit/verify-live", authLimiter, async (_req: Request, res: Response) => {
  const checkedAt = new Date().toISOString();
  const next: typeof lastLiveApiProbe = {};

  // 1. Gemini live probe
  if (isGeminiConfigured()) {
    try {
      const ai = getGeminiClient(12_000);
      if (!ai) throw new Error("Gemini client unavailable");
      await ai.interactions.create({ model: PRIMARY_MODEL, input: "Reply OK" });
      lastVerifiedLiveAt = checkedAt;
      next.gemini = { state: "connected", note: `Verified live (${PRIMARY_MODEL}).`, checkedAt };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gemini request failed";
      const isDenied = /401|403|permission|api key/i.test(msg);
      next.gemini = {
        state: isDenied ? "permission_denied" : "failed",
        note: isDenied ? "Gemini rejected credentials/permission." : "Gemini probe failed; retry shortly.",
        checkedAt,
      };
    }
  } else {
    next.gemini = { state: "not_configured", note: "GEMINI_API_KEY unset.", checkedAt };
  }

  // 2. Network Intelligence (public 1.1.1.1 — tests AbuseIPDB, ProxyCheck, DNS/RDAP safely)
  try {
    const ipRes = await analyzePublicIp("1.1.1.1");
    if (ipRes.ok) {
      const ab = ipRes.abuseIpDb;
      if (process.env.ABUSEIPDB_API_KEY?.trim()) {
        next.abuseipdb = ab?.available
          ? { state: "connected", note: "Verified live via AbuseIPDB v2.", checkedAt }
          : { state: "failed", note: ab?.note || "AbuseIPDB did not return live data.", checkedAt };
      }
      const px = ipRes.proxyVpn;
      if (process.env.PROXYCHECK_API_KEY?.trim()) {
        next.proxycheck = px?.available
          ? { state: "connected", note: "Verified live via proxycheck.io.", checkedAt }
          : { state: "failed", note: "ProxyCheck did not return live data.", checkedAt };
      }
    }
  } catch {
    if (process.env.ABUSEIPDB_API_KEY?.trim()) {
      next.abuseipdb = { state: "failed", note: "IP lookup probe timed out.", checkedAt };
    }
  }

  // 3. Tavily / Brave live search probe
  if (isTavilyConfigured()) {
    try {
      const key = process.env.TAVILY_API_KEY!.trim();
      const tr = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: key, query: "HTTP/3 RFC 9114", max_results: 1 }),
        signal: AbortSignal.timeout(8000),
      });
      next.tavily =
        tr.ok
          ? { state: "connected", note: `Verified live (HTTP ${tr.status}).`, checkedAt }
          : tr.status === 401 || tr.status === 403
            ? { state: "permission_denied", note: `Rejected (HTTP ${tr.status}).`, checkedAt }
            : { state: "failed", note: `Upstream error (HTTP ${tr.status}).`, checkedAt };
    } catch {
      next.tavily = { state: "failed", note: "Tavily probe timed out.", checkedAt };
    }
  }

  if (isBraveConfigured()) {
    try {
      const key = process.env.BRAVE_SEARCH_API_KEY!.trim();
      const br = await fetch("https://api.search.brave.com/res/v1/web/search?q=HTTP%2F3&count=1", {
        headers: { Accept: "application/json", "X-Subscription-Token": key },
        signal: AbortSignal.timeout(8000),
      });
      next.brave =
        br.ok
          ? { state: "connected", note: `Verified live (HTTP ${br.status}).`, checkedAt }
          : br.status === 401 || br.status === 403
            ? { state: "permission_denied", note: `Rejected (HTTP ${br.status}).`, checkedAt }
            : { state: "failed", note: `Upstream error (HTTP ${br.status}).`, checkedAt };
    } catch {
      next.brave = { state: "failed", note: "Brave probe timed out.", checkedAt };
    }
  }

  lastLiveApiProbe = next;
  res.json({ ok: true, checkedAt, results: next });
});

/* ---------------- PHASE 13: Advanced Cybersecurity & Defensive Intelligence ---------------- */
app.get("/api/cyber/capabilities", coreLimiter, (req: Request, res: Response) => {
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, capabilities: inspectPermissionsAndCapabilities(hasOwnerAuth) });
});

app.get("/api/cyber/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const protoHeader = req.headers["x-forwarded-proto"];
  const isSecureTransport =
    req.secure || (typeof protoHeader === "string" && protoHeader.split(",")[0].trim() === "https");
  res.json({ ok: true, ...getCyberDefenseDashboard(ownerId, hasOwnerAuth, isSecureTransport) });
});

app.get("/api/cyber/api-health", networkIntelLimiter, async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === "1";
  try {
    const result = await probeThreatIntelApis(forceRefresh);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Could not probe threat intelligence APIs.",
    });
  }
});

app.post("/api/cyber/threat-intel", networkIntelLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const body = (req.body ?? {}) as {
    target?: unknown;
    assetType?: unknown;
    consentConfirmed?: unknown;
  };
  const assetType = body.assetType === "ip" ? "ip" : "domain";
  const target = typeof body.target === "string" ? body.target : "";
  try {
    const result = await runThreatIntelLookup({
      ownerId,
      target,
      assetType,
      consentConfirmed: body.consentConfirmed === true,
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Threat intelligence lookup failed.",
    });
  }
});

app.post("/api/cyber/scan-url", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const url = typeof req.body?.url === "string" ? req.body.url : "";
  const result = analyzeDefensiveUrl(ownerId, url);
  if ("error" in result) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, report: result });
});

app.post("/api/cyber/scan-text", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  const result = scanTextForSecretsAndThreats(ownerId, text);
  if ("error" in result) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, report: result });
});

app.post("/api/cyber/analyze-headers", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const rawHeaders = typeof req.body?.rawHeaders === "string" ? req.body.rawHeaders : "";
  const result = analyzeEmailHeaders(ownerId, rawHeaders);
  if ("error" in result) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, report: result });
});

app.post("/api/cyber/check-target", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const body = (req.body ?? {}) as {
    target?: unknown;
    assetType?: unknown;
    consentConfirmed?: unknown;
  };
  const assetType = body.assetType === "ip" ? "ip" : "domain";
  const target = typeof body.target === "string" ? body.target : "";
  try {
    const result = await runAuthorizedAssetCheck({
      ownerId,
      target,
      assetType,
      consentConfirmed: body.consentConfirmed === true,
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Public asset check failed.",
    });
  }
});

app.post("/api/cyber/triage", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const description = typeof req.body?.description === "string" ? req.body.description : "";
  const uiLang = req.body?.uiLang === "hi" ? "hi" : "en";
  const result = await triageDefensiveIncident({ ownerId, description, uiLang });
  if ("error" in result) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, triage: result });
});

app.post("/api/cyber/ack-finding", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const findingId = typeof req.body?.findingId === "string" ? req.body.findingId : "all";
  const result = markDefensiveFindingReviewed(ownerId, findingId, hasOwnerAuth);
  if (!result.ok) {
    if (result.status === 403) {
      recordUnauthorizedSettingsAttempt(
        "POST /api/cyber/ack-finding",
        isSuspiciousBearerHeader(req.headers.authorization)
      );
    }
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

/* ---------------- PHASE 11: Advanced Learning & Skill Expansion Engine ---------------- */
app.get("/api/skills/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const search = typeof req.query.search === "string" ? req.query.search : "";
  const category = typeof req.query.category === "string" ? req.query.category : "";
  res.json({ ok: true, ...getSkillsDashboard(ownerId, search, category) });
});

app.get("/api/skills/tools", coreLimiter, (_req: Request, res: Response) => {
  res.json({ ok: true, tools: discoverAuthorizedTools() });
});

app.post("/api/skills", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = createCustomSkill({
    ownerId,
    hasOwnerAuth,
    name: typeof body.name === "string" ? body.name : "",
    description: typeof body.description === "string" ? body.description : "",
    descriptionHi: typeof body.descriptionHi === "string" ? body.descriptionHi : undefined,
    descriptionHinglish: typeof body.descriptionHinglish === "string" ? body.descriptionHinglish : undefined,
    category: typeof body.category === "string" ? body.category : "custom",
    instructions: typeof body.instructions === "string" ? body.instructions : "",
    expectedOutputs: Array.isArray(body.expectedOutputs) ? body.expectedOutputs.map(String) : undefined,
    connectedTools: Array.isArray(body.connectedTools) ? body.connectedTools.map(String) : undefined,
    inputSchema: body.inputSchema,
    tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
    privilegeLevel: typeof body.privilegeLevel === "string" ? body.privilegeLevel : undefined,
    forcePendingApproval: body.forcePendingApproval === true,
  });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt("POST /api/skills", true);
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.patch("/api/skills/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const skillId = String(req.params.id || "");
  if (!/^skill_[a-zA-Z0-9_]{3,60}$/.test(skillId)) {
    res.status(400).json({ ok: false, error: "Invalid skill ID." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = updateCustomSkill({
    ownerId,
    skillId,
    hasOwnerAuth,
    patch: body,
  });
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt(`PATCH /api/skills/${skillId}`, true);
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.delete("/api/skills/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const skillId = String(req.params.id || "");
  if (!/^skill_[a-zA-Z0-9_]{3,60}$/.test(skillId)) {
    res.status(400).json({ ok: false, error: "Invalid skill ID." });
    return;
  }
  const result = deleteCustomSkill(ownerId, skillId, hasOwnerAuth);
  if (!result.ok) {
    if (result.status === 403) recordUnauthorizedSettingsAttempt(`DELETE /api/skills/${skillId}`, true);
    res.status(result.status).json(result);
    return;
  }
  res.json({ ok: true });
});

app.post(
  "/api/skills/import-doc",
  coreLimiter,
  uploadJsonParser,
  async (req: Request, res: Response) => {
    const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
    const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
    const body = (req.body ?? {}) as {
      fileName?: unknown;
      mimeType?: unknown;
      base64Content?: unknown;
      titleOverride?: unknown;
      category?: unknown;
      sourceUrl?: unknown;
      connectedTools?: unknown;
    };
    const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
    const base64Content = typeof body.base64Content === "string" ? body.base64Content.trim() : "";
    if (!fileName || !base64Content) {
      res.status(400).json({ ok: false, error: "fileName and base64Content are required." });
      return;
    }
    const cleanB64 = base64Content.includes(",") ? base64Content.split(",")[1] : base64Content;
    let buf: Buffer;
    try {
      buf = Buffer.from(cleanB64, "base64");
    } catch {
      res.status(400).json({ ok: false, error: "Invalid base64 document payload." });
      return;
    }
    const result = await importSkillFromDocument({
      ownerId,
      hasOwnerAuth,
      fileName,
      mimeType: typeof body.mimeType === "string" ? body.mimeType : undefined,
      buffer: buf,
      titleOverride: typeof body.titleOverride === "string" ? body.titleOverride : undefined,
      category: typeof body.category === "string" ? body.category : undefined,
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
      connectedTools: Array.isArray(body.connectedTools)
        ? body.connectedTools.map(String)
        : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.status(201).json(result);
  }
);

app.post("/api/skills/import-research", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await importSkillFromResearch({
    ownerId,
    hasOwnerAuth,
    title: typeof body.title === "string" ? body.title : "",
    content: typeof body.content === "string" ? body.content : "",
    category: typeof body.category === "string" ? body.category : undefined,
    sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
    sourceLabel: typeof body.sourceLabel === "string" ? body.sourceLabel : undefined,
    connectedTools: Array.isArray(body.connectedTools) ? body.connectedTools.map(String) : undefined,
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.status(201).json(result);
});

app.post("/api/skills/:id/test", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const skillId = String(req.params.id || "");
  if (!/^skill_[a-zA-Z0-9_]{3,60}$/.test(skillId)) {
    res.status(400).json({ ok: false, error: "Invalid skill ID." });
    return;
  }
  const body = (req.body ?? {}) as {
    input?: unknown;
    mode?: unknown;
    externalPermissionGranted?: unknown;
  };
  const input =
    body.input && typeof body.input === "object" && !Array.isArray(body.input)
      ? (body.input as Record<string, unknown>)
      : {};
  const result = await runSkillInSandbox({
    ownerId,
    skillId,
    hasOwnerAuth,
    externalPermissionGranted: body.externalPermissionGranted === true,
    input,
    mode: body.mode === "ai_sandbox" ? "ai_sandbox" : "dry_run",
  });
  if ("error" in result) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, run: result });
});

app.post("/api/skills/:id/feedback", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req) || "asura_anon_preview";
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const skillId = String(req.params.id || "");
  if (!/^skill_[a-zA-Z0-9_]{3,60}$/.test(skillId)) {
    res.status(400).json({ ok: false, error: "Invalid skill ID." });
    return;
  }
  const body = (req.body ?? {}) as { rating?: unknown; note?: unknown };
  const rating =
    body.rating === "helpful" || body.rating === "needs_work" || body.rating === "incorrect"
      ? body.rating
      : "needs_work";
  const result = addSkillFeedback({
    ownerId,
    skillId,
    hasOwnerAuth,
    rating,
    note: typeof body.note === "string" ? body.note : "",
  });
  if (!result.ok) {
    res.status(result.status).json(result);
    return;
  }
  res.json(result);
});

app.get("/api/brain/status", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  res.json({ ok: true, ...getBrainSystemStatus(ownerId) });
});

app.post("/api/brain/think", coreLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    message?: unknown;
    history?: unknown;
    mode?: unknown;
    uiLang?: unknown;
    preferredProvider?: unknown;
    personalityConfig?: unknown;
  };
  const message = sanitizeText(body.message, 2500);
  if (!message) {
    res.status(400).json({ ok: false, error: "Message is required (max 2,500 chars)." });
    return;
  }
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/brain/think", true);
  }
  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: "user" | "assistant"; text: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            ((item as { role?: unknown }).role === "user" ||
              (item as { role?: unknown }).role === "assistant") &&
            typeof (item as { text?: unknown }).text === "string"
        )
        .slice(-12)
        .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 1400) }))
    : [];

  try {
    const result = await runBrainConversation({
      message,
      history,
      ownerId,
      hasOwnerAuth,
      mode: body.mode === "original" ? "original" : "normal",
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      preferredProvider: parsePreferredProvider(body.preferredProvider),
      behavior: parsePersonalityBehavior(body.personalityConfig),
    });
    res.json(result);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({
      ok: false,
      errorCode: mapped.errorCode,
      error: mapped.message,
    });
  }
});

app.post("/api/brain/plan", coreLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    goal?: unknown;
    history?: unknown;
    mode?: unknown;
    uiLang?: unknown;
    preferredProvider?: unknown;
    personalityConfig?: unknown;
    saveToTasks?: unknown;
  };
  const goal = sanitizeText(body.goal, 800);
  if (!goal) {
    res.status(400).json({ ok: false, error: "Goal description is required (max 800 chars)." });
    return;
  }
  const ownerId = resolveMemoryOwner(req);
  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: "user" | "assistant"; text: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            ((item as { role?: unknown }).role === "user" ||
              (item as { role?: unknown }).role === "assistant") &&
            typeof (item as { text?: unknown }).text === "string"
        )
        .slice(-8)
        .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 1200) }))
    : [];

  const plan = await generateExecutionPlan({
    goal,
    history,
    ownerId,
    mode: body.mode === "original" ? "original" : "normal",
    uiLang: body.uiLang === "hi" ? "hi" : "en",
    preferredProvider: parsePreferredProvider(body.preferredProvider),
    behavior: parsePersonalityBehavior(body.personalityConfig),
  });

  let savedTask = null;
  if (body.saveToTasks === true && ownerId) {
    savedTask = createTask(ownerId, {
      title: plan.title,
      goal: plan.goal,
      steps: plan.steps,
      missingInfo: plan.missingInfo,
      decisionSummary: plan.decisionSummary,
      language: body.uiLang === "hi" ? "hi" : "en",
    });
  }

  res.json({ ok: true, plan, savedTask });
});

app.get("/api/brain/tasks", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  res.json({ ok: true, tasks: listTasks(ownerId) });
});

app.post("/api/brain/tasks", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const body = (req.body ?? {}) as {
    title?: unknown;
    goal?: unknown;
    language?: unknown;
    steps?: unknown;
    missingInfo?: unknown;
    decisionSummary?: unknown;
  };
  const title = sanitizeText(body.title, 140);
  const goal = sanitizeText(body.goal, 500) || title;
  if (!title || !goal) {
    res.status(400).json({ ok: false, error: "Task title is required." });
    return;
  }
  const rawSteps = Array.isArray(body.steps) ? body.steps : [];
  const steps = rawSteps
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => ({
      title: typeof s.title === "string" ? s.title : "",
      module: typeof s.module === "string" ? s.module : "brain",
      requiresConfirmation: s.requiresConfirmation === true,
      requiresOwner: s.requiresOwner === true,
      note: typeof s.note === "string" ? s.note : undefined,
    }))
    .filter((s) => s.title.trim().length > 0);
  const missingInfo = Array.isArray(body.missingInfo)
    ? body.missingInfo.filter((x): x is string => typeof x === "string")
    : [];
  const task = createTask(ownerId, {
    title,
    goal,
    language:
      body.language === "hi" || body.language === "hinglish" ? body.language : "en",
    steps,
    missingInfo,
    decisionSummary: typeof body.decisionSummary === "string" ? body.decisionSummary : "",
  });
  res.status(201).json({ ok: true, task });
});

app.patch("/api/brain/tasks/:taskId", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const taskId = String(req.params.taskId || "");
  if (!isValidOpaqueId(taskId)) {
    res.status(400).json({ ok: false, error: "Invalid task ID." });
    return;
  }
  const body = (req.body ?? {}) as {
    action?: unknown;
    stepId?: unknown;
    stepStatus?: unknown;
    confirmExternal?: unknown;
  };
  const validActions = new Set(["start", "pause", "resume", "cancel", "complete", "step_update"]);
  if (typeof body.action !== "string" || !validActions.has(body.action)) {
    res.status(400).json({ ok: false, error: "Valid action is required." });
    return;
  }
  const validStepStatuses = new Set(["pending", "in_progress", "completed", "skipped", "blocked"]);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  try {
    const task = applyTaskAction(ownerId, taskId, {
      action: body.action as "start" | "pause" | "resume" | "cancel" | "complete" | "step_update",
      stepId: typeof body.stepId === "string" ? body.stepId : undefined,
      stepStatus:
        typeof body.stepStatus === "string" && validStepStatuses.has(body.stepStatus)
          ? (body.stepStatus as TaskStepStatus)
          : undefined,
      confirmExternal: body.confirmExternal === true,
      hasOwnerAuth,
    });
    res.json({ ok: true, task });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
    });
  }
});

app.delete("/api/brain/tasks/:taskId", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const taskId = String(req.params.taskId || "");
  if (!isValidOpaqueId(taskId)) {
    res.status(400).json({ ok: false, error: "Invalid task ID." });
    return;
  }
  const deleted = deleteTask(ownerId, taskId);
  res.json({ ok: true, deleted });
});

/* ---------------- Phase 6: Automation & Smart Task Execution Engine Routes ---------------- */
app.get("/api/automation/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  res.json({ ok: true, ...getAutomationDashboard(ownerId) });
});

app.post("/api/automation/parse", coreLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    text?: unknown;
    uiLang?: unknown;
    timezoneOffsetMinutes?: unknown;
  };
  const text = sanitizeText(body.text, 600);
  if (!text) {
    res.status(400).json({ ok: false, error: "Command text is required (max 600 chars)." });
    return;
  }
  const tzOffset =
    typeof body.timezoneOffsetMinutes === "number" && Number.isFinite(body.timezoneOffsetMinutes)
      ? body.timezoneOffsetMinutes
      : -330;
  try {
    const parsed = await parseNaturalLanguageWorkflow(
      text,
      body.uiLang === "hi" ? "hi" : "en",
      tzOffset
    );
    res.json(parsed);
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message || "Unable to parse workflow command.",
    });
  }
});

app.post("/api/automation/validate", coreLimiter, (req: Request, res: Response) => {
  const validation = validateWorkflowDraft((req.body ?? {}) as Record<string, unknown>);
  res.json({ ok: validation.valid, ...validation });
});

app.post("/api/automation/workflows", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/automation/workflows", true);
  }
  try {
    const workflow = createWorkflow(
      ownerId,
      (req.body ?? {}) as Record<string, unknown>,
      hasOwnerAuth ? "owner" : "guest",
      hasOwnerAuth
    );
    res.status(201).json({ ok: true, workflow });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string; errors?: string[] };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
      errors: custom.errors,
    });
  }
});

app.patch("/api/automation/workflows/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const workflowId = String(req.params.id || "");
  if (!isValidOpaqueId(workflowId)) {
    res.status(400).json({ ok: false, error: "Invalid workflow ID." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("PATCH /api/automation/workflows", true);
  }
  try {
    const workflow = updateWorkflow(
      ownerId,
      workflowId,
      (req.body ?? {}) as Record<string, unknown> & { status?: "active" | "paused" },
      hasOwnerAuth ? "owner" : "guest",
      hasOwnerAuth
    );
    res.json({ ok: true, workflow });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string; errors?: string[] };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
      errors: custom.errors,
    });
  }
});

app.delete("/api/automation/workflows/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const workflowId = String(req.params.id || "");
  if (!isValidOpaqueId(workflowId)) {
    res.status(400).json({ ok: false, error: "Invalid workflow ID." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("DELETE /api/automation/workflows", true);
  }
  try {
    const deleted = deleteWorkflow(ownerId, workflowId, hasOwnerAuth ? "owner" : "guest", hasOwnerAuth);
    res.json({ ok: true, deleted });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 403).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
    });
  }
});

app.post("/api/automation/workflows/:id/run", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const workflowId = String(req.params.id || "");
  if (!isValidOpaqueId(workflowId)) {
    res.status(400).json({ ok: false, error: "Invalid workflow ID." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/automation/workflows/run", true);
  }
  const body = (req.body ?? {}) as {
    mode?: unknown;
    triggeredBy?: unknown;
    idempotencyKey?: unknown;
  };
  const mode = body.mode === "test_dry_run" ? "test_dry_run" : "live";
  const triggeredBy =
    body.triggeredBy === "voice" || body.triggeredBy === "schedule" ? body.triggeredBy : "manual";
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(body.idempotencyKey)
      ? body.idempotencyKey
      : undefined;

  try {
    const result = await startWorkflowRun(ownerId, workflowId, {
      mode,
      triggeredBy,
      hasOwnerAuth,
      idempotencyKey,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
    });
  }
});

app.post("/api/automation/runs/:runId/approve", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const runId = String(req.params.runId || "");
  if (!isValidOpaqueId(runId)) {
    res.status(400).json({ ok: false, error: "Invalid run ID." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/automation/runs/approve", true);
  }
  const decision = (req.body as { decision?: unknown } | undefined)?.decision === "reject" ? "reject" : "approve";
  try {
    const run = await decideRunApproval(ownerId, runId, decision, hasOwnerAuth);
    res.json({ ok: true, run });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
    });
  }
});

app.post("/api/automation/runs/:runId/cancel", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const runId = String(req.params.runId || "");
  if (!isValidOpaqueId(runId)) {
    res.status(400).json({ ok: false, error: "Invalid run ID." });
    return;
  }
  try {
    const run = cancelWorkflowRun(ownerId, runId);
    res.json({ ok: true, run });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 404).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message,
    });
  }
});

app.patch("/api/automation/notifications/prefs", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const prefs = updateNotificationPrefs(ownerId, (req.body ?? {}) as Record<string, boolean>);
  res.json({ ok: true, prefs });
});

app.post("/api/automation/notifications/:id/read", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const id = String(req.params.id || "");
  const unread = markNotificationRead(ownerId, id === "all" ? "all" : id);
  res.json({ ok: true, unread });
});

/* ---------------- PHASE 7: Knowledge & Research Intelligence Engine ---------------- */
app.get("/api/research/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, ...getResearchDashboard(ownerId, hasOwnerAuth) });
});

app.post("/api/research/investigate", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const body = (req.body ?? {}) as {
    query?: unknown;
    urls?: unknown;
    provider?: unknown;
    uiLang?: unknown;
    depth?: unknown;
  };
  const query = sanitizeText(body.query, 600);
  if (!query || query.length < 3) {
    res.status(400).json({ ok: false, error: "Please provide a research topic (at least 3 characters)." });
    return;
  }
  const urls = Array.isArray(body.urls)
    ? body.urls.filter((u): u is string => typeof u === "string" && u.trim().length > 0).slice(0, 5)
    : [];
  const provider =
    body.provider === "tavily" || body.provider === "brave" || body.provider === "gemini"
      ? (body.provider as WorldSearchProviderChoice)
      : "auto";
  const uiLang = body.uiLang === "hi" ? "hi" : "en";
  const depth = body.depth === "deep" ? "deep" : "standard";

  try {
    const report = await runDeepResearch(getGeminiClient(), {
      ownerId,
      query,
      urls,
      provider,
      uiLang,
      depth,
    });
    res.json({ ok: true, report });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 502).json({
      ok: false,
      errorCode: custom.code || "RESEARCH_FAILED",
      error: custom.message || "Research request failed.",
    });
  }
});

app.post("/api/research/fact-check", coreLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    claim?: unknown;
    uiLang?: unknown;
    useWebSearch?: unknown;
  };
  const claim = sanitizeText(body.claim, 800);
  if (!claim || claim.length < 5) {
    res.status(400).json({ ok: false, error: "Enter a claim to fact-check (at least 5 characters)." });
    return;
  }
  try {
    const result = await runClaimFactCheck(getGeminiClient(), {
      claim,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      useWebSearch: body.useWebSearch !== false,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 502).json({
      ok: false,
      errorCode: custom.code || "FACT_CHECK_FAILED",
      error: custom.message || "Fact-check failed.",
    });
  }
});

app.post("/api/research/summarize", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as {
    text?: unknown;
    docId?: unknown;
    url?: unknown;
    uiLang?: unknown;
    focus?: unknown;
  };
  try {
    const result = await summarizeResource(getGeminiClient(), {
      ownerId,
      hasOwnerAuth,
      text: typeof body.text === "string" ? body.text : undefined,
      docId: typeof body.docId === "string" ? body.docId : undefined,
      url: typeof body.url === "string" ? body.url : undefined,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      focus: typeof body.focus === "string" ? (sanitizeText(body.focus, 200) ?? undefined) : undefined,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 502).json({
      ok: false,
      errorCode: custom.code || "SUMMARIZE_FAILED",
      error: custom.message || "Summarization failed.",
    });
  }
});

app.get("/api/research/reports", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  res.json({ ok: true, reports: listSavedReports(ownerId) });
});

app.post("/api/research/reports", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const body = (req.body ?? {}) as { reportId?: unknown; report?: Record<string, unknown> };
  try {
    const saved = saveResearchReport(
      ownerId,
      typeof body.reportId === "string" && body.reportId.trim()
        ? body.reportId.trim()
        : (body.report ?? (body as Record<string, unknown>))
    );
    res.status(201).json({ ok: true, report: saved });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({ ok: false, error: custom.message || "Unable to save report." });
  }
});

app.delete("/api/research/reports/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const deleted = deleteSavedReport(ownerId, String(req.params.id || ""));
  if (!deleted) {
    res.status(404).json({ ok: false, error: "Saved report not found." });
    return;
  }
  res.json({ ok: true, deleted: true });
});

app.get("/api/research/library", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const documents = listDocumentsForViewer(ownerId, hasOwnerAuth);
  const stats = getLibraryStats(ownerId, hasOwnerAuth);
  res.json({ ok: true, documents, stats });
});

app.post(
  "/api/research/library/upload",
  coreLimiter,
  uploadJsonParser,
  async (req: Request, res: Response) => {
    const ownerId = resolveMemoryOwner(req);
    if (!ownerId) {
      res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
      return;
    }
    const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
    const body = (req.body ?? {}) as {
      fileName?: unknown;
      mimeType?: unknown;
      contentBase64?: unknown;
      title?: unknown;
      folder?: unknown;
      tags?: unknown;
      isPrivate?: unknown;
    };

    const isPrivate = Boolean(body.isPrivate);
    if (isPrivate && !hasOwnerAuth) {
      if (isSuspiciousBearerHeader(req.headers.authorization)) {
        recordUnauthorizedSettingsAttempt("POST /api/research/library/upload (private)", true);
      }
      res.status(403).json({
        ok: false,
        errorCode: "OWNER_REQUIRED",
        error: "Verify Owner PIN first before uploading Private (Owner Only) documents.",
      });
      return;
    }

    if (typeof body.contentBase64 !== "string" || !body.contentBase64.trim()) {
      res.status(400).json({ ok: false, error: "File data (contentBase64) is required." });
      return;
    }
    const base64Clean = body.contentBase64.replace(/^data:[^;]+;base64,/, "").trim();
    const buffer = Buffer.from(base64Clean, "base64");
    const fileName = typeof body.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "document.txt";

    try {
      const parsed = await parseUploadedDocumentBuffer({
        fileName,
        mimeType: typeof body.mimeType === "string" ? body.mimeType : undefined,
        buffer,
        titleOverride: typeof body.title === "string" ? body.title : undefined,
      });

      const tags = Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : typeof body.tags === "string"
          ? body.tags.split(",").map((t) => t.trim()).filter(Boolean)
          : [];

      const indexed = await ingestDocument(getGeminiClient(), {
        title: parsed.title,
        content: parsed.content,
        sourceType: parsed.sourceType,
        ownerId,
        isPrivate,
        folder: typeof body.folder === "string" ? body.folder : "General",
        tags,
        fileName: parsed.fileName,
        byteSize: parsed.byteSize,
      });

      res.status(201).json({
        ok: true,
        document: indexed,
        pageCount: parsed.pageCount,
        truncated: parsed.truncated,
        warnings: parsed.warnings,
      });
    } catch (err) {
      const custom = err as { status?: number; code?: string; message?: string };
      res.status(custom.status || 400).json({
        ok: false,
        errorCode: custom.code || "UPLOAD_FAILED",
        error: custom.message || "Failed to parse or index document.",
      });
    }
  }
);

app.post("/api/research/library/search", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as { query?: unknown; topK?: unknown; folder?: unknown };
  const query = sanitizeText(body.query, 400);
  if (!query) {
    res.status(400).json({ ok: false, error: "Search query is required." });
    return;
  }
  const topK = typeof body.topK === "number" ? Math.max(1, Math.min(10, body.topK)) : 5;
  const folder = typeof body.folder === "string" ? body.folder : undefined;
  try {
    const result = await searchKnowledgeBase(getGeminiClient(), query, topK, {
      ownerId,
      hasOwnerAuth,
      folder,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 502).json({ ok: false, error: custom.message || "Search failed." });
  }
});

app.post("/api/research/library/ask", coreLimiter, async (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as { query?: unknown; topK?: unknown; uiLang?: unknown; folder?: unknown };
  const query = sanitizeText(body.query, 500);
  if (!query) {
    res.status(400).json({ ok: false, error: "Question is required." });
    return;
  }
  try {
    const result = await answerWithKnowledgeRag(getGeminiClient(), {
      query,
      topK: typeof body.topK === "number" ? Math.max(1, Math.min(10, body.topK)) : 5,
      uiLang: body.uiLang === "hi" ? "hi" : "en",
      ownerId,
      hasOwnerAuth,
      folder: typeof body.folder === "string" ? body.folder : undefined,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 502).json({ ok: false, error: custom.message || "Document Q&A failed." });
  }
});

app.delete("/api/research/library/:docId", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const outcome = deleteDocumentForViewer(String(req.params.docId || ""), ownerId, hasOwnerAuth);
  if (!outcome.deleted) {
    res
      .status(outcome.reason === "owner_required" ? 403 : 404)
      .json({
        ok: false,
        error:
          outcome.reason === "owner_required"
            ? "Owner verification required to delete a private document."
            : "Document not found.",
      });
    return;
  }
  res.json({ ok: true, deleted: true });
});

app.get("/api/research/monitors", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  res.json({ ok: true, monitors: listKnowledgeMonitors(ownerId) });
});

app.post("/api/research/monitors", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth) {
    if (isSuspiciousBearerHeader(req.headers.authorization)) {
      recordUnauthorizedSettingsAttempt("POST /api/research/monitors", true);
    }
    res.status(403).json({
      ok: false,
      errorCode: "OWNER_REQUIRED",
      error: "Owner verification is required to create scheduled knowledge monitors.",
    });
    return;
  }
  const body = (req.body ?? {}) as {
    topic?: unknown;
    query?: unknown;
    scheduleType?: unknown;
    intervalMinutes?: unknown;
    ownerApproved?: unknown;
  };
  try {
    const monitor = createKnowledgeMonitor(ownerId, {
      topic: String(body.topic || ""),
      query: typeof body.query === "string" ? body.query : undefined,
      scheduleType:
        body.scheduleType === "weekly" || body.scheduleType === "custom_interval"
          ? body.scheduleType
          : "daily",
      intervalMinutes: typeof body.intervalMinutes === "number" ? body.intervalMinutes : undefined,
      ownerApproved: body.ownerApproved === true,
    });
    res.status(201).json({ ok: true, monitor });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code,
      error: custom.message || "Unable to create monitor.",
    });
  }
});

app.patch("/api/research/monitors/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth) {
    if (isSuspiciousBearerHeader(req.headers.authorization)) {
      recordUnauthorizedSettingsAttempt("PATCH /api/research/monitors", true);
    }
    res.status(403).json({
      ok: false,
      errorCode: "OWNER_REQUIRED",
      error: "Owner verification is required to update knowledge monitors.",
    });
    return;
  }
  const action = (req.body as { action?: unknown } | undefined)?.action === "pause" ? "pause" : "resume";
  const monitor = updateKnowledgeMonitorStatus(ownerId, String(req.params.id || ""), action);
  if (!monitor) {
    res.status(404).json({ ok: false, error: "Monitor not found." });
    return;
  }
  res.json({ ok: true, monitor });
});

app.delete("/api/research/monitors/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  if (!hasOwnerAuth) {
    if (isSuspiciousBearerHeader(req.headers.authorization)) {
      recordUnauthorizedSettingsAttempt("DELETE /api/research/monitors", true);
    }
    res.status(403).json({
      ok: false,
      errorCode: "OWNER_REQUIRED",
      error: "Owner verification is required to delete knowledge monitors.",
    });
    return;
  }
  const deleted = deleteKnowledgeMonitor(ownerId, String(req.params.id || ""));
  if (!deleted) {
    res.status(404).json({ ok: false, error: "Monitor not found." });
    return;
  }
  res.json({ ok: true, deleted: true });
});

app.post("/api/research/notifications/:id/read", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const unread = markMonitorAlertRead(ownerId, String(req.params.id || "all"));
  res.json({ ok: true, unread });
});

app.post("/api/assistant/vision", assistantLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    imageDataUrl?: unknown;
    question?: unknown;
    sourceType?: unknown;
    mode?: unknown;
    uiLang?: unknown;
    consent?: unknown;
  };
  if (body.consent !== true) {
    res.status(403).json({
      ok: false,
      error: "Explicit user permission is required before capturing and analyzing a camera or screen frame.",
    });
    return;
  }
  const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
  const sourceType = body.sourceType === "screen" ? "screen" : "camera";
  const mode: AssistantMode = body.mode === "original" ? "original" : "normal";
  const uiLang = body.uiLang === "hi" ? "hi" : "en";
  const question = typeof body.question === "string" ? body.question : "";

  try {
    const ai = getGeminiClient(20_000);
    const result = await analyzeAssistantVisualFrame(ai, {
      imageDataUrl,
      question,
      sourceType,
      mode,
      uiLang,
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ ok: false, errorCode: mapped.errorCode, error: mapped.message });
  }
});

/* ---------------- PHASE 8: Advanced Vision & Visual Intelligence ---------------- */
app.get("/api/vision/dashboard", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, ...getVisionDashboard(ownerId, hasOwnerAuth, getGeminiClient() !== null) });
});

app.post(
  "/api/vision/analyze",
  assistantLimiter,
  uploadJsonParser,
  async (req: Request, res: Response) => {
    const ownerId = resolveMemoryOwner(req);
    if (!ownerId) {
      res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
      return;
    }
    const body = (req.body ?? {}) as {
      imageDataUrl?: unknown;
      question?: unknown;
      sourceType?: unknown;
      analysisMode?: unknown;
      cameraFacing?: unknown;
      mode?: unknown;
      uiLang?: unknown;
      consent?: unknown;
    };
    const sourceType: VisionSourceType =
      body.sourceType === "screen" ||
      body.sourceType === "screenshot" ||
      body.sourceType === "upload"
        ? body.sourceType
        : "camera";
    const analysisMode: VisionAnalysisMode =
      body.analysisMode === "ocr" ||
      body.analysisMode === "ui_understanding" ||
      body.analysisMode === "scene_objects" ||
      body.analysisMode === "qa"
        ? body.analysisMode
        : "general";
    const cameraFacing: CameraFacing | undefined =
      body.cameraFacing === "front" || body.cameraFacing === "rear"
        ? body.cameraFacing
        : undefined;

    try {
      const result = await analyzeVisualAsset(getGeminiClient(25_000), {
        ownerId,
        imageDataUrl: typeof body.imageDataUrl === "string" ? body.imageDataUrl : "",
        question: typeof body.question === "string" ? body.question : undefined,
        sourceType,
        analysisMode,
        cameraFacing,
        mode: body.mode === "original" ? "original" : "normal",
        uiLang: body.uiLang === "hi" ? "hi" : "en",
        consent: body.consent === true,
      });
      res.json({ ok: true, result });
    } catch (err) {
      const custom = err as { status?: number; code?: string; message?: string };
      res.status(custom.status || 502).json({
        ok: false,
        errorCode: custom.code || "VISION_FAILED",
        error: custom.message || "Visual analysis failed.",
      });
    }
  }
);

app.get("/api/vision/memory", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  res.json({ ok: true, memories: listVisualMemories(ownerId, hasOwnerAuth) });
});

app.post("/api/vision/memory", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const body = (req.body ?? {}) as {
    label?: unknown;
    sourceType?: unknown;
    summary?: unknown;
    objects?: unknown;
    scene?: unknown;
    colors?: unknown;
    extractedText?: unknown;
    isPrivate?: unknown;
  };
  if (body.isPrivate === true && !hasOwnerAuth && isSuspiciousBearerHeader(req.headers.authorization)) {
    recordUnauthorizedSettingsAttempt("POST /api/vision/memory (private)", true);
  }
  try {
    const record = saveVisualObservation(
      ownerId,
      {
        label: typeof body.label === "string" ? body.label : undefined,
        sourceType:
          body.sourceType === "camera" ||
          body.sourceType === "screen" ||
          body.sourceType === "screenshot" ||
          body.sourceType === "upload"
            ? body.sourceType
            : "upload",
        summary: typeof body.summary === "string" ? body.summary : "",
        objects: Array.isArray(body.objects) ? body.objects.filter((x): x is string => typeof x === "string") : [],
        scene: typeof body.scene === "string" ? body.scene : "",
        colors: Array.isArray(body.colors) ? body.colors.filter((x): x is string => typeof x === "string") : [],
        extractedText: typeof body.extractedText === "string" ? body.extractedText : "",
        isPrivate: body.isPrivate === true,
      },
      hasOwnerAuth
    );
    res.status(201).json({ ok: true, record });
  } catch (err) {
    const custom = err as { status?: number; code?: string; message?: string };
    res.status(custom.status || 400).json({
      ok: false,
      errorCode: custom.code || "VISUAL_MEMORY_FAILED",
      error: custom.message || "Unable to save visual observation.",
    });
  }
});

app.delete("/api/vision/memory/:id", coreLimiter, (req: Request, res: Response) => {
  const ownerId = resolveMemoryOwner(req);
  if (!ownerId) {
    res.status(400).json({ ok: false, error: "Valid opaque X-Memory-Owner header is required." });
    return;
  }
  const hasOwnerAuth = validateOwnerToken(req.headers.authorization);
  const outcome = deleteVisualMemory(ownerId, String(req.params.id || ""), hasOwnerAuth);
  if (!outcome.deleted) {
    res.status(outcome.reason === "owner_required" ? 403 : 404).json({
      ok: false,
      error:
        outcome.reason === "owner_required"
          ? "Owner verification required to delete a private visual record."
          : "Visual memory record not found.",
    });
    return;
  }
  res.json({ ok: true, deleted: true });
});

app.post("/api/assistant/tts", assistantLimiter, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    text?: unknown;
    mode?: unknown;
    voiceId?: unknown;
    uiLang?: unknown;
    voiceLang?: unknown;
  };
  const text = sanitizeText(body.text, 1400);
  if (!text) {
    res.status(400).json({ ok: false, errorCode: "EMPTY_TEXT", error: "Text is required for speech synthesis." });
    return;
  }
  const mode: AssistantMode = body.mode === "original" ? "original" : "normal";
  const voiceId = typeof body.voiceId === "string" ? body.voiceId.slice(0, 40) : undefined;
  const uiLang: "en" | "hi" = body.uiLang === "hi" ? "hi" : "en";
  const voiceLang =
    body.voiceLang === "hi-IN" || body.voiceLang === "en-IN" ? body.voiceLang : undefined;

  try {
    const audioAi = getGeminiAudioClient();
    const result = await synthesizeAssistantSpeech(audioAi, {
      text,
      mode,
      voiceId,
      uiLang,
      voiceLang,
    });
    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({
      ok: false,
      errorCode: mapped.errorCode,
      error: mapped.message,
    });
  }
});

/* ---------------- Admin Auth Routes (server-verified) ---------------- */
app.get("/api/admin/status", (_req: Request, res: Response) => {
  const envPass = getEnvAdminPasscode();
  const mode = envPass ? "env" : claimedAdminHash ? "claimed" : "unclaimed";
  res.json({ ok: true, mode, configured: mode !== "unclaimed" });
});

app.post("/api/admin/setup", authLimiter, async (req: Request, res: Response) => {
  if (getEnvAdminPasscode() || claimedAdminHash) {
    res.status(409).json({
      ok: false,
      error: "Admin passcode is already configured. Please sign in instead.",
    });
    return;
  }

  const passcode = (req.body as { passcode?: unknown } | undefined)?.passcode;
  if (typeof passcode !== "string" || passcode.length < 8 || passcode.length > 128) {
    res.status(400).json({
      ok: false,
      error: "Admin passcode must be between 8 and 128 characters.",
    });
    return;
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await hashPasscode(passcode, salt);
  claimedAdminSalt = salt;
  claimedAdminHash = hash;

  const token = issueAdminToken();
  res.json({ ok: true, token, mode: "claimed" });
});

app.post("/api/admin/login", authLimiter, async (req: Request, res: Response) => {
  const now = Date.now();
  if (now < adminLockoutUntil) {
    const secs = Math.ceil((adminLockoutUntil - now) / 1000);
    res.status(429).json({
      ok: false,
      error: `Too many failed attempts. Please wait ${secs} seconds.`,
    });
    return;
  }

  const passcode = (req.body as { passcode?: unknown } | undefined)?.passcode;
  if (typeof passcode !== "string" || !passcode) {
    res.status(400).json({ ok: false, error: "Passcode is required." });
    return;
  }

  const envPass = getEnvAdminPasscode();
  let valid = false;

  if (envPass) {
    valid = safeEqualStrings(passcode, envPass);
  } else if (claimedAdminHash && claimedAdminSalt) {
    const candidateHash = await hashPasscode(passcode, claimedAdminSalt);
    valid = safeEqualStrings(candidateHash, claimedAdminHash);
  } else {
    res.status(400).json({
      ok: false,
      error: "No admin passcode has been set up yet. Create one first.",
    });
    return;
  }

  if (!valid) {
    adminFailedAttempts += 1;
    if (adminFailedAttempts >= 3) {
      adminLockoutUntil = Date.now() + 30_000;
      adminFailedAttempts = 0;
      res.status(429).json({
        ok: false,
        error: "3 failed attempts. Sign-in locked for 30 seconds.",
      });
      return;
    }
    res.status(401).json({
      ok: false,
      error: `Invalid passcode (${adminFailedAttempts}/3 attempts).`,
    });
    return;
  }

  adminFailedAttempts = 0;
  const token = issueAdminToken();
  res.json({ ok: true, token });
});

app.get("/api/admin/overview", verifyAdminToken, (_req: Request, res: Response) => {
  const geminiConfigured = getGeminiClient() !== null;
  res.json({
    ok: true,
    geminiConfigured,
    model: PRIMARY_MODEL,
    lastVerifiedLiveAt,
    activeChatSessions: chatSessions.size,
    authMode: getEnvAdminPasscode() ? "env" : "claimed",
    policies: {
      faceIdBlocked: true,
      zeroPiiRetention: true,
      clientKeyExposure: 0,
      serverStoreDisabled: true,
    },
  });
});

app.post("/api/admin/logout", (req: Request, res: Response) => {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    activeAdminTokens.delete(header.slice(7).trim());
  }
  res.json({ ok: true });
});

/* ---------------- Static Frontend / Vite Middleware ---------------- */
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    // In Vite 8 middleware mode, /@vite/client still attempts a WebSocket connect
    // to port 24678 even when hmr/ws are false. Neutralize only the WS auto-connect
    // so CSS injection and all client exports stay genuine without preview WS errors.
    app.get("/@vite/client", async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          "transport.connect(createHMRHandler(handleMessage));",
          "/* HMR WebSocket disabled in single-port preview */"
        );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith("sw.js") || filePath.endsWith("manifest.webmanifest")) {
              res.setHeader("Cache-Control", "no-cache");
            }
          },
        })
      );
      app.use("/api", (_req: Request, res: Response) => {
        res.status(404).json({ ok: false, error: "API endpoint not found." });
      });
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    startAutomationScheduler();
    startResearchMonitorScheduler();
    console.log(`ASURA AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start ASURA AI server:", err);
  process.exit(1);
});
