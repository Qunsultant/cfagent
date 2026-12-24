/**
 * #7884 (#7579 registry completion slice A) — every named
 * delivery endpoint is one SUPRAPUB_DOOR_OPERATIONS registry
 * operation; legacy hand routes/commands are absent.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  supraPubDoorCatalogue,
} from "@supra/pub/doors";
import { createTekhubApp } from "../src/platforms/tekhub/worker";

const EXPECTED_OPS: Record<string, { method: string; path: string; scope: string }> = {
  pub_social_brief_read: { method: "get", path: "/api/v2/pub/social-briefs", scope: "mcp:read" },
  pub_social_brief_write: { method: "post", path: "/api/v2/pub/social-briefs", scope: "mcp:write" },
  pub_social_approval_decide: { method: "post", path: "/api/v2/pub/social-approvals", scope: "mcp:write" },
  pub_social_approvals: { method: "get", path: "/api/v2/pub/social-approvals", scope: "mcp:read" },
  pub_social_posts: { method: "get", path: "/api/v2/pub/social-posts", scope: "mcp:read" },
  pub_social_token_health: { method: "get", path: "/api/v2/pub/social-tokens/health", scope: "mcp:read" },
  pub_slack_pre_trade_approval: { method: "post", path: "/api/v2/pub/slack-pre-trade-approvals", scope: "mcp:trade" },
  pub_slack_transaction_snap: { method: "post", path: "/api/v2/pub/slack-transaction-snaps", scope: "mcp:write" },
  pub_managed_webhook_ingress: { method: "post", path: "/api/v2/pub/webhooks/managed", scope: "mcp:write" },
  pub_schedule_webhook_followup: { method: "post", path: "/api/v2/pub/webhooks/schedule-followup", scope: "mcp:write" },
};

describe("suprapub registry completion (#7884)", () => {
  it("social, Slack, and webhook endpoints are registry operations", () => {
    for (const [name, expected] of Object.entries(EXPECTED_OPS)) {
      const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === name);
      expect(op, name).toBeDefined();
      expect(op?.method, name).toBe(expected.method);
      expect(op?.path, name).toBe(expected.path);
      expect(op?.scope, name).toBe(expected.scope);
      expect(
        SUPRAPUB_MCP_TOOL_METADATA.find((m) => m.name === name)?.scope,
        name,
      ).toBe(expected.scope);
      // Strict input + output schemas.
      expect(() => op?.inputSchema.parse({ unexpected: true }), name).toThrow();
      expect(() => op?.outputSchema.parse({ unexpected: true }), name).toThrow();
    }
    // Social doors carry no feature gate (panel reads while
    // posting is disabled; the posting switch gates publish).
    for (const name of Object.keys(EXPECTED_OPS).filter((n) =>
      n.startsWith("pub_social_"),
    )) {
      expect(
        SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === name)?.featureFlag,
        name,
      ).toBeUndefined();
    }
    expect(
      SUPRAPUB_DOOR_OPERATIONS.find(
        (o) => o.name === "pub_schedule_webhook_followup",
      )?.featureFlag,
    ).toBe("schedules");
  });

  it("catalogue derives api + mcp + edge entries from the registry", () => {
    const catalogue = supraPubDoorCatalogue();
    for (const op of SUPRAPUB_DOOR_OPERATIONS) {
      expect(catalogue.doors).toContainEqual({
        name: op.name,
        surface: "api",
        path: op.path,
        description: op.description,
      });
      expect(catalogue.doors).toContainEqual({
        name: op.name,
        surface: "mcp",
        path: "/mcp/v2",
        description: op.description,
      });
      if (op.ingressPath) {
        expect(catalogue.doors).toContainEqual({
          name: op.name,
          surface: "edge",
          path: op.ingressPath,
          description: op.description,
        });
      }
    }
    expect(
      catalogue.doors.filter((d) => d.surface === "edge").map((d) => d.path),
    ).toEqual(["/api/webhooks/:endpointId", "/api/schedules/webhook/followup"]);
  });

  it("legacy social routes and Slack commands are absent", () => {
    const messaging = readFileSync("src/server/routes/messaging.ts", "utf8");
    expect(messaging).not.toContain("handleMessagingSocialRoutes");
    expect(messaging).not.toMatch(/path === "\/api\/social\//);
    const wrapper = readFileSync(
      "src/api/v2/routes/messagingSocialRoutes.ts",
      "utf8",
    );
    expect(wrapper).not.toMatch(/path: "\/api\/social\//);
    const domainSchemas = readFileSync("src/api/v2/domainSchemas.ts", "utf8");
    expect(domainSchemas).not.toContain("SocialBriefResponseSchema");
    expect(domainSchemas).not.toContain("SocialApprovalBodySchema");
    const server = readFileSync("src/server.ts", "utf8");
    expect(server).not.toContain("handleMessagingSocialRoutes");
    const mesh = readFileSync("src/mcps/openaimp/meshDoorCommands.ts", "utf8");
    expect(mesh).not.toContain("SlackSendPreTradeApprovalCommand");
    expect(mesh).not.toContain("SlackDispatchTransactionSnapCommand");
    expect(mesh).not.toContain('"slack_send_pre_trade_approval"');
    expect(mesh).not.toContain('"slack_dispatch_transaction_snap"');
    const client = readFileSync("src/supra/suprapub/client/socialPostingApi.ts", "utf8");
    expect(client).not.toMatch(/fetch\(.*\/api\/social\//);
    expect(client).toContain("/api/v2/pub/social-briefs");
    expect(client).toContain("platformApiClient");
  });

  it("webhook ingress adapter delegates to the registry handler", () => {
    const adapter = readFileSync(
      "src/supra/suprapub/doors/webhookDoors.ts",
      "utf8",
    );
    expect(adapter).toContain("SUPRAPUB_DOOR_OPERATIONS");
    expect(adapter).toContain("pub_managed_webhook_ingress");
    expect(adapter).toContain("pub_schedule_webhook_followup");
    // No separate schema/dispatch logic at the edge.
    expect(adapter).not.toContain("verifyHmac");
    expect(adapter).not.toContain("handleManagedWebhookIngress");
  });

  it("tekhub serves the catalogue from the registry, no hand duplicate", async () => {
    const worker = readFileSync("src/platforms/tekhub/worker.ts", "utf8");
    expect(worker).toContain("registerSupraPubRegistryRoutes");
    expect(worker).not.toMatch(/app\.get\("\/api\/v2\/pub\/door"/);
    const res = await createTekhubApp().request("/api/v2/pub/door");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      doors: Array<{ name: string; surface: string }>;
    };
    expect(body.doors.some((d) => d.name === "pub_social_brief_read")).toBe(true);
    expect(body.doors.some((d) => d.name === "pub_slack_pre_trade_approval")).toBe(true);
    // Catalogue only: other operations are not widened on tekhub.
    const send = await createTekhubApp().request("/api/v2/pub/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "slack", text: "hi", deliveryKey: "k" }),
    });
    expect(send.status).toBe(404);
  });

  it("social and Slack handlers refuse without a caller", async () => {
    for (const name of [
      "pub_social_brief_read",
      "pub_social_token_health",
      "pub_slack_pre_trade_approval",
      "pub_slack_transaction_snap",
    ]) {
      const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === name);
      const input =
        name === "pub_slack_pre_trade_approval"
          ? { draft: { orderId: "o1", symbol: "AAPL", action: "BUY", quantity: 1 } }
          : name === "pub_slack_transaction_snap"
            ? {
                transaction: {
                  transactionId: "t1",
                  symbol: "AAPL",
                  action: "BUY",
                  quantity: 1,
                  status: "executed",
                },
              }
            : {};
      await expect(op?.handler({}, input, null), name).rejects.toMatchObject({
        status: 401,
        code: "unauthenticated",
      });
    }
  });
});
