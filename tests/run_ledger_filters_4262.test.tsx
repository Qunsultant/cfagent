/** @vitest-environment jsdom */
/**
 * Issue #4262 (S1) — the one run ledger's kind filters.
 *
 * Pins:
 *  - 4262-P01 the kind vocabulary classifies every recorded operation family
 *    (stock, strategy, options, goal, reports, workflow, pipeline, ops) and
 *    an unmatched operation lands in "other" — never dropped, never guessed.
 *  - 4262-P02 the filter set and the default filter come from configuration:
 *    defaults, env override, unknown ids dropped, "all" always first, a
 *    default outside the set falls back to "all".
 *  - 4262-P03 "All" returns every row; each kind filter returns only its kind.
 *  - 4262-P04 the one ledger panel (WorkflowRunsPanel, #7523) renders one
 *    family filter button per family, and selecting a filter shows only
 *    that family's rows (client filter + `family=` server filter).
 *  - 4262-P05 the row's family is visible in the table (Source column), and
 *    an unknown `family` deep link matches no rows, honestly.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import { WorkflowRunsPanel } from "../src/client/WorkflowRunsPanel";
import {
  DEFAULT_RUN_LEDGER_FILTER,
  DEFAULT_RUN_LEDGER_FILTERS,
  resolveRunLedgerDefaultFilter,
  resolveRunLedgerFilters,
} from "../src/config/runLedgerModes";
import {
  classifyRunKind,
  countRunsByKind,
  filterRunsByKind,
} from "../src/services/runLedgerKinds";

const RUNS = {
  options: {
    system: "orchestrator-schedule",
    jobId: "opt-1",
    operation: "trading.screen_options",
    started: "2026-11-12T10:00:00.000Z",
    finished: "2026-11-12T10:05:00.000Z",
    outcome: "success",
    triggeredBy: "scheduled",
    trigger: "scheduled",
    scheduleId: "opt-1",
    asyncJobId: null,
    workflowId: null,
    descriptor: "Scanned 120 option contracts",
  },
  stock: {
    system: "orchestrator-schedule",
    jobId: "stock-1",
    operation: "trading.screen_stocks",
    started: "2026-11-12T09:00:00.000Z",
    finished: "2026-11-12T09:02:00.000Z",
    outcome: "success",
    triggeredBy: "manual",
    trigger: "manual",
    scheduleId: null,
    asyncJobId: null,
    workflowId: null,
    descriptor: "Scanned 400 symbols",
  },
  goal: {
    system: "scheduled-agent-goal",
    jobId: "goal-1",
    operation: "goal.run",
    started: "2026-11-12T08:00:00.000Z",
    finished: "2026-11-12T08:01:00.000Z",
    outcome: "success",
    triggeredBy: "scheduled",
    trigger: "scheduled",
    scheduleId: null,
    asyncJobId: null,
    workflowId: null,
    descriptor: "Goal evaluated",
  },
  feed: {
    system: "job-pipeline",
    jobId: "yahoo-sp500-quotes",
    operation: "feed",
    started: "2026-11-12T07:00:00.000Z",
    finished: "2026-11-12T07:03:00.000Z",
    outcome: "failure",
    triggeredBy: "scheduled",
    trigger: "scheduled",
    scheduleId: null,
    asyncJobId: "job-9",
    workflowId: "wf-9",
    descriptor: "feed failed",
    error: "provider 503",
  },
} as const;

const ALL_ROWS = [RUNS.options, RUNS.stock, RUNS.goal, RUNS.feed];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  vi.stubGlobal("fetch", vi.fn());
  window.history.replaceState({}, "", "/?tab=schedules&view=runs");
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

async function render(element: React.ReactElement): Promise<void> {
  await act(async () => {
    root = createRoot(container!);
    root.render(element);
  });
}

const fetchCalls: string[] = [];
function ledgerStub(rows: readonly unknown[]): void {
  fetchCalls.length = 0;
  (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    async (input: unknown) => {
      const url = String(input);
      fetchCalls.push(url);
      if (url.includes("/api/workflow-runs")) {
        return new Response(
          JSON.stringify({ runs: rows, totalMatched: rows.length }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
  );
}

function workflowRun(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "run-1",
    runId: "run-1",
    workflow: "Workflow",
    family: "stock",
    title: "Run",
    source: "job-outcome",
    trigger: "manual",
    triggerDetail: "Manual",
    triggeredBy: null,
    status: "completed",
    startedAt: "2026-11-12T10:00:00.000Z",
    finishedAt: "2026-11-12T10:01:00.000Z",
    durationMs: 60000,
    stageCount: 0,
    completedStages: 0,
    failedStages: 0,
    stages: [],
    inputs: {},
    outputs: {},
    artifacts: [],
    deliveryStates: {},
    error: null,
    fanoutCapReason: null,
    resumedSkippedUnits: [],
    ...over,
  };
}

const PANEL_ROWS = [
  workflowRun({ id: "opt-1", runId: "opt-1", engineJobId: "opt-1", family: "options", title: "Options run", startedAt: "2026-11-12T10:00:00.000Z" }),
  workflowRun({ id: "stock-1", runId: "stock-1", engineJobId: "stock-1", family: "stock", title: "Stock run", startedAt: "2026-11-12T09:00:00.000Z" }),
  workflowRun({ id: "goal-1", runId: "goal-1", engineJobId: "goal-1", family: "goal", title: "Goal run", startedAt: "2026-11-12T08:00:00.000Z" }),
  workflowRun({ id: "yahoo-sp500-quotes", runId: "yahoo-sp500-quotes", engineJobId: "yahoo-sp500-quotes", family: "feed", title: "Feed run", status: "failed", error: "provider 503", startedAt: "2026-11-12T07:00:00.000Z" }),
];

function radio(label: string): HTMLButtonElement | undefined {
  return Array.from(container!.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(
    (b) => (b.textContent ?? "").trim().startsWith(label),
  );
}

function bodyText(): string {
  return (container!.textContent ?? "").replace(/\s+/g, " ");
}

describe("4262-P01 kind classification", () => {
  it("classifies each recorded operation family", () => {
    expect(classifyRunKind({ operation: "trading.screen_options" })).toBe("options");
    expect(classifyRunKind({ operation: "trading.screen_stocks" })).toBe("stock");
    expect(classifyRunKind({ operation: "trading.strategy_scan" })).toBe("strategy");
    expect(classifyRunKind({ operation: "report.generate" })).toBe("reports");
    expect(classifyRunKind({ operation: "chain" })).toBe("workflow");
    expect(classifyRunKind({ operation: "feed" })).toBe("pipeline");
    expect(classifyRunKind({ operation: "index.refresh_wikipedia" })).toBe("ops");
    expect(classifyRunKind({ system: "scheduled-agent-goal", operation: "goal.run" })).toBe("goal");
  });

  it("never guesses: an unmatched operation is 'other'", () => {
    expect(classifyRunKind({ operation: "something.unknown" })).toBe("other");
    expect(classifyRunKind({ operation: null })).toBe("other");
    expect(classifyRunKind({})).toBe("other");
  });

  it("classifies the orchestrator schedule callbacks into their family kinds (#6160)", () => {
    // The recording wrapper stamps the callback name as the operation,
    // and the rule table never knew that namespace — every callback row
    // landed in "other", so a denied Stock dispatch was invisible under
    // kind=stock. Kind answers what ran; the Triggered by / Trigger
    // columns already say it was a schedule.
    expect(classifyRunKind({ operation: "autonomousMarketScreen" })).toBe("stock");
    expect(classifyRunKind({ operation: "autonomousGoalScreen" })).toBe("goal");
    expect(classifyRunKind({ operation: "autonomousOptionsAnalysis" })).toBe("options");
    expect(classifyRunKind({ operation: "autonomousStrategyDiscovery" })).toBe("strategy");
    expect(classifyRunKind({ operation: "collectIvHistory" })).toBe("options");
    expect(classifyRunKind({ operation: "runWorkflowStage" })).toBe("workflow");
    expect(classifyRunKind({ operation: "autoRenewETradeTokens" })).toBe("ops");
    expect(classifyRunKind({ operation: "expireStaleOrderDraft" })).toBe("ops");
    expect(classifyRunKind({ operation: "sendScheduledReminder" })).toBe("ops");
    expect(classifyRunKind({ operation: "sweepStaleLedgerTasks" })).toBe("ops");
    expect(classifyRunKind({ operation: "sweepStaleAsyncJobs" })).toBe("ops");
    expect(classifyRunKind({ operation: "executeAsyncJob" })).toBe("ops");
    // A denied dispatch records the same callback operation with
    // outcome "skipped" — it classifies identically, so the denial
    // shows under the family's filter.
    expect(
      classifyRunKind({ operation: "autonomousMarketScreen", system: "orchestrator-schedule" }),
    ).toBe("stock");
  });

  it("classifies the copilot loop's own cycle rows as copilot (#6003)", () => {
    // The Think task records its firings with operation (and jobId)
    // `stock-copilot-paper-cycle` (#3788): the loop's own runs.
    expect(classifyRunKind({ operation: "stock-copilot-paper-cycle" })).toBe("copilot");
    expect(
      classifyRunKind({
        system: "orchestrator-schedule",
        jobId: "stock-copilot-paper-cycle",
        operation: "stock-copilot-paper-cycle",
      }),
    ).toBe("copilot");
  });

  it("leaves autopilot.evaluate in 'other' and copilot-dispatched screens in their family (#6003)", () => {
    // No `autopilot.` backstop rule: the monthly-evaluation goal
    // operation must not move, and Autopilot rows arrive stamped.
    expect(classifyRunKind({ operation: "autopilot.evaluate" })).toBe("other");
    // A screen the copilot dispatched is a stock run: kind answers what
    // ran (the classifier never reads triggeredBy), the Triggered by
    // column says who dispatched it.
    expect(classifyRunKind({ operation: "trading.screen_stocks" })).toBe("stock");
  });

  it("a goal that screens options is an options run (what ran wins)", () => {
    expect(
      classifyRunKind({ system: "scheduled-agent-goal", operation: "trading.screen_options" }),
    ).toBe("options");
  });

  it("a folded source's stamped ledgerKind wins over the rule table (#4767)", () => {
    // A workflow run whose family is "reports" but whose operation
    // would classify as "pipeline": the stamp is the store that owns
    // the run being more specific than its namespace. The field is
    // `ledgerKind`, not `kind` — `kind` on a run record is the #4767
    // dispatch lineage (original / re-run / resume / replay), a
    // different dimension from the ledger family.
    expect(classifyRunKind({ operation: "feed", ledgerKind: "reports" })).toBe("reports");
    expect(classifyRunKind({ operation: "feed", ledgerKind: null })).toBe("pipeline");
  });
});

describe("4262-P02 configured filter set and default", () => {
  it("defaults to every kind, all first, default all", () => {
    expect(resolveRunLedgerFilters()).toEqual([...DEFAULT_RUN_LEDGER_FILTERS]);
    expect(resolveRunLedgerDefaultFilter()).toBe(DEFAULT_RUN_LEDGER_FILTER);
  });

  it("defaults include the Autopilot and Copilot filters, other last (#6003)", () => {
    const filters = resolveRunLedgerFilters();
    expect(filters).toContain("autopilot");
    expect(filters).toContain("copilot");
    expect(filters[filters.length - 1]).toBe("other");
    expect(filters.indexOf("autopilot")).toBeLessThan(filters.indexOf("copilot"));
  });

  it("honours the environment, drops unknown ids, and always leads with all", () => {
    const filters = resolveRunLedgerFilters({ RUN_LEDGER_FILTERS: "options,bogus,goal" });
    expect(filters).toEqual(["all", "options", "goal"]);
    expect(resolveRunLedgerDefaultFilter({ RUN_LEDGER_DEFAULT_FILTER: "goal" }, filters)).toBe("goal");
  });

  it("falls back rather than emptying the toolbar", () => {
    expect(resolveRunLedgerFilters({ RUN_LEDGER_FILTERS: " , " })).toEqual([
      ...DEFAULT_RUN_LEDGER_FILTERS,
    ]);
    const filters = resolveRunLedgerFilters({ RUN_LEDGER_FILTERS: "options" });
    // A default the set does not show would be unreachable.
    expect(resolveRunLedgerDefaultFilter({ RUN_LEDGER_DEFAULT_FILTER: "reports" }, filters)).toBe("all");
  });
});

describe("4262-P03 filtering", () => {
  it("All returns every row and each kind returns only its kind", () => {
    expect(filterRunsByKind(ALL_ROWS, "all")).toHaveLength(4);
    expect(filterRunsByKind(ALL_ROWS, "options").map((r) => r.jobId)).toEqual(["opt-1"]);
    expect(filterRunsByKind(ALL_ROWS, "stock").map((r) => r.jobId)).toEqual(["stock-1"]);
    expect(filterRunsByKind(ALL_ROWS, "goal").map((r) => r.jobId)).toEqual(["goal-1"]);
    expect(filterRunsByKind(ALL_ROWS, "pipeline").map((r) => r.jobId)).toEqual([
      "yahoo-sp500-quotes",
    ]);
  });

  it("counts every kind for the filter badges", () => {
    const counts = countRunsByKind(ALL_ROWS);
    expect(counts.options).toBe(1);
    expect(counts.stock).toBe(1);
    expect(counts.goal).toBe(1);
    expect(counts.pipeline).toBe(1);
    expect(counts.reports).toBe(0);
  });

  it("counts the new kinds too, starting at zero (#6003)", () => {
    const counts = countRunsByKind(ALL_ROWS);
    expect(counts.autopilot).toBe(0);
    expect(counts.copilot).toBe(0);
    const copilotRow = {
      ...RUNS.stock,
      jobId: "stock-copilot-paper-cycle",
      operation: "stock-copilot-paper-cycle",
    };
    expect(countRunsByKind([...ALL_ROWS, copilotRow]).copilot).toBe(1);
  });
});

describe("4262-P04/P05 the panel's family filter buttons and Source column", () => {
  it("renders one filter button per family with the matching-run count", async () => {
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    expect(radio("All families")).toBeDefined();
    expect(radio("Stock")).toBeDefined();
    expect(radio("Options")).toBeDefined();
    expect(radio("Feeds")).toBeDefined();
    expect(bodyText()).toContain("4 of 4 matching runs shown");
  });

  it("renders Autopilot and Copilot trigger filter buttons (#6003)", async () => {
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    expect(radio("Autopilot")).toBeDefined();
    expect(radio("Copilot")).toBeDefined();
  });

  it("an Autopilot filter with no autopilot rows says so honestly (#6003)", async () => {
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    await act(async () => {
      radio("Autopilot")!.click();
    });
    await settle();
    expect(bodyText()).toContain("No runs match these filters");
    expect(bodyText()).not.toContain("opt-1");
  });

  it("an options family deep link shows only options runs", async () => {
    window.history.replaceState({}, "", "/?tab=workflow-runs&family=options");
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    const text = bodyText();
    expect(text).toContain("opt-1");
    expect(text).not.toContain("stock-1");
    expect(text).not.toContain("goal-1");
    expect(fetchCalls.some((u) => u.includes("family=options"))).toBe(true);
  });

  it("All families shows every family and the row's family is visible", async () => {
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    const text = bodyText();
    for (const id of ["opt-1", "stock-1", "goal-1", "yahoo-sp500-quotes"]) {
      expect(text).toContain(id);
    }
    expect(text).toContain("Options");
    expect(text).toContain("Feed");
  });

  it("an unknown family deep link matches no rows, honestly", async () => {
    window.history.replaceState({}, "", "/?tab=workflow-runs&family=nonsense");
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    const text = bodyText();
    expect(text).toContain("No runs match these filters");
    expect(text).not.toContain("opt-1");
    expect(fetchCalls.some((u) => u.includes("family=nonsense"))).toBe(true);
  });

  it("selecting a family filter sends family= to the server read", async () => {
    ledgerStub(PANEL_ROWS);
    await render(<WorkflowRunsPanel />);
    await settle();
    const target = radio("Options");
    expect(target).toBeDefined();
    await act(async () => {
      target!.click();
    });
    await settle();
    expect(fetchCalls.some((u) => u.includes("family=options"))).toBe(true);
    expect(bodyText()).toContain("opt-1");
    expect(bodyText()).not.toContain("stock-1");
  });
});
