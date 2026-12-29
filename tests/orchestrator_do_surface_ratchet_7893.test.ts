/**
 * Issue #7893 — dual-write elimination + DO-surface ratchet.
 * Mars 2026-12-17: no DO+D1 dual writes anywhere; Orchestrator
 * fully off DO, think wrapper only. This PR migrates the
 * re-point/delete families to D1-only and deletes their DO
 * legs/fallbacks/levers/seeding. It does NOT claim off-DO:
 * the remaining surface below is measured and may only shrink.
 *
 * Migrated to D1-only here (zero DO leg, fail closed):
 * usage_events, mas_reports reader/ensure, mas_delivery_claims,
 * options/discovery family (scan/discovery/setup/alerts/feed/
 * strategy profiles/iv), mas_report_confirmations,
 * mas_screener_presets (+ run-time resolution), mas_autopilot,
 * mas_policy_verdicts, marketplace seeding/ensure
 * (categories/referrals/ads/externalAds serve D1), stock-copilot
 * settings writes/reads via SupraSet.
 *
 * Named remaining DO surface (exact consumers, removal slices
 * of #7456 unless noted): mas_messages + actor-session KV +
 * Think session (slice 9, D3 ruling); mas_memory (adapter
 * build); mas_runs/mas_run_aliases (adapter build);
 * mas_watchlists (adapter build); mas_transactions (adapter
 * build, FinHub coordination); mas_promotions (adapter build);
 * mas_options_chain_cache (adapter build or delete-as-cache
 * decision); webhook_replay_nonces (adapter build, CISO home);
 * mas_screening_activity (adapter build, #6008); mas_events
 * chain reader; mas_settings sync exception legs
 * (screening-flags, ND/NLQ gates, schedule floor/start-paused
 * sync readers — #7577 named exceptions); mas_trades
 * orm-shaped consumers (slice 7); framework schedules/alarms +
 * legacy chat lift (#7897 zero-inventory); KV probe/observe/
 * watchdog/slot-dedupe; ScheduledTasksService getOrm interior
 * + blobStorage (slices 6/7); MAS tools over createOrmPorts(sql)
 * (mas.ts); NLQ orm.categories writer; revenue-summary DO reads
 * (ormFacade).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function read(rel: string): string {
  return stripComments(readFileSync(path.join(ROOT, rel), "utf8"));
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".ts")) out.push(full);
  }
  return out;
}

function countIn(files: string[], pattern: RegExp): number {
  let total = 0;
  for (const file of files) {
    const text = stripComments(readFileSync(file, "utf8"));
    total += [...text.matchAll(pattern)].length;
  }
  return total;
}

const orchestratorFiles = [
  path.join(ROOT, "src/supra/supravia/adapters/orchestratorWorkerHost.ts"),
  ...readdirSync(path.join(ROOT, "src/agents/orchestrator"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(ROOT, "src/agents/orchestrator", f)),
];
const srcFiles = walk(path.join(ROOT, "src"));

describe("dual-write elimination (#7893)", () => {
  it("usage_events has no DO insert leg", () => {
    const text = read("src/services/scheduledReports.ts");
    expect(text).not.toContain("usage.insertEvent");
    expect(text).toContain("postUsageEventBestEffort");
  });

  it("reports reader is D1 and getOrm path ensures no DO reports table", () => {
    // Derived: every asyncJobs module that exists on this tree
    // (the duplicate supraflo/asyncJobs.ts was archived on main).
    for (const file of srcFiles
      .map((f) => path.relative(ROOT, f))
      .filter((f) => f.endsWith("asyncJobs.ts"))) {
      expect(read(file)).not.toContain("getOrm().reports");
      expect(read(file)).toContain("getCanonicalReport");
    }
    expect(read("src/data/ormFacade.ts")).not.toContain(
      "ensureScheduledReportsTable(this.sql)",
    );
    expect(read("src/server/routes/handlers/reports.ts")).not.toContain(
      "ensureScheduledReportsTable",
    );
  });

  it("delivery claims: no DO store wiring anywhere in src", () => {
    const hits = srcFiles.filter(
      (f) =>
        !f.endsWith("src/data/deliveryClaimsStore.ts") &&
        readFileSync(f, "utf8").includes("createSqlDeliverySuppressionStore("),
    );
    expect(hits).toEqual([]);
    expect(read("src/supra/supravia/adapters/orchestratorWorkerHost.ts")).toContain(
      "createLazySupraPubSuppressor",
    );
  });

  it("options/discovery: no sync DO root call sites", () => {
    const hits = srcFiles.filter(
      (f) =>
        !f.endsWith("src/data/createOptionsDiscoveryPorts.ts") &&
        stripComments(readFileSync(f, "utf8")).includes(
          "createOptionsDiscoveryPorts(",
        ),
    );
    expect(hits).toEqual([]);
  });

  it("confirmations and presets are D1-only in handlers", () => {
    expect(read("src/supra/suprapub/adapters/reportDispatch.ts")).not.toContain(
      "createOrchestratorTablePorts",
    );
    expect(read("src/server/routes/handlers/reports.ts")).not.toContain(
      "createOrchestratorTablePorts",
    );
    // handlers/screenerPresets.ts was archived on main; presets
    // serve through the SupraRes service routes (D1) — invariant:
    // no handler file wires presets through ensureTables.
    const presetHandlers = srcFiles.filter((f) =>
      /screenerPresets\.ts$/.test(f),
    );
    for (const f of presetHandlers) {
      expect(readFileSync(f, "utf8")).not.toContain("ensureTables");
    }
    expect(read("src/services/screenerPresetResolution.ts")).not.toContain(
      "createOrchestratorTablePorts",
    );
  });

  it("autopilot/verdicts: no DO fallback, no rollback lever", () => {
    const text = read("src/data/createAutopilotPorts.ts");
    expect(text).not.toContain("DoSqliteAutopilotStateStore");
    expect(text).not.toContain("DoSqlitePolicyVerdictStore");
    expect(text).not.toContain("AUTOPILOT_D1_ENABLED");
    expect(text).not.toContain("POLICY_VERDICTS_D1_ENABLED");
  });

  it("no DO marketplace seeding on ensure/getOrm paths", () => {
    expect(read("src/supra/supravia/adapters/workerTableSchema.ts")).not.toContain(
      "seedAds",
    );
    expect(read("src/data/ormFacade.ts")).not.toContain("seedCategories");
    expect(read("src/data/ormFacade.ts")).not.toContain("seedExternalAds");
  });

  it("tableSchema ensures no migrated-family DO tables", () => {
    const text = read("src/supra/supravia/adapters/workerTableSchema.ts");
    for (const family of [
      "tablePorts.autopilot",
      "tablePorts.confirmations",
      "tablePorts.presets",
      "tablePorts.verdicts",
      '"mas_referrals"',
      '"mas_ads"',
    ]) {
      expect(text).not.toContain(family);
    }
  });
});

describe("remaining DO surface ratchet (#7893) — counts only decrease", () => {
  // Baselines measured 2026-12-17 after this PR's migrations.
  // Lower a baseline in the same PR that removes the surface;
  // never raise one.
  const baselines: Record<string, { pattern: RegExp; max: number }> = {
    "ctx.storage": { pattern: /ctx\.storage/g, max: 34 },
    "storage.sql": { pattern: /storage\.sql/g, max: 37 },
    ensureTables: { pattern: /ensureTables/g, max: 32 },
    getOrm: { pattern: /getOrm/g, max: 60 },
    "createOrmPorts(": { pattern: /createOrmPorts\(/g, max: 8 },
    "createOrchestratorTablePorts(": {
      pattern: /createOrchestratorTablePorts\(/g,
      max: 0,
    },
  };
  for (const [name, { pattern, max }] of Object.entries(baselines)) {
    it(`${name} in orchestrator tree <= ${max}`, () => {
      expect(countIn(orchestratorFiles, pattern)).toBeLessThanOrEqual(max);
    });
  }
});
