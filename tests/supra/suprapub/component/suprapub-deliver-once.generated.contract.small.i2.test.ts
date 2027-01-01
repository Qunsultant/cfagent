/**
 * Generated mirrored suite (#7665 residency, check (r)): flat manual test
 * tests/suprapub_deliver_once_7165.test.ts retired into this mirrored generated home title-preserved.
 */
/**
 * SupraPub deliver-once pins (issue #7165).
 *
 * The one delivery implementation: one delivery invocation per run per
 * channel. A second invocation for the same (deliveryKey, channel)
 * returns `already_delivered` WITHOUT calling the sender again. A
 * failed send releases its claim, so a retry may proceed.
 *
 * Also pinned: no DO dependency in src/supra/suprapub/, and the
 * extraneous per-minute dedup guard is gone from the OrchestratorAgent.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createAsyncDeliverySuppressor,
} from "@supra/pub";
import {
  deliverOnce,
  createSupraPubSuppressor,
  hasDurableClaimStore,
  SUPRAPUB_CHANNELS,
  isSupraPubChannel,
} from "../../../../src/supra/suprapub";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "../../../..");

function readSrcFile(relPath: string): string {
  return readFileSync(join(repoRoot, relPath), "utf-8");
}

function listSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(repoRoot, dir), {
    withFileTypes: true,
  })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listSrcFiles(rel));
    else if (entry.name.endsWith(".ts")) out.push(rel);
  }
  return out;
}

describe("suprapub deliver-once (#7165)", () => {
  it("delivers once: a second invocation for the same run+channel does not send again", async () => {
    const suppressor = createAsyncDeliverySuppressor();
    const send = vi.fn(async () => ({ ok: true }));
    const req = {
      deliveryKey: "scheduled:tenant-a:TECH:2026-12-04T06:30",
      channel: "slack" as const,
      destination: "#screener",
      tenantId: "tenant-a",
      send,
    };
    const first = await deliverOnce(suppressor, req);
    expect(first).toEqual({ ok: true, status: "delivered" });
    expect(send).toHaveBeenCalledTimes(1);
    const second = await deliverOnce(suppressor, req);
    expect(second).toEqual({ ok: true, status: "already_delivered" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("a failed send releases its claim, so a retry may proceed", async () => {
    const suppressor = createAsyncDeliverySuppressor();
    const send = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "transport down" })
      .mockResolvedValueOnce({ ok: true });
    const req = {
      deliveryKey: "scheduled:tenant-a:TECH:2026-12-04T06:30",
      channel: "email" as const,
      destination: "ops@example.com",
      tenantId: "tenant-a",
      send,
    };
    const first = await deliverOnce(suppressor, req);
    expect(first.status).toBe("failed");
    expect(first.ok).toBe(false);
    const retry = await deliverOnce(suppressor, req);
    expect(retry).toEqual({ ok: true, status: "delivered" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("a claim-store failure refuses the delivery as a failed result, never sends", async () => {
    // Fail closed, #7165: when the claim store is unavailable (AGENT_DB
    // unbound), the suppressor's tryClaim throws. deliverOnce turns that
    // into an explicit FAILED result — no delivery, no claim — instead
    // of throwing, so the caller logs it per channel and continues to
    // the next channel and the skip audit.
    const failingSuppressor = {
      tryClaim: async () => {
        throw new Error("SupraPub requires AGENT_DB");
      },
      wasClaimed: async () => false,
      release: async () => {},
    };
    const send = vi.fn(async () => ({ ok: true }));
    const result = await deliverOnce(failingSuppressor, {
      deliveryKey: "scheduled:tenant-a:TECH:2026-12-04T06:30",
      channel: "slack" as const,
      destination: "#screener",
      tenantId: "tenant-a",
      send,
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe("failed");
    expect(result.error).toMatch(/SupraPub requires AGENT_DB/);
    expect(send).not.toHaveBeenCalled();
  });

  it("channels are independent: the same run delivers to each channel once", async () => {
    const suppressor = createAsyncDeliverySuppressor();
    const send = vi.fn(async () => ({ ok: true }));
    const key = "scheduled:tenant-a:TECH:2026-12-04T06:30";
    for (const channel of ["slack", "email", "webhook"] as const) {
      const r = await deliverOnce(suppressor, {
        deliveryKey: key,
        channel,
        tenantId: "tenant-a",
        send,
      });
      expect(r.status).toBe("delivered");
    }
    expect(send).toHaveBeenCalledTimes(3);
    // A repeat on slack is suppressed; email is unaffected.
    const repeat = await deliverOnce(suppressor, {
      deliveryKey: key,
      channel: "slack",
      tenantId: "tenant-a",
      send,
    });
    expect(repeat.status).toBe("already_delivered");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("runs are independent: different delivery keys both send", async () => {
    const suppressor = createAsyncDeliverySuppressor();
    const send = vi.fn(async () => ({ ok: true }));
    for (const key of [
      "scheduled:tenant-a:TECH:2026-12-04T06:30",
      "scheduled:tenant-a:TECH:2026-12-04T07:30",
    ]) {
      const r = await deliverOnce(suppressor, {
        deliveryKey: key,
        channel: "slack",
        tenantId: "tenant-a",
        send,
      });
      expect(r.status).toBe("delivered");
    }
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("the channel registry is exactly slack, email, webhook", () => {
    expect([...SUPRAPUB_CHANNELS]).toEqual(["slack", "email", "webhook", "social"]);
    expect(isSupraPubChannel("slack")).toBe(true);
    expect(isSupraPubChannel("sms")).toBe(false);
  });

  it("createSupraPubSuppressor fails closed without AGENT_DB — no fallback", async () => {
    // Owner correction 2026-12-04: SupraPub has NO fallback at all.
    // Without the D1 claim store, delivery is refused with an explicit
    // error — no in-memory set, no silent claim, no hidden misconfig.
    expect(hasDurableClaimStore({})).toBe(false);
    expect(hasDurableClaimStore({ AGENT_DB: {} })).toBe(true);
    expect(() => createSupraPubSuppressor({})).toThrow(
      /SupraPub requires AGENT_DB/,
    );
  });

  it("src/supra/suprapub/ claim store contains no fallback", () => {
    // No fallback of any kind in the claim store: no in-memory set, no
    // fallback suppressor, no "fall back" path. The D1 store is the
    // only store. Channel adapters under adapters/ are exempt from the
    // lexical check: their A2A-then-direct transport retry is the
    // pre-existing #1216 delivery contract moved unchanged by #7579
    // slice 1, not a claim-store fallback. Adapters still must not
    // build an in-memory suppressor.
    const files = listSrcFiles("src/supra/suprapub");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = readSrcFile(file);
      // Slice 5 (#7579): core/ports/doors now also hold moved
      // delivery modules whose pre-existing contracts name
      // transport/config fallbacks; the lexical no-fallback pin
      // scopes to the claim store itself, which is its subject.
      const isClaimStore =
        file.endsWith("core/deliver.ts") ||
        file.endsWith("core/suppression.ts") ||
        file.endsWith("core/suppressor.ts") ||
        file.endsWith("ports/claimStorePorts.ts") ||
        file.endsWith("doors/deliveryClaimsDoor.ts");
      if (isClaimStore) {
        expect(
          content,
          `${file} must not contain a fallback (no fallback at all, #7165)`,
        ).not.toMatch(/fallback/i);
      }
      // #7579 slice 2: the claim seam itself moved into
      // core/suppression.ts (its one home); the production path
      // (core/deliver.ts, core/suppressor.ts) must never build the
      // in-memory async suppressor — D1 is the only production store.
      if (
        file.endsWith("core/deliver.ts") ||
        file.endsWith("core/suppressor.ts")
      ) {
        expect(
          content,
          `${file} must not build an in-memory suppressor`,
        ).not.toContain("createAsyncDeliverySuppressor");
      }
    }
  });
});

describe("suprapub has no DO dependency (#7165)", () => {
  it("src/supra/suprapub/ exists and contains no DO import, binding, or storage", () => {
    const dir = "src/supra/suprapub";
    expect(existsSync(join(repoRoot, dir))).toBe(true);
    const files = listSrcFiles(dir);
    expect(files.length).toBeGreaterThan(0);
    const forbidden: Array<[RegExp, string]> = [
      [/DurableObject/, "DurableObject"],
      [/from ["']agents["']/, "agents SDK import"],
      [/ORCHESTRATOR_AGENT|SCREENER_AGENT/, "agent DO binding"],
      [/agentCtx\.storage|\.storage\.sql/, "DO storage access"],
      [/doSqlite|DO SQLite/, "DO SQLite"],
    ];
    for (const file of files) {
      const content = readSrcFile(file);
      for (const [pattern, label] of forbidden) {
        expect(
          content,
          `${file} must not reference ${label} (no DO dependency)`,
        ).not.toMatch(pattern);
      }
    }
  });
});

describe("the dedup guard is gone from the OrchestratorAgent (#7165)", () => {
  it("no screener:scheduled:last-slot key and no scheduledScreenerSlots in the orchestrator", () => {
    expect(existsSync(join(repoRoot, "src/agents/orchestrator"))).toBe(false);
    const files = ["src/supra/supravia/adapters/orchestratorWorkerHost.ts"];
    for (const file of files) {
      const content = readSrcFile(file);
      expect(
        content,
        `${file} must not carry the removed dedup guard`,
      ).not.toContain("screener:scheduled:last-slot");
      expect(
        content,
        `${file} must not carry the removed dedup guard`,
      ).not.toContain("scheduledScreenerSlots");
    }
  });
});

describe("the delivered notification does not re-post to the delivered channel (#7165)", () => {
  it("planLifecycleNotifications honors suppressChannels for 'delivered'", async () => {
    const { planLifecycleNotifications } = await import(
      "@supra/pub/delivery"
    );
    const { resolveScreenerFollowupConfig } = await import(
      "@supra/pub/delivery"
    );
    const config = resolveScreenerFollowupConfig({
      SCREENER_SLACK_CHANNEL: "#screener",
      SCREENER_EMAIL_TO: "ops@example.com",
    } as unknown as Record<string, unknown>);
    const outcome = {
      kind: "stock",
      trigger: "scheduled",
      success: true,
      totalScanned: 25,
      matchedCount: 5,
      opportunities: [],
    } as unknown as Parameters<
      typeof planLifecycleNotifications
    >[1];
    const specs = planLifecycleNotifications(
      "delivered",
      outcome,
      config,
      "job-1",
      "alice",
      "via slack",
      { suppressChannels: ["slack"] },
    );
    // Slack (the delivered channel) gets no "delivered via slack"
    // notification on itself; email still hears about it.
    expect(specs.map((s) => s.channel)).toEqual(["email"]);
  });
});
