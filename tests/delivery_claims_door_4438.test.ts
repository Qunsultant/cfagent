// @vitest-environment node
/**
 * Issue #4438 — the durable delivery-suppression claims door
 * (audit item E-3 from #3943's §15): the workflow residency's
 * deliver stage consults the DURABLE claims store through the
 * orchestrator door — one mas_delivery_claims table shared by
 * every residency — instead of its bare in-memory suppressor,
 * so a delivery suppressed once stays suppressed across a
 * restart/retry of the run. The claim is visible in the run
 * record: the deliver run result and the step output carry
 * the suppressed claim pairs, and the step descriptor names
 * the suppression.
 *
 * The contract under test:
 *  - the ONE suppressor module gains an async seam (same key
 *    discipline, async backing) — the sync seam is untouched;
 *  - the door handler (orchestrator side) claims into the
 *    sync suppressor over mas_delivery_claims; the
 *    door-backed suppressor (caller side) resolves the door
 *    lazily and delegates with the canonical pairs;
 *  - a restart (a fresh suppressor instance over the same
 *    door) does not re-send: the second claim is held;
 *  - runDeliverJob awaits the async seam: a pre-claimed pair
 *    suppresses without calling the sender, a failed send
 *    releases through the door, and the result names the
 *    suppressed claim pairs;
 *  - the deliver step forwards the async suppressor, and its
 *    output + descriptor carry the suppression visibly;
 *  - the workflow residency wires the door-backed suppressor
 *    (no in-memory fallback in production wiring).
 */
import { describe, expect, it } from "vitest";
import { InMemoryGeneratedDatasetStore } from "../src/data/inMemoryGeneratedDatasetAdapter";
import { InMemoryDeliveryDatasetStore } from "../src/data/inMemoryDeliveryDatasetAdapter";
import type { GeneratedDatasetStoreInput } from "../src/data/generatedDatasetPorts";
import { buildDeliverJobRegistry, runDeliverJob, DELIVER_APPLY_STEP, registerDeliverStep } from "@supra/pub/jobs";
import { createD1DeliverySuppressor } from "@supra/pub";
import {
  createAsyncDeliverySuppressor,
  createDeliverySuppressor,
  deliveryDestinationFor,
  type AsyncDeliverySuppressionStore,
} from "@supra/pub";
import {
  JobStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import { createWorkflowDeliveryClaimsSuppressor } from "../src/supra/supraflo/adapters/jobPipelineWorkflow";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const GENERATE_JOB = "yahoo-quotes-enrich-analyze-generate";
const JOB = `${GENERATE_JOB}-deliver`;
const T0 = Date.parse("2026-11-07T13:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

/** An async in-memory claims store: the async seam's recording double. */
class RecordingAsyncStore implements AsyncDeliverySuppressionStore {
  readonly claimed = new Map<string, true>();
  private pairKey(runId: string, destination: string): string {
    return JSON.stringify([runId, destination]);
  }
  async has(runId: string, destination: string): Promise<boolean> {
    return this.claimed.has(this.pairKey(runId, destination));
  }
  async add(runId: string, destination: string): Promise<void> {
    this.claimed.set(this.pairKey(runId, destination), true);
  }
  async delete(runId: string, destination: string): Promise<void> {
    this.claimed.delete(this.pairKey(runId, destination));
  }
  keys(): string[] {
    return [...this.claimed.keys()]
      .map((k) => {
        const [runId, destination] = JSON.parse(k) as [string, string];
        return `${runId} -> ${destination}`;
      })
      .sort();
  }
}

function generatedInput(
  runId: string,
  atMs: number,
): GeneratedDatasetStoreInput {
  return {
    jobId: GENERATE_JOB,
    analyzeJobId: "yahoo-quotes-enrich-analyze",
    enrichJobId: "yahoo-quotes-enrich",
    feedJobId: "yahoo-quotes",
    sourceId: "yahoo",
    dataset: "quotes",
    universe: {
      kind: "index",
      index: "nasdaq100",
      label: "Nasdaq-100",
      snapshotDate: "2026-11-02",
      sourceLabel: "Wikipedia (Nasdaq-100 table)",
      size: 2,
    },
    inputArtifactId: `analyzed-${runId}`,
    inputRunId: `analyze-${runId}`,
    inputAsOf: iso(atMs - 3600_000),
    reportsRequested: ["analysis"],
    formatsRequested: ["json", "markdown"],
    reports: [
      {
        kind: "analysis",
        title: "Analysis — yahoo quotes",
        formats: [
          {
            format: "json",
            status: "generated",
            contentType: "application/json",
            bodyText: "{\"ok\":true}",
            bodyBase64: null,
            sizeBytes: 10,
            codedError: null,
            errorMessage: null,
          },
          {
            format: "markdown",
            status: "generated",
            contentType: "text/markdown",
            bodyText: "# Analysis\nbody",
            bodyBase64: null,
            sizeBytes: 15,
            codedError: null,
            errorMessage: null,
          },
        ],
        canonical: {
          status: "not_wired",
          reportId: null,
          fanoutCode: null,
          reason: "canonical_report_store_not_wired",
        },
      },
    ],
    summary: {
      reportsGenerated: 1,
      formatsGenerated: 2,
      formatsFailed: 0,
      canonicalStored: 0,
      canonicalNotWired: 1,
    },
    run: {
      runId,
      trigger: "manual",
      startedAt: iso(atMs),
      finishedAt: iso(atMs + 1000),
      status: "completed",
      requested: 2,
      received: 2,
      failed: 0,
      codedError: null,
      errorMessage: null,
    },
    nowIso: iso(atMs),
  };
}

function spySenders() {
  const calls: { slack: unknown[]; email: unknown[]; webhook: unknown[] } = {
    slack: [],
    email: [],
    webhook: [],
  };
  return {
    calls,
    senders: {
      slack: async (input: unknown) => {
        calls.slack.push(input);
        return { ok: true };
      },
      email: async (input: unknown) => {
        calls.email.push(input);
        return { ok: true };
      },
      webhook: async (input: unknown) => {
        calls.webhook.push(input);
        return { ok: true, target: "hooks.example.com" };
      },
    },
  };
}

const EMAIL_ENV = {
  DELIVER_JOB_YAHOO_QUOTES_ENRICH_ANALYZE_GENERATE_DELIVER_EMAIL_TO:
    "ops@example.com",
  DELIVER_JOB_YAHOO_QUOTES_ENRICH_ANALYZE_GENERATE_DELIVER_SLACK_CHANNEL:
    "#reports",
};

async function seededWorld() {
  const generatedStore = new InMemoryGeneratedDatasetStore();
  await generatedStore.store(generatedInput("gen-1", T0));
  const deliveryStore = new InMemoryDeliveryDatasetStore();
  const registry = buildDeliverJobRegistry(EMAIL_ENV);
  return { generatedStore, deliveryStore, registry };
}

/** #7884: claims are D1 mas_delivery_claims in every residency. */
function d1World() {
  const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
  return { env, suppressor: createD1DeliverySuppressor(env) };
}

describe("async suppressor seam (#4438)", () => {
  it("claims once, holds the second claim, releases on demand — the sync discipline, async backing", async () => {
    const store = new RecordingAsyncStore();
    const suppressor = createAsyncDeliverySuppressor(store);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(false);
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(true);
    expect(await suppressor.wasClaimed("run-1", "email")).toBe(false);
    await suppressor.release("run-1", "slack");
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(store.keys()).toEqual(["run-1 -> slack"]);
  });

  it("keys canonically: destinations are trimmed, like the sync seam", async () => {
    const store = new RecordingAsyncStore();
    const suppressor = createAsyncDeliverySuppressor(store);
    expect(await suppressor.tryClaim("  run-1 ", "  slack ")).toBe(true);
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(true);
    expect(store.keys()).toEqual(["run-1 -> slack"]);
  });
});

describe("D1 claims suppressor (#7884, door deleted)", () => {
  it("claims once, holds the second, releases — one D1 table", async () => {
    const { suppressor } = d1World();
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(false);
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(true);
    await suppressor.release("run-1", "slack");
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(false);
  });

  it("a restart — a fresh suppressor over the same D1 — does not re-send", async () => {
    const { env, suppressor } = d1World();
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    const after = createD1DeliverySuppressor(env);
    expect(await after.tryClaim("run-1", "slack")).toBe(false);
    expect(await after.wasClaimed("run-1", "slack")).toBe(true);
  });
});

describe("deliver run over D1 claims (#4438)", () => {
  it("a pre-claimed pair suppresses without sending, and the result names the claim pair", async () => {
    const { generatedStore, deliveryStore, registry } = await seededWorld();
    const { suppressor } = d1World();
    await suppressor.tryClaim("deliver-1", deliveryDestinationFor("slack"));
    const spy = spySenders();
    const result = await runDeliverJob(
      registry,
      { generatedStore, deliveryStore, senders: spy.senders, suppressor },
      JOB,
      { runId: "deliver-1", nowMs: T0 + 60_000, channels: ["slack", "email"] },
    );
    expect(spy.calls.slack).toHaveLength(0);
    expect(spy.calls.email).toHaveLength(1);
    expect(result.channelOutcomes.map((o) => `${o.channel}:${o.status}`)).toEqual([
      "slack:already_delivered",
      "email:delivered",
    ]);
    expect(result.suppressedClaims).toEqual(["deliver-1 -> slack"]);
  });

  it("a fresh run sends and reports no suppressed claims", async () => {
    const { generatedStore, deliveryStore, registry } = await seededWorld();
    const { suppressor } = d1World();
    const spy = spySenders();
    const result = await runDeliverJob(
      registry,
      { generatedStore, deliveryStore, senders: spy.senders, suppressor },
      JOB,
      { runId: "deliver-1", nowMs: T0 + 60_000, channels: ["slack", "email"] },
    );
    expect(spy.calls.slack).toHaveLength(1);
    expect(spy.calls.email).toHaveLength(1);
    expect(result.suppressedClaims).toEqual([]);
  });

  it("a failed send releases the D1 claim — the pair retries on the next run", async () => {
    const { generatedStore, deliveryStore, registry } = await seededWorld();
    const { suppressor } = d1World();
    const failing = {
      calls: { webhook: [] as unknown[] },
      senders: {
        webhook: async (input: unknown) => {
          failing.calls.webhook.push(input);
          return { ok: false, error: "hook down" };
        },
      },
    };
    const r1 = await runDeliverJob(
      registry,
      { generatedStore, deliveryStore, senders: failing.senders, suppressor },
      JOB,
      { runId: "deliver-1", nowMs: T0 + 60_000, channels: ["webhook"] },
    );
    expect(r1.status).toBe("failed"); // every attempted channel failed: the one pair
    expect(
      await suppressor.wasClaimed("deliver-1", deliveryDestinationFor("webhook")),
    ).toBe(false);
    const retry = spySenders();
    const r2 = await runDeliverJob(
      registry,
      {
        generatedStore,
        deliveryStore: new InMemoryDeliveryDatasetStore(),
        senders: retry.senders,
        suppressor,
      },
      JOB,
      { runId: "deliver-1", nowMs: T0 + 120_000, channels: ["webhook"] },
    );
    expect(retry.calls.webhook).toHaveLength(1);
    expect(r2.channelOutcomes.map((o) => o.status)).toEqual(["delivered"]);
    expect(r2.suppressedClaims).toEqual([]);
  });

  it("the deliver step forwards the async suppressor and surfaces the suppression in its output and descriptor", async () => {
    const { generatedStore, deliveryStore, registry } = await seededWorld();
    const { suppressor } = d1World();
    await suppressor.tryClaim("step-run-1", deliveryDestinationFor("slack"));
    const stepRegistry = new JobStepRegistry();
    registerDeliverStep(stepRegistry, {
      registry,
      generatedStore,
      deliveryStore,
      senders: spySenders().senders,
      suppressor,
    });
    const handler = stepRegistry.resolve(DELIVER_APPLY_STEP);
    const ctx: JobStepContext = {
      jobId: JOB,
      runId: "step-run-1",
      nodePath: "",
      kind: "deliver",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params: { deliverJobId: JOB, channels: ["slack"] },
      input: null,
      now: iso(T0),
    };
    const result = await handler(ctx);
    const output = result.output as { suppressedClaims: string[] };
    expect(output.suppressedClaims).toEqual(["step-run-1 -> slack"]);
    expect(result.descriptor).toContain("suppressed by delivery claim");
    expect(result.descriptor).toContain("step-run-1 -> slack");
  });
});

describe("workflow residency wiring (#4438, #6699)", () => {
  it("the workflow residency's suppressor claims through D1, never a DO door", async () => {
    const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
    const suppressor = createWorkflowDeliveryClaimsSuppressor(env);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(false);
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(true);
    await suppressor.release("run-1", "slack");
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
  });

  it("an unbound AGENT_DB fails the first claim closed with a named error, never a silent send", async () => {
    const env = {} as unknown as Env;
    const suppressor = createWorkflowDeliveryClaimsSuppressor(env);
    await expect(suppressor.tryClaim("run-1", "slack")).rejects.toMatchObject({
      code: "FAILURE_SETTINGS_STORE_UNAVAILABLE",
      context: { reason: expect.stringContaining("DELIVERY_CLAIMS_D1_UNBOUND") },
    });
  });
});
