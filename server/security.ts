import type { NextFunction, Request, Response } from "express";

/* ---------------- Sliding-window IP rate limiter ---------------- */
interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  label: string;
}) {
  const buckets = new Map<string, RateBucket>();
  const MAX_BUCKETS = 2000;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const forwarded = req.headers["x-forwarded-for"];
    const ip =
      (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
      req.ip ||
      req.socket?.remoteAddress ||
      "unknown";

    if (buckets.size > MAX_BUCKETS) {
      for (const [key, b] of buckets.entries()) {
        if (b.timestamps.every((ts) => now - ts > options.windowMs)) {
          buckets.delete(key);
        }
      }
    }

    const bucket = buckets.get(ip) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts <= options.windowMs);

    if (bucket.timestamps.length >= options.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((options.windowMs - (now - bucket.timestamps[0])) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        ok: false,
        errorCode: "APP_RATE_LIMITED",
        error: `Too many requests to ${options.label}. Please retry in ${retryAfterSec}s.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);
    next();
  };
}

/* ---------------- Safe identifier & text validation ---------------- */
export function isValidOpaqueId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(value);
}

export function sanitizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  return trimmed;
}

/* ---------------- Secret pattern guardrail (for memory & RAG ingestion) ---------------- */
export function containsLikelySecret(text: string): boolean {
  const patterns = [
    /\bAIza[0-9A-Za-z_-]{20,}\b/,
    /\bsk-[0-9A-Za-z_-]{20,}\b/,
    /\btvly-[0-9A-Za-z_-]{16,}\b/,
    /\bghp_[0-9A-Za-z]{20,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /-----BEGIN\s+[A-Z ]*PRIVATE KEY-----/i,
    /\bbearer\s+[A-Za-z0-9._-]{20,}\b/i,
    /\b(password|passwd|passcode|pwd)\s*(?:is|[:=])\s*\S+/i,
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret[_-]?key)\s*(?:is|[:=])\s*\S+/i,
    /\bsecret\s*[:=]\s*\S+/i,
    /\b(?:owner\s+)?pin\s*(?:is|[:=]|code\s*(?:is|[:=]))\s*\d{4,12}\b/i,
    /(?:पासवर्ड|पिन|ओटीपी|सीक्रेट)\s*(?:है|[:=])\s*\S+/i,
    /\botp\s*(?:is|[:=])\s*\d{4,8}\b/i,
  ];
  return patterns.some((re) => re.test(text));
}

export function detectSensitiveMemoryContent(text: string): {
  sensitive: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(text)) {
    reasons.push("email address");
  }
  if (/(?:\+?\d[\d\s\-()]{8,14}\d)/.test(text)) {
    reasons.push("phone or ID number");
  }
  if (/\b(address|home address|street|flat no|apartment|पता|घर का पता|एड्रेस)\b/i.test(text)) {
    reasons.push("physical address");
  }
  if (/\b(aadhaar|aadhar|pan card|passport|bank account|ifsc|credit card|debit card|upi|आधार|पैन|बैंक खाता|पासपोर्ट)\b/i.test(text)) {
    reasons.push("financial or government ID");
  }
  if (/\b(medical|diagnosis|medication|disease|blood group|doctor|बीमारी|दवा|इलाज)\b/i.test(text)) {
    reasons.push("health information");
  }
  return { sensitive: reasons.length > 0, reasons };
}

/* ---------------- SSRF-safe public URL validation ---------------- */
export function validateSafePublicUrl(raw: unknown): { ok: true; url: string } | { ok: false; reason: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, reason: "URL cannot be empty." };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "Invalid URL syntax." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: "Only http and https URLs are permitted." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, reason: "Private or local hostnames are blocked." };
  }

  // Block private IPv4 ranges and cloud metadata endpoints
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { ok: false, reason: "Private, loopback, or metadata IP addresses are blocked." };
    }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Embedded credentials inside URLs are blocked." };
  }

  return { ok: true, url: parsed.toString() };
}

/* ---------------- Permission check helper ---------------- */
export type AgentPermission =
  | "web_search"
  | "url_context"
  | "rag_search"
  | "security_scan"
  | "self_verify";

export function filterAllowedPermissions(
  requested: unknown,
  roleAllowed: AgentPermission[]
): AgentPermission[] {
  if (!Array.isArray(requested)) return [...roleAllowed];
  const allowedSet = new Set<string>(roleAllowed);
  return requested.filter((item): item is AgentPermission => typeof item === "string" && allowedSet.has(item));
}
