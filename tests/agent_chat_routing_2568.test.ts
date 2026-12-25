/**
 * Issue #2568 — Copilot chat must address an existing Durable Object
 * binding, not a class name.
 *
 * Production failure (2026-10-31): GET /agents/orchestrator-agent/<login>
 * returned "does not match any Durable Object binding", because Agents
 * SDK routeAgentRequest builds its namespace map from env BINDING names
 * kebabbed, not from class names. At the time, wrangler.jsonc bound only
 * SEARCH_AGENT (class OrchestratorAgent since migration v15, #2523),
 * and the chat tab passed "OrchestratorAgent" to useAgent, which kebabs
 * to orchestrator-agent. The interim #2568 fix passed "SearchAgent"
 * instead, routing via /agents/search-agent/.
 *
 * Issue #2570 finished the rename on the binding side — the binding is
 * now ORCHESTRATOR_AGENT — so the class name is the correct address
 * again and this suite pins the finished shape by reading wrangler.jsonc
 * and the chat tab as text (same idiom as
 * tests/orchestrator_root_namespace_1387.test.ts): the agent string
 * passed to useAgent, kebab-cased, must be one of the kebab-cased
 * wrangler DO binding names, specifically orchestrator-agent, and the
 * ORCHESTRATOR_AGENT binding's class is OrchestratorAgent. Instance
 * name (login) and DO state are unchanged by the binding rename:
 * namespaces are per class, not per binding name — same namespace,
 * same idFromName(login).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function stripJsonc(src: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += c;
  }
  return out;
}


const wrangler = JSON.parse(
  stripJsonc(readFileSync(resolve(root, "wrangler.jsonc"), "utf8"))
) as {
  durable_objects: { bindings: Array<{ name: string; class_name: string }> };
};
const chatTab = readFileSync(
  resolve(root, "src/client/chat/AgentChatTabContent.tsx"),
  "utf8"
);


describe("Copilot chat routing (#2568 history, #8480 Worker WS)", () => {
  it("the chat tab uses the permanent Worker WebSocket, not useAgent DO routing", () => {
    expect(chatTab).not.toContain("useAgent({");
    expect(chatTab).not.toContain("agents/react");
    expect(chatTab).toContain("useWorkerChat(user.login)");
    const client = readFileSync(
      resolve(root, "src/client/chat/workerChatClient.ts"),
      "utf8"
    );
    expect(client).toContain("/api/chat/ws");
    expect(client).toContain("/api/chat/history");
  });

  it("ORCHESTRATOR_AGENT binding remains for sibling caller groups (chat no longer uses it)", () => {
    const binding = wrangler.durable_objects.bindings.find(
      (b) => b.name === "ORCHESTRATOR_AGENT"
    );
    expect(binding).toBeDefined();
    expect(binding!.class_name).toBe("OrchestratorAgent");
    const messaging = readFileSync(
      resolve(root, "src/server/routes/messaging.ts"),
      "utf8"
    );
    expect(messaging).toContain('path === "/api/chat/ws"');
    expect(messaging).not.toContain("ORCHESTRATOR_AGENT");
  });
});
