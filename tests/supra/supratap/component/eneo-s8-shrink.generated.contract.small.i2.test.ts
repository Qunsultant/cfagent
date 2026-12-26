// Generated mirrored suite (check r): retired flat tests/eneo_s8_shrink_6128.test.ts title-preserved; census derived at run time.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ENEO S8 (#6128) shrink pin: JSON document columns in migration SQL may only shrink as EAV/JSON shapes normalize to structured tables (transactional conversion first, per ruling).
 * Baseline derived 2026-12-20 on the #8011 tree (73 entries).
 * New entries fail; eliminating one must delete its baseline row in
 * the same PR. Slice done when this list is empty (or every remaining
 * entry carries a recorded disposition in the slice issue).
 */
const BASELINE = new Set([
  "allowed_ids_json",
  "applied_json",
  "approval_reasons_json",
  "artifact_json",
  "artifact_refs_json",
  "attempts_json",
  "bar_verdict_json",
  "baseline_json",
  "chains_json",
  "checkpoint_json",
  "config_json",
  "constraints_json",
  "cost_detail_json",
  // Relocated, not new: critic_verdict_json pre-existed as a DO
  // alter (src/data/ddl/do/do_legacy_compat.sql) and entered
  // migration SQL with the #7530 DO-exit column move
  // (20261223040147), after this baseline was derived. It
  // eliminates with the stock_copilot_activity JSON family
  // (entries_json/exits_json above), not by hiding it here.
  "critic_verdict_json",
  "criteria_json",
  "definition_json",
  "delegation_json",
  "delivery_json",
  "delivery_states_json",
  "detail_json",
  "draft_json",
  "entries_json",
  "envelope_json",
  "errors_json",
  "evaluation_json",
  "event_json",
  "evidence_refs_json",
  "exits_json",
  "expirations_json",
  "facts_json",
  "failures_json",
  "features_json",
  "findings_json",
  "gates_json",
  "grants_json",
  "identity_json",
  "idp_attributes_json",
  "ids_json",
  "items_json",
  "last_check_json",
  "limits_json",
  "load_params_json",
  "map_json",
  "membership_json",
  "metrics_json",
  "operations_json",
  "payload_json",
  "placed_json",
  "plan_json",
  "prior_json",
  "projections_json",
  "proposal_json",
  "provenance_json",
  "record_json",
  "registry_json",
  "report_json",
  "request_params_json",
  "result_json",
  "rules_json",
  "run_json",
  "run_provenance_json",
  "session_json",
  "shocks_json",
  "snapshot_json",
  "spec_json",
  "stage_checkpoint_json",
  "stage_desired_json",
  "steps_json",
  "strategies_json",
  "summary_json",
  "symbols_json",
  "token_set_json",
  "trace_hop_kinds_json",
  "value_json",
]);

describe("ENEO S8 shrink pin (#6128)", () => {
  it("baseline only shrinks", () => {
    const sql = readdirSync("src/data/migrations")
      .filter((f) => f.endsWith(".sql"))
      .map((f) => readFileSync(join("src/data/migrations", f), "utf8"))
      .join("\n");
    const current = [...new Set([...sql.matchAll(/`([a-z_]+_json)`/g)].map((m) => m[1]))];
    expect(
      current.filter((f) => !BASELINE.has(f)),
      "new entries are forbidden",
    ).toEqual([]);
    expect(
      [...BASELINE].filter((f) => !current.includes(f)),
      "eliminated: delete baseline row in same PR",
    ).toEqual([]);
  });
});
