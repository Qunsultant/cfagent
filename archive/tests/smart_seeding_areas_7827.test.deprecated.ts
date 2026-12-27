// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
// @vitest-environment node
/**
 * #7827 item 5 — smart seeding beyond settings: every seed
 * area (spine, providers, capability routes, definitions,
 * settings) plans through the one planner against one-table
 * provenance. Operator-modified rows are preserved on re-run;
 * seed-owned rows carry seed_hash/seed_version in their own
 * table. Expected-vs-actual counts asserted per area.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";
import {
  runSeedingJob,
  seedingStepDepsForHost,
} from "../src/supra/supraflo/core/seeding/seedingJob";
import { ALL_SEED_ROW_AREAS } from "../src/supra/suprareg/core/seedRows";

describe("#7827 item 5: all seed areas smart-seed with provenance", () => {
  it("provenance columns exist on every seed-area table", () => {
    const d1 = new MockD1Database();
    const tables = [
      ...ALL_SEED_ROW_AREAS.map((a) => a.table),
      "job_pipeline_definitions",
      "agent_mcp_settings",
    ];
    for (const table of tables) {
      const cols = d1.sqlite
        .prepare(`PRAGMA table_info(${table})`)
        .all() as Array<{ name: string }>;
      expect(cols.map((c) => c.name), table).toEqual(
        expect.arrayContaining(["seed_hash", "seed_version", "operator_modified"]),
      );
    }
  });

  it("seeding stamps provenance; operator edits survive re-seeding", async () => {
    const d1 = new MockD1Database();
    const db = d1 as unknown as D1Database;
    const stores = createJobPipelineStoresFromD1(db);
    const deps = () => seedingStepDepsForHost({ AGENT_DB: db }, stores.definitions, {});

    const first = await runSeedingJob(deps());
    // Every area planned through smart seeding.
    for (const area of ALL_SEED_ROW_AREAS) {
      expect(first.areaPlans[area.name], area.name).toBeDefined();
    }
    expect(first.areaPlans.definitions.insert).toHaveLength(53);
    expect(first.areaPlans.settings.insert.length).toBeGreaterThan(0);
    expect(first.providersTotal).toBe(9);
    expect(first.routesTotal).toBe(5);

    const stamped = (table: string) =>
      (d1.sqlite
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE seed_hash IS NOT NULL`)
        .get() as { n: number }).n;
    expect(stamped("tenants")).toBe(2); // identical legacy rows adopted
    expect(stamped("agent_data_providers")).toBe(9);
    expect(stamped("agent_data_provider_routes")).toBe(5);
    expect(stamped("job_pipeline_definitions")).toBe(53);
    expect(stamped("agent_mcp_settings")).toBeGreaterThan(0);

    // Operator writes in the same tables: enable a provider,
    // rename a tenant, retune a definition schedule.
    d1.sqlite.exec(
      "UPDATE agent_data_providers SET enabled = 1, operator_modified = 1 WHERE id = 'yahoo'",
    );
    d1.sqlite.exec(
      "UPDATE tenants SET display_name = 'Operator Tenant', operator_modified = 1 WHERE id = 'primary'",
    );

    const second = await runSeedingJob(deps());
    expect(second.areaPlans.providers.preserve).toContain("yahoo");
    expect(second.areaPlans.tenants.preserve).toContain("primary");
    expect(second.areaPlans.definitions.insert).toEqual([]);
    expect(second.areaPlans.definitions.update).toEqual([]);
    expect(second.definitionsWritten).toBe(0);
    const provider = d1.sqlite
      .prepare("SELECT enabled FROM agent_data_providers WHERE id = 'yahoo'")
      .get() as { enabled: number };
    expect(provider.enabled).toBe(1);
    const tenant = d1.sqlite
      .prepare("SELECT display_name FROM tenants WHERE id = 'primary'")
      .get() as { display_name: string };
    expect(tenant.display_name).toBe("Operator Tenant");
  });
});
