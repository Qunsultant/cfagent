import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ENEO S7 (#6125) shrink pin: free-text status columns in migration SQL may only shrink as status vocabularies become seeded master tables with FKs.
 * Baseline derived 2026-12-20 on the #8011 tree (15 entries).
 * New entries fail; eliminating one must delete its baseline row in
 * the same PR. Slice done when this list is empty (or every remaining
 * entry carries a recorded disposition in the slice issue).
 */
const BASELINE = new Set([
  "agent_synthesized_source_tenant_status_idx",
  "approval_status",
  "iaaa_access_requests_status_idx",
  "iaaa_bootstrap_proposals_status_idx",
  "iaaa_grant_proposals_status_idx",
  "iaaa_policy_proposals_status_idx",
  "idx_mas_async_jobs_status_created",
  "idx_mas_goals_user_status",
  "mas_trades_status_idx",
  "provider_status",
  "quant_status",
  "response_status",
  "stage_status",
  "status",
  "strategies_kind_status_idx",
]);

describe("ENEO S7 shrink pin (#6125)", () => {
  it("baseline only shrinks", () => {
    const sql = readdirSync("src/data/migrations").filter(f=>f.endsWith(".sql")).map(f=>readFileSync(join("src/data/migrations",f),"utf8")).join("\n");
    const current = [...new Set([...sql.matchAll(/`([a-z_]*status[a-z_]*)`/g)].map(m=>m[1]))];
    expect(current.filter((f) => !BASELINE.has(f)), "new entries are forbidden").toEqual([]);
    expect([...BASELINE].filter((f) => !current.includes(f)), "eliminated: delete baseline row in same PR").toEqual([]);
  });
});
