// @vitest-environment node
/**
 * Issue #7146 (seed fix) — the drizzle-zod schemas and the
 * read-only GraphQL surface over the run ledger and definitions.
 *
 * drizzle-zod: the insert schemas are derived from the Drizzle
 * tables, so a row that cannot be inserted is refused at the
 * adapter with a named Zod error instead of surfacing as a bare
 * SQLite constraint failure. These pins prove the schemas accept
 * a valid row and refuse a malformed one.
 *
 * drizzle-graphql: POST /api/ledger/graphql exposes the ledger +
 * definitions as a query API. It is READ-ONLY by construction
 * (mutations omitted, relations not traversed). These pins prove
 * the schema carries no mutation type, a query over the run
 * ledger returns the recorded row, and a mutation document is
 * rejected.
 *
 * A failure here names the surface that regressed; fix the code,
 * never weaken the pin.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

// The executor must come from the same module realm as the schema
// builder: drizzle-graphql is CommonJS and builds its schema with
// the native CJS `graphql`, while vitest's module runner loads an
// ESM `graphql` for a plain `import` — executing a CJS-built schema
// with the ESM executor fails with "Cannot use GraphQLSchema ...
// from another module or realm". Requiring `graphql` through the
// native CJS loader gives the executor drizzle-graphql used.
// (Production bundles one module graph, so this is test-only.)
const require = createRequire(import.meta.url);
const { graphql, getIntrospectionQuery } = require("graphql") as typeof import("graphql");

import { MockD1Database } from "./mock-d1";
import { buildLedgerGraphqlSchema } from "../src/server/routes/ledgerGraphql";
import {
  jobPipelineDefinitionInsertSchema,
  jobRunRecordInsertSchema,
  jobStageEventInsertSchema,
} from "../src/data/drizzleSchemas";

describe("drizzle-zod schemas (#7146 seed fix)", () => {
  it("accepts a valid definition insert row", () => {
    expect(() =>
      jobPipelineDefinitionInsertSchema.parse({
        jobId: "screener",
        name: "Screener",
        definitionJson: JSON.stringify({ jobId: "screener" }),
        version: 1,
        updatedAt: "2026-12-10T00:00:00.000Z",
      }),
    ).not.toThrow();
  });

  it("refuses a definition row without its job id", () => {
    expect(() =>
      jobPipelineDefinitionInsertSchema.parse({
        name: "Screener",
        definitionJson: "{}",
        version: 1,
        updatedAt: "2026-12-10T00:00:00.000Z",
      }),
    ).toThrow();
  });

  it("accepts a valid run-record insert row", () => {
    expect(() =>
      jobRunRecordInsertSchema.parse({
        system: "job-pipeline",
        jobId: "screener",
        operation: "probe",
        started: "2026-12-10T00:00:00.000Z",
        finished: "2026-12-10T00:00:01.000Z",
        outcome: "success",
        triggeredBy: "manual",
        tenantId: "primary",
        platformId: "cfagent",
      }),
    ).not.toThrow();
  });

  it("refuses a run-record row without its tenant", () => {
    expect(() =>
      jobRunRecordInsertSchema.parse({
        system: "job-pipeline",
        jobId: "screener",
        operation: "probe",
        started: "2026-12-10T00:00:00.000Z",
        finished: "2026-12-10T00:00:01.000Z",
        outcome: "success",
        triggeredBy: "manual",
        platformId: "cfagent",
      }),
    ).toThrow();
  });

  it("accepts a valid stage-event insert row", () => {
    expect(() =>
      jobStageEventInsertSchema.parse({
        eventKey: "run:1:probe",
        claimKey: "claim-1",
        runId: "run:1",
        jobId: "screener",
        stageId: "probe",
        unitId: null,
        action: "complete",
        at: "2026-12-10T00:00:01.000Z",
        startedAt: "2026-12-10T00:00:00.000Z",
        endedAt: "2026-12-10T00:00:01.000Z",
        detail: "{}",
        tenantId: null,
      }),
    ).not.toThrow();
  });
});

describe("ledger GraphQL read surface (#7146 seed fix)", () => {
  async function seededSchema() {
    const mock = new MockD1Database();
    const db = mock.sqlite;
    // The seed parents the FKs need (0004) plus one definition and
    // one run record under it.
    db.prepare(
      `INSERT INTO job_pipeline_definitions (job_id, name, definition_json, version, updated_at) VALUES ('screener', 'Screener', '{}', 1, '2026-12-10T00:00:00.000Z')`,
    ).run();
    db.prepare(
      `INSERT INTO job_run_records (system, job_id, operation, started, finished, outcome, triggered_by, tenant_id, platform_id) VALUES ('job-pipeline', 'screener', 'probe', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:01.000Z', 'success', 'manual', 'primary', 'cfagent')`,
    ).run();
    const { schema } = buildLedgerGraphqlSchema(mock as unknown as D1Database);
    return schema;
  }

  it("the schema carries no mutation type", async () => {
    const schema = await seededSchema();
    expect(schema.getMutationType()).toBeUndefined();
    expect(schema.getQueryType()).not.toBeNull();
  });

  it("a query over the run ledger returns the recorded row", async () => {
    const schema = await seededSchema();
    const result = await graphql({
      schema,
      source: `{ jobRunRecords { jobId outcome } }`,
    });
    expect(result.errors).toBeUndefined();
    const rows = (result.data as { jobRunRecords: Array<{ jobId: string; outcome: string }> })
      .jobRunRecords;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ jobId: "screener", outcome: "success" });
  });

  it("a query over the definitions returns the seeded row", async () => {
    const schema = await seededSchema();
    const result = await graphql({
      schema,
      source: `{ jobPipelineDefinitions { jobId version } }`,
    });
    expect(result.errors).toBeUndefined();
    const rows = (
      result.data as {
        jobPipelineDefinitions: Array<{ jobId: string; version: number }>;
      }
    ).jobPipelineDefinitions;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ jobId: "screener", version: 1 });
  });

  it("a mutation document is rejected", async () => {
    const schema = await seededSchema();
    const result = await graphql({
      schema,
      source: `mutation { jobRunRecordsInsert { jobId } }`,
    });
    expect(result.errors).toBeDefined();
    expect(result.errors?.length).toBeGreaterThan(0);
  });

  it("introspection shows no mutation type", async () => {
    const schema = await seededSchema();
    const result = await graphql({ schema, source: getIntrospectionQuery() });
    expect(result.errors).toBeUndefined();
    const types = (
      result.data as {
        __schema: { mutationType: { name: string } | null };
      }
    ).__schema.mutationType;
    expect(types).toBeNull();
  });
});
