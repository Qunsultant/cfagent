/**
 * #7523 — D1 bound parameters: one row per statement, no artificial
 * limits.
 *
 * Cloudflare D1 binds at most 100 parameters per STATEMENT; a
 * db.batch() is one atomic query whose statements each obey the
 * limit. 3NF normalization decomposed mas_index_lists into a header
 * plus mas_index_members, and the write became one multi-row insert:
 * Nasdaq-100 is 101 members x 6 columns = 606 parameters, so every
 * feed run against a missing or stale universe failed before the
 * provider was reached. The run-record prune bound job_id + 100
 * kept ids = 101, failing exactly at the cap.
 *
 * The double below enforces Cloudflare's published limit the way D1
 * does — the shared mock does not, which is how this shipped. Every
 * test here fails on the old shape and passes on one row per insert
 * statement in the same atomic batch. No chunk size, no knob: a
 * statement's parameters equal that row's columns.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createD1IndexListDb, D1IndexListStore } from "../src/data/d1IndexListAdapter";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import {
  ensureJobRunRecordsSchema  } from "@supra/flo/data/ports/createJobRunRecordPorts";
import {
  createD1ProfileDb,
  D1ProfileAdapter,
  ensureUserProfileSchema,
} from "@supra/sec";
import type { IndexMember } from "../src/trading";

/** Cloudflare's published D1 limit, enforced like D1 enforces it. */
class LimitD1 extends MockD1Database {
  maxBound = 0;
  override prepare(sql: string) {
    const inner = super.prepare(sql);
    const self = this;
    return {
      bind(...params: unknown[]) {
        self.maxBound = Math.max(self.maxBound, params.length);
        if (params.length > 100) {
          throw new Error(
            `D1_ERROR: too many SQL variables at offset ${sql.length}: ${params.length} bound parameters, limit 100`,
          );
        }
        return inner.bind(...params);
      },
    };
  }
}

function members(n: number): IndexMember[] {
  return Array.from({ length: n }, (_, i) => ({
    symbol: `S${i}`,
    name: `Company ${i}`,
    sector: "Technology",
    exchange: "NASDAQ",
  })) as IndexMember[];
}

function indexStore(d1: LimitD1) {
  return new D1IndexListStore(
    createD1IndexListDb(d1 as unknown as D1Database),
  );
}

describe("#7523 D1 bound parameters — index members", () => {
  it("cold database: 101 members store whole (was 606 parameters in one statement)", async () => {
    const d1 = new LimitD1();
    const store = indexStore(d1);
    const given = members(101);
    const artifact = await store.store({
      index: "nasdaq100",
      snapshotDate: "2026-12-11",
      symbols: given,
      source: "wikipedia",
      sourceLabel: "Wikipedia",
      derivedFromHoldings: false,
    });
    const latest = await store.latest("nasdaq100");
    expect(latest?.id).toBe(artifact.id);
    expect(latest?.symbols).toHaveLength(101);
    expect(latest?.symbols[100]?.symbol).toBe("S100");
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_index_members")
      .get() as { n: number };
    expect(rows.n).toBe(101);
    expect(d1.maxBound).toBeLessThanOrEqual(100);
  });

  it("3,000 members store whole in one atomic batch", async () => {
    const d1 = new LimitD1();
    const store = indexStore(d1);
    await store.store({
      index: "russell3000",
      snapshotDate: "2026-12-11",
      symbols: members(3000),
      source: "iwv",
      sourceLabel: "iShares holdings",
      derivedFromHoldings: true,
    });
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_index_members")
      .get() as { n: number };
    expect(rows.n).toBe(3000);
    expect((await store.latest("russell3000"))?.symbols).toHaveLength(3000);
    expect(d1.maxBound).toBeLessThanOrEqual(100);
  });

  it("a failure mid-batch leaves nothing: no header, no members", async () => {
    const d1 = new LimitD1();
    const store = indexStore(d1);
    // Create the tables through one good store, then poison a symbol.
    await store.store({
      index: "dow",
      snapshotDate: "2026-12-10",
      symbols: members(30),
      source: "wikipedia",
      sourceLabel: "Wikipedia",
      derivedFromHoldings: false,
    });
    d1.sqlite.exec(
      `CREATE TRIGGER poison_member BEFORE INSERT ON mas_index_members
       WHEN NEW.symbol = 'BOOM'
       BEGIN SELECT RAISE(ABORT, 'poisoned member'); END`,
    );
    const given = members(101);
    given[50] = { ...given[50], symbol: "BOOM" } as IndexMember;
    await expect(
      store.store({
        index: "nasdaq100",
        snapshotDate: "2026-12-11",
        symbols: given,
        source: "wikipedia",
        sourceLabel: "Wikipedia",
        derivedFromHoldings: false,
      }),
    ).rejects.toThrow();
    expect(await store.latest("nasdaq100")).toBeUndefined();
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_index_members")
      .get() as { n: number };
    expect(rows.n).toBe(30);
  });
});

describe("#7523 D1 bound parameters — run-record prune at the cap", () => {
  it("105 runs prune to the newest 100 without binding the keep set", async () => {
    const d1 = new LimitD1();
    const db = createD1JobRunRecordDb(d1 as unknown as D1Database);
    await ensureJobRunRecordsSchema(db);
    const store = new D1JobRunRecordStore(db);
    for (let i = 0; i < 105; i++) {
      const started = new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString();
      await store.record({
        system: "orchestrator-schedule",
        jobId: "job-7523-cap",
        operation: "test-op",
        started,
        finished: started,
        outcome: "success",
        triggeredBy: "scheduled",
        tenantId: "primary",
        platformId: "cfagent",
      } as never);
    }
    const rows = d1.sqlite
      .prepare("SELECT COUNT(*) AS n FROM job_run_records WHERE job_id = ?")
      .get("job-7523-cap") as { n: number };
    expect(rows.n).toBe(100);
    expect(d1.maxBound).toBeLessThanOrEqual(100);
  });
});

describe("#7523 D1 bound parameters — identity attribute index", () => {
  it("a profile with 40 IdP attributes indexes whole (was 40 x 6 = 240 in one statement)", async () => {
    const d1 = new LimitD1();
    const db = createD1ProfileDb(d1 as unknown as D1Database);
    await ensureUserProfileSchema(db);
    const store = new D1ProfileAdapter(db);
    const idpAttributes = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`attr_${i}`, `value-${i}`]),
    );
    await store.saveProfile({
      userLogin: "cap-user",
      displayName: null,
      phone: null,
      email: null,
      updatedAtMs: 1234,
      internalUserId: "cap-id",
      tenantId: "primary",
      idpIssuer: null,
      idpAttributes,
      provenance: {},
      idpUpdatedAtMs: null,
    } as never);
    const rows = d1.sqlite
      .prepare(
        "SELECT COUNT(*) AS n FROM agent_identity_attribute_index WHERE internal_user_id = ?",
      )
      .get("cap-id") as { n: number };
    expect(rows.n).toBe(40);
    expect(d1.maxBound).toBeLessThanOrEqual(100);
  });
});

/**
 * Census pin: the data layer may not reintroduce an unbounded
 * multi-row insert or a bound id list, through the DML catalogue or
 * inline Drizzle. A site is safe only when it is one row, a
 * subquery, a literal list, or verified bounded below with grounds.
 */
describe("#7523 census — no unbounded bound-parameter shapes in src/data", () => {
  const DATA_DIR = join(__dirname, "..", "src", "data");
  function dataFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = join(dir, e.name);
      if (e.isDirectory()) return dataFiles(full);
      return e.name.endsWith(".ts") && !e.name.endsWith(".deprecated.ts")
        ? [full]
        : [];
    });
  }

  it("no .values(<plural array>) multi-row insert", () => {
    const offenders: string[] = [];
    for (const file of dataFiles(DATA_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\.values\(\s*([A-Za-z_$][\w$]*)\s*\)/g)) {
        if (/(Rows|Array|List|Items|Entries|Records)$/.test(m[1])) {
          offenders.push(`${file.split("/src/")[1]}: .values(${m[1]})`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("every inArray/notInArray is a subquery, a literal, or verified bounded", () => {
    // Verified 2026-12-11: lookupCandidates returns at most 4
    // phone variants (src/supra/suprasec/core/identity/idpAttributes.ts:275).
    const BOUNDED = new Set(["candidates"]);
    const offenders: string[] = [];
    for (const file of dataFiles(DATA_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(
        /\b(?:notInArray|inArray)\(\s*[^,()]+(?:\([^)]*\))?[^,]*,\s*(\[[^\]]*\]|[A-Za-z_$][\w$]*)/g,
      )) {
        const arg = m[1];
        if (arg.startsWith("[")) continue; // literal list
        if (arg === "keep") continue; // the subquery shape, checked below
        if (BOUNDED.has(arg)) continue;
        offenders.push(`${file.split("/src/")[1]}: ${m[0].slice(0, 90)}`);
      }
      // A `keep` that is awaited is a bound list wearing the
      // subquery's name — the exact #7523 prune bug.
      if (/const keep = await /.test(text)) {
        offenders.push(`${file.split("/src/")[1]}: const keep = await (bound list)`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
