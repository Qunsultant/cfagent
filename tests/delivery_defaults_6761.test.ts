/**
 * Issue #6761 — manual/panel stock delivery defaults: Slack+email
 * from settings/env with named skip states. Pins resolver
 * precedence (request envelope > settings > env > default),
 * explicit opt-out, unconfigured named states, followups-off,
 * and the collation carrying deliverSkipReason to the parent.
 */
import { describe, expect, it } from "vitest";
import { resolveManualDelivery } from "@supra/set";
import { buildStockScreenRunSpec } from "../src/supra/supraflo/workflows/stockScreenRunSpec";
import {
  collateShards,
  shardOutcomeFromStageOutputs,
} from "../src/supra/supraflo/workflows/screenerCollation";

describe("resolveManualDelivery (#6761)", () => {
  it("defaults deliver to env recipients when configured", async () => {
    const resolved = resolveManualDelivery(
      { SCREENER_EMAIL_TO: "ops@example.com", SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      undefined,
      {},
    );
    expect(resolved.deliver).toBe(true);
    expect(resolved.emailTo).toBe("ops@example.com");
    expect(resolved.pushToSlack).toBe(true);
    expect(resolved.deliverSkipReason).toBeUndefined();
  });

  it("settings beat env for recipients and channel toggles", async () => {
    const resolved = resolveManualDelivery(
      { SCREENER_EMAIL_TO: "env@example.com", SCREENER_SLACK_CHANNEL: "env-chan" },
      {
        "pipeline.delivery.emailTo": "settings@example.com",
        "pipeline.delivery.slack": "0",
      },
      {},
    );
    expect(resolved.deliver).toBe(true);
    expect(resolved.emailTo).toBe("settings@example.com");
    expect(resolved.pushToSlack).toBeUndefined();
  });

  it("explicit envelope recipients win over settings and env", async () => {
    const resolved = resolveManualDelivery(
      { SCREENER_EMAIL_TO: "env@example.com" },
      { "pipeline.delivery.emailTo": "settings@example.com" },
      { emailTo: "explicit@example.com" },
    );
    expect(resolved.deliver).toBe(true);
    expect(resolved.emailTo).toBe("explicit@example.com");
  });

  it("explicit pushToSlack=false opts out of Slack even with a webhook configured", async () => {
    const resolved = resolveManualDelivery(
      { SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      { "pipeline.delivery.email": "0" },
      { pushToSlack: false },
    );
    expect(resolved.deliver).toBe(false);
    expect(resolved.deliverSkipReason).toBe("delivery_opted_out");
  });

  it("names email_recipient_not_configured when defaults are on but no recipient resolves", async () => {
    const resolved = resolveManualDelivery({}, undefined, {});
    expect(resolved.deliver).toBe(false);
    expect(resolved.deliverSkipReason).toBe("email_recipient_not_configured");
  });

  it("names slack_transport_not_configured when only Slack is requested without transport", async () => {
    const resolved = resolveManualDelivery(
      {},
      { "pipeline.delivery.email": "0" },
      { pushToSlack: true },
    );
    expect(resolved.deliver).toBe(false);
    expect(resolved.deliverSkipReason).toBe("slack_transport_not_configured");
  });

  it("names followups_disabled when SCREENER_FOLLOWUPS=off", async () => {
    const resolved = resolveManualDelivery(
      { SCREENER_FOLLOWUPS: "off", SCREENER_EMAIL_TO: "ops@example.com" },
      undefined,
      {},
    );
    expect(resolved.deliver).toBe(false);
    expect(resolved.deliverSkipReason).toBe("followups_disabled");
  });
});

describe("buildStockScreenRunSpec delivery defaults (#6761)", () => {
  it("market-data spec delivers with env defaults instead of discarding the envelope", async () => {
    const result = await buildStockScreenRunSpec({
      env: { SCREENER_EMAIL_TO: "ops@example.com" },
      method: "POST",
      rawFilters: { sector: "Technology" },
      query: new URLSearchParams(),
      asyncRequested: false,
      source: "market-data",
      provider: "yahoo",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.spec.deliver).toBe(true);
    expect(result.spec.delivery.emailTo).toBe("ops@example.com");
    expect(result.spec.deliverSkipReason).toBeUndefined();
  });

  it("market-data spec records a coded skip reason when nothing is configured", async () => {
    const result = await buildStockScreenRunSpec({
      env: {},
      method: "POST",
      rawFilters: { sector: "Technology" },
      query: new URLSearchParams(),
      asyncRequested: false,
      source: "market-data",
      provider: "yahoo",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.spec.deliver).toBe(false);
    expect(result.spec.deliverSkipReason).toBe("email_recipient_not_configured");
  });
});

describe("collation carries deliverSkipReason (#6761)", () => {
  it("shardOutcomeFromStageOutputs copies the coded reason from the deliver output", async () => {
    const outcome = shardOutcomeFromStageOutputs(
      "NASDAQ100",
      {
        screenResult: { totalScanned: 10, matchedCount: 2 },
        expectedCount: 10,
        delivered: false,
        deliverSkipped: true,
        deliverSkipReason: "email_recipient_not_configured",
      },
      [],
    );
    expect(outcome.status).toBe("completed");
    expect(outcome.deliverSkipped).toBe(true);
    expect(outcome.deliverSkipReason).toBe("email_recipient_not_configured");
  });

  it("collateShards aggregates per-shard skip reasons for the parent stage", async () => {
    const collation = collateShards(
      "job-1",
      "wf-1",
      [
        {
          shardId: "NASDAQ100",
          status: "completed",
          stored: true,
          delivered: false,
          deliverSkipped: true,
          deliverSkipReason: "followups_disabled",
        },
      ],
      [],
      [],
    );
    expect(collation.deliverSkipReasons).toEqual({ NASDAQ100: "followups_disabled" });
  });
});
