/** Chat-turn input derivation from submitted session message and metadata. */
import { extractMessageText } from "./messageText";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import type { ChatTurnHelpersDeps } from "./chatTurnTools";
import { isStockCopilotIntent } from "./stockCopilotIntent";

/**
 * Issue #686: derive the turn inputs for a turn Think drives
 * itself (the WebSocket chat protocol, saveMessages admissions) —
 * the recovery the AIChatAgent-era onChatMessage performed from
 * its in-memory message array: the user text from the submitted
 * session message,
 * sourceTab / userLogin from the client-stamped message metadata
 * (falling back to Think's persisted turn metadata), and recent
 * history from the turn's model messages.
 */
export async function deriveTurn(
  // #6983: the composed pair leads every handler signature (see createTurnTools).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ChatTurnHelpersDeps,
  activeTurnMetadata: unknown,
  turnCtx: { messages?: any[] },
): Promise<{
  userText: string;
  userLogin: string;
  sourceTab?: string;
  isAutoOptionsResearchRequest: boolean;
  recentTurns: Array<{ role?: string; content: string }>;
}> {
  void execution;
  void universal;
  const sessionId = deps.sessionKey();
  const uiMessages = await deps.getMessages();
  const lastUser = [...uiMessages].reverse().find((m: any) => m?.role === "user");
  const userText = extractMessageText(lastUser);
  const metadata = ((lastUser as any)?.metadata ?? activeTurnMetadata ?? {}) as {
    sourceTab?: string;
    userLogin?: string;
  };
  const rawSourceTab = metadata.sourceTab;
  const effectiveSourceTab =
    (!rawSourceTab || rawSourceTab === "Chat & Agents" || rawSourceTab === "Copilot Guide") &&
    isStockCopilotIntent(userText)
      ? "Stock Copilot"
      : rawSourceTab;
  const recentTurns = (turnCtx.messages ?? []).slice(-6).map((m: any) => ({
    role: m?.role as string | undefined,
    content:
      typeof m?.content === "string"
        ? m.content
        : Array.isArray(m?.content)
          ? m.content
              .filter((p: any) => p && p.type === "text" && typeof p.text === "string")
              .map((p: any) => p.text)
              .join("")
          : "",
  }));
  return {
    userText,
    userLogin: metadata.userLogin || sessionId,
    sourceTab: effectiveSourceTab,
    isAutoOptionsResearchRequest: effectiveSourceTab === "Broker · Auto Options Research",
    recentTurns,
  };
}
