/**
 * Issue #3121 Slice S6 — final parity + deprecation renames.
 *
 * S6 closes the scheduling consolidation program's core slices (S0–S5
 * merged). It proves the §9 capability-coverage map complete against
 * §1, corrects the two stale §9 rows (U-07, U-08), records the one
 * §9 row S2 filed but never mapped (#3361), admits `worker-cron`
 * into the S1 ledger builder's SYSTEMS allowlist (the S5 decision 9
 * follow-up, whose precondition — #3650 landed via Qunsultant/cfagent#3723
 * — is now met), and pins the retired-module determination: ZERO
 * renames, because every S0 old-home module still has a live
 * production importer (consumer analysis on main 7c461e5, 2026-11-11).
 * S1–S5 migrated behavior in place; the consolidated path IS those
 * modules plus the two new consolidated modules, not a replacement
 * for them. Fail closed: nothing is renamed on an uncertain
 * retirement, and no retirement list is invented.
 *
 * - S6-P01 §9 map completeness (accounting, not literal sizes): every
 *   §9 table row's Status names a landed slice, a preserved
 *   capability, a filed open issue, Phase 2 / Phase 3, or an explicit
 *   out-of-scope owner (a named issue in another program, e.g.
 *   #2366). No row stays "planned" and no row has no home without a
 *   filed issue or a named owner.
 * - S6-P02 §9 carries the #3361 row (preview-trade prefill, filed
 *   in S2, never mapped — landed by #3361 after S6).
 * - S6-P03 U-07 corrected: the Queues tab (`?tab=queues`,
 *   QueuesPage) is the T4 surface with S4 linkage landed; the admin
 *   queue is `?tab=schedules&view=queue` (S2).
 * - S6-P04 U-08 corrected: the workflow-runs deep link (`?run=`,
 *   #2777/#3163) and the stamped `schedule_id` schedule column
 *   (#3810) are landed; the #3264 read-path gap's remainder is
 *   #3314 (open).
 * - S6-P05 the five surfaces are reachable through the consolidated
 *   path: the home's five views resolve (list/runs/goals/queue/
 *   background-tasks, `ledger` aliasing `runs`), `SchedulesHome`
 *   renders each view's consolidated panel, and the five retired
 *   addresses redirect.
 * - S6-P06 `worker-cron` is admitted into the `buildJobRunRecord`
 *   SYSTEMS allowlist (S5 decision 9 follow-up).
 * - S6-P07 retired-module determination: every S0 old-home module
 *   still has a live production importer (declared pairs, each
 *   proven by an import) — except `src/services/scheduleManagement.ts`,
 *   retired by #3123 (its pair is replaced by the unified successor
 *   pair below); the deprecated set is exactly the three known AOP
 *   files plus the five #3123 renames plus the #4192 screener-flow
 *   rename, and the deprecation ledger carries the five #3123 entries.
 *   #5178 (S-U7) extends the set with twenty CSS renames (gitops §22
 *   deprecation form); the ledger carries the twenty S-U7 entries.
 *   #7402 (S3) extends the set with one rename: the strategy-profile
 *   port's old path retires by §22 deprecation rename, superseded by
 *   the SupraRes port; the ledger carries the entry.
 *   #7214 extends the set with the two ReportAssetAgent renames.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildJobRunRecord } from "../src/services/jobRunRecords";
import { buildCronDispatchRecord } from "../src/services/consolidatedCronEntries";
import {
  SCHEDULES_HOME_VIEWS,
  legacySchedulesRedirect,
  normalizeSchedulesHomeView,
  parseSchedulesDeepLink,
} from "../src/client/schedulesHomeView";

function source(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
}

/** The §9 capability-coverage map section of the S0 doc. */
function section9(): string {
  const doc = source("docs/architecture/scheduling/3121-s0-inventory.md");
  const start = doc.indexOf("## 9. Capability-coverage map");
  expect(start).toBeGreaterThan(-1);
  return doc.slice(start);
}

function section91to97(name: string, next: string | null): string {
  const s9 = section9();
  const start = s9.indexOf(name);
  expect(start).toBeGreaterThan(-1);
  if (next === null) return s9.slice(start);
  const end = s9.indexOf(next, start);
  expect(end).toBeGreaterThan(start);
  return s9.slice(start, end);
}

/** Table rows of a §9 section: [cells...] per row, header/separator skipped. */
function tableRows(section: string): string[][] {
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter(
      (cells) =>
        cells.length >= 4 &&
        cells[0] !== "Capability" &&
        !cells[0].startsWith("---"),
    );
}

/** A §9 row is complete iff its Status names a landed slice, a preserved capability, a filed open issue, Phase 2/3, or an explicit out-of-scope owner (a named issue in another program). */
function isCompleteStatus(status: string): boolean {
  return (
    status.includes("landed") ||
    status.includes("preserved") ||
    /Filed #\d+ \(open\)/.test(status) ||
    status.includes("Phase 2") ||
    status.includes("Phase 3") ||
    (/out of scope/i.test(status) && /#\d+/.test(status))
  );
}

describe("S6-P01 §9 map completeness", () => {
  it("every §9 row has a complete status (landed, preserved, filed-open, Phase 2/3, or out-of-scope with a named owner)", () => {
    const rows = tableRows(section9());
    expect(rows.length).toBeGreaterThan(0);
    const incomplete = rows.filter((cells) => !isCompleteStatus(cells[3]));
    expect(incomplete).toEqual([]);
  });

  it("no §9 row is left 'planned' outside Phase 2/3 and none is homeless without a filed issue", () => {
    const rows = tableRows(section9());
    for (const cells of rows) {
      const [capability, , home, status] = cells;
      if (status.includes("(planned)")) {
        expect(
          status.includes("Phase 2") || status.includes("Phase 3"),
        ).toBe(true);
      }
      if (home.includes("no home")) {
        expect(status).toMatch(/Filed #\d+ \(open\)/);
      }
      expect(capability.length).toBeGreaterThan(0);
    }
  });
});

describe("S6-P02 §9 carries the #3361 row", () => {
  it("§9.2 names the preview-trade prefill as #3361 landed (S6 mapped it as filed-open; #3361 landed it)", () => {
    const s92 = section91to97("### 9.2 Surfaces", "### 9.3");
    expect(s92).toContain("#3361");
    expect(s92).toContain("Preview-trade");
    expect(s92).toContain("#3361 — landed");
  });
});

describe("S6-P03 U-07 corrected", () => {
  it("§9.6 names the Queues tab as retired into the home in #4574 (S4 linkage landed)", () => {
    const s96 = section91to97("### 9.6 URL inventory", null);
    expect(s96).not.toContain("S4 (planned)");
    expect(s96).toContain("?tab=queues");
    expect(s96).not.toContain("QueuesPage");
    expect(s96).toContain("dead-letter-queue");
    expect(s96).toContain("#4574");
    expect(s96).toContain("S4 — landed");
  });

  it("the admin queue resolves through the consolidated home (view=queue, S2)", () => {
    expect(parseSchedulesDeepLink("?tab=schedules&view=queue").view).toBe(
      "queue",
    );
    expect(
      legacySchedulesRedirect(
        "?tab=platform-admin&view=iaaa-admin&iaaaTab=queue",
      ),
    ).toEqual({ tab: "schedules", view: "queue" });
    const home = source("src/client/SchedulesHome.tsx");
    expect(home).toContain("ScheduleQueueView");
    expect(home).toContain('tabId="queue"');
  });
});

describe("S6-P04 U-08 corrected", () => {
  it("§9.6 names the workflow-runs deep link and stamped schedule_id as landed", () => {
    const s96 = section91to97("### 9.6 URL inventory", null);
    expect(s96).not.toContain("S4/S6 (planned)");
    expect(s96).toContain("?tab=workflow-runs&run=");
    expect(s96).toContain("#3810");
    expect(s96).toContain("schedule_id");
    expect(s96).toContain("#3314");
  });

  it("the panel deep-links by run id and the runs projection reads stamped schedule_id", () => {
    const panel = source("src/client/WorkflowRunsPanel.tsx");
    expect(panel).toContain("?tab=workflow-runs&run=<id>");
    expect(panel).toContain("#2777");
    expect(panel).toContain("#3163");
    const runs = source("src/services/workflowRuns.ts");
    expect(runs).toContain("schedule_id?: string | null");
    expect(runs).toContain("#3810");
  });
});

describe("S6-P05 six surfaces reachable through the consolidated path", () => {
  it("the home resolves exactly the nine views, ledger aliasing runs", () => {
    expect([...SCHEDULES_HOME_VIEWS]).toEqual([
      "list",
      // Issue #7320 S2: the create view joins the home, second after list.
      "create",
      // Issue #7494: the trigger-now view joins the home, third after create.
      "trigger-now",
      "goals",
      "queue",
      "background-tasks",
      "dead-letter-queue",
      // Issue #4260: the flags view joins the home (ninth view).
      "flags",
    ]);
    for (const view of ["list", "create", "trigger-now", "goals", "queue", "background-tasks", "dead-letter-queue", "flags"] as const) {
      expect(parseSchedulesDeepLink(`?tab=schedules&view=${view}`).view).toBe(
        view,
      );
    }
    expect(normalizeSchedulesHomeView("ledger")).toBe("list"); // #7523
    expect(normalizeSchedulesHomeView("nonsense")).toBe("list");
    expect(parseSchedulesDeepLink("?tab=schedules&schedule=abc").view).toBe(
      "list",
    );
    expect(legacySchedulesRedirect("?tab=schedules&view=runs&run=job_1")).toEqual({ tab: "workflow-runs", params: { job: "job_1" } });
  });

  it("SchedulesHome renders each view's consolidated panel", () => {
    const home = source("src/client/SchedulesHome.tsx");
    expect(home).toContain("SchedulesPanel");
    expect(home).not.toContain("ScheduleRunLedgerPanel"); // #7523
    expect(home).toContain("ScheduledGoalsPanel");
    expect(home).toContain("ScheduleQueueView");
    expect(home).toContain("AsyncJobsPanel");
    expect(home).toContain("DlqPanel");
    expect(home).toContain("ScheduleChannelFlagsPanel");
    expect(home).toContain('deepLink.view === "list"');
    expect(home).toContain('deepLink.view === "goals"');
    expect(home).toContain('deepLink.view === "queue"');
    expect(home).toContain('deepLink.view === "background-tasks"');
    expect(home).toContain('deepLink.view === "dead-letter-queue"');
    expect(home).toContain('deepLink.view === "flags"');
  });

  it("all six retired addresses redirect to the home", () => {
    expect(legacySchedulesRedirect("?tab=screeners&view=schedules")).toEqual({
      tab: "schedules",
    });
    expect(
      legacySchedulesRedirect("?tab=options&view=scheduled-screening"),
    ).toEqual({ tab: "schedules" });
    expect(
      legacySchedulesRedirect("?tab=platform-admin&view=scheduled-goals"),
    ).toEqual({ tab: "schedules", view: "goals" });
    expect(legacySchedulesRedirect("?tab=platform-admin&view=jobs")).toEqual({ tab: "workflow-runs" });
    expect(
      legacySchedulesRedirect(
        "?tab=platform-admin&view=iaaa-admin&iaaaTab=queue",
      ),
    ).toEqual({ tab: "schedules", view: "queue" });
    // Issue #4574 (U-07): the retired Queues tab redirects to the
    // home's dead-letter-queue view.
    expect(legacySchedulesRedirect("?tab=queues")).toEqual({
      tab: "schedules",
      view: "dead-letter-queue",
    });
    expect(legacySchedulesRedirect("?tab=schedules&view=list")).toBeNull();
  });
});

describe("S6-P06 worker-cron admitted to the ledger builder (S5 decision 9)", () => {
  const WORKER_CRON_INPUT = {
    system: "worker-cron" as const,
    jobId: "*/30 * * * *",
    operation: "tick",
    started: "2026-11-11T10:30:00.000Z",
    finished: "2026-11-11T10:30:01.000Z",
    outcome: "success" as const,
    triggeredBy: "scheduled" as const,
    trigger: "worker-cron" as const,
  };

  it("buildJobRunRecord accepts system worker-cron", () => {
    const record = buildJobRunRecord(WORKER_CRON_INPUT);
    expect(record.system).toBe("worker-cron");
    expect(record.trigger).toBe("worker-cron");
    expect(record.jobId).toBe("*/30 * * * *");
  });

  it("the SYSTEMS allowlist names worker-cron (S5 decision 9 follow-up)", () => {
    const builder = source("src/services/jobRunRecords.ts");
    expect(builder).toContain('"worker-cron"');
  });

  it("buildCronDispatchRecord still stamps worker-cron (restamp retained, S6)", () => {
    const record = buildCronDispatchRecord({
      entryPoint: "tick",
      cron: "*/30 * * * *",
      outcome: "success",
      started: "2026-11-11T10:30:00.000Z",
      finished: "2026-11-11T10:30:01.000Z",
    });
    expect(record.system).toBe("worker-cron");
    expect(record.scheduleId).toBe("*/30 * * * *");
    const entries = source("src/services/consolidatedCronEntries.ts");
    expect(entries).toContain("S6");
    expect(entries).toContain("admits");
  });
});

describe("S6-P07 retired-module determination: the #3123 renames", () => {
  /**
   * Each pair is one S0 old-home module plus one live production
   * importer that must import it (consumer analysis on main 7c461e5,
   * 2026-11-11). A module is retired only when its capability fully
   * moved AND all consumers migrated. Issue #3121 Phase 2 (#3123)
   * retired exactly one pair below — `src/services/scheduleManagement.ts`
   * (capability moved to unifiedScheduleManagement.ts, all consumers
   * migrated) — so that pair is replaced by the successor pair; every
   * other module below still has a live consumer.
   */
  const LIVE_CONSUMERS: Array<[string, string, string]> = [
    ["src/server/routes/handlers/schedules.ts", "src/supra/supravia/routeDispatch.ts", "schedules"],
    ["src/services/unifiedScheduleManagement.ts", "src/server/routes/handlers/schedules.ts", "unifiedScheduleManagement"],
    ["src/agents/orchestrator/scheduleCallbacks.ts", "src/agents/orchestrator.ts", "scheduleCallbacks"],
    ["src/agents/orchestrator/scheduleCallbackRunRecords.ts", "src/server/routes/handlers/cronDispatchRecord.ts", "scheduleCallbackRunRecords"],
    ["src/agents/scheduled-agent.ts", "src/server/exports.ts", "scheduled-agent"],
    ["src/schedule.ts", "src/supra/supratik/core/goalExecution.ts", "schedule"],
    ["src/services/goalFiringClaims.ts", "src/supra/supratik/core/goalExecution.ts", "goalFiringClaims"],
    ["src/supra/supraflo/index.ts", "src/agents/orchestrator.ts", "index"],
    ["src/data/d1AsyncJobAdapter.ts", "src/data/createAsyncJobPorts.ts", "d1AsyncJobAdapter"],
    ["src/services/scheduleSystems.ts", "src/server/routes/trading.ts", "scheduleSystems"],
    ["src/services/scheduleDedupe.ts", "src/server/routes/handlers/schedules.ts", "scheduleDedupe"],
    ["src/services/researchScheduleGuard.ts", "src/agents/research-agent.ts", "researchScheduleGuard"],
    ["src/services/scheduledTasks.ts", "src/agents/orchestrator.ts", "scheduledTasks"],
    ["src/services/scheduledReports.ts", "src/agents/mas.ts", "scheduledReports"],
    ["src/services/scheduleWatchdog.ts", "src/agents/orchestrator.ts", "scheduleWatchdog"],
    ["src/services/scheduledBrokerGuard.ts", "src/services/scheduledTasks.ts", "scheduledBrokerGuard"],
    ["src/services/scheduledEffectiveMode.ts", "src/services/scheduledTasks.ts", "scheduledEffectiveMode"],
    ["src/server/routes/queue.ts", "src/server.ts", "queue"],
    ["src/client/SchedulesPanel.tsx", "src/client/SchedulesHome.tsx", "SchedulesPanel"],
    ["src/client/ScheduledOptionsManager.tsx", "src/client/SchedulesPanel.tsx", "ScheduledOptionsManager"],
    ["src/client/ScheduledGoalsPanel.tsx", "src/client/SchedulesHome.tsx", "ScheduledGoalsPanel"],
    ["src/client/AdminQueueWipePanel.tsx", "src/client/ScheduleQueueView.tsx", "AdminQueueWipePanel"],
  ];

  it("every S0 old-home module still has a live production importer", () => {
    for (const [module, importer, stem] of LIVE_CONSUMERS) {
      const importerSource = source(importer);
      expect(
        importerSource.includes(`/${stem}"`) ||
          importerSource.includes(`/${stem}'`),
        `${module} must still be imported by ${importer}`,
      ).toBe(true);
    }
  });

  it("the deprecated set is exactly the three known AOP files plus the five #3123 renames plus the #4192 screener-flow rename plus the #4280 chain-start rename plus the #7131 screener rename plus the twenty #5178 S-U7 CSS renames plus the #7387 CSRF retire rename plus the #7402 S3 strategy-profile port rename with the two #7214 ReportAssetAgent renames archived out of the src+docs walk (#7153) plus the five #7543 options-catalog renames plus the eight #6118 S4 runtime-migration renames plus the six #7558 Supra-home renames plus the two #7523 one-run-place renames plus the two #5828 ScreenerAgent renames plus the four #7577 settings-estate renames plus the #7895 research task store rename plus the eight #8135 zero-consumer DO adapter renames", () => {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(join(dir), { withFileTypes: true })) {
        const rel = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") walk(rel);
        } else if (entry.name.includes(".deprecated.")) {
          found.push(rel);
        }
      }
    };
    walk("src");
    walk("docs");
    expect(found.sort()).toEqual([
      "docs/compliance/anti-drift-controls.deprecated.md",
      "src/agents/orchestrator/governanceSeed.deprecated.ts",
      "src/agents/orchestrator/idpProfileConfig.deprecated.ts",
      "src/agents/orchestrator/meshResearchDoor.deprecated.ts",
      "src/agents/orchestrator/researchConfigDoor.deprecated.ts",
      "src/agents/orchestrator/settingsWebhook.deprecated.ts",
      "src/client/FeedsPanel.deprecated.tsx",
      "src/client/ScheduleRunLedgerPanel.deprecated.tsx",
      "src/client/accountPanels.deprecated.css",
      "src/client/agenticWalletPanel.deprecated.css",
      "src/client/agentsPanel.deprecated.css",
      "src/client/apiKeysPanel.deprecated.css",
      "src/client/catalog/index.deprecated.ts",
      "src/client/dataProvidersPanel.deprecated.css",
      "src/client/docsAndReports.deprecated.css",
      "src/client/feedsFamily.deprecated.ts",
      "src/client/iaaaAdminPanel.deprecated.css",
      "src/client/loggedInUsersPanel.deprecated.css",
      "src/client/mcpEndpointsData.deprecated.ts",
      "src/client/options/optionsResearch.deprecated.css",
      "src/client/options/strategyDiscovery.deprecated.css",
      "src/client/options/strategyLibrary.deprecated.ts",
      "src/client/optionsResearch.deprecated.css",
      "src/client/portfolioRiskPanel.deprecated.css",
      "src/client/reports.deprecated.css",
      "src/client/roleGrantsPanel.deprecated.css",
      "src/client/scannerPanel.deprecated.css",
      "src/client/scheduleApi.deprecated.ts",
      "src/client/serviceTokensPanel.deprecated.css",
      "src/client/stockCopilotPanel.deprecated.css",
      "src/client/styles.deprecated.css",
      "src/client/workflowRuns.deprecated.css",
      "src/client/workflowsHub.deprecated.css",
      "src/data/doSqliteAnalyzedDatasetAdapter.deprecated.ts",
      "src/data/doSqliteAsyncJobAdapter.deprecated.ts",
      "src/data/doSqliteDeliveryDatasetAdapter.deprecated.ts",
      "src/data/doSqliteEnrichedDatasetAdapter.deprecated.ts",
      "src/data/doSqliteFeedSnapshotAdapter.deprecated.ts",
      "src/data/doSqliteGeneratedDatasetAdapter.deprecated.ts",
      "src/data/doSqliteIndexListAdapter.deprecated.ts",
      "src/data/doSqliteJobRunRecordAdapter.deprecated.ts",
      "src/data/doSqliteJobStageEventAdapter.deprecated.ts",
      "src/data/doSqlitePausedScheduleAdapter.deprecated.ts",
      "src/data/doSqlitePendingScheduleApprovalsAdapter.deprecated.ts",
      "src/data/doSqliteProviderCaptureAdapter.deprecated.ts",
      "src/data/doSqliteProviderConfigAdapter.deprecated.ts",
      "src/data/doSqliteResearchTaskStore.deprecated.ts",
      "src/data/inMemoryPausedScheduleAdapter.deprecated.ts",
      "src/data/migrationRunner.deprecated.ts",
      "src/data/migrations/index.deprecated.ts",
      "src/data/pausedSchedulePorts.deprecated.ts",
      "src/data/schemaComponent/d1Catalogue.deprecated.ts",
      "src/data/schemaComponent/doCatalogue.deprecated.ts",
      "src/data/schemaComponent/ormCatalogue.deprecated.ts",
      "src/data/schemaComponent/recreatePlanner.deprecated.ts",
      "src/data/schemaComponent/recreateRunner.deprecated.ts",
      "src/data/schemaComponent/remainderCatalogue.deprecated.ts",
      "src/data/strategyProfilePorts.deprecated.ts",
      "src/errors/errorAspects.deprecated.ts",
      "src/errors/errorCatalog.deprecated.json",
      "src/server/catalog.deprecated.ts",
      "src/server/routes/handlers/catalog.deprecated.ts",
      "src/services/researchStructureArms.deprecated.ts",
      "src/services/scheduleManagement.deprecated.ts",
      "src/shared/optionsStrategyVocabulary.deprecated.ts",
      "src/supra/suprares/assets/options/strategies/long_call.deprecated.json",
      "src/supra/suprares/assets/options/strategies/short_put.deprecated.json",
      "src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts",
      "src/supra/suprasec/core/throttle/csrf.deprecated.ts",
      // #7606: deprecated orchestrator delegations moved out of the agent file.
      "src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts",
      "src/trading/options/strategies/catalog.deprecated.ts",
      "src/trading/setupCatalogOptionsFamilies.deprecated.ts",
      "src/workflows/screenerWorkflow.deprecated.ts",
      "src/workflows/screenerWorkflowFlow.deprecated.ts",
      "src/workflows/startScheduledShardedChain.deprecated.ts",
    ]);
  });

  it("the deprecation ledger carries the five #3123 entries", () => {
    const ledger = source("docs/architecture/transition/deprecations.md");
    expect(ledger).toContain("#3123");
    for (const file of [
      "src/data/pausedSchedulePorts.deprecated.ts",
      "src/data/doSqlitePausedScheduleAdapter.deprecated.ts",
      "src/data/inMemoryPausedScheduleAdapter.deprecated.ts",
      "src/services/scheduleManagement.deprecated.ts",
      "src/client/scheduleApi.deprecated.ts",
    ]) {
      expect(ledger).toContain(file);
    }
  });
});
