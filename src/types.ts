export type Language = "en" | "hi";

export type ScreenId =
  | "home"
  | "assistant"
  | "chat"
  | "ocr"
  | "voicevideo"
  | "links"
  | "moderation"
  | "gps"
  | "network"
  | "admin";

export interface ChatTurn {
  role: "user" | "model";
  text: string;
}

export interface ChatMessageItem {
  id: string;
  kind: "user" | "ai" | "error";
  text: string;
  isFallback?: boolean;
  fallbackPrompt?: string;
}

export interface LiveChatStatus {
  verified: boolean;
  model: string;
  verifiedAt: string | null;
}

export interface UrlFinding {
  level: "safe" | "warn" | "danger";
  text: string;
}

export interface UrlAnalysisResult {
  host: string;
  riskScore: number;
  verdict: "low" | "caution" | "high";
  findings: UrlFinding[];
}

export interface ModerationFlag {
  type: string;
  severity: "warn" | "danger";
  message: string;
}
