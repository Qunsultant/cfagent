// @vitest-environment node
/**
 * #2359 (#1976 step 4d) — family census for the orchestrator
 * tables + bypass closure.
 *
 * Mirrors the global D-D census pin's own patterns (surface-1
 * execution sites; writer-set scan with the same comment
 * stripping and constant resolution) over this slice's family:
 *
 *   - every consumer file reaches ZERO surface-1 sites; the
 *     two named remainders are orchestrator.ts (4: the ADR-out
 *     legacy ai-chat lift + the G-7 mas_settings DDL, both
 *     explicitly out of this slice) and reportDispatch.ts (3:
 *     the G-7 mas_settings read/write pair, untouched);
 *   - the new data-layer files carry exactly the moved
 *     statements;
 *   - the writer sets for the closed tables name exactly the
 *     new adapters (plus, for mas_messages / mas_transactions
 *     / mas_ads, the remaining out-of-slice bypasses the
 *     parent's global pin still carries: masRetentionIndexes
 *     for #2362, the payments route for #2360).
 *
 * The parent updates the global pin at ship time from these
 * same numbers.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STORAGE_EXEC_PATTERN =
  /(?:\bsql|\bstorage|this\.sql|ctx\.storage(?:\.sql)?|\.sql)\s*\.\s*exec\s*\(/g;
const AS_ANY_EXEC_PATTERN = /\(\s*[\w.[\]]+\s+as\s+any\s*\)\s*\.\s*exec\s*\(/g;

function read(rel: string): string {
  return readFileSync(rel, "utf8");
}

function count(text: string, pattern: RegExp): number {
  return (text.match(pattern) ?? []).length;
}

/** Same comment stripping as the global pin (quoted exactly). */
function stripComments(text: string): string {
  let out = "";
  let i = 0;
  let state: "code" | "line" | "block" | "single" | "double" | "template" =
    "code";
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1] ?? "";
    if (state === "code") {
      if (c === "/" && next === "/") {
        state = "line";
        i += 2;
        continue;
      }
      if (c === "/" && next === "*") {
        state = "block";
        i += 2;
        continue;
      }
      if (c === "'") state = "single";
      else if (c === '"') state = "double";
      else if (c === "`") state = "template";
      out += c;
      i += 1;
      continue;
    }
    if (state === "line") {
      if (c === "\n") {
        state = "code";
        out += c;
      }
      i += 1;
      continue;
    }
    if (state === "block") {
      if (c === "*" && next === "/") {
        state = "code";
        i += 2;
        continue;
      }
      if (c === "\n") out += c;
      i += 1;
      continue;
    }
    if (c === "\\") {
      out += c + next;
      i += 2;
      continue;
    }
    if (
      (state === "single" && c === "'") ||
      (state === "double" && c === '"') ||
      (state === "template" && c === "`")
    ) {
      state = "code";
    }
    out += c;
    i += 1;
  }
  return out;
}

function listSourceAndSqlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listSourceAndSqlFiles(full));
    else if (entry.endsWith(".ts") || entry.endsWith(".sql")) out.push(full.replace(/\\/g, "/"));
  }
  return out;
}

const FAMILY_TABLES = [
  "mas_autopilot",
  "mas_policy_verdicts",
  "mas_report_confirmations",
  "mas_screener_presets",
  "mas_reports",
  "usage_events",
  "mas_messages",
  "mas_memory",
  "mas_transactions",
  "mas_ads",
] as const;

/** The pin's write-verb pattern and constant resolution,
 *  replicated exactly (string form — see the global pin). */
const WRITE_VERB =
  "(?:INSERT\\s+(?:OR\\s+\\w+\\s+)?INTO|UPDATE|DELETE\\s+FROM|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|CREATE\\s+(?:UNIQUE\\s+)?INDEX(?:\\s+IF\\s+NOT\\s+EXISTS)?[^;]*?ON|ALTER\\s+TABLE)";

const STRIPPED = new Map<string, string>();
for (const f of [...listSourceAndSqlFiles("src"), ...listSourceAndSqlFiles("tests")]) {
  STRIPPED.set(f, stripComments(read(f)));
}

const GLOBAL_CONSTANTS = new Map<string, string>();
for (const text of STRIPPED.values()) {
  for (const m of text.matchAll(/(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=;]+)?=\s*"([a-z_0-9]+)"/g)) {
    if ((FAMILY_TABLES as readonly string[]).includes(m[2]) && m[1].length > 5) {
      GLOBAL_CONSTANTS.set(m[1], m[2]);
    }
  }
}

function fileWritesTable(file: string, table: string): boolean {
  const text = STRIPPED.get(file)!;
  const constants = new Map(GLOBAL_CONSTANTS);
  for (const m of text.matchAll(/(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=;]+)?=\s*"([a-z_0-9]+)"/g)) {
    if ((FAMILY_TABLES as readonly string[]).includes(m[2])) constants.set(m[1], m[2]);
  }
  const names = [`\`?${table}\`?(?![\\w])`];
  for (const [name, t] of constants) {
    if (t === table) names.push(`\\$\\{${name}\\}`);
  }
  if (new RegExp(`${WRITE_VERB}\\s+(?:${names.join("|")})`, "gi").test(text)) return true;
  // #4282 P6c (#4386): the DO DML catalogue's repository entries
  // are method descriptors, not write-verb + table-name text —
  // the catalogue declares each table it writes with a
  // `table: "<name>"` entry field. That declaration counts as
  // writing the table, scoped to the catalogue file so no other
  // table's pin moves. (Template entries already match through
  // the write-verb path; the carve-out makes the set uniform.)
  // Mirrors the global census's P6b carve-out.
  if (file === "src/data/schemaComponent/doDmlEntries.ts") {
    return new RegExp(`table:\\s*"${table}"`, "i").test(text);
  }
  return false;
}

function writerSet(table: string): string[] {
  // Like the global pin, writer sets scan src/** only (tests
  // legitimately hold statement strings in their doubles).
  const writers: string[] = [];
  for (const f of STRIPPED.keys()) {
    if (f.startsWith("src/") && fileWritesTable(f, table)) writers.push(f);
  }
  return writers.sort();
}

describe("4d family census: surface-1 execution sites", () => {
  it("every consumer file reaches zero; the two named remainders hold exactly", () => {
    const zero = [
      "src/services/scheduledReports.ts",
      "src/supra/supradoc/adapters/reportSemanticIndex.ts",
      "src/services/screenerPresetResolution.ts",
      "src/services/autopilotPolicy.ts",
      "src/agents/orchestrator/chatTurnHelpers.ts",
      "src/server/routes/handlers/autopilot.ts",
      "src/supra/suprares/core/screenerPresetService.ts",
      "src/server/routes/handlers/reports.ts",
    ];
    for (const f of zero) {
      expect(count(read(f), STORAGE_EXEC_PATTERN), f).toBe(0);
    }
    // orchestrator.ts remainder: the ADR-out legacy ai-chat
    // lift (2 SELECTs + DROP) and the G-7 mas_settings CREATE.
    // #2390 (step 4g) pin update: the mas_settings CREATE
    // retired to the dedicated settings port's adapter — 4 -> 3.
    // #1776 (#1717 Adapter S2) pin update: the legacy ai-chat
    // lift's SQL moved to SqlLegacyChatStore — 3 -> 0.
    expect(count(read("src/agents/orchestrator.ts"), STORAGE_EXEC_PATTERN)).toBe(0);
    // reportDispatch.ts remainder at 4d: the G-7 mas_settings
    // pair (one read + delete/insert), untouched by 4d.
    // #2390 (step 4g) pin update: the pair delegates to the
    // settings port — 3 -> 0.
    expect(count(read("src/supra/suprapub/adapters/reportDispatch.ts"), STORAGE_EXEC_PATTERN)).toBe(0);
  });

  it("the data layer carries exactly the moved statements; ports and in-memory adapters carry none", () => {
    const layer = new Map<string, number>([
      ["src/data/doSqliteAutopilotStateAdapter.ts", 1],
      // 6 since #5100 (F3 of #5094): the ensureColumn helper's PRAGMA
      // probe + conditional ALTER for the five binding columns (the
      // confirmations adapter at 9 already carries its helper this way).
      ["src/data/doSqlitePolicyVerdictAdapter.ts", 6],
      ["src/data/doSqliteReportConfirmationAdapter.ts", 9],
      // #8015: preset DO adapter archived; presets are D1-only.
      // 21 at step 4d; 22 since #2528 slice 1: updateBody (see
      // global_dd_census_2356 pin note); 23 since #2863:
      // getRowByRunIdForOwner; 25 since #4507: the two dedupe
      // SELECTs (pair scan + per-pair row list).
      ["src/supra/supradoc/adapters/doSqliteCanonicalReportStoreAdapter.ts", 25],
      // 5 since #5235: listAllWithDetail SELECT (revenue-summary
      // coverage cut). 9 since #3185: the ensure probe (PRAGMA) +
      // conditional tenant_id ALTER + tenant index exec + the
      // listByTenant SELECT. 13 since #3185 bridge: pruneBefore's
      // COUNT + DELETE, the deleteByUser DELETE, and the
      // countByUser COUNT (retention/DSAR legs).
      ["src/data/doSqliteUsageEventAdapter.ts", 13],
    ]);
    for (const [f, n] of layer) {
      expect(count(read(f), STORAGE_EXEC_PATTERN), f).toBe(n);
    }
    for (const f of [
      "src/data/orchestratorTablePorts.ts",
      "src/supra/supradoc/ports/canonicalReportStorePorts.ts",
      "src/data/inMemoryOrchestratorTableAdapters.ts",
      "src/supra/supradoc/adapters/inMemoryCanonicalReportStoreAdapters.ts",
      "src/data/createOrchestratorTablePorts.ts",
      "src/supra/supradoc/adapters/createCanonicalReportStorePorts.ts",
    ]) {
      expect(count(read(f), STORAGE_EXEC_PATTERN), f).toBe(0);
      expect(count(read(f), AS_ANY_EXEC_PATTERN), f).toBe(0);
    }
  });
});

describe("4d family census: writer sets", () => {
  it("the four orchestrator tables are written only by their new DO adapters", () => {
    // #4282 P2b: each adapter's CREATE TABLE / CREATE INDEX
    // statements moved into the DO catalogue
    // (src/data/schemaComponent/doCatalogue.ts) — the catalogue
    // is a DDL-only writer, never a row writer; each adapter
    // still executes the statements through doTableSql /
    // doIndexSql. The writer set is the adapter + the
    // statement's home.
    expect(writerSet("mas_autopilot")).toEqual([
      "src/data/migrations/0000_initial_schema.sql",
      "src/data/schemaComponent/doDmlEntries.ts",
    ]);
    expect(writerSet("mas_policy_verdicts")).toEqual([
      "src/data/ddl/do/do_legacy_compat.sql",
      "src/data/doSqlitePolicyVerdictAdapter.ts",
      "src/data/migrations/0000_initial_schema.sql",
    ]);
    // #7146 (Gap 4b) & #7298 & #7279: consolidated Drizzle DDL lives in 0000_initial_schema.sql.
    expect(writerSet("mas_report_confirmations")).toEqual([
      "src/data/ddl/do/do_legacy_compat.sql",
      "src/data/doSqliteReportConfirmationAdapter.ts",
      "src/data/migrations/0000_initial_schema.sql",
    ]);
    // #8015: D1-only ledger — no DO writer remains.
    expect(writerSet("mas_screener_presets")).toEqual([
      "src/data/migrations/0000_initial_schema.sql",
      "src/data/migrations/20261220230000_preset_scope_8015.sql",
      // #7530 DO-exit: D1 adapter is the successor writer; DO
      // adapter retires under #7531 once consumers move.
      "src/supra/suprares/adapters/d1ScreenerPresetAdapter.ts",
    ]);
  });

  it("the canonical-report write side and usage_events name exactly the new adapters", () => {
    // #7298 migrated mas_reports into D1; #7279 externalized DDL into 0000_initial_schema.sql.
    expect(writerSet("mas_reports")).toEqual([
      "src/data/migrations/0000_initial_schema.sql",
      "src/supra/supradoc/adapters/doSqliteCanonicalReportStoreAdapter.ts",
      // #7530 DO-exit: D1 adapter is the successor writer; DO
      // adapter retires under #7531 once consumers move.
      "src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts",
    ]);
    expect(writerSet("usage_events")).toEqual([
      "src/data/ddl/do/do_legacy_compat.sql",
      "src/data/doSqliteUsageEventAdapter.ts",
      "src/data/migrations/0000_initial_schema.sql",
      // #7530 DO-exit successor writer (see mas_reports above).
      "src/supra/supralin/adapters/d1UsageEventAdapter.ts",
    ]);
  });

  it("the closed bypasses leave only the data layer (and the named out-of-slice remainders)", () => {
    expect(writerSet("mas_messages")).toEqual([
      "src/data/migrations/0000_initial_schema.sql",
      "src/data/schemaComponent/doDmlEntries.ts",
    ]);
    expect(writerSet("mas_memory")).toEqual([
      "src/data/migrations/0000_initial_schema.sql",
      "src/data/schemaComponent/doDmlEntries.ts",
    ]);
    expect(writerSet("mas_transactions")).toEqual([
      "src/data/ddl/do/do_legacy_compat.sql",
      "src/data/migrations/0000_initial_schema.sql",
      "src/data/schemaComponent/doDmlEntries.ts",
    ]);
    expect(writerSet("mas_ads")).toEqual([
      "src/data/doSqliteMarketplaceAdapter.ts",
      "src/data/migrations/0000_initial_schema.sql",
    ]);
  });
});
