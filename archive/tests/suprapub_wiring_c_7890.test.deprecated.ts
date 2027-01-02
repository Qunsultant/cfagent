// superseded-by: tests/supra/suprapub/component/suprapub-wiring.generated.contract.small.i2.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7890 slice C (parent #7579, refs #7861/#7859/#7860) —
 * real Rec/Who/Que/Set wiring for SupraPub delivery:
 *  - deliverOnce/pub_send outcomes recorded in the Rec-owned
 *    shape through the outcome recorder port.
 *  - tenant/principal from the validated ExecutionContext
 *    threaded into the send door (no login re-resolution on
 *    the gated Slack path when a tenant is carried).
 *  - failed send publishes a claim-check envelope (record
 *    reference only) through MessageProducer; the consumer
 *    re-invokes deliverOnce idempotently; exhausted attempts
 *    dead-letter by name (screener-events-dlq).
 *  - retry policy is the SupraSet `pub.retry.*` family.
 *  - Tik direction: deliver jobs are registered pipeline job
 *    definitions with schedule config (fired by schedule, not
 *    by calling Pub adapters); Via registry entry exists,
 *    Reg capability-registry move remains #7628.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  createAsyncDeliverySuppressor,
  supraPubSend,
  consumeDeliveryRetry,
  type SupraPubDoorCaller,
} from "@supra/pub";
import {
  deliveryOutcomeRecordId,
  type DeliveryOutcomeRecord,
} from "@supra/rec/ports";
import {
  buildDeliveryRetryEnvelope,
  extractDeliveryRetryClaimCheck,
  DELIVERY_RETRY_DLQ,
  DELIVERY_RETRY_EVENT_TYPE,
} from "@supra/que";
import {
  resolvePubRetryPolicy,
  validatePubRetrySetting,
  SUPRASET_SETTING_FAMILIES,
} from "@supra/set";

const caller: SupraPubDoorCaller = {
  userLogin: "octocat",
  principalKind: "session",
  executionContext: {
    tenantId: "tenant-1",
    principalId: "user-1",
    correlationId: "corr-1",
  },
};

function recorder() {
  const records: DeliveryOutcomeRecord[] = [];
  return {
    records,
    recordOutcome: async (r: DeliveryOutcomeRecord) => {
      records.push(r);
    },
    readOutcome: async (id: string) =>
      records.find((r) => r.recordId === id) ?? null,
  };
}

describe("suprapub wiring slice C (#7890)", () => {
  it("records delivered outcome in Rec shape with context tenant/principal", async () => {
    const rec = recorder();
    const slackSend = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      { channel: "slack", destination: "#ops", text: "hi", deliveryKey: "k1" },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        slackSend,
        outcomeRecorder: rec,
        retryProducer: null,
      },
    );
    expect(out.status).toBe("delivered");
    // Tenant from ExecutionContext reaches the gated send.
    expect(slackSend).toHaveBeenCalledWith({
      text: "hi",
      channel: "#ops",
      userLogin: "octocat",
      tenantId: "tenant-1",
    });
    expect(rec.records).toHaveLength(1);
    expect(rec.records[0]).toMatchObject({
      status: "delivered",
      channel: "slack",
      tenantId: "tenant-1",
      principalId: "user-1",
      correlationId: "corr-1",
      attempt: 1,
    });
    expect(rec.records[0].retryPayload).toBeUndefined();
  });

  it("failed send records outcome + publishes claim-check envelope only", async () => {
    const rec = recorder();
    const sent: unknown[] = [];
    const producer = {
      send: async (e: unknown) => {
        sent.push(e);
      },
      sendBatch: async () => {},
    };
    const out = await supraPubSend(
      {},
      { channel: "slack", destination: "#ops", text: "secret text", deliveryKey: "k2" },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        slackSend: async () => ({ ok: false, error: "slack down" }),
        outcomeRecorder: rec,
        retryProducer: producer,
        retryPolicy: { enabled: true, maxAttempts: 3 },
      },
    );
    expect(out.status).toBe("failed");
    expect(rec.records[0]).toMatchObject({ status: "failed", attempt: 1 });
    expect(rec.records[0].retryPayload?.text).toBe("secret text");
    expect(sent).toHaveLength(1);
    const envelope = sent[0] as ReturnType<typeof buildDeliveryRetryEnvelope>;
    expect(envelope.type).toBe(DELIVERY_RETRY_EVENT_TYPE);
    // Claim-check: no message text crosses the bus.
    expect(JSON.stringify(envelope)).not.toContain("secret text");
    const claimCheck = extractDeliveryRetryClaimCheck(envelope);
    expect(claimCheck?.recordId).toBe(rec.records[0].recordId);
    expect(claimCheck?.attempt).toBe(1);
  });

  it("retry policy gates publish: disabled / exhausted publish nothing", async () => {
    for (const policy of [
      { enabled: false, maxAttempts: 3 },
      { enabled: true, maxAttempts: 1 },
    ]) {
      const sent: unknown[] = [];
      await supraPubSend(
        {},
        { channel: "slack", destination: "#ops", text: "hi", deliveryKey: "k3" },
        caller,
        {
          suppressor: createAsyncDeliverySuppressor(),
          slackSend: async () => ({ ok: false, error: "down" }),
          outcomeRecorder: recorder(),
          retryProducer: {
            send: async (e: unknown) => {
              sent.push(e);
            },
            sendBatch: async () => {},
          },
          retryPolicy: policy,
        },
      );
      expect(sent).toHaveLength(0);
    }
  });

  it("consumer re-invokes idempotently; second consume is already_delivered", async () => {
    const rec = recorder();
    const suppressor = createAsyncDeliverySuppressor();
    let failFirst = true;
    const slackSend = vi.fn(async () => {
      if (failFirst) {
        failFirst = false;
        return { ok: false, error: "down" };
      }
      return { ok: true };
    });
    const envelopes: ReturnType<typeof buildDeliveryRetryEnvelope>[] = [];
    const deps = {
      suppressor,
      slackSend,
      outcomeRecorder: rec,
      retryProducer: {
        send: async (e: never) => {
          envelopes.push(e);
        },
        sendBatch: async () => {},
      },
      retryPolicy: { enabled: true, maxAttempts: 3 },
    };
    const first = await supraPubSend(
      {},
      { channel: "slack", destination: "#ops", text: "hi", deliveryKey: "k4" },
      caller,
      deps,
    );
    expect(first.status).toBe("failed");
    expect(envelopes).toHaveLength(1);
    const outcome = await consumeDeliveryRetry({}, envelopes[0], {
      reader: rec,
      maxAttempts: 3,
      sendDeps: deps,
    });
    expect(outcome).toBe("processed");
    expect(slackSend).toHaveBeenCalledTimes(2);
    // Same envelope again: claim already held -> already_delivered, no resend.
    const again = await consumeDeliveryRetry({}, envelopes[0], {
      reader: rec,
      maxAttempts: 3,
      sendDeps: deps,
    });
    expect(again).toBe("processed");
    expect(slackSend).toHaveBeenCalledTimes(2);
    expect(rec.records.map((r) => r.status)).toContain("delivered");
  });

  it("exhausted attempts dead-letter by name into the DLQ", async () => {
    const rec = recorder();
    const record: DeliveryOutcomeRecord = {
      recordId: deliveryOutcomeRecordId({
        deliveryKey: "pub-send:octocat:slack:k5",
        channel: "slack",
        attempt: 3,
        status: "failed",
      }),
      deliveryKey: "pub-send:octocat:slack:k5",
      channel: "slack",
      status: "failed",
      attempt: 3,
      recordedAt: new Date().toISOString(),
      retryPayload: {
        channel: "slack",
        destination: "#ops",
        text: "hi",
        deliveryKey: "k5",
        callerLogin: "octocat",
        principalKind: "session",
      },
    };
    rec.records.push(record);
    const dead: string[] = [];
    const envelope = buildDeliveryRetryEnvelope({
      claimCheck: {
        recordId: record.recordId,
        deliveryKey: record.deliveryKey,
        channel: "slack",
        attempt: 3,
      },
    });
    const outcome = await consumeDeliveryRetry({}, envelope, {
      reader: rec,
      maxAttempts: 3,
      onDeadLetter: (detail) => dead.push(detail),
    });
    expect(outcome).toBe("drop");
    expect(dead[0]).toContain(DELIVERY_RETRY_DLQ);
    expect(DELIVERY_RETRY_DLQ).toBe("screener-events-dlq");
  });

  it("pub.retry family is on the one SupraSet contract, validated by name", () => {
    const pub = SUPRASET_SETTING_FAMILIES.find((f) => f.id === "pub");
    expect(pub?.owner).toBe("SupraPub");
    expect(pub?.keys).toContain("pub.retry.maxAttempts");
    expect(resolvePubRetryPolicy({})).toEqual({ enabled: true, maxAttempts: 3 });
    expect(
      resolvePubRetryPolicy({
        "pub.retry.enabled": "false",
        "pub.retry.maxAttempts": "5",
      }),
    ).toEqual({ enabled: false, maxAttempts: 5 });
    expect(validatePubRetrySetting("pub.retry.maxAttempts", "0")).toMatch(/1 or more/);
    expect(validatePubRetrySetting("pub.retry.enabled", "yes")).toMatch(/true/);
    expect(validatePubRetrySetting("pub.unknown", "1")).toMatch(/unknown pub setting/);
  });

  it("routes thread the carried ExecutionContext; gate resolves by tenant", () => {
    const routes = readFileSync("src/api/v2/routes/suprapubRoutes.ts", "utf8");
    expect(routes).toContain("requestExecutionContext(c.req.raw)");
    expect(routes).toContain("executionContext");
    const gated = readFileSync(
      "src/supra/suprapub/adapters/gatedSlackDelivery.ts",
      "utf8",
    );
    expect(gated).toContain("resolveTenantChannelGateForTenant");
    const queue = readFileSync("src/server/routes/queue.ts", "utf8");
    expect(queue).toContain("dispatchDeliveryRetry");
    const consumer = readFileSync("src/messaging/screenerEventsConsumer.ts", "utf8");
    expect(consumer).toContain("suprapub.delivery_retry");
  });

  it("Tik/Via direction: registered deliver job definitions; Via entry exists", () => {
    const catalogue = readFileSync(
      "src/supra/supraflo/seeds/jobDefinitions.ts",
      "utf8",
    );
    expect(catalogue).toContain("buildAllDeliverPipelineJobDefinitions");
    const deliverJobs = readFileSync(
      "src/supra/suprapub/adapters/deliverPipelineJobs.ts",
      "utf8",
    );
    expect(deliverJobs).toContain("schedule:");
    // #7829: binding lives in SupraReg capabilityBindings, not a door catalogue.
    const bindings = readFileSync(
      "src/supra/suprareg/core/capabilityBindings.ts",
      "utf8",
    );
    expect(bindings).toContain("SUPRAPUB_REGISTRY_ENTRY");
  });
});
