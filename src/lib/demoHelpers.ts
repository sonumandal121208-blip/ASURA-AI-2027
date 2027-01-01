import type { Language, ModerationFlag, UrlAnalysisResult, UrlFinding } from "../types";

export function generateDemoReply(text: string, lang: Language): string {
  const q = text.toLowerCase();
  const hi = lang === "hi";

  if (q.includes("password") || q.includes("api key") || q.includes("secret") || q.includes("पासवर्ड")) {
    return hi
      ? "गोपनीयता नियम: ASURA AI कभी भी पासवर्ड, OTP या API कुंजी पूछता या उजागर नहीं करता।"
      : "Security Policy: ASURA AI never asks for, stores, or exposes passwords, OTPs, or API keys.";
  }
  if (q.includes("identify") || q.includes("person") || q.includes("face") || q.includes("व्यक्ति") || q.includes("चेहरा")) {
    return hi
      ? "क्षमा करें, गोपनीयता-प्रथम नीति के तहत मैं किसी भी फोटो या वीडियो से निजी व्यक्ति की पहचान नहीं कर सकता।"
      : "Privacy Safeguard: Under our privacy-first policy, ASURA AI never identifies private individuals from photographs or videos.";
  }
  if (q.includes("link") || q.includes("fake") || q.includes("phishing") || q.includes("लिंक") || q.includes("धोखा")) {
    return hi
      ? "नकली लिंक से बचने के लिए HTTPS जांचें, जल्दबाज़ी वाले KYC/इनाम संदेशों पर भरोसा न करें और खोलने से पहले 'लिंक सुरक्षा' मॉड्यूल में URL जांचें।"
      : "Safety Tip: Always check for HTTPS, avoid urgent KYC or prize links, and inspect unfamiliar URLs in the Link Safety module before opening them.";
  }
  if (q.includes("what can") || q.includes("asura") || q.includes("क्या कर")) {
    return hi
      ? "[डेमो उत्तर] ASURA AI में 6 मॉड्यूल हैं: एआई चैट, OCR इमेज जांच, वॉइस/वीडियो, लिंक सुरक्षा, कंटेंट मॉडरेशन और सुरक्षित एडमिन डैशबोर्ड।"
      : "[Demo Reply] ASURA AI includes 6 modules: AI Chat, Image & OCR inspection, Voice & Video tools, Link Safety Checker, Content Moderation, and a protected Admin Dashboard.";
  }
  return hi
    ? `[डेमो उत्तर] मैंने आपका संदेश "${text}" प्राप्त किया। यह उत्तर ऑफ़लाइन स्थानीय नियमों से दिया गया है।`
    : `[Demo Reply] Received "${text}". This response was generated locally in offline Demo mode.`;
}

export function analyzeUrlHeuristics(raw: string): UrlAnalysisResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
  } catch {
    return null;
  }

  const findings: UrlFinding[] = [];
  let riskScore = 0;
  const host = parsed.hostname.toLowerCase();
  const full = parsed.href.toLowerCase();

  if (parsed.protocol !== "https:") {
    riskScore += 30;
    findings.push({ level: "warn", text: "Uses unencrypted HTTP instead of HTTPS." });
  } else {
    findings.push({ level: "safe", text: "Uses encrypted HTTPS protocol." });
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    riskScore += 45;
    findings.push({
      level: "danger",
      text: "Host is a raw IP address instead of a verified domain name (high phishing indicator).",
    });
  }

  if (host.includes("xn--")) {
    riskScore += 40;
    findings.push({
      level: "danger",
      text: "Punycode (xn--) detected — possible lookalike / homoglyph domain spoofing.",
    });
  }

  if (parsed.username || parsed.password || trimmed.includes("@")) {
    riskScore += 40;
    findings.push({
      level: "danger",
      text: "Contains '@' credential syntax often used to disguise the real destination.",
    });
  }

  const shorteners = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "rb.gy", "is.gd"];
  if (shorteners.some((s) => host === s || host.endsWith(`.${s}`))) {
    riskScore += 25;
    findings.push({
      level: "warn",
      text: "URL shortener masks the final destination until opened.",
    });
  }

  const suspiciousTlds = [".tk", ".ml", ".ga", ".cf", ".gq", ".xyz", ".top", ".click", ".zip"];
  if (suspiciousTlds.some((tld) => host.endsWith(tld))) {
    riskScore += 20;
    findings.push({
      level: "warn",
      text: "Top-level domain is frequently used in spam and phishing campaigns.",
    });
  }

  const phishingWords = [
    "verify",
    "urgent",
    "kyc",
    "lottery",
    "free-gift",
    "login-update",
    "suspend",
    "bank-alert",
  ];
  const matched = phishingWords.filter((w) => full.includes(w));
  if (matched.length > 0) {
    riskScore += 25;
    findings.push({
      level: "danger",
      text: `Suspicious lure keywords found: ${matched.join(", ")}`,
    });
  }

  if (host.split(".").length > 4) {
    riskScore += 15;
    findings.push({ level: "warn", text: "Excessive subdomains detected." });
  }

  const verdict = riskScore >= 50 ? "high" : riskScore >= 20 ? "caution" : "low";
  return { host, riskScore, verdict, findings };
}

export function scanModerationText(raw: string): ModerationFlag[] {
  const text = raw.trim();
  if (!text) return [];

  const flags: ModerationFlag[] = [];
  if (/\b(?:\+?\d{1,3}[-.\s]?)?\d{10}\b/.test(text)) {
    flags.push({
      type: "PII Leak Risk",
      severity: "danger",
      message: "Possible phone number detected. Avoid posting private phone numbers publicly.",
    });
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i.test(text)) {
    flags.push({
      type: "PII Leak Risk",
      severity: "warn",
      message: "Email address detected. Confirm you intend to share it publicly.",
    });
  }
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}(?:[\s-]?\d{4})?\b/.test(text)) {
    flags.push({
      type: "Sensitive ID / Card",
      severity: "danger",
      message: "12–16 digit ID or card-like number detected. Do not share publicly.",
    });
  }

  const lower = text.toLowerCase();
  const spamWords = ["free lottery", "click now", "guaranteed money", "winner", "send otp"];
  const toxicWords = ["hate", "idiot", "stupid", "kill", "scam"];

  if (spamWords.some((w) => lower.includes(w))) {
    flags.push({
      type: "Spam / Scam Pattern",
      severity: "warn",
      message: "Contains common spam or scam phrasing.",
    });
  }
  if (toxicWords.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower))) {
    flags.push({
      type: "Harassment / Harsh Tone",
      severity: "danger",
      message: "Contains potentially harmful or hostile wording.",
    });
  }

  return flags;
}
