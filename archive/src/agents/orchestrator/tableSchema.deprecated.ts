// superseded-by: src/supra/supravia/adapters/workerTableSchema.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Issue #2942 (orchestrator split, under #2764) — the orchestrator's
 * table-schema ensure, moved verbatim from OrchestratorAgent.ensureTables
 * (moves only, no behaviour change). The class keeps a thin wrapper so
 * every existing call site (contexts, routes, getOrm) is untouched.
 *
 * One owner per table (ADR 0022 D-A): shared mas_* tables come from the
 * canonical DDL in src/orm/schema; orchestrator-owned families compose
 * through the orchestrator-table ports; async-job tables through the
 * async-job ports. The ensure order below is the legacy order and is
 * load-bearing (retention indexes need mas_messages/mas_events first).
 */
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import {
  ensureSharedTable,
  ensurePromotionsIndex,
  ensureTransactionTenantColumn,
} from "../../orm/schema";
import { ensureAsyncJobTables } from "../../supra/supraflo/index";
import { createD1RunRegistryPorts } from "../../data/createRunRegistryPorts";
import type { Env } from "../../types";
import { ensureMasRetentionIndexes } from "../../services/masRetentionIndexes";
import { createOrmPorts } from "../../data/createOrmPorts";
import type { AgentContext } from "agents";

/** The Durable Object SQL handle, as the SDK types it. */
type SqlStorage = AgentContext["storage"]["sql"];

/** Ensure every table the orchestrator owns or shares; returns the SQL handle. */
export function ensureOrchestratorTables(sql: SqlStorage, env: Env): SqlStorage {
  // #7530 DO-exit: D1 families below compose over AGENT_DB and
  // fail closed when it is unbound (their ensureSchema is a
  // pre-deploy no-op; construction is the fail-closed gate).
  const d1 = resolveAgentDbBinding(env);
  // Shared mas_* tables come from the canonical DDL in src/orm/schema
  // (issue #782) — do not re-add their DDL here.
  ensureSharedTable(sql, "mas_messages");
  // Issue #2358 (#1976 step 4a): mas_async_jobs' DDL moved behind
  // the async-job queue port (one owner per table, ADR 0022 D-A).
  // This one call runs the family's whole schema ensure: the base
  // table, the session index, the already-running gate's seek
  // index (issue #2280 slice 2 — created right after the table,
  // so no lazy-creation ordering issue), and the probed job-graph
  // migration (issue #1123: parent/sub-job tracking columns,
  // additive).
  ensureAsyncJobTables(sql);
  // Issue #5175 slice 2: the run registry's DDL lives behind
  // the registry record port (one owner per table, ADR 0022 D-A),
  // co-located with the async-job tables — queue receipts
  // reference run ids, and the registry must be reachable from
  // the same DO handle. This one call runs the family's whole
  // schema ensure: both tables + the alias reverse-lookup index.
  void createD1RunRegistryPorts(d1).record.ensureSchema();
  ensureSharedTable(sql, "mas_events");
  // Issue #2280 (slice 3): the nightly retention batches' covering indexes.
  // Both tables exist by now (mas_messages above, mas_events just created),
  // so no lazy-creation ordering issue.
  ensureMasRetentionIndexes(sql);
  ensureSharedTable(sql, "mas_memory");
  // Issue #2359 (#1976 step 4d): the four orchestrator-owned
  // tables' DDL moved behind the orchestrator-table ports (one
  // owner per table, ADR 0022 D-A). These calls run the four
  // families' schema ensures in the legacy order: autopilot
  // state, report confirmations (with the probed #308
  // report_id migration), screener presets, policy verdicts
  // (with its created-at index).
  // Autopilot policy state (autopilot Phase 1): server-owned run state,
  // limits, kill switch, and daily order budget. Previously all four lived in
  // browser localStorage, so a reload cleared the kill switch and a second
  // browser ran its own envelope.
  // Issue #7223: the two moved ports are async now — the DO adapters'
  // ensureSchema bodies run synchronously when called (no await inside),
  // so void preserves the legacy ensure order exactly.
  // #7893: mas_autopilot DO ensure removed (D1 only, createAutopilotPorts fail-closed).
  // Server-owned settings (issue #277): per-key runtime flags readable by
  // the agent and writable through the /trading/settings routes.
  // Issue #2390 (step 4g, gate G-7 ruled): the mas_settings DDL
  // is owned by the dedicated settings port's adapter — this
  // composition invokes its ensureSchema() and the class file
  // no longer carries the CREATE. (Issue #2359 deliberately
  // left the DDL here pending exactly this ruling.)
  void createOrmPorts(d1).settings.ensureSchema();
  // Issue #277: pending HITL confirmations for research-report dispatch.
  // Payloads are stored verbatim at creation time; the actual email or
  // webhook send happens only when a human approves via
  // POST /trading/reports/confirm. Mirrors the /payments/confirm flow.
  // Issue #308: payload_json carries delivery metadata only (recipient /
  // fileName / title); the report bytes themselves live once in
  // mas_reports, referenced by report_id. Legacy rows (pre-#308) carry
  // the full payload in payload_json and are read via a fallback.
  // #7893: mas_report_confirmations DO ensure removed (D1 only).
  // Issue #1495 (#940-A): user-scoped screener presets (DO/SQLite, not KV per #415); criteria validated by the run path's strict parsers before storage.
  // #7893: mas_screener_presets DO ensure removed (D1 only).
  // Append-only verdict ledger: every policy decision, its inputs, and a
  // signature produced server-side where the decision is made.
  // Issue #7223: async port — see the autopilot ensure above.
  // #7893: mas_policy_verdicts DO ensure removed (D1 only).
  // #7893: mas_referrals/mas_ads DO ensures removed (marketplace D1 only, buildMarketplacePorts fail-closed).

  ensureSharedTable(sql, "mas_watchlists");

  // #7893: DO ads seeding deleted (D1 ensureD1Marketplace seeds).
  ensureSharedTable(sql, "mas_transactions");
  // Issue #3182: tenant column on pre-existing tables.
  ensureTransactionTenantColumn(sql);

  // Issue #4412: the mas_promotions table, restored so the #1257
  // active-check route reads a real table. The index is a separate
  // exec, matching #760's two exec calls.
  ensureSharedTable(sql, "mas_promotions");
  ensurePromotionsIndex(sql);

  // Issue #175: this store previously seeded two fabricated "default"
  // transactions on first use — completed charges carrying invented
  // proof signatures and live-shaped gateway references, stamped with
  // the user's own DID as authorizer and rendered by the payments
  // ledger (including its volume/completed summary) as real payments.
  // They are removed, not relabelled: nothing depends on them (wallet
  // status counts only x402/mpp rows; the confirm flow requires a
  // "previewed" draft, which these never were). Real draft ids are
  // `pay_` + 8 random hex characters, so the two seed ids can only
  // ever have come from that seeding — purge exactly those rows from
  // stores seeded before this fix.
  try {
    // Issue #2359 (#1976 step 4d): the purge serves through
    // the step-3a transaction-ledger port (the table's port
    // home) instead of raw DELETEs here.
    const transactions = createOrmPorts(d1).transactions;
    void transactions.delete("pay_init_stripe").catch(() => {});
    void transactions.delete("pay_init_paypal").catch(() => {});
  } catch {
    // Ignore if the purge fails
  }

  return sql;
}
