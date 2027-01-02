/**
 * Issue #6926 — the research stage read is D1-only.
 *
 * The /api/workflow-runs handler used to pass the orchestrator SQLite
 * (`sql`) to readResearchRunStages, so resolveResearchEngineAdapters
 * preferred SQL stores and read research checkpoints from the DO. The
 * handler now passes D1 pipeline stores and no `sql`. These tests pin
 * the seam the handler relies on: explicitly passed `stores` win over
 * `sql`, and a `d1` backing resolves to the durable (D1) mode — never
 * an ephemeral fallback, never the SQL stores.
 */
import { describe, it, expect } from "vitest";
import { resolveResearchEngineAdapters } from "../src/workflows/researchScreenEngine";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import type { SqlStorage } from "../src/data/repositoryPorts";

const throwingSql = {
  exec: () => {
    throw new Error("DO SQLite must not be consulted for a D1 stage read (#6926)");
  },
} as unknown as SqlStorage;

describe("research engine adapters prefer D1 stores (#6926)", () => {
  it("explicitly passed stores win over sql", () => {
    const stores = createInMemoryJobPipelineStores();
    const resolved = resolveResearchEngineAdapters({ stores, sql: throwingSql });
    expect(resolved.stores).toBe(stores);
  });

  it("a d1 backing resolves to durable mode, never an ephemeral fallback", () => {
    const resolved = resolveResearchEngineAdapters({
      d1: {} as unknown as D1Database,
    });
    expect(resolved.storageMode).toBe("durable");
    expect(resolved.ephemeralFallback).toBe(false);
    expect(resolved.stores).toBeDefined();
  });

  it("a sql-only input still builds SQL stores (sync path preserved)", () => {
    const resolved = resolveResearchEngineAdapters({ sql: throwingSql });
    expect(resolved.storageMode).toBe("durable");
    expect(resolved.stores).toBeDefined();
  });
});
