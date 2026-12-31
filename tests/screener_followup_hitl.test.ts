/**
 * Issue #1347 (owner ruling 2026-10-24, reversing the #277 flip-ON
 * for RUN deliveries): followup.deliver jobs SEND immediately even
 * with report-dispatch HITL enabled — no hold, no confirmation row.
 * The research-report dispatch gate (reportDispatch module, tested
 * below) is a different surface and is untouched by this change.
 */
import { asyncJobTestDb } from "./async-job-test-db";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  executeAsyncJob,
  getAsyncJob,
  submitAsyncJob,
  type AsyncJobsDeps,
} from "../src/supra/supraflo/index";
import { MockD1Database } from "./mock-d1";
import {
  createReportConfirmation,
  getReportConfirmation,
  type ReportDispatchDeps,
} from "@supra/pub/research";
import { createReportConfirmationAdapter } from "../src/data/createReportConfirmationPorts";
import { type ScreenerRunOutcome } from "@supra/pub/delivery";
import { getReportDispatchHitlD1 } from "@supra/set";

/** Stateful fake (same harness as the S2–S5 suites). */
class StatefulAsyncSql {
  rows: Array<Record<string, unknown>> = [];

  exec(
    query: string,
    ...args: unknown[]
  ): { rowsWritten: number } & Iterable<Record<string, unknown>> {
    const q = query.trim().replace(/\s+/g, " ");
    const wrap = (rows: Array<Record<string, unknown>>, rowsWritten = 0) =>
      Object.assign(rows, { rowsWritten });
    if (/^CREATE TABLE|^CREATE INDEX|^PRAGMA|^ALTER/i.test(q)) return wrap([]);
    if (/^DELETE FROM mas_async_jobs/i.test(q)) return wrap([]);
    if (/^INSERT INTO mas_async_jobs/i.test(q)) {
      const cols = q
        .match(/\(([^)]+)\)/)![1]
        .split(",")
        .map((c) => c.trim());
      const tokens = q
        .match(/VALUES \(([^)]+)\)/i)![1]
        .split(",")
        .map((c) => c.trim());
      const row: Record<string, unknown> = {};
      let ai = 0;
      cols.forEach((col, i) => {
        row[col] = tokens[i] === "?" ? (args[ai++] ?? null) : tokens[i].replace(/^'|'$/g, "");
      });
      this.rows.push(row);
      return wrap([], 1);
    }
    if (/^UPDATE mas_async_jobs/i.test(q)) {
      const setPart = q.match(/SET (.+?) WHERE/i)![1];
      const assigns = setPart.split(",").map((s) => s.trim());
      let ai = 0;
      const updates: Array<[string, unknown]> = assigns.map((a) => {
        const [col, expr] = a.split("=").map((s) => s.trim());
        return [col, expr === "?" ? args[ai++] : expr.replace(/^'|'$/g, "")] as [string, unknown];
      });
      const wherePart = q.split(/ WHERE /i)[1] ?? "";
      let jobId: unknown;
      let wi = ai;
      for (const cond of wherePart.split(/ AND /i)) {
        if (cond.includes("?")) {
          if (/job_id\s*=\s*\?/.test(cond)) jobId = args[wi];
          wi++;
        }
      }
      let written = 0;
      for (const row of this.rows) {
        if (row.job_id === jobId) {
          for (const [col, val] of updates) row[col] = val;
          written = 1;
        }
      }
      return wrap([], written);
    }
    if (/^SELECT/i.test(q)) {
      const listMatch = q.match(/SELECT (.+?) FROM mas_async_jobs/i);
      if (!listMatch) return wrap([]);
      const cols = listMatch[1].split(",").map((c) => c.trim());
      let rows = [...this.rows];
      if (/WHERE job_id = \?/i.test(q)) rows = rows.filter((r) => r.job_id === args[0]);
      if (/ORDER BY created_at DESC/i.test(q))
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      if (/LIMIT \?/i.test(q)) rows = rows.slice(0, Number(args[args.length - 1]));
      return wrap(
        rows.map((row) => {
          const out: Record<string, unknown> = {};
          for (const col of cols) out[col] = row[col] ?? null;
          return out;
        }),
      );
    }
    throw new Error(`StatefulAsyncSql: unsupported: ${q.slice(0, 80)}`);
  }
}

const outcome: ScreenerRunOutcome = {
  kind: "stock",
  trigger: "manual",
  success: true,
  pdfKeys: ["k1"],
  matchedCount: 2,
  totalScanned: 50,
  universe: "NASDAQ100",
  reportUrl: "/api/v2/screener/reports.pdf?key=k1",
};

function makeCtx(
  sql: StatefulAsyncSql,
  hitl: boolean,
  sent: string[],
  confirmations: string[],
): AsyncJobsDeps {
  const storage = sql as unknown as AsyncJobsDeps["agentCtx"]["storage"]["sql"];
  return {
    // #6102: the followup.deliver blocking audit writes to D1 now —
    // bind a fresh mock per ctx (a null port fails the job).
    env: { SLACK_WEBHOOK_URL: "https://hooks.slack.com/x", AGENT_DB: asyncJobTestDb(sql) },
    agentCtx: { storage: { sql: storage } },
    ensureTables: () => storage,
    sessionKey: () => "session-1",
    schedule: async () => ({}),
    audit: () => {},
    // Issue #2178 (Q7 S2): followup.deliver jobs now audit
    // their claim through the ORM events repo — no-op here.
    getOrm: () => ({ events: { create: () => ({}) } }),
    routeRequest: async () => new Response("{}", { status: 200 }),
    nlqSchedulingPort: () => {
      throw new Error("unused");
    },
    copilotStockScreenPort: () => {
      throw new Error("unused");
    },
    followupReportPort: () => ({
      getStockPdf: async () => null,
      getOptionsPdf: async () => null,
    }),
    followupDeliveryPort: () => ({
      deliver: async (input: { channel: string }) => {
        sent.push(input.channel);
        return { ok: true, detail: "sent-1" };
      },
      notify: async () => ({ ok: true }),
    }),
    reportDispatchHitlEnabled: () => hitl,
    createScreenerConfirmation: (payloadJson: string) => {
      confirmations.push(payloadJson);
      return "rc_test123";
    },
  } as unknown as AsyncJobsDeps;
}

async function submitDelivery(
  ctx: AsyncJobsDeps,
  extra?: Record<string, unknown>,
): Promise<string> {
  const { jobId } = await submitAsyncJob(undefined, undefined, ctx, {
    capability: "followup.deliver",
    payload: {
      outcome,
      userLogin: "alice",
      channel: "slack",
      artifacts: [{ key: "k1", fileName: "screen.pdf" }],
      ...extra,
    },
    parentJobId: "main-1",
    jobKind: "delivery",
    channel: "slack",
    displayName: "Deliver by Slack — Stock screen",
  } as never);
  return jobId;
}

describe("followup.deliver under report-dispatch HITL (#1347: no hold for runs)", () => {
  it("sends immediately even with HITL on: job completes 'sent', no confirmation is created", async () => {
    const sql = new StatefulAsyncSql();
    const sent: string[] = [];
    const confirmations: string[] = [];
    const ctx = makeCtx(sql, true, sent, confirmations);
    const jobId = await submitDelivery(ctx);
    await executeAsyncJob(undefined, undefined, ctx, { jobId });
    const rec = await getAsyncJob(undefined, undefined, ctx, jobId);
    expect(rec?.status).toBe("completed");
    expect(rec?.result).toMatchObject({ status: "sent", channel: "slack" });
    expect(sent).toEqual(["slack"]);
    expect(confirmations).toEqual([]);
  });

  it("an approval marker is inert: delivery sends (the hold no longer exists)", async () => {
    const sql = new StatefulAsyncSql();
    const sent: string[] = [];
    const confirmations: string[] = [];
    const ctx = makeCtx(sql, true, sent, confirmations);
    const jobId = await submitDelivery(ctx, { approvedConfirmationId: "rc_test123" });
    await executeAsyncJob(undefined, undefined, ctx, { jobId });
    expect((await getAsyncJob(undefined, undefined, ctx, jobId))?.result).toMatchObject({
      status: "sent",
      channel: "slack",
    });
    expect(sent).toEqual(["slack"]);
    expect(confirmations).toEqual([]);
  });

  it("with HITL off the delivery sends and no confirmation is created", async () => {
    const sql = new StatefulAsyncSql();
    const sent: string[] = [];
    const confirmations: string[] = [];
    const ctx = makeCtx(sql, false, sent, confirmations);
    const jobId = await submitDelivery(ctx);
    await executeAsyncJob(undefined, undefined, ctx, { jobId });
    expect((await getAsyncJob(undefined, undefined, ctx, jobId))?.result).toMatchObject({
      status: "sent",
    });
    expect(confirmations).toEqual([]);
  });
});

describe("reportDispatch screener confirmations", () => {
  function dispatchCtx(
    settings: Array<{ key: string; value: string }>,
    inserted: unknown[][],
  ): ReportDispatchDeps {
    const sql = {
      exec(query: string, ...args: unknown[]) {
        const q = query.trim().replace(/\s+/g, " ");
        if (/^SELECT value FROM mas_settings/i.test(q)) {
          const row = settings.find((s) => s.key === args[0]);
          return Object.assign(row ? [{ value: row.value }] : [], { rowsWritten: 0 });
        }
        // #4386 (#4282 P6c): the settings get() now dispatches the
        // catalogue's Repository findById entry, so the Repository's
        // SELECT * shape arrives here; the row is the mapped record.
        if (/^SELECT \* FROM mas_settings WHERE/i.test(q)) {
          const row = settings.find((s) => s.key === args[0]);
          return Object.assign(row ? [{ key: row.key, value: row.value }] : [], { rowsWritten: 0 });
        }
        if (/^DELETE FROM mas_report_confirmations/i.test(q))
          return Object.assign([], { rowsWritten: 0 });
        if (/^INSERT INTO mas_report_confirmations/i.test(q)) {
          inserted.push(args);
          return Object.assign([], { rowsWritten: 1 });
        }
        return Object.assign([], { rowsWritten: 0 });
      },
    };
    const env = { AGENT_DB: new MockD1Database() };
    return {
      env,
      // #7893: confirmations are D1-only.
      reportConfirmationStore: createReportConfirmationAdapter(env as never),
      ensureTables: () => sql,
      getOrm: () => {
        throw new Error("no orm");
      },
      sendReportEmail: async () => true,
      sendReportWebhook: async () => ({ success: true }),
    } as unknown as ReportDispatchDeps;
  }

  it("getReportDispatchHitlD1 reads the D1 setting (default ON since #1144; explicit '0' opts out) — #7577 SupraSet-owned", async () => {
    const port = (value: string | null) => ({
      get: async () => value,
      set: async () => undefined,
    });
    expect(await getReportDispatchHitlD1(port(null))).toBe(true);
    expect(await getReportDispatchHitlD1(port("1"))).toBe(true);
    expect(await getReportDispatchHitlD1(port("0"))).toBe(false);
  });

  it("createReportConfirmation accepts the screener kind and stores the payload as pending", async () => {
    const inserted: unknown[][] = [];
    const ctx = dispatchCtx([], inserted);
    const id = await createReportConfirmation(
      undefined,
      undefined,
      ctx,
      24 * 60 * 60 * 1000,
      "screener",
      '{"delivery":{}}',
      null,
    );
    expect(id).toMatch(/^rc_/);
    // #7893/#7884: the row lands in the D1 confirmation store, not DO SQL.
    const row = await ctx.reportConfirmationStore!.getById(id);
    expect(row?.kind).toBe("screener");
    expect(row?.payload_json).toBe('{"delivery":{}}');
    expect(row?.status).toBe("pending");
    expect(inserted).toHaveLength(0);
    const viaPort = await getReportConfirmation(undefined, undefined, ctx, id);
    expect(viaPort.kind).toBe("screener");
    expect(viaPort.payload_json).toBe('{"delivery":{}}');
    expect(viaPort.status).toBe("pending");
  });
});

describe("approval-release wiring pins", () => {
  it("the reports approve handler releases screener confirmations via the resubmission port", async () => {
    const src = readFileSync("src/server/routes/handlers/reports.ts", "utf8");
    expect(src).toContain('row.kind === "screener"');
    expect(src).toContain("submitFollowupDelivery");
  });
  it("the orchestrator keeps the release port but no longer wires async-job HITL ports (#1347)", async () => {
    // #2942: the reports route context is built in supra/supravia/routeDispatch.ts.
    const src = readFileSync("src/supra/supravia/routeDispatch.ts", "utf8");
    expect(src).toContain("submitFollowupDelivery:");
    expect(src).not.toContain("reportDispatchHitlEnabled:");
    expect(src).not.toContain("createScreenerConfirmation:");
  });
});
