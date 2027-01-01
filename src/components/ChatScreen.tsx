import { AlertTriangle, CheckCircle2, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { generateDemoReply } from "../lib/demoHelpers";
import type { TranslationDict } from "../lib/i18n";
import type { ChatMessageItem, ChatTurn, Language, LiveChatStatus } from "../types";

interface ChatScreenProps {
  t: TranslationDict;
  lang: Language;
  liveStatus: LiveChatStatus;
  onLiveStatusChange: (status: LiveChatStatus) => void;
  onLog: (entry: string) => void;
}

const HISTORY_STORAGE_KEY = "asura_chat_history_v1";
const SESSION_ID_STORAGE_KEY = "asura_chat_session_id_v1";

function loadStoredHistory(): ChatTurn[] {
  try {
    const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChatTurn =>
        Boolean(item) &&
        (item.role === "user" || item.role === "model") &&
        typeof item.text === "string"
    );
  } catch {
    return [];
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) return existing;
    const next = crypto.randomUUID();
    sessionStorage.setItem(SESSION_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `session_${Date.now()}`;
  }
}

export function ChatScreen({
  t,
  lang,
  liveStatus,
  onLiveStatusChange,
  onLog,
}: ChatScreenProps) {
  const [history, setHistory] = useState<ChatTurn[]>(() => loadStoredHistory());
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => {
    const saved = loadStoredHistory();
    if (saved.length === 0) return [];
    return saved.map((turn, idx) => ({
      id: `init_${idx}`,
      kind: turn.role === "user" ? "user" : "ai",
      text: turn.text,
    }));
  });
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => getOrCreateSessionId());
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(-30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const busy = isLoading || isProbing;

  const handleTestLiveApi = async () => {
    if (busy) return;
    setIsProbing(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 40000);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ probe: true, uiLang: lang }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.verified) {
        onLiveStatusChange({ verified: false, model: "gemini-3.5-flash-lite", verifiedAt: null });
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            kind: "error",
            text:
              data.error ||
              `Live API verification failed (HTTP ${res.status}). Remaining in unverified Demo mode.`,
          },
        ]);
        onLog(`Gemini live check failed (${data.errorCode || res.status})`);
        return;
      }

      const verifiedModel = String(data.model || "gemini-3.5-flash-lite");
      onLiveStatusChange({
        verified: true,
        model: verifiedModel,
        verifiedAt: data.verifiedAt || new Date().toISOString(),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          kind: "ai",
          text:
            lang === "hi"
              ? `लाइव Gemini कनेक्शन सत्यापित हो गया है (${verifiedModel})। अब आप हिंदी, अंग्रेजी या किसी भी भाषा में प्रश्न पूछ सकते हैं।`
              : `Live Gemini connection verified (${verifiedModel}). Reply received: "${data.probeText}". You can now chat in Hindi, English, or any major language.`,
        },
      ]);
      onLog(`Gemini LIVE mode verified (${verifiedModel})`);
    } catch (err) {
      onLiveStatusChange({ verified: false, model: "gemini-3.5-flash-lite", verifiedAt: null });
      const isAbort = err instanceof Error && err.name === "AbortError";
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          kind: "error",
          text: isAbort
            ? "Verification request timed out. Please retry."
            : "Network error: unable to reach /api/chat backend.",
        },
      ]);
      onLog("Gemini live probe unreachable");
    } finally {
      clearTimeout(timeoutId);
      setIsProbing(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;

    const historySnapshot = [...history];
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), kind: "user", text }]);
    setInput("");
    setIsLoading(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: historySnapshot,
          sessionId,
          uiLang: lang,
        }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.reply) {
        onLiveStatusChange({ verified: false, model: "gemini-3.5-flash-lite", verifiedAt: null });
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            kind: "error",
            text: data.error || `Request failed (HTTP ${res.status}).`,
            fallbackPrompt: text,
          },
        ]);
        onLog(`Gemini chat error (${data.errorCode || res.status})`);
        return;
      }

      if (typeof data.sessionId === "string" && data.sessionId !== sessionId) {
        setSessionId(data.sessionId);
        try {
          sessionStorage.setItem(SESSION_ID_STORAGE_KEY, data.sessionId);
        } catch {
          // ignore
        }
      }

      const verifiedModel = String(data.model || "gemini-3.5-flash-lite");
      onLiveStatusChange({
        verified: true,
        model: verifiedModel,
        verifiedAt: data.verifiedAt || new Date().toISOString(),
      });

      setHistory((prev) => [
        ...prev.slice(-28),
        { role: "user", text },
        { role: "model", text: String(data.reply) },
      ]);
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), kind: "ai", text: String(data.reply) },
      ]);
      onLog(`Gemini live reply received (${verifiedModel})`);
    } catch (err) {
      onLiveStatusChange({ verified: false, model: "gemini-3.5-flash-lite", verifiedAt: null });
      const isAbort = err instanceof Error && err.name === "AbortError";
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          kind: "error",
          text: isAbort
            ? "Connection timed out waiting for the Gemini server. Please retry."
            : "Network error: could not reach the backend server (/api/chat).",
          fallbackPrompt: text,
        },
      ]);
      onLog("Gemini chat request failed (network error)");
    } finally {
      clearTimeout(timeoutId);
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleUseDemoFallback = (promptText: string, messageId: string) => {
    const fallbackText = generateDemoReply(promptText, lang);
    setMessages((prev) => [
      ...prev.map((m) => (m.id === messageId ? { ...m, fallbackPrompt: undefined } : m)),
      { id: crypto.randomUUID(), kind: "ai", text: fallbackText, isFallback: true },
    ]);
    onLog("User viewed offline demo fallback reply");
  };

  const handleResetChat = async () => {
    const oldSessionId = sessionId;
    const nextSessionId = crypto.randomUUID();
    setSessionId(nextSessionId);
    setHistory([]);
    setMessages([]);
    try {
      sessionStorage.removeItem(HISTORY_STORAGE_KEY);
      sessionStorage.setItem(SESSION_ID_STORAGE_KEY, nextSessionId);
    } catch {
      // ignore
    }
    fetch("/api/chat/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: oldSessionId }),
    }).catch(() => {});
    onLog("Chat session context cleared");
  };

  return (
    <div className="animate-screen-enter rounded-2xl border border-[#a855f7]/25 bg-[#0b0c14]/90 p-5 sm:p-6 flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">{t.chatTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.chatSub}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleTestLiveApi}
            disabled={busy}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00d4ff]/35 bg-[#00d4ff]/10 text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/20 disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? "animate-spin" : ""}`} />
            {isProbing ? t.testingLiveBtn : t.testLiveBtn}
          </button>
          <button
            type="button"
            onClick={handleResetChat}
            disabled={busy}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 text-xs font-medium hover:border-white/30 disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.newChatBtn}
          </button>
        </div>
      </div>

      {/* Mode Status Line (strictly honest: unverified until real response) */}
      <div
        className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${
          liveStatus.verified
            ? "border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-100"
            : "border-[#a855f7]/35 bg-[#a855f7]/[0.08] text-purple-100"
        }`}
      >
        {liveStatus.verified ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 text-purple-300 shrink-0 mt-0.5" />
        )}
        <div className="space-y-0.5 leading-snug">
          <p className="font-semibold text-xs tracking-wide">
            {liveStatus.verified
              ? `${t.chatLiveStatusPrefix} · ${liveStatus.model}`
              : t.chatDemoStatus}
          </p>
          <p className="text-xs opacity-90">
            {liveStatus.verified ? t.chatNoticeLivePrefix : t.chatNoticeUnverified}
          </p>
        </div>
      </div>

      {/* Quick Starter Prompt Buttons */}
      <div className="flex flex-wrap gap-2">
        {[
          { label: t.chatChip1, prompt: t.chatChip1Prompt },
          { label: t.chatChip2, prompt: t.chatChip2Prompt },
          { label: t.chatChip3, prompt: t.chatChip3Prompt },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={busy}
            onClick={() => sendMessage(chip.prompt)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00d4ff]/25 bg-[#00d4ff]/[0.06] text-cyan-200 text-xs font-medium hover:bg-[#00d4ff]/15 disabled:opacity-50 transition cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Message Viewport */}
      <div
        className="h-[380px] sm:h-[420px] overflow-y-auto rounded-xl border border-white/10 bg-[#05060b]/90 p-4 flex flex-col gap-3"
        aria-live="polite"
      >
        {messages.length === 0 && !busy && (
          <div className="max-w-[88%] self-start rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-slate-200 leading-relaxed">
            {t.chatWelcome}
          </div>
        )}

        {messages.map((msg) => {
          if (msg.kind === "user") {
            return (
              <div
                key={msg.id}
                className="max-w-[86%] self-end rounded-2xl border border-[#00d4ff]/35 bg-gradient-to-br from-[#a855f7]/25 to-[#00d4ff]/20 px-4 py-2.5 text-sm text-white whitespace-pre-wrap break-words leading-relaxed"
              >
                {msg.text}
              </div>
            );
          }

          if (msg.kind === "error") {
            return (
              <div
                key={msg.id}
                className="max-w-[88%] self-start rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-100 space-y-2.5"
              >
                <p className="leading-relaxed">{msg.text}</p>
                {msg.fallbackPrompt && (
                  <button
                    type="button"
                    onClick={() => handleUseDemoFallback(msg.fallbackPrompt!, msg.id)}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-white/20 bg-white/10 text-xs font-medium text-white hover:bg-white/15 transition cursor-pointer"
                  >
                    {t.chatFallbackBtn}
                  </button>
                )}
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className="max-w-[88%] self-start rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-slate-100 whitespace-pre-wrap break-words leading-relaxed"
            >
              {msg.isFallback && (
                <p className="text-[11px] font-medium text-purple-300 mb-1">
                  Offline Demo Fallback
                </p>
              )}
              {msg.text}
            </div>
          );
        })}

        {busy && (
          <div className="self-start rounded-2xl border border-[#00d4ff]/25 bg-white/[0.03] px-4 py-3 inline-flex items-center gap-2.5 text-xs text-cyan-200">
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00d4ff] typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#a855f7] typing-dot typing-dot-2" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#00d4ff] typing-dot typing-dot-3" />
            </span>
            {isProbing ? t.testingLiveBtn : t.chatThinking}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="flex items-center gap-2.5"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
          maxLength={4000}
          placeholder={t.chatPlaceholder}
          className="flex-1 min-h-[46px] rounded-xl border border-white/15 bg-[#05060b] px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00d4ff] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm inline-flex items-center gap-2 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{t.sendBtn}</span>
        </button>
      </form>
    </div>
  );
}
