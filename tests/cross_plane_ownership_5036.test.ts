/**
 * Pinning test for #5036 — Cross-plane table ownership (D-4, D-5).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listExternalTableNames } from "../src/data/externalDdl";

const CROSS_PLANE_TABLE_OWNERS = {
  mas_feed_datasets: { owningPlane: "d1", productionAdapter: "d1FeedDatasetAdapter.ts" },
  mas_index_lists: { owningPlane: "d1", productionAdapter: "d1IndexListAdapter.ts", fallbackAdapter: "doSqliteIndexListAdapter.ts" },
} as const;

const DUAL_HOMED_JOB_TABLES = [
  "job_pipeline_definitions",
  "job_pipeline_instances",
  "job_pipeline_artifacts",
  "job_run_records",
  "job_enriched_datasets",
  "job_analyzed_datasets",
  "job_generated_datasets",
  "job_delivery_datasets",
] as const;

function read(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("#5036 cross-plane table ownership", () => {
  it("D-4: names D1 as the owning plane for mas_feed_datasets and mas_index_lists", () => {
    expect(CROSS_PLANE_TABLE_OWNERS.mas_feed_datasets.owningPlane).toBe("d1");
    expect(CROSS_PLANE_TABLE_OWNERS.mas_index_lists.owningPlane).toBe("d1");
    const feedPorts = read("src/supra/supratap/feed/ports/feedDatasetPorts.ts");
    expect(feedPorts).toContain("Residency: D1");
    expect(feedPorts).toContain("d1FeedDatasetAdapter.ts");
    const indexPorts = read("src/data/indexListPorts.ts");
    expect(indexPorts).toContain("d1IndexListAdapter.ts");
  });

  it("D-5: pins DO-authoritative + D1-projection/workflow-residency symmetry for all 8 job tables", () => {
    const externalTables = listExternalTableNames();
    const doCat = read("src/data/schemaComponent/doCatalogue.deprecated.ts"); // S4 (#6118) renamed doCatalogue.ts → doCatalogue.deprecated.ts (gitops §22).
    expect(DUAL_HOMED_JOB_TABLES).toHaveLength(8);
    for (const table of DUAL_HOMED_JOB_TABLES) {
      expect(externalTables).toContain(table);
      expect(doCat).not.toContain(`schema.do.${table}.create_table`);
    }
  });
});
