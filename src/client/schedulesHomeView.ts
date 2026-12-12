/**
 * Issue #3121 Slice S2 — the consolidated schedules home: one address,
 * sub-routes, and the retirement of the duplicate addresses.
 *
 * Home: `?tab=schedules` (owner-decided, inventory §8.3). Sub-route
 * scheme, following the app's existing `?tab=` + `?view=` deep-link
 * pattern (`src/client/router.ts` `parseViewFromSearch`):
 * `?tab=schedules&view=list|create|runs|ledger|goals|queue|background-tasks|dead-letter-queue|flags&schedule=<id>&run=<id>`.
 *
 * - `view=list` (default): the schedule list (today's `SchedulesPanel`
 *   capabilities, incl. the embedded `ScheduledOptionsManager`). Creation
 *   does not live here: `view=create` is the one creation view (#7320 S2).
 * - `view=create` (#7320 S2): the one creation view — the screening
 *   create form (New Schedule + Quick create) that used to sit on the
 *   list view, behind the list's `+ New Schedule` button.
 * - `view=trigger-now` (#7494): the one trigger surface — pick
 *   schedule(s), confirm, trigger. The row `Trigger Now` button and the
 *   bulk trigger verb both land here (`?schedule=<id>` pre-selects one
 *   row, `?scope=<filter>` pre-filters the list); pause/resume keep
 *   their transient in-place confirms. The count lives in the confirm
 *   body only, never in a label or a URL.
 * - `view=runs` / `view=ledger`: the consolidated run ledger, read from
 *   the S1 ledger (`job_run_records` with the §4 columns `trigger`,
 *   `scheduleId`, `asyncJobId`, `workflowId`). `runs` and `ledger` are
 *   the same view; `runs` is canonical. `run=<id>` deep-links one job's
 *   run history; `schedule=<id>` filters the ledger to that schedule.
 * - `view=goals`: goal schedules (`ScheduledGoalsPanel`, S3: on the
 *   S1 primitives — tick evaluation through the S1 re-exported
 *   `isDue`, ledger linkage through `buildLedgerLinkage`,
 *   provenance on every goal, lifecycle audit through the DO-side
 *   sink, and run history from the one consolidated ledger read.
 *   The routes stay `/api/schedule/goals` until #3123 unifies the
 *   schedule store; the store is not S3's to move.)
 * - `view=queue`: the admin queue (`AdminQueueWipePanel`), role-gated at
 *   the route — the same platform-admin overview probe that gated it
 *   inside IAAA Admin (see `ScheduleQueueView`); the server is the gate.
 * - `view=background-tasks` (issue #4561): the async execution queue
 *   (`AsyncJobsPanel`) — moved here from Platform Admin, which no longer
 *   mounts it. The queue view and Background Tasks stay separate tabs:
 *   admin-queue table ops vs the async execution queue list.
 * - `view=dead-letter-queue` (issue #4574): the dead-letter queue
 *   (`DlqPanel`) — moved here from the retired Queues page, whose
 *   async-jobs copy is removed as covered by Background Tasks (same
 *   component, same props, same endpoint). The Queues page's
 *   trade-approvals link goes away with the page — the Approvals page
 *   is the one home per #4538.
 * - `view=flags` (issue #4260): the scheduling-channel flags
 *   (`ScheduleChannelFlagsPanel`) — schedule_chat, schedule_nlq and
 *   the schedules surface flag with live state through the existing
 *   FeatureFlagPort, and the platform-admin toggle for the two
 *   channel flags (one-on invariant enforced server-side). Issue
 *   #6482 adds the runaway controls (`ScheduleControlsPanel`) below
 *   it in the same section — the minimum-interval floor (read + set),
 *   the firing kill-switch (read + set), the firing-rate line, and
 *   the armed-schedule inventory, all through GET/POST
 *   /api/schedules/controls.
 *
 * Retired addresses (each maps to the home, or to null with the reason
 * recorded here — never silently kept):
 * - `?tab=queues` (U-07, issue #4574) → `?tab=schedules&view=dead-letter-queue`.
 * - `?tab=screeners&view=schedules` (U-02) → `?tab=schedules`.
 * - `?tab=platform-admin&view=scheduled-goals` (U-04) →
 *   `?tab=schedules&view=goals`.
 * - `?tab=platform-admin&view=jobs` (U-05) → `?tab=schedules&view=runs`.
 * - `?tab=platform-admin&view=iaaa-admin&iaaaTab=queue` (U-06) →
 *   `?tab=schedules&view=queue`.
 * - `?tab=options&view=scheduled-screening` (U-03) → `?tab=schedules`,
 *   per the owner decision (#3121 comment 6669207975, 2026-11-05),
 *   reversing S2's keep-as-is. The address redirects (replace, so
 *   back/forward never re-lands on it); in-hub tab clicks write the
 *   same `?view=` URL the redirect matches, so the OptionsHub
 *   schedules mode is unreachable at any address after this slice.
 *   Its options-research content is NOT lost: the one-shot run form
 *   (#2545 `ScheduledOptionsRunForm`), the autonomous-runs record
 *   (#223 `AutonomousOptionsRuns`), and the screening activity log
 *   (#1162 `ScreeningActivityPanel`) now render on the Options Runs
 *   tab (`?tab=options&view=options-runs`, `ResearchRunsPanel`) —
 *   the one surface for manual + scheduled options runs (#319).
 *   Lossless + additive directive (#3121 comment 6669238775): the
 *   content keeps a live home at an existing address, no new
 *   surface, nothing retired silently.
 *
 * This module is pure: URLSearchParams in, values out. No window, no
 * fetch, no Cloudflare — the same hexagonal shape as the S1 primitives
 * (`src/services/consolidatedScheduling.ts`). The shell (`Chat.tsx`)
 * applies `legacySchedulesRedirect` with a replace (never a push, so
 * back/forward never re-lands on a retired address).
 */

import {
  isRunLedgerFilter,
  resolveRunLedgerDefaultFilter,
  resolveRunLedgerFilters,
  type RunLedgerFilter,
} from "../config/runLedgerModes";
import {
  resolveScheduleListFilters,
  type ScheduleListFilter,
} from "../config/scheduleListModes";
import { getDefaultView } from "./routes";
import { parseRawViewFromSearch, resolveView } from "./viewResolution";

/** The one schedules home tab id. */
export const SCHEDULES_HOME_TAB = "schedules";

/** The consolidated home's views; `ledger` is an alias of `runs`, not a ninth view. */
export type SchedulesHomeView =
  | "list"
  | "create"
  | "trigger-now"
  | "goals"
  | "queue"
  | "background-tasks"
  | "dead-letter-queue"
  | "flags";

export const SCHEDULES_HOME_VIEWS: readonly SchedulesHomeView[] = [
  "list",
  "create",
  "trigger-now",
  "goals",
  "queue",
  "background-tasks",
  "dead-letter-queue",
  "flags",
];

export const SCHEDULES_HOME_VIEW_LABELS: Record<SchedulesHomeView, string> = {
  list: "Schedules",
  create: "New schedule",
  "trigger-now": "Trigger now",
  goals: "Goal schedules",
  queue: "Queue",
  "background-tasks": "Background Tasks",
  "dead-letter-queue": "Dead-letter queue",
  flags: "Flags",
};

/** `ledger` is accepted as an alias of `runs` (inventory §8.3 (ii)). */
export function isSchedulesHomeView(value: unknown): value is SchedulesHomeView {
  return (
    typeof value === "string" &&
    (SCHEDULES_HOME_VIEWS as readonly string[]).includes(value)
  );
}

/**
 * Canonicalize a raw `?view=` value: `ledger` → `runs`; an unknown or
 * missing view falls back to `runs` when a run is deep-linked, else to
 * the route's registry defaultView. Never throws, never returns an
 * invalid view. Renderers must check the parse result's `unknownView`
 * first — a present-but-unknown value resolves here for address
 * resolution only.
 */
export function normalizeSchedulesHomeView(
  value: unknown,
  hasRunId: boolean = false,
): SchedulesHomeView {
  // #7523 — runs/ledger left this home (the one ledger is Workflows;
  // legacySchedulesRedirect sends those addresses there before render).
  void hasRunId;
  if (isSchedulesHomeView(value)) return value;
  // #7320 S1: the default comes from the registry (the route's
  // defaultView), not a literal here.
  return getDefaultView(SCHEDULES_HOME_TAB) as SchedulesHomeView;
}

export interface SchedulesDeepLink {
  view: SchedulesHomeView;
  /**
   * Present-but-unknown `?view=` value (#7320 S1); the home renders the
   * explicit unknown-view state while set. Null when the address is fine.
   */
  unknownView: string | null;
  /** `schedule=<id>`: one schedule (list detail / ledger filter). */
  scheduleId: string | null;
  /** `run=<id>`: one job's run history (ledger filter; a run row's identity is its jobId). */
  runId: string | null;
  /**
   * `scope=<filter>` (#7494): the trigger-now view's pre-filter — the
   * bulk trigger verb's scope (all, or one kind). Validated against the
   * configured filter set; unknown values resolve to null and the panel
   * shows the unfiltered list. Only the trigger-now view reads it.
   */
  scope: ScheduleListFilter | null;
  /**
   * `kind=<filter>` (issue #4262 S1): the ledger's selected kind filter.
   * Only the runs view reads it; every other view carries the resolved
   * default so the value is never undefined. An unknown id, or one the
   * configured filter set does not show, resolves to the configured default.
   */
  kind: RunLedgerFilter;
}

function nonEmptyParam(params: URLSearchParams, key: string): string | null {
  const value = params.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Parse the home's deep link out of a query string. */
export function parseSchedulesDeepLink(search: string): SchedulesDeepLink {
  const params = new URLSearchParams(search);
  const runId = nonEmptyParam(params, "run");
  const scheduleId = nonEmptyParam(params, "schedule");
  const filters = resolveRunLedgerFilters();
  const rawKind = nonEmptyParam(params, "kind")?.toLowerCase() ?? null;
  const kind: RunLedgerFilter =
    rawKind && isRunLedgerFilter(rawKind) && filters.includes(rawKind)
      ? rawKind
      : resolveRunLedgerDefaultFilter({}, filters);
  const rawScope = nonEmptyParam(params, "scope")?.toLowerCase() ?? null;
  const listFilters = resolveScheduleListFilters();
  const scope: ScheduleListFilter | null =
    rawScope !== null &&
    (listFilters as readonly string[]).includes(rawScope)
      ? (rawScope as ScheduleListFilter)
      : null;
  const rawView = parseRawViewFromSearch(search);
  return {
    // #7320 S1: `ledger` is an alias of `runs`, so it resolves before
    // validation; a `?run=` address lands on `runs` (the runId rule),
    // every other bare address on the registry defaultView; a
    // present-but-unknown view resolves to the default AND reports in
    // `unknownView` for the explicit unknown-view state.
    ...resolveView(
      runId !== null
        ? getDefaultView(SCHEDULES_HOME_TAB) as SchedulesHomeView
        : (getDefaultView(SCHEDULES_HOME_TAB) as SchedulesHomeView),
      isSchedulesHomeView,
      rawView,
    ),
    scheduleId,
    runId,
    kind,
    scope,
  };
}

export interface LegacySchedulesRedirect {
  tab: string;
  view?: string;
  params?: Record<string, string>;
}

/**
 * The redirect for a retired schedules address, or null when the URL is
 * not one. The caller replaces the URL with the target; a
 * null means "leave the URL alone".
 */
export function legacySchedulesRedirect(search: string): LegacySchedulesRedirect | null {
  const params = new URLSearchParams(search);
  const tab = params.get("tab") ?? "";
  const view = params.get("view") ?? "";
  if (tab === "screeners" && view === "schedules") {
    return { tab: SCHEDULES_HOME_TAB };
  }
  if (tab === "options" && view === "scheduled-screening") {
    return { tab: SCHEDULES_HOME_TAB };
  }
  if (tab === "platform-admin" && view === "scheduled-goals") {
    return { tab: SCHEDULES_HOME_TAB, view: "goals" };
  }
  if (tab === "platform-admin" && view === "jobs") {
    return { tab: "workflow-runs" };
  }
  // Issue #7523 (owner 2026-12-11: one run place, one ledger) — the
  // Schedules run ledger folded INTO Workflows, reversing #4262's
  // direction. Deep-link semantics preserved: old run=<jobId> named a
  // job's history (job=), schedule=<id> filters by schedule id, and
  // the derived kind filter maps to family/reports/trigger.
  if (tab === SCHEDULES_HOME_TAB && (view === "runs" || view === "ledger")) {
    const out: Record<string, string> = {};
    const run = params.get("run");
    const schedule = params.get("schedule");
    const kind = params.get("kind");
    if (run) out.job = run;
    if (schedule) out.scheduleId = schedule;
    const familyByKind: Record<string, string> = {
      stock: "stock", options: "options", goal: "goal",
      strategy: "discovery", other: "other",
    };
    if (kind === "reports") out.reports = "only";
    else if (kind === "autopilot" || kind === "copilot") out.trigger = kind;
    else if (kind && familyByKind[kind]) out.family = familyByKind[kind];
    // workflow/pipeline/ops/all: the whole ledger (those kinds were a
    // derived split of the same engine rows; nothing is hidden).
    return { tab: "workflow-runs", params: out };
  }
  // Issue #7523 — the Feeds page is gone; its address lands on the
  // Workflows Jobs view filtered to feeds.
  if (tab === "data-hub" && view === "feeds") {
    return { tab: "workflow-runs", view: "jobs", params: { family: "feed" } };
  }
  if (tab === "docs") {
    return { tab: "workflow-runs", params: { reports: "only" } };
  }
  // Issue #4574 (U-07): the Queues page is retired into the home — its
  // dead-letter queue is the home's sixth view. The address redirects
  // (replace, so back/forward never re-lands on it); the page's
  // async-jobs copy is removed as covered by Background Tasks.
  if (tab === "queues") {
    return { tab: SCHEDULES_HOME_TAB, view: "dead-letter-queue" };
  }
  if (
    tab === "platform-admin" &&
    view === "iaaa-admin" &&
    params.get("iaaaTab") === "queue"
  ) {
    return { tab: SCHEDULES_HOME_TAB, view: "queue" };
  }
  return null;
}
