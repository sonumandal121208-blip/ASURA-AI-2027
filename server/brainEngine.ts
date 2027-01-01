import {
  generateWithAiProviders,
  listAiProviders,
} from "./aiProviders.ts";
import type { AiProviderId, AiTurnMessage } from "./aiProviders.ts";
import { getActiveGpsShareCount } from "./gpsShareStore.ts";
import { lookupIndianNumberIntelligence } from "./indianTelecomIntel.ts";
import {
  buildMemoryContextBlock,
  getContinuitySummary,
  getMemoryState,
  inspectMemorySafety,
  normalizeCategory,
} from "./memoryStore.ts";
import type { MemoryCategory } from "./memoryStore.ts";
import { analyzePublicDomain, analyzePublicIp } from "./networkIntelligence.ts";
import { shouldUseWebResearch } from "./researchEngine.ts";
import { isBraveConfigured, isTavilyConfigured } from "./searchProviders.ts";
import { getGeminiClient } from "./config.ts";
import { getTaskSummaryCounts } from "./taskCenter.ts";
import { runWorldKnowledgeQuery } from "./worldKnowledge.ts";
import { getLatestVisionContext } from "./visionEngine.ts";
import { buildEnabledSkillsContextBlock } from "./skillsEngine.ts";

export type DetectedLanguage = "hi" | "hinglish" | "en";

export type AsuraToolId =
  | "conversation"
  | "voice_assistant"
  | "gps_intel"
  | "network_intel"
  | "dns_security"
  | "knowledge_rag"
  | "web_research"
  | "vision_intel"
  | "task_planner"
  | "memory_manager"
  | "link_safety"
  | "android_companion";

export interface PersonalityBehaviorConfig {
  verbosity: "concise" | "balanced" | "detailed";
  warmth: "gentle" | "balanced" | "bold";
  languagePreference: "auto" | "hi" | "en" | "hinglish";
  followUpStyle: "minimal_questions" | "balanced" | "confirm_before_action";
}

export const DEFAULT_PERSONALITY_CONFIG: PersonalityBehaviorConfig = {
  verbosity: "balanced",
  warmth: "balanced",
  languagePreference: "auto",
  followUpStyle: "minimal_questions",
};

export interface ToolExecutionReport {
  toolId: AsuraToolId;
  label: string;
  status: "executed_live" | "routed_info" | "owner_required" | "unavailable" | "blocked_privacy";
  summary: string;
  data?: Record<string, unknown>;
}

export interface MemoryProposal {
  content: string;
  category: MemoryCategory;
  blockedSecret: boolean;
  sensitive: boolean;
  reasons: string[];
  requiresPermission: boolean;
}

export interface GeneratedPlan {
  title: string;
  goal: string;
  decisionSummary: string;
  missingInfo: string[];
  steps: Array<{
    title: string;
    module: string;
    requiresConfirmation: boolean;
    requiresOwner: boolean;
    note?: string;
  }>;
  providerUsed: string | null;
  modelUsed: string | null;
  liveAi: boolean;
  fallbackNote?: string;
}

export interface BrainToolDescriptor {
  id: AsuraToolId;
  label: string;
  status: "live" | "preview_only" | "owner_gated";
  description: string;
}

export function listConnectedBrainTools(): BrainToolDescriptor[] {
  return [
    {
      id: "voice_assistant",
      label: "Voice & Persona Engine",
      status: "live",
      description: "Hindi/English/Hinglish voice chats, Normal Mode & Original Form, 8 voices, 11 emotions.",
    },
    {
      id: "network_intel",
      label: "Network Intelligence (IP / ASN / ISP)",
      status: "live",
      description: "Public IP geolocation, reverse DNS, ASN routing, and proxy/VPN indicators.",
    },
    {
      id: "dns_security",
      label: "DNS & Domain Security",
      status: "live",
      description: "Live A/AAAA/MX/NS/TXT/SPF/DMARC/CAA records and RDAP registration posture.",
    },
    {
      id: "gps_intel",
      label: "GPS & Telecom Circle Intel",
      status: "live",
      description: `Consent-based live GPS shares (${getActiveGpsShareCount()} active) and historical Indian 4-digit prefix circle lookup.`,
    },
    {
      id: "memory_manager",
      label: "Smart Consent Memory",
      status: "live",
      description: "User-approved preferences, goals & project context with secret/PIN blocking.",
    },
    {
      id: "task_planner",
      label: "Reasoning & Task Center",
      status: "live",
      description: "Multi-step planning, pause/resume/cancel lifecycle, and confirmation gates.",
    },
    {
      id: "knowledge_rag",
      label: "Knowledge Library (RAG)",
      status: "live",
      description: "Upload PDF, DOCX, TXT, MD, CSV & JSON docs and answer with grounded [DOC-#] citations.",
    },
    {
      id: "web_research",
      label: "Web Research & Fact-Check",
      status: isTavilyConfigured() || isBraveConfigured() ? "live" : "preview_only",
      description:
        isTavilyConfigured() || isBraveConfigured()
          ? "Live web search, source reliability evaluation, and multi-source claim verification."
          : "Requires TAVILY_API_KEY or BRAVE_SEARCH_API_KEY in Settings > Secrets for live web search.",
    },
    {
      id: "vision_intel",
      label: "Vision & OCR Intelligence",
      status: getGeminiClient() ? "live" : "preview_only",
      description: "Consented camera frames, screenshots, photo uploads, UI understanding & Hindi/English OCR.",
    },
    {
      id: "link_safety",
      label: "Link Safety Scanner",
      status: "live",
      description: "Dedicated phishing and suspicious URL analyzer module.",
    },
    {
      id: "android_companion",
      label: "Android Companion Bridge",
      status: "preview_only",
      description: "Kotlin source ready in /android-companion/; requires Android Studio build and real phone test.",
    },
  ];
}

/* ---------------- Language Detection (Hindi / Hinglish / English) ---------------- */
const HINGLISH_MARKERS =
  /\b(kya|kaise|kaisa|kaisi|mera|meri|mere|tum|aap|aapka|karo|karna|karna hai|batao|bata|samjhao|yaad|rakhna|rakho|bhai|yaar|dost|nahi|haan|han|theek|thik|abhi|aaj|kal|mujhe|hume|humara|chahiye|dekh|sun|suno|kholo|banao|plan|madad|kaam|kitna|kitni|kahan|kyun|kyu|apna|apne|asli|roop|mein|me|hai|hain|ho|hun|hoon|tha|thi|ke|ka|ki|ko|se|par|pe|bhi|aur|lekin|agar|toh|matlab)\b/i;

export function detectLanguageStyle(text: string, fallback: "en" | "hi" = "en"): DetectedLanguage {
  if (/[\u0900-\u097F]/.test(text)) {
    return "hi";
  }
  const matches = text.match(new RegExp(HINGLISH_MARKERS.source, "gi"));
  if (matches && matches.length >= 2) {
    return "hinglish";
  }
  if (matches && matches.length === 1 && /\b(yaad|batao|kholo|karo|samjhao|mera|meri|aap|mujhe|nahi|haan|kya|kaise)\b/i.test(text)) {
    return "hinglish";
  }
  return fallback === "hi" && text.trim().length < 6 ? "hi" : "en";
}

/* ---------------- Safe Memory Proposal Extractor ---------------- */
export function detectMemoryProposal(text: string): MemoryProposal | null {
  const trimmed = text.trim();
  const patterns = [
    /(?:remember\s+that|save\s+(?:this\s+)?to\s+memory[:\s]+|please\s+remember[:\s]+)(.+)/i,
    /(?:yaad\s+rakhna(?:\s+ki)?|yaad\s+rakho(?:\s+ki)?|memory\s+mein?\s+save\s+karo[:\s]*)(.+)/i,
    /(?:याद\s+रखना(?:\s+कि)?|याद\s+रखो(?:\s+कि)?)\s*(.+)/,
  ];
  let extracted = "";
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) {
      extracted = m[1].trim().replace(/[.!?।]+$/, "").slice(0, 400);
      break;
    }
  }
  if (!extracted || extracted.length < 3) return null;

  let category: MemoryCategory = "conversation_context";
  if (/\b(voice|persona|tone|avatar|theme|emotion|awaz|आवाज़)\b/i.test(extracted)) {
    category = "voice_persona_prefs";
  } else if (/\b(phone|android|laptop|desktop|battery|screen|device|mobile)\b/i.test(extracted)) {
    category = "device_preferences";
  } else if (/\b(routine|every day|daily|reminder|alarm|schedule|subah|raat|रोज़)\b/i.test(extracted)) {
    category = "tasks_routines";
  } else if (/\b(prefer|like|always|language|pasand|hindi|hinglish|english)\b/i.test(extracted)) {
    category = "owner_preferences";
  } else if (/\b(project|app|build|asura|working on|goal|target|plan|banao|बना रहा|प्रोजेक्ट|लक्ष्य|सीखना)\b/i.test(extracted)) {
    category = "projects_goals";
  }

  const safety = inspectMemorySafety(extracted);
  return {
    content: extracted,
    category: normalizeCategory(category),
    blockedSecret: safety.blockedSecret,
    sensitive: safety.sensitive,
    reasons: safety.reasons,
    requiresPermission: true,
  };
}

function isFollowUpContinuityQuery(message: string): boolean {
  return /^(continue|next|go on|keep going|resume|proceed|where did we stop\??|what(?:'s| is) next\??|last step\??|aage badho|aage|kahan ruke the\??|आगे बढ़ो|आगे|कहाँ रुके थे\??|अगला कदम)\b/i.test(
    message.trim()
  );
}

/* ---------------- Entity Extractors for Real Tool Calls ---------------- */
function extractPublicIpv4(text: string): string | null {
  const m = text.match(/\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/);
  return m ? m[1] : null;
}

function extractDomain(text: string): string | null {
  // Ignore raw emails and IP addresses
  const cleaned = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, " ");
  const m = cleaned.match(/\b([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z]{2,24})+)\b/);
  if (!m) return null;
  const candidate = m[1].toLowerCase();
  if (/^(?:e\.g|i\.e|vs|etc)\./.test(candidate)) return null;
  return candidate;
}

function extractIndianMobile(text: string): string | null {
  const m = text.match(/(?:\+91[\s-]?)?\b([6-9]\d{9})\b/);
  return m ? m[1] : null;
}

export function selectBrainTool(message: string): AsuraToolId {
  const lower = message.toLowerCase();
  if (/(remember\s+that|save\s+to\s+memory|yaad\s+rakhna|yaad\s+rakho|याद\s+रखना)/i.test(message) || isFollowUpContinuityQuery(message)) {
    return "memory_manager";
  }
  if (/(dns|spf|dmarc|mx record|nameserver|whois|rdap|domain\s+(?:check|scan|security|info)|डोमेन)/i.test(message)) {
    return "dns_security";
  }
  if (extractPublicIpv4(message) || /\b(ip lookup|asn|isp|reverse dns|ptr|subnet|network intel|check ip|ip address)\b/i.test(lower)) {
    return "network_intel";
  }
  if (/(gps|location|track|where is|circle|telecom|sim operator|लोकेशन|ट्रैक|कहाँ है|मोबाइल नंबर)/i.test(message)) {
    return "gps_intel";
  }
  if (/(phishing|scam link|suspicious url|safe link|malicious link|फिशिंग|संदिग्ध लिंक)/i.test(message)) {
    return "link_safety";
  }
  if (/(uploaded doc|knowledge base|rag|document search|my notes|मेरे दस्तावेज़)/i.test(message)) {
    return "knowledge_rag";
  }
  if (/(step[- ]by[- ]step|roadmap|plan\s+(?:my|a|for|this)|break down|multi[- ]step|workflow|schedule|task list|योजना|रोडमैप|स्टेप बाय स्टेप)/i.test(message)) {
    return "task_planner";
  }
  if (/(open\s+(?:youtube|whatsapp|chrome|maps|camera|settings)|set\s+alarm|call\s+\d|battery|wake word|android|अलार्म|कॉल|बैटरी)/i.test(lower)) {
    return "android_companion";
  }
  if (/(voice|persona|emotion|original form|normal mode|apne asli roop|hello asura|आवाज़)/i.test(lower)) {
    return "voice_assistant";
  }
  if (
    /(this image|uploaded image|last image|screenshot|camera frame|ocr|what(?:'s| is) on (?:my )?screen|what did you see|photo|फोटो|छवि|तस्वीर|स्क्रीन पर|कैमरे में|टेक्स्ट पढ़ो)/i.test(
      message
    )
  ) {
    return "vision_intel";
  }
  if (shouldUseWebResearch(message).needed) {
    return "web_research";
  }
  return "conversation";
}

/* ---------------- Execute Safe Read-Only Tools Directly ---------------- */
async function runSafeToolForRequest(
  toolId: AsuraToolId,
  message: string,
  hasOwnerAuth: boolean,
  ownerId?: string | null
): Promise<ToolExecutionReport | null> {
  if (toolId === "network_intel") {
    const ip = extractPublicIpv4(message);
    if (ip) {
      const report = await analyzePublicIp(ip);
      if ("ok" in report && report.ok) {
        const city = report.geolocation?.city || "Unknown city";
        const country = report.geolocation?.country || "Unknown country";
        const isp = report.geolocation?.isp || "Unknown ISP";
        const proxySignal =
          report.proxyVpn.isProxy === true || report.proxyVpn.isVpn === true
            ? "Proxy/VPN detected"
            : report.proxyVpn.available
              ? "No proxy/VPN signal"
              : "Unavailable";
        return {
          toolId,
          label: `Network Intelligence (${ip})`,
          status: "executed_live",
          summary: `Live public IP lookup for ${ip}: ${city}, ${country} · ISP: ${isp} · ${proxySignal} (ISP hub estimate only, never GPS).`,
          data: {
            ip: report.ip,
            city,
            country,
            isp,
            asns: report.routing.asns,
            isProxy: report.proxyVpn.isProxy,
            isVpn: report.proxyVpn.isVpn,
            confidenceScore: report.confidenceScore,
          },
        };
      }
      return {
        toolId,
        label: `Network Intelligence (${ip})`,
        status: "blocked_privacy",
        summary: "error" in report ? report.error : "Private or invalid IP address cannot be queried publicly.",
      };
    }
    return {
      toolId,
      label: "Network Intelligence Module",
      status: "routed_info",
      summary: "Ready for live public IP, ASN, ISP, and reverse DNS lookups. Share a public IPv4 address (or open the Network Intel tab).",
    };
  }

  if (toolId === "dns_security") {
    const domain = extractDomain(message);
    if (domain) {
      const report = await analyzePublicDomain(domain);
      if ("ok" in report && report.ok) {
        return {
          toolId,
          label: `DNS Security (${domain})`,
          status: "executed_live",
          summary: `Live DNS audit for ${domain}: A=${report.dns.a.length}, MX=${report.dns.mx.length}, SPF=${report.dns.spfCheck.status}, DMARC=${report.dns.dmarcCheck.status}, CAA=${report.dns.caaCheck.status} · Risk: ${report.security.levelLabel}.`,
          data: {
            domain: report.domain,
            aCount: report.dns.a.length,
            mxCount: report.dns.mx.length,
            spfStatus: report.dns.spfCheck.status,
            dmarcStatus: report.dns.dmarcCheck.status,
            caaStatus: report.dns.caaCheck.status,
            riskScore: report.security.riskScore,
          },
        };
      }
      return {
        toolId,
        label: `DNS Security (${domain})`,
        status: "unavailable",
        summary: "error" in report ? report.error : "Unable to inspect that domain right now.",
      };
    }
    return {
      toolId,
      label: "DNS Security Module",
      status: "routed_info",
      summary: "Ready to run live A, AAAA, MX, NS, SPF, DMARC, CAA, and RDAP checks. Provide a public domain name (e.g., example.com).",
    };
  }

  if (toolId === "gps_intel") {
    const phone = extractIndianMobile(message);
    if (phone) {
      const intel = await lookupIndianNumberIntelligence(phone, true);
      if (intel.lookupPerformed && intel.originalCircle) {
        return {
          toolId,
          label: "Telecom Circle Intel (Privacy-Safe)",
          status: "executed_live",
          summary: `Historical 4-digit prefix allocation only (NOT live GPS due to MNP): ${intel.originalCircle} · Operators: ${intel.originalOperators.join(", ") || "Unknown"}. Only the non-identifying first 4 digits were queried.`,
          data: {
            prefix4: intel.validation.prefix4,
            originalCircle: intel.originalCircle,
            originalOperators: intel.originalOperators,
            mnpCaveat: true,
          },
        };
      }
      return {
        toolId,
        label: "Telecom Circle Intel",
        status: "routed_info",
        summary: "Silent tracking is never performed. Only historical 4-digit telecom circle allocation is available for Indian mobile numbers.",
      };
    }
    return {
      toolId,
      label: "GPS Live Sharing (Consent-Only)",
      status: hasOwnerAuth ? "routed_info" : "owner_required",
      summary: `ASURA never tracks devices secretly. Consent-based live GPS sharing has ${getActiveGpsShareCount()} active session(s) in the GPS Intelligence tab.`,
    };
  }

  if (toolId === "android_companion") {
    return {
      toolId,
      label: "Android Companion Bridge",
      status: "unavailable",
      summary: "Native phone actions (apps, alarms, ACTION_DIAL calls, BatteryManager, wake word) require installing the Kotlin app from /android-companion/ on a physical Android device.",
    };
  }

  if (toolId === "link_safety") {
    return {
      toolId,
      label: "Link Safety Scanner",
      status: "routed_info",
      summary: "Open the Link Safety tab to inspect suspicious URLs safely without visiting them.",
    };
  }

  if (toolId === "knowledge_rag") {
    return {
      toolId,
      label: "Knowledge Library (RAG)",
      status: "routed_info",
      summary: "Upload PDF, DOCX, TXT, MD, CSV, or JSON files in the Research & Library tab for cited Q&A.",
    };
  }

  if (toolId === "web_research") {
    const hasSearchKey = isTavilyConfigured() || isBraveConfigured();
    if (!hasSearchKey) {
      return {
        toolId,
        label: "Web Research Engine",
        status: "unavailable",
        summary:
          "Live web search is not configured yet. Add TAVILY_API_KEY or BRAVE_SEARCH_API_KEY in Settings > Secrets to verify current facts with live citations.",
      };
    }
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return {
          toolId,
          label: "Web Research Engine",
          status: "unavailable",
          summary: "Gemini synthesis client is not configured right now.",
        };
      }
      const res = await runWorldKnowledgeQuery(ai, {
        query: message,
        provider: "auto",
        uiLang: /[\u0900-\u097F]/.test(message) ? "hi" : "en",
      });
      const sourceLines = res.sources
        .slice(0, 4)
        .map((s, idx) => `[${idx + 1}] ${s.title || s.url} (${s.url})`)
        .join("; ");
      return {
        toolId,
        label: `Web Research (${res.providerUsed})`,
        status: "executed_live",
        summary: `Live research findings: ${res.answer.slice(0, 500)}${sourceLines ? ` | Sources: ${sourceLines}` : ""}`,
        data: {
          providerUsed: res.providerUsed,
          sourceCount: res.sources.length,
          sources: res.sources.slice(0, 5),
        },
      };
    } catch (err) {
      return {
        toolId,
        label: "Web Research Engine",
        status: "unavailable",
        summary: `Live web search failed: ${err instanceof Error ? err.message.slice(0, 140) : "provider error"}.`,
      };
    }
  }

  if (toolId === "vision_intel") {
    const latest = getLatestVisionContext(ownerId);
    if (!latest) {
      return {
        toolId,
        label: "Vision & OCR Intelligence",
        status: "routed_info",
        summary: "No approved image, camera frame, or screenshot has been analyzed yet. Open the Vision & Actions tab to upload an image or capture a consented frame.",
      };
    }
    const textPart = latest.extractedText ? ` | OCR Text: ${latest.extractedText.slice(0, 450)}` : "";
    const objPart = latest.objects.length ? ` | Visible Objects: ${latest.objects.slice(0, 8).join(", ")}` : "";
    return {
      toolId,
      label: `Vision Context (${latest.sourceType})`,
      status: "executed_live",
      summary: `Latest approved ${latest.sourceType} observation: ${latest.summary}${objPart}${textPart}`,
      data: {
        visionId: latest.id,
        sourceType: latest.sourceType,
        scene: latest.scene,
        ocrLanguages: latest.ocrLanguages,
      },
    };
  }

  if (toolId === "memory_manager") {
    const continuity = getContinuitySummary(ownerId, hasOwnerAuth);
    if (isFollowUpContinuityQuery(message)) {
      if (continuity?.activeProject) {
        const p = continuity.activeProject;
        return {
          toolId,
          label: `Project Continuity (${p.name})`,
          status: "executed_live",
          summary: `Active project "${p.name}" (${p.status}) — Last confirmed step: "${p.lastConfirmedStep || "Not yet recorded"}"${
            p.nextSuggestedStep ? ` | Next suggested step: "${p.nextSuggestedStep}"` : ""
          }.`,
          data: { projectKey: p.projectKey, status: p.status },
        };
      }
      if (continuity && continuity.unfinishedProjects.length > 0) {
        const list = continuity.unfinishedProjects
          .slice(0, 3)
          .map((p) => `${p.name} (${p.status}): ${p.lastConfirmedStep || "No step recorded"}`)
          .join(" | ");
        return {
          toolId,
          label: "Unfinished Projects Recall",
          status: "executed_live",
          summary: `Unfinished tracked project(s): ${list}`,
        };
      }
      return {
        toolId,
        label: "Context Continuity",
        status: "routed_info",
        summary: "No active project checkpoint is saved yet. Add one in the Memory Center tab so ASURA knows exactly where you stopped.",
      };
    }
  }

  return null;
}

/* ---------------- Personality + Context Prompt Builder ---------------- */
export function buildPersonalityDirective(
  mode: "normal" | "original",
  behavior: PersonalityBehaviorConfig,
  detectedLang: DetectedLanguage
): string {
  const modeRule =
    mode === "original"
      ? "Active Persona: ASURA Original Form — powerful, calm, protective dark guardian with authoritative presence (strictly defensive, never harmful or threatening)."
      : "Active Persona: ASURA Normal Mode — warm, affectionate, intelligent companion who cares deeply about the user.";

  const verbosityRule =
    behavior.verbosity === "concise"
      ? "Keep answers crisp and short (2–4 sentences unless a plan is explicitly requested)."
      : behavior.verbosity === "detailed"
        ? "Provide thorough, well-structured explanations with practical examples."
        : "Use balanced clarity — concise first, then helpful structured details when valuable.";

  const warmthRule =
    behavior.warmth === "gentle"
      ? "Tone: gentle, reassuring, and supportive."
      : behavior.warmth === "bold"
        ? "Tone: confident, sharp, direct, and decisive."
        : "Tone: naturally warm, calm, and intelligent.";

  const langChoice = behavior.languagePreference === "auto" ? detectedLang : behavior.languagePreference;
  const langRule =
    langChoice === "hi"
      ? "Respond in natural Hindi (Devanagari script)."
      : langChoice === "hinglish"
        ? "Respond in natural, conversational Hinglish (Roman script mixing Hindi and English smoothly)."
        : "Respond in clear natural English.";

  const followUpRule =
    behavior.followUpStyle === "minimal_questions"
      ? "Do NOT repeat questions if the required information is already in conversation history or saved memories. Ask a follow-up question ONLY when essential information is genuinely missing."
      : behavior.followUpStyle === "confirm_before_action"
        ? "Always summarize the proposed step clearly and ask confirmation before any external or sensitive action."
        : "Ask concise follow-ups only when helpful.";

  return [modeRule, verbosityRule, warmthRule, langRule, followUpRule].join(" ");
}

/* ---------------- Build Brain Status Summary ---------------- */
export function getBrainSystemStatus(ownerId: string | null) {
  const providers = listAiProviders();
  const memory = ownerId ? getMemoryState(ownerId) : { consentGranted: false, items: [] };
  const tasks = ownerId ? getTaskSummaryCounts(ownerId) : { total: 0, active: 0, paused: 0, completed: 0 };
  return {
    providers,
    tools: listConnectedBrainTools(),
    memory: {
      consentGranted: memory.consentGranted,
      count: memory.items.length,
    },
    tasks,
    anyProviderConfigured: providers.some((p) => p.configured),
  };
}

/* ---------------- Structured Goal Planner ---------------- */
const PLAN_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short clear plan title (max 80 chars)." },
    decisionSummary: {
      type: "string",
      description: "Clear user-facing explanation of why these steps and modules were chosen (no hidden chain-of-thought).",
    },
    missingInfo: {
      type: "array",
      items: { type: "string" },
      description: "Only truly missing details not already in memory or conversation history. Empty array if nothing missing.",
    },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          module: {
            type: "string",
            description: "One of: conversation, voice_assistant, gps_intel, network_intel, dns_security, knowledge_rag, task_planner, memory_manager, link_safety, android_companion",
          },
          requiresConfirmation: { type: "boolean" },
          requiresOwner: { type: "boolean" },
          note: { type: "string" },
        },
        required: ["title", "module", "requiresConfirmation", "requiresOwner"],
      },
    },
  },
  required: ["title", "decisionSummary", "missingInfo", "steps"],
};

export async function generateExecutionPlan(options: {
  goal: string;
  history?: AiTurnMessage[];
  ownerId?: string | null;
  uiLang: "en" | "hi";
  mode: "normal" | "original";
  preferredProvider?: AiProviderId | "auto";
  behavior?: Partial<PersonalityBehaviorConfig>;
}): Promise<GeneratedPlan> {
  const detectedLang = detectLanguageStyle(options.goal, options.uiLang);
  const memoryBlock = buildMemoryContextBlock(options.ownerId);
  const behavior: PersonalityBehaviorConfig = { ...DEFAULT_PERSONALITY_CONFIG, ...options.behavior };
  const personality = buildPersonalityDirective(options.mode, behavior, detectedLang);

  const systemInstruction = [
    "You are ASURA AI's Strategic Planner.",
    personality,
    "Break the user's goal into 3–6 practical, ordered, concrete steps.",
    "Assign each step to the most suitable existing ASURA module: conversation, voice_assistant, gps_intel, network_intel, dns_security, knowledge_rag, task_planner, memory_manager, link_safety, android_companion.",
    "Mark requiresConfirmation=true for any external action, call, message, share, or system change.",
    "Mark requiresOwner=true for security settings, owner verification, or admin actions.",
    "Provide a clear, plain-language decisionSummary explaining the plan choice (do NOT include private internal scratchpad thoughts).",
    "In missingInfo, include ONLY essential details not already provided in history or saved memories.",
    memoryBlock,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const res = await generateWithAiProviders({
      prompt: `Create an actionable execution plan for this goal:\n${options.goal}`,
      history: options.history,
      systemInstruction,
      task: "reasoning",
      preference: "balanced",
      preferredProvider: options.preferredProvider ?? "auto",
      jsonSchema: PLAN_JSON_SCHEMA,
      timeoutMs: 18_000,
    });

    const parsed = JSON.parse(res.text) as Partial<GeneratedPlan>;
    const cleanSteps = Array.isArray(parsed.steps)
      ? parsed.steps
          .filter((s) => s && typeof s.title === "string" && s.title.trim().length > 0)
          .slice(0, 8)
          .map((s) => ({
            title: s.title.trim().slice(0, 180),
            module: String(s.module || "task_planner").slice(0, 40),
            requiresConfirmation: Boolean(s.requiresConfirmation),
            requiresOwner: Boolean(s.requiresOwner),
            note: typeof s.note === "string" ? s.note.trim().slice(0, 220) : undefined,
          }))
      : [];

    if (cleanSteps.length === 0) {
      throw new Error("Planner returned no valid steps.");
    }

    return {
      title: (parsed.title || options.goal.slice(0, 60)).trim().slice(0, 140),
      goal: options.goal.trim().slice(0, 500),
      decisionSummary: (parsed.decisionSummary || "Structured plan created for your goal.").trim().slice(0, 400),
      missingInfo: Array.isArray(parsed.missingInfo)
        ? parsed.missingInfo.filter((q): q is string => typeof q === "string" && q.trim().length > 0).slice(0, 4)
        : [],
      steps: cleanSteps,
      providerUsed: res.provider,
      modelUsed: res.modelUsed,
      liveAi: true,
      fallbackNote: res.fallbackNote,
    };
  } catch (err) {
    // Honest fallback notice — never fabricate AI output as live
    const reason = err instanceof Error ? err.message : "AI planner unavailable right now.";
    const isHi = detectedLang === "hi";
    return {
      title: options.goal.slice(0, 80),
      goal: options.goal.trim().slice(0, 500),
      decisionSummary: isHi
        ? `लाइव AI प्लानर अभी अनुपलब्ध है (${reason})। यह एक बेसिक 3-चरणीय कार्य ढाँचा है जिसे आप Task Center में संपादित कर सकते हैं।`
        : `Live AI planner is temporarily unavailable (${reason}). Here is a basic 3-step template you can edit or retry shortly.`,
      missingInfo: [],
      steps: [
        {
          title: isHi ? "लक्ष्य और आवश्यक इनपुट स्पष्ट करें" : "Clarify goal and required inputs",
          module: "conversation",
          requiresConfirmation: false,
          requiresOwner: false,
        },
        {
          title: isHi ? "संबंधित ASURA मॉड्यूल चुनकर जांच करें" : "Run the appropriate ASURA module",
          module: selectBrainTool(options.goal),
          requiresConfirmation: true,
          requiresOwner: false,
        },
        {
          title: isHi ? "परिणाम सत्यापित करें और अगला कदम तय करें" : "Review results and confirm next action",
          module: "task_planner",
          requiresConfirmation: false,
          requiresOwner: false,
        },
      ],
      providerUsed: null,
      modelUsed: null,
      liveAi: false,
      fallbackNote: reason,
    };
  }
}

/* ---------------- Main Advanced Conversation Brain Turn ---------------- */
export async function runBrainConversation(options: {
  message: string;
  history: AiTurnMessage[];
  ownerId?: string | null;
  hasOwnerAuth: boolean;
  mode: "normal" | "original";
  uiLang: "en" | "hi";
  preferredProvider?: AiProviderId | "auto";
  behavior?: Partial<PersonalityBehaviorConfig>;
}) {
  const detectedLanguage = detectLanguageStyle(options.message, options.uiLang);
  const selectedTool = selectBrainTool(options.message);
  const memoryProposal = detectMemoryProposal(options.message);
  const toolReport = await runSafeToolForRequest(selectedTool, options.message, options.hasOwnerAuth, options.ownerId);
  const memoryBlock = buildMemoryContextBlock(options.ownerId, 15, options.message, options.hasOwnerAuth);
  const skillsBlock = buildEnabledSkillsContextBlock(options.ownerId);
  const behavior: PersonalityBehaviorConfig = { ...DEFAULT_PERSONALITY_CONFIG, ...options.behavior };
  const personality = buildPersonalityDirective(options.mode, behavior, detectedLanguage);

  const shouldOfferPlan = selectedTool === "task_planner";

  const systemInstruction = [
    "You are ASURA AI — Phase 5 Advanced Brain & Intelligence Engine.",
    personality,
    "Honesty Rules: Never pretend unavailable Android device controls, silent GPS tracking, or unexecuted actions succeeded. Never ask for or repeat passwords, PINs, OTPs, or API keys. Never expose hidden internal reasoning — give a concise, clear explanation of your recommendation when helpful.",
    "Available Connected Modules: Voice Assistant, Network Intel (IP/ASN), DNS Security, GPS Live Sharing (consent-only) & Telecom Circle (4-digit prefix only), Link Safety Scanner, Knowledge Library (PDF/DOCX/TXT/MD/CSV/JSON RAG), Web Research & Fact-Check Engine, Smart Consent Memory, Task Center, Automation Engine, Android Companion (preview only until APK installed).",
    toolReport
      ? `Tool Result (${toolReport.label} | ${toolReport.status}): ${toolReport.summary}`
      : "",
    memoryProposal
      ? memoryProposal.blockedSecret
        ? "IMPORTANT: The user asked to remember something that looks like a password, PIN, OTP, or API key. Politely refuse to store it for safety."
        : memoryProposal.sensitive
          ? `IMPORTANT: The user asked to remember sensitive information (${memoryProposal.reasons.join(", ")}). Tell them you will ask for explicit confirmation before saving it.`
          : "IMPORTANT: The user asked to save a memory. Confirm that a Save Memory prompt is ready for their approval (do not claim it is already saved without their tap)."
      : "",
    memoryBlock,
    skillsBlock,
  ]
    .filter(Boolean)
    .join("\n\n");

  let reply = "";
  let liveAi = false;
  let providerUsed: string | null = null;
  let modelUsed: string | null = null;
  let latencyMs = 0;
  let usedFallback = false;
  let fallbackNote: string | undefined;

  try {
    const aiRes = await generateWithAiProviders({
      prompt: options.message,
      history: options.history,
      systemInstruction,
      task: selectedTool === "task_planner" ? "reasoning" : "chat",
      preference: selectedTool === "task_planner" ? "balanced" : "fast",
      preferredProvider: options.preferredProvider ?? "auto",
      timeoutMs: 16_000,
    });
    reply = aiRes.text;
    liveAi = true;
    providerUsed = aiRes.provider;
    modelUsed = aiRes.modelUsed;
    latencyMs = aiRes.latencyMs;
    usedFallback = aiRes.usedFallback;
    fallbackNote = aiRes.fallbackNote;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI provider temporarily unavailable.";
    fallbackNote = msg;
    if (toolReport) {
      reply =
        detectedLanguage === "hi"
          ? `${toolReport.summary}\n\n(लाइव AI व्याख्या अभी उपलब्ध नहीं है: ${msg})`
          : `${toolReport.summary}\n\n(Live AI commentary is temporarily unavailable: ${msg})`;
    } else if (memoryProposal?.blockedSecret) {
      reply =
        detectedLanguage === "hi"
          ? "सुरक्षा के लिए मैं पासवर्ड, PIN, OTP या API कुंजी मेमोरी में सहेज नहीं सकता।"
          : "For your safety, I cannot save passwords, PINs, OTPs, or API keys in memory.";
    } else {
      reply =
        detectedLanguage === "hi"
          ? `अभी AI सेवा से जवाब नहीं मिल सका (${msg})। कृपया कुछ क्षण बाद पुनः प्रयास करें।`
          : `I couldn't reach the AI provider right now (${msg}). Please retry in a moment.`;
    }
  }

  return {
    ok: true as const,
    reply,
    detectedLanguage,
    selectedTool,
    toolReport,
    memoryProposal,
    suggestPlan: shouldOfferPlan,
    liveAi,
    providerUsed,
    modelUsed,
    latencyMs,
    usedFallback,
    fallbackNote,
  };
}
