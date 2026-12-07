/**
 * Pinning test for #5025 — Catalogue headers, barrel, and counts.
 */
import { describe, expect, it } from "vitest";
import {
  D1_CATALOGUE_ENTRIES,
  DO_CATALOGUE_ENTRIES,
  DO_DML_CATALOGUE_ENTRIES,
  ORM_CATALOGUE_ENTRIES,
  REMAINDER_CATALOGUE_ENTRIES,
  buildDoDmlCatalogue,
  executeDoDml,
} from "../src/data/schemaComponent";
import {
  createKvMembershipStore,
  createSessionMembershipStore,
} from "../src/security/iaaaMembershipStore";

describe("#5025 schemaComponent barrel & membership store naming", () => {
  it("exports DO DML modules from schemaComponent barrel", () => {
    expect(Array.isArray(DO_DML_CATALOGUE_ENTRIES)).toBe(true);
    expect(DO_DML_CATALOGUE_ENTRIES.length).toBeGreaterThan(0);
    expect(typeof buildDoDmlCatalogue).toBe("function");
    expect(typeof executeDoDml).toBe("function");
  });

  it("reconciles live catalogue entry counts", () => {
    // #4767 adds migrations 0071/0072 (4 D1 ALTERs + 4 remainder ALTERs):
    // D1 225 → 229, remainder 57 → 61.
    // #4204 adds migration 0073 (D1 job_run_records recent-read index):
    // D1 229 → 230.
    // #5865 adds migration 0074 (definition history) to both residencies:
    // D1 230 → 234 (table + backfill + #5887's two ALTERs), DO 107 → 108,
    // remainder 57 → 63 (#4767 + #5887).
    // #3185 (stamp slice): DO 108 → 109 (usage_events tenant index),
    // remainder 63 → 64 (usage_events tenant_id ALTER).
    // #3185 bridge adds migration 0077 (agent_usage_events mirror
    // table + 2 indexes): D1 234 → 237.
    // #5423 adds migration 0078 (agent_tenant_settings
    // turn_step_timeout_ms column): D1 237 → 238.
    // #5425 adds migration 0079 (agent_tenant_settings
    // SLO threshold columns): D1 238 → 240.
    // #6072 adds migration 0080 (agent_screener_task_entries
    // table): D1 240 → 241. #6099 adds migration 0081
    // (job_run_records tenant_id + projected_at_ms + unique
    // identity index): D1 241 → 244.
    // #6141 adds migration 0082 (referral trial-extension: 6 rule
    // columns + ledger table + 2 indexes): D1 244 → 255.
    // #6167 adds one probed DO ALTER (mas_async_jobs.host_version):
    // remainder 64 → 65.
    // Issue #5102 (F5 of #5094) adds migration 0084 (job_run_records
    // binding columns: 4 ALTERs + 1 index): D1 255 → 260.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): D1 260 → 264.
    // #6100 adds 9 ORM entries (5 mas_events attribution-envelope
    // columns + 4 indexes): ORM 26 → 35.
    // #6006 adds 9 D1 entries (migration 0086: job_run_records outcome
    // facts): D1 264 → 273.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): D1 273 → 277.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + index table): D1 273 → 279.
    // #6102 adds migration 0089 (mas_events D1 table + 6 indexes): D1 283 → 290.
    // Issue #6557 adds 5 D1 entries (the instance provenance ALTER +
    // the four record provenance ALTERs): 290 → 295.
    // #6503 adds migration 0092 (D1 unified_schedules table + 3 indexes + 6 seeds): D1 295 → 305.
    // #6101 adds migration 0093 (job_run_records identity columns: 5
    // ALTERs + the carriers DROP): D1 305 → 311; the #6101 fix round
    // removes the dead carriers CREATE leg from the catalogue:
    // 311 → 310.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): D1 310 → 316.
    // Union: 316.
    // #6768 adds migration 0095 (agent_mcp_settings + agent_mcp_jobs + 2 indexes): D1 316 → 320.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes): D1 320 → 327.
    // #6699 adds migration 0097 (D1 delivery-claims and quota tables + the quota scope index): D1 327 → 331.
    // #6874 adds migration 0098 (account_bindings + account_binding_registries tables): D1 331 → 333.
    // #6926 adds migrations 0099/0100 (options-discovery scan + discovery runs): D1 333 → 337.
    // #7036 adds migration 0101 (Memberships family: 2 tables + 2 indexes): D1 337 → 341.
    // #6734 adds migration 0102 (3 run-record provenance columns): D1 341 → 344.
    // #6799 adds migration 0103 (agent_feed_job_config table + 2 goal tombstones): D1 344 → 347.
    // #7080 adds migration 0104 (Audit family: 1 table + 3 indexes): D1 347 → 351.
    // #7126 adds migration 0105 (Credentials family: 4 tables + 5 indexes): D1 351 → 360.
    // #7143 adds migration 0106 (Proposals family: 5 tables + 8 indexes): D1 360 → 373.
    // #7167 adds migration 0107 (synthesized-records source home: 1 table + 2 indexes): D1 373 → 376.
    // #7173 adds migration 0108 (Quotas family: 1 table): D1 376 → 377.
    // #6115 adds migration 0109 (D1 referential spine: 26 re-creates
    // × 4 statements + 6 new tables + 40 indexes + 36 preserved
    // indexes): D1 377 → 563. #7146 adds migration 0110
    // (report-confirmation holds: 1 table + 2 indexes): D1 563 → 566.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): D1 566 → 572.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): D1 572 → 575.
    // #6116 adds migration 0114 (65 D1 schema homes): 575 → 640.
    // #7298 adds migration 0115 (mas_reports D1 home): 640 → 641;
    // retires 21 ORM table/alter entries (35 → 14), 14 remainder DO/ORM
    // entries (86 → 72), and 70 DO table entries (109 → 39).
    expect(D1_CATALOGUE_ENTRIES.length).toBe(641);
    expect(ORM_CATALOGUE_ENTRIES.length).toBe(14);
    // Issue #6167 adds 1 remainder entry (mas_async_jobs.host_version):
    // 64 → 65. Issue #5100 (F3 of #5094) adds 13 remainder entries (4
    // job_run_records + 4 mas_trades + 5 mas_policy_verdicts literal
    // ALTERs): 65 → 78.
    // Issue #6557 adds the DO twin of the instance provenance ALTER: 85 → 86.
    expect(REMAINDER_CATALOGUE_ENTRIES.length).toBe(72);
    expect(DO_CATALOGUE_ENTRIES.length).toBe(39);
  });

  it("exposes createSessionMembershipStore as an alias for createKvMembershipStore", () => {
    expect(createSessionMembershipStore).toBe(createKvMembershipStore);
  });
});
