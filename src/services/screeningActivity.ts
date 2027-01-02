/**
 * Screening activity log (issue #1162, Phase 6 of epic #1096).
 *
 * The Public-style agent activity log for the autonomous screening
 * system: one tenant-scoped, append-only feed answering "what did the
 * screening system do, when, and on whose authority?" across
 * discovery runs, strategy-bank re-selection, champion/challenger
 * promotions, weights-v2 adjustments, channel deliveries, and
 * schedule/flag control changes.
 *
 * DO-exit (#7530): record/list/feed are async over the D1
 * adapter (@supra/rec D1ScreeningActivityStore) resolved from
 * the AGENT_DB binding via resolveAgentDbBinding; without the binding
 * they fail closed with the catalogued BusinessError — no DO
 * fallback. The leading sql parameter is retained positionally
 * for callers not yet migrated and is ignored; every source in
 * the feed reads D1 through the AGENT_DB binding.
 * The unified feed's merge
 * stays here (it composes three sources, each failing
 * independently): this port's entries, the re-selection
 * proposals (step 4b's family, still served by
 * strategyBankReselection), and the port's promotion
 * read-through rows. Recording never throws (the
 * scheduledReports metering idiom): a failed activity write
 * is logged, never allowed to break the work it describes.
 */

import { D1ScreeningActivityStore } from "@supra/rec";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  RecordScreeningActivityInput,
  ScreeningActivityEntry,
  ScreeningActivityFeedItem,
  ScreeningActivitySqlExecutor  } from "@supra/res/data/ports/screeningActivityPorts";
import { listReselectionProposals } from "./strategyBankReselection";
import { ensureChallengerTables } from "./championChallenger";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/screeningActivity",
});

export {
  SCREENING_ACTIVITY_TABLE,
  type ScreeningActivityEntry,
  type ScreeningActivityFeedItem,
  type ScreeningActivityKind } from "@supra/res/data/ports/screeningActivityPorts";

type SqlExec = ScreeningActivitySqlExecutor;

export type AgentDbEnv = { AGENT_DB?: unknown } | null | undefined;

function store(env?: AgentDbEnv): D1ScreeningActivityStore {
  const db = resolveAgentDbBinding(env);
  if (!db) throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "screening activity requires the D1 AGENT_DB binding (#7530)" });
  return new D1ScreeningActivityStore(db);
}

export async function ensureScreeningActivityTable(_sql: SqlExec, env?: AgentDbEnv): Promise<void> {
  await store(env).ensureSchema();
}

/**
 * Append one activity entry. Returns the entry id, or null when the
 * write failed (logged, never thrown — activity recording must not
 * break the operation it describes).
 */
export async function recordScreeningActivity(
  _sql: SqlExec,
  input: RecordScreeningActivityInput,
  env?: AgentDbEnv,
): Promise<string | null> {
  return store(env).record(input);
}

/** One tenant's recorded activity, newest first. Never throws; a broken store reads as empty. */
export async function listScreeningActivity(
  _sql: SqlExec,
  userLogin: string,
  limit = 100,
  env?: AgentDbEnv,
): Promise<ScreeningActivityEntry[]> {
  return store(env).list(userLogin, limit);
}

/**
 * The unified feed: this log's entries merged with the tenant's
 * re-selection proposals (Phase 3's transparency log) and challenger
 * promotions (Phase 5's promotion records), newest first. Each source
 * is read independently — one broken source never hides the others.
 */
export async function buildScreeningActivityFeed(
  sql: SqlExec,
  userLogin: string,
  limit = 100,
  env?: { AGENT_DB?: D1Database },
): Promise<ScreeningActivityFeedItem[]> {
  const capped = Math.max(1, Math.min(Math.floor(limit) || 100, 500));
  const items: ScreeningActivityFeedItem[] = [];

  for (const entry of await listScreeningActivity(sql, userLogin, capped, env)) {
    items.push({
      id: entry.id,
      at: entry.createdAt,
      kind: entry.kind,
      summary: entry.summary,
      source: "activity",
      detail: entry.detail ?? undefined,
    });
  }

  try {
    for (const row of await listReselectionProposals(env ?? {}, userLogin, capped)) {
      const p = row.proposal;
      items.push({
        id: row.id,
        at: row.createdAt,
        kind: "reselection",
        source: "reselection",
        summary:
          `Strategy-bank re-selection (${p.regime}): ${p.activeSet.length} active ` +
          `[${p.activeSet.map((a) => a.strategy).join(", ") || "none"}] — ${p.governance} ` +
          `(${p.evaluatedCount} evaluated, cost ${p.costUnitsUsed}/${p.costCapUnits}).`,
        detail: { regime: p.regime, governance: p.governance, logEntries: p.log.length },
      });
    }
  } catch (err) {
    structuredLog.error("screening_activity.reselection_source_failed", {
      message: `[screeningActivity] reselection source failed for ${userLogin}: ${err instanceof Error ? err.message : String(err)}`,
      userLogin,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    await ensureChallengerTables(env ?? {});
    for (const r of await store(env).listPromotionRows(userLogin, capped)) {
      items.push({
        id: r.id,
        at: r.created_at,
        kind: "promotion",
        source: "promotion",
        summary:
          `Challenger ${String(r.challenger_id ?? "")} ${String(r.action ?? "")} by ${String(r.actor ?? "")}` +
          (r.reason ? ` — ${String(r.reason)}` : "") +
          (r.weights_version != null ? ` (weights v${String(r.weights_version)})` : "") +
          `.`,
        detail: { challengerId: r.challenger_id, action: r.action, actor: r.actor },
      });
    }
  } catch (err) {
    structuredLog.error("screening_activity.promotion_source_failed", {
      message: `[screeningActivity] promotion source failed for ${userLogin}: ${err instanceof Error ? err.message : String(err)}`,
      userLogin,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return items.slice(0, capped);
}
