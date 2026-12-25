/**
 * Issue #784 — reflection persistence honesty pins.
 *
 * src/services/reflection.ts used to wrap the already-ran guard, both
 * analysis sections, every finding's recordLearning write, and the
 * run-meta write in bare `catch {}` blocks: a broken mas_learnings store
 * made the weekly reflection silently lose every learning it computed
 * while the run reported success (the persistAudit honesty class).
 * These pins hold the new contract:
 *
 *  - No bare `catch {}` may exist in reflection.ts (source pin).
 *  - Every previously-swallowing site logs via the structured logger
 *    (level error, on the console-info JSON fallback) with
 *    context (repo convention) when its store operation fails.
 *  - Failed learning writes are COUNTED on the run result
 *    (`learningsFailed`, present only when > 0): the run summary never
 *    claims learnings it failed to persist. Failed analysis sections
 *    are counted likewise (`analysisFailures`).
 *  - The already-ran guard fails OPEN, deliberately and documented:
 *    if the guard read fails, the run proceeds and the failure is
 *    logged — failing closed would silently disable the learning loop.
 *  - Happy path is byte-identical: same findings, same writes, same
 *    result shape (no failure keys), same run-meta text.
 *
 * Red/green note: the log/count pins and the source pin fail on
 * pre-change code; the happy-path, guard-skip and not-Sunday pins are
 * characterization pins that pass on both sides by design.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { runReflection } from "../src/services/reflection";
import { FakeD1Database } from "./helpers/fakeD1";

// A Sunday (the weekly guard only fires on Sundays).
const SUNDAY = new Date("2026-10-18T12:00:00.000Z");
const MONDAY = new Date("2026-10-19T12:00:00.000Z");

type FailPredicate = (text: string, params: any[]) => boolean;

/**
 * D1 fake (FakeD1Database as AGENT_DB) for the learnings/reviews
 * services. `fail` injects a store failure for matching statements.
 */
function makeFakeSql(fail?: FailPredicate) {
  const db = new FakeD1Database();
  const insertRow = (table: string, row: Record<string, any>) => {
    const cols = Object.keys(row);
    db.sqlite
      .prepare(
        `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
      )
      .run(...(cols.map((c) => row[c]) as never[]));
  };
  // Live array view over a D1 table: length/find/filter/index read
  // current rows; push inserts (seed seam).
  const liveRows = (table: string): any[] =>
    new Proxy([] as any[], {
      get(_target, prop) {
        const rows = db.sqlite
          .prepare(`SELECT * FROM ${table} ORDER BY rowid ASC`)
          .all() as any[];
        if (prop === "length") return rows.length;
        if (prop === "push")
          return (...items: any[]) => {
            for (const item of items) insertRow(table, item);
            return rows.length + items.length;
          };
        const value = (rows as any)[prop];
        return typeof value === "function" ? value.bind(rows) : value;
      },
    });
  const learnings = liveRows("mas_learnings");
  const reviews = liveRows("mas_strategy_reviews");
  // Fail-injecting AGENT_DB wrapper: matching statements throw.
  const wrapped = {
    prepare(text: string) {
      const stmt: any = db.prepare(text);
      const wrap = (s: any, params: any[]): any => ({
        bind: (...p: any[]) => wrap(s.bind(...p), p),
        all: async () => {
          if (fail && fail(text, params)) throw new Error("injected store failure");
          return s.all();
        },
        run: async () => {
          if (fail && fail(text, params)) throw new Error("injected store failure");
          return s.run();
        },
        first: async (...a: any[]) => {
          if (fail && fail(text, params)) throw new Error("injected store failure");
          return s.first(...a);
        },
        raw: async () => {
          if (fail && fail(text, params)) throw new Error("injected store failure");
          return s.raw();
        },
      });
      return wrap(stmt, []);
    },
    batch: (stmts: any[]) => (db as any).batch(stmts),
    exec: (q: string) => db.exec(q),
  };
  const env = { AGENT_DB: wrapped } as any;
  return { sql: wrapped, learnings, reviews, env, db };
}

function seedApprovedReviews(reviews: any[], n: number, label = "Momentum breakout") {
  for (let i = 0; i < n; i++) {
    reviews.push({
      id: `rev_${i}`, symbol: "AAPL", candidate_id: `cand_${i}`, label,
      rank: i + 1, rationale: "test", quant_status: "verified",
      decision: "approved", decided_at: "2026-10-17T00:00:00.000Z",
      created_at: "2026-10-17T00:00:00.000Z",
    });
  }
}

let errSpy: ReturnType<typeof vi.spyOn>;
let infoSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  // #3515 S3: reflection.ts logs via the structured logger, whose
  // fallback sink writes every event as one JSON line via console.info,
  // regardless of level — console.error is never called.
  infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  errSpy.mockRestore();
  infoSpy.mockRestore();
});
type StructuredEvent = { operation: string; level: string; fields: Record<string, unknown> };
const structuredEvents = (): StructuredEvent[] => {
  const events: StructuredEvent[] = [];
  for (const call of infoSpy.mock.calls) {
    try {
      const parsed = JSON.parse(String(call[0])) as {
        operation?: unknown;
        level?: unknown;
        fields?: unknown;
      };
      if (parsed && typeof parsed.operation === "string") {
        events.push({
          operation: parsed.operation,
          level: typeof parsed.level === "string" ? parsed.level : "",
          fields:
            parsed.fields && typeof parsed.fields === "object"
              ? (parsed.fields as Record<string, unknown>)
              : {},
        });
      }
    } catch {
      // Non-JSON console.info lines are not structured events.
    }
  }
  return events;
};
// The structured event's message field, joined across events —
// the same text the old console.error lines carried.
const loggedText = () =>
  structuredEvents()
    .map((e) => String(e.fields.message ?? ""))
    .join("\n");

describe("runReflection — persistence honesty (#784)", () => {
  it("happy path: findings persist, result shape and run-meta text unchanged, nothing logged", async () => {
    const { sql, learnings, reviews, env } = makeFakeSql();
    seedApprovedReviews(reviews, 5);
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].domain).toBe("strategy_ranking");
    expect(result.learningsRecorded).toBe(1);
    expect("learningsFailed" in result).toBe(false);
    expect("analysisFailures" in result).toBe(false);
    expect(learnings).toHaveLength(2);
    const meta = learnings.find((l) => l.domain === "reflection_meta");
    expect(meta?.observation).toBe("Weekly reflection completed: 1 findings, 1 learnings recorded.");
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("all learning writes fail: counted in learningsFailed, logged, findings still computed", async () => {
    const { sql, learnings, reviews, env } = makeFakeSql((text) => /INSERT INTO mas_learnings/i.test(text));
    seedApprovedReviews(reviews, 5);
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.findings).toHaveLength(1);
    expect(result.learningsRecorded).toBe(0);
    expect(result.learningsFailed).toBe(2); // the finding write + the run-meta write
    expect(learnings).toHaveLength(0);
    const events = structuredEvents();
    expect(events.length).toBeGreaterThanOrEqual(2);
    const persistFailed = events.find((e) => e.operation === "reflection.persist_learning_failed");
    expect(persistFailed).toBeDefined();
    expect(persistFailed?.level).toBe("error");
    expect(persistFailed?.fields.domain).toBe("strategy_ranking");
    const metaFailed = events.find((e) => e.operation === "reflection.persist_run_meta_failed");
    expect(metaFailed).toBeDefined();
    expect(metaFailed?.level).toBe("error");
    expect(loggedText()).toContain("[Reflection]");
  });

  it("only the run-meta write fails: finding lands, failure counted and logged", async () => {
    const { sql, learnings, reviews, env } = makeFakeSql(
      (text, params) => /INSERT INTO mas_learnings/i.test(text) && params[1] === "reflection_meta"
    );
    seedApprovedReviews(reviews, 5);
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.learningsRecorded).toBe(1);
    expect(result.learningsFailed).toBe(1);
    expect(learnings).toHaveLength(1);
    expect(learnings[0].domain).toBe("strategy_ranking");
    const metaFailed = structuredEvents().find(
      (e) => e.operation === "reflection.persist_run_meta_failed",
    );
    expect(metaFailed).toBeDefined();
    expect(metaFailed?.level).toBe("error");
    expect(loggedText()).toMatch(/run-meta|already-ran guard/);
  });

  it("already-ran guard read fails: run proceeds (deliberate fail-open) and the failure is logged", async () => {
    const { sql, reviews, env } = makeFakeSql(
      (text, params) => /FROM mas_learnings/i.test(text) && params[0] === "reflection_meta"
    );
    seedApprovedReviews(reviews, 5);
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.skipped).toBeUndefined();
    expect(result.findings).toHaveLength(1);
    expect(result.learningsRecorded).toBe(1);
    const events = structuredEvents();
    expect(events.length).toBe(1);
    expect(events[0].operation).toBe("reflection.already_ran_guard_check_failed");
    expect(events[0].level).toBe("error");
    expect(loggedText()).toMatch(/guard/i);
  });

  it("already-ran guard still skips when a reflection_meta learning exists this week", async () => {
    const { sql, learnings, env } = makeFakeSql();
    learnings.push({
      id: "learn_meta_prev", domain: "reflection_meta",
      observation: "Weekly reflection completed: 0 findings, 0 learnings recorded.",
      evidence_refs: "[]", confidence: 1.0, source: "reflection",
      created_at: "2026-10-18T06:00:00.000Z", superseded_by: null,
    });
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.skipped).toBe("already ran this week");
    expect(result.learningsRecorded).toBe(0);
    expect(learnings).toHaveLength(1); // no new writes
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("strategy-review section fails: counted in analysisFailures, other sections still run", async () => {
    const { sql, learnings, env } = makeFakeSql((text) => /FROM mas_strategy_reviews/i.test(text));
    learnings.push({
      id: "learn_stale_1", domain: "screener_thresholds",
      observation: "Threshold tuned long ago and never re-checked.",
      evidence_refs: "[]", confidence: 0.5, source: "human",
      created_at: new Date(Date.now() - 100 * 86_400_000).toISOString(), superseded_by: null,
    });
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.analysisFailures).toBe(1);
    expect("learningsFailed" in result).toBe(false);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].domain).toBe("screener_thresholds");
    expect(result.learningsRecorded).toBe(1);
    const reviewFailed = structuredEvents().find(
      (e) => e.operation === "reflection.strategy_review_analysis_failed",
    );
    expect(reviewFailed).toBeDefined();
    expect(reviewFailed?.level).toBe("error");
    expect(loggedText()).toMatch(/Strategy-review/);
    const meta = learnings.find((l) => l.domain === "reflection_meta");
    expect(meta?.observation).toContain("analysis section");
  });

  it("stale-learning section fails: counted in analysisFailures, review findings still recorded", async () => {
    const { sql, reviews, learnings, env } = makeFakeSql(
      (text) => /FROM mas_learnings/i.test(text) && !text.includes("domain =")
    );
    seedApprovedReviews(reviews, 5);
    const result = await runReflection(sql, SUNDAY, env);
    expect(result.analysisFailures).toBe(1);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].domain).toBe("strategy_ranking");
    expect(result.learningsRecorded).toBe(1);
    expect(learnings.filter((l) => l.domain === "strategy_ranking")).toHaveLength(1);
    const staleFailed = structuredEvents().find(
      (e) => e.operation === "reflection.stale_learning_analysis_failed",
    );
    expect(staleFailed).toBeDefined();
    expect(staleFailed?.level).toBe("error");
    expect(loggedText()).toMatch(/Stale-learning/);
  });

  it("not Sunday: skips without touching the store", async () => {
    const { sql } = makeFakeSql(() => true); // any store call would throw
    const result = await runReflection(sql, MONDAY);
    expect(result).toEqual({ findings: [], learningsRecorded: 0, skipped: "not Sunday" });
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("source pin: no bare catch {} remains in reflection.ts", () => {
    const src = readFileSync(
      path.join(fileURLToPath(new URL("../src", import.meta.url)), "services/reflection.ts"),
      "utf-8"
    );
    expect(src).not.toMatch(/catch\s*\{\s*\}/);
  });
});
