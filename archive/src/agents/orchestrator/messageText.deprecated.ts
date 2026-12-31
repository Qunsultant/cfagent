// superseded-by: src/supra/supravia/core/messageText.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Message-text extraction (leaf): shared by chat-turn context and
 * helpers without pulling the tool-estate graph into either.
 */
import { synthesizeToolTurnSummary } from "./replyCompleteness";

export function extractMessageText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const m = message as {
    content?: unknown;
    text?: unknown;
    parts?: Array<{ type?: string; text?: string }>;
  };

  if (typeof m.content === "string" && m.content.trim()) {
    return m.content.trim();
  }

  if (Array.isArray(m.parts) && m.parts.length > 0) {
    const extracted = m.parts
      .filter((p) => p && p.type === "text" && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();
    const synth = synthesizeToolTurnSummary(message);
    if (extracted && synth) return `${extracted}\n\n${synth}`;
    if (extracted) return extracted;
    if (synth) return synth;
  }

  if (typeof m.text === "string" && m.text.trim()) {
    return m.text.trim();
  }

  return "";
}
