// @vitest-environment node
/**
 * Issue #5175 slice 5 — the id resolver: API GET /api/ids/resolve +
 * MCP resolve_id. The last slice of the #5175 core build.
 *
 * Pins:
 *  - 5175-S5-P01 toIdResolution shapes the registry answer into the
 *    wire answer: canonical run / alias / derived / unknown (plus the
 *    parseId fail-closed rule for the `type` field).
 *  - 5175-S5-P02 the API route answers 200 with the shared shape for
 *    canonical, alias, derived, and unknown ids; a missing or empty
 *    `id` is a 400; a non-matching path/method returns null.
 *  - 5175-S5-P03 the MCP resolve_id command resolves through the same
 *    shape; an empty id fails zod validation; a context without
 *    storage fails closed.
 *  - 5175-S5-P04 the resolver never mints: the two new resolver
 *    modules and the ResolveIdCommand block contain no minter call
 *    and no entropy source; both endpoints read through slice 2's
 *    resolve port (one read path, no second one).
 *  - 5175-S5-P05 the pinned tool registries carry resolve_id: the
 *    factory, the mcp:read scope, the synchronous set, and the audit
 *    doc (the #4255 lesson — a tool missing from any fails CI).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MCP_TOOLS } from "../src/mcps/openaimp/index";
import { resolveIdOperation } from "@supra/flo/operations";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";
import { createD1RunRegistryPorts } from "../src/data/createRunRegistryPorts";
import {
  newRunId,
  newPaymentDraftId,
  parseId,
  stageExecutionId,
  jobInstanceId,
} from "../src/services/executionTreeIds";
import { toIdResolution } from "../src/services/idResolution";
import { handleIdResolveRoutes } from "../src/server/routes/handlers/idResolve";
import { MockD1Database } from "./mock-d1"; // #7530 DO-exit: registry is D1 (AGENT_DB), async ports

const NOW = "2026-11-19T10:00:00.000Z";
const LEGACY_ALIAS = "screener:1700000000000";

describe("5175-S5-P01 toIdResolution shapes", () => {
  let storage: MockD1Database;
  let runA: string;
  let runB: string;
  let stageId: string;
  let jobInstance: string;

  beforeEach(async () => {
    storage = new MockD1Database();
    const ports = createD1RunRegistryPorts(storage as never);
    await ports.record.ensureSchema();
    runA = newRunId();
    runB = newRunId();
    await ports.record.recordRun({
      runId: runA as never,
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      aliases: [LEGACY_ALIAS],
      nowIso: NOW,
    });
    await ports.record.recordRun({
      runId: runB as never,
      family: "optionsscr",
      jobKind: "options-screen",
      trigger: "scheduled",
      nowIso: NOW,
    });
    stageId = stageExecutionId(runA, "feed");
    jobInstance = jobInstanceId("screener", runA);
  });

  it("shapes a canonical run id", async () => {
    const resolve = createD1RunRegistryPorts(storage as never).resolve;
    expect(toIdResolution(runA, await resolve.resolveId(runA))).toEqual({
      found: true,
      kind: "run",
      id: runA,
      canonicalId: runA,
      runId: runA,
      level: "run",
      type: "run",
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      createdAt: NOW,
    });
  });

  it("shapes a legacy alias id (type null, alias echoed)", async () => {
    const resolve = createD1RunRegistryPorts(storage as never).resolve;
    expect(toIdResolution(LEGACY_ALIAS, await resolve.resolveId(LEGACY_ALIAS))).toEqual({
      found: true,
      kind: "alias",
      id: LEGACY_ALIAS,
      canonicalId: runA,
      runId: runA,
      level: "run",
      type: null,
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      createdAt: NOW,
      alias: LEGACY_ALIAS,
    });
  });

  it("shapes derived ids (stage and job-instance) to the same run", async () => {
    const resolve = createD1RunRegistryPorts(storage as never).resolve;
    expect(toIdResolution(stageId, await resolve.resolveId(stageId))).toEqual({
      found: true,
      kind: "derived",
      id: stageId,
      canonicalId: runA,
      runId: runA,
      level: "run",
      type: "stage",
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      createdAt: NOW,
    });
    const jobResolution = toIdResolution(jobInstance, await resolve.resolveId(jobInstance));
    expect(jobResolution).toMatchObject({
      found: true,
      kind: "derived",
      id: jobInstance,
      canonicalId: runA,
      runId: runA,
      level: "run",
      type: "screener",
    });
  });

  it("shapes unknown ids as found:false (unrecorded run, legacy, other-kind, garbage)", async () => {
    const resolve = createD1RunRegistryPorts(storage as never).resolve;
    const unrecordedRun = newRunId();
    expect(toIdResolution(unrecordedRun, await resolve.resolveId(unrecordedRun))).toEqual({
      found: false,
      kind: "unknown",
      id: unrecordedRun,
    });
    const unrecordedLegacy = "screener:1999999999999";
    expect(toIdResolution(unrecordedLegacy, await resolve.resolveId(unrecordedLegacy))).toEqual({
      found: false,
      kind: "unknown",
      id: unrecordedLegacy,
    });
    const paymentId = newPaymentDraftId();
    expect(toIdResolution(paymentId, await resolve.resolveId(paymentId))).toEqual({
      found: false,
      kind: "unknown",
      id: paymentId,
    });
    const garbage = "not an id at all";
    expect(toIdResolution(garbage, await resolve.resolveId(garbage))).toEqual({
      found: false,
      kind: "unknown",
      id: garbage,
    });
    expect(toIdResolution("", await resolve.resolveId(""))).toEqual({
      found: false,
      kind: "unknown",
      id: "",
    });
  });

  it("parseId stays fail-closed: a wrong-arity id is unknown, never a fabricated run", async () => {
    const resolve = createD1RunRegistryPorts(storage as never).resolve;
    const wrongArity = `stage:${parseId(runA).runBody}:feed`;
    expect(() => parseId(wrongArity)).toThrow();
    expect(toIdResolution(wrongArity, await resolve.resolveId(wrongArity))).toEqual({
      found: false,
      kind: "unknown",
      id: wrongArity,
    });
  });
});

describe("5175-S5-P02 API route GET /api/ids/resolve", () => {
  let storage: MockD1Database;
  let runA: string;
  let stageId: string;

  beforeEach(async () => {
    storage = new MockD1Database();
    const ports = createD1RunRegistryPorts(storage as never);
    await ports.record.ensureSchema();
    runA = newRunId();
    await ports.record.recordRun({
      runId: runA as never,
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      aliases: [LEGACY_ALIAS],
      nowIso: NOW,
    });
    stageId = stageExecutionId(runA, "feed");
  });

  const callRoute = (id: string | null, method = "GET", path = "/api/ids/resolve") => {
    const suffix = id === null ? "" : `?id=${encodeURIComponent(id)}`;
    const request = new Request(`https://agent.internal${path}${suffix}`, {
      method,
    });
    return handleIdResolveRoutes(
      undefined,
      undefined,
      {
        db: storage as never,
      },
      request,
      new URL(request.url),
      path,
      "sess-1",
    );
  };

  it("resolves a canonical run id with the shared shape", async () => {
    const response = await callRoute(runA);
    expect(response).not.toBeNull();
    expect(response!.status).toBe(200);
    expect(await response!.json()).toEqual({
      found: true,
      kind: "run",
      id: runA,
      canonicalId: runA,
      runId: runA,
      level: "run",
      type: "run",
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      createdAt: NOW,
    });
  });

  it("resolves an alias and a derived id", async () => {
    const aliasResponse = await callRoute(LEGACY_ALIAS);
    expect(aliasResponse!.status).toBe(200);
    expect(await aliasResponse!.json()).toMatchObject({
      found: true,
      kind: "alias",
      alias: LEGACY_ALIAS,
      runId: runA,
    });
    const stageResponse = await callRoute(stageId);
    expect(stageResponse!.status).toBe(200);
    expect(await stageResponse!.json()).toMatchObject({
      found: true,
      kind: "derived",
      type: "stage",
      runId: runA,
    });
  });

  it("answers unknown with 200 found:false, never a 404", async () => {
    const response = await callRoute(newRunId());
    expect(response!.status).toBe(200);
    expect(await response!.json()).toMatchObject({
      found: false,
      kind: "unknown",
    });
  });

  it("rejects a missing or empty id with 400", async () => {
    const missing = await callRoute(null);
    expect(missing!.status).toBe(400);
    expect(await missing!.json()).toEqual({
      error: "Missing required query parameter: id",
    });
    const empty = await callRoute("");
    expect(empty!.status).toBe(400);
    expect(await empty!.json()).toEqual({
      error: "Missing required query parameter: id",
    });
    const blank = await callRoute("   ");
    expect(blank!.status).toBe(400);
  });

  it("returns null for a non-matching path or method", async () => {
    expect(await callRoute(runA, "GET", "/api/ids/resolve-other")).toBeNull();
    expect(await callRoute(runA, "POST")).toBeNull();
    expect(await callRoute(runA, "GET", "/api/ids")).toBeNull();
  });
});

describe("5175-S5-P03 MCP resolve_id", () => {
  let storage: MockD1Database;
  let runA: string;
  let stageId: string;

  beforeEach(async () => {
    storage = new MockD1Database();
    const ports = createD1RunRegistryPorts(storage as never);
    await ports.record.ensureSchema();
    runA = newRunId();
    await ports.record.recordRun({
      runId: runA as never,
      family: "stockscr",
      jobKind: "screener",
      trigger: "manual",
      aliases: [LEGACY_ALIAS],
      nowIso: NOW,
    });
    stageId = stageExecutionId(runA, "feed");
  });

  const command = {
    name: "mcp_flo_resolve_id",
    zodSchema: resolveIdOperation.schema,
    execute: (input: { id: string }, context: never) => resolveIdOperation.run(input, context),
  };

  it("resolves a canonical run, an alias, a derived id, and unknown through the command", async () => {
    const context = { env: { AGENT_DB: storage } } as never; // #7530 D1 binding
    expect(await command.execute({ id: runA }, context)).toMatchObject({
      found: true,
      kind: "run",
      runId: runA,
    });
    expect(await command.execute({ id: LEGACY_ALIAS }, context)).toMatchObject({
      found: true,
      kind: "alias",
      alias: LEGACY_ALIAS,
      runId: runA,
    });
    expect(await command.execute({ id: stageId }, context)).toMatchObject({
      found: true,
      kind: "derived",
      type: "stage",
      runId: runA,
    });
    expect(await command.execute({ id: newRunId() }, context)).toMatchObject({
      found: false,
      kind: "unknown",
    });
  });

  it("fails closed when the MCP context carries no AGENT_DB binding", async () => {
    await expect(command.execute({ id: runA }, {} as never)).rejects.toThrow(
      "Run registry is unavailable in this MCP context (AGENT_DB unbound, #7530).",
    );
  });

  it("declares a plain-string id input and rejects an empty id at validation", () => {
    expect(command.name).toBe("mcp_flo_resolve_id");
    expect((zodSchemaToJsonSchema(command.zodSchema) as any).required).toEqual(["id"]);
    expect((zodSchemaToJsonSchema(command.zodSchema) as any).properties.id.type).toBe("string");
    expect(command.zodSchema.parse({ id: runA })).toEqual({ id: runA });
    expect(() => command.zodSchema.parse({ id: "" })).toThrow();
    expect(() => command.zodSchema.parse({})).toThrow();
  });

  it("returns the same shape as the API route for the same id", async () => {
    const context = { env: { AGENT_DB: storage } } as never; // #7530 D1 binding
    const mcpAnswer = await command.execute({ id: stageId }, context);
    const request = new Request(
      `https://agent.internal/api/ids/resolve?id=${encodeURIComponent(stageId)}`,
    );
    const apiResponse = await handleIdResolveRoutes(
      undefined,
      undefined,
      {
        db: storage as never,
      },
      request,
      new URL(request.url),
      "/api/ids/resolve",
      "sess-1",
    );
    expect(mcpAnswer).toEqual(await apiResponse!.json());
  });
});

describe("5175-S5-P04 the resolver never mints", () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (relative: string) => readFileSync(join(repoRoot, relative), "utf8");
  const MINTER_CALLS =
    /newRunId|newAsyncJobId|newPaymentDraftId|newTaskProposalId|newLocalOrderId|newDidProofId|newGoalRecordId|newScheduleId|newPlatformRowId|crypto\.randomUUID|Date\.now\(\)/;

  it("the two new resolver modules contain no minter call and no entropy source", () => {
    for (const file of [
      "src/services/idResolution.ts",
      "src/server/routes/handlers/idResolve.ts",
    ]) {
      const source = read(file);
      expect(source).not.toMatch(MINTER_CALLS);
      expect(source).not.toMatch(/newRunId|newAsyncJobId/);
    }
    // The leaf parser is the only leaf import in the shaping module
    // (the parser, not the minters); the route reads through the
    // shared shaping function and the resolve port instead.
    expect(read("src/services/idResolution.ts")).toMatch(/parseId/);
    expect(read("src/server/routes/handlers/idResolve.ts")).toMatch(/toIdResolution/);
    expect(read("src/server/routes/handlers/idResolve.ts")).toMatch(/createD1RunRegistryPorts/);
  });

  it("the resolveIdOperation block contains no minter call and reads through the resolve port", () => {
    const source = read("src/supra/supraflo/core/jobOperations/asyncJobs.ts");
    const start = source.indexOf("export const resolveIdOperation");
    const end = source.indexOf("export const listAsyncJobsOperation", start);
    const block = source.slice(start, end);
    expect(block.length).toBeGreaterThan(0);
    expect(block).not.toMatch(MINTER_CALLS);
    expect(block).toMatch(/createD1RunRegistryPorts/);
    expect(block).toMatch(/toIdResolution/);
  });

  it("both endpoints read through the same single resolve port", () => {
    expect(read("src/server/routes/handlers/idResolve.ts")).toMatch(
      /createD1RunRegistryPorts\(deps\.db\)\.resolve/,
    );
    expect(read("src/supra/supraflo/core/jobOperations/asyncJobs.ts")).toMatch(
      /createD1RunRegistryPorts\(db\)\.resolve/,
    );
  });
});

describe("5175-S5-P05 resolve_id is in every pinned tool registry", () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (relative: string) => readFileSync(join(repoRoot, relative), "utf8");

  it("is factory-registered with the mcp:read scope and synchronous", () => {
    expect(MCP_TOOLS.some((tool) => tool.name === "mcp_flo_resolve_id")).toBe(true);
    expect(MCP_TOOL_SCOPES["mcp_flo_resolve_id"]).toBe("mcp:read");
    expect(isSynchronousMcpTool("mcp_flo_resolve_id")).toBe(true);
  });

  it("is named in the tool-attribution audit doc", () => {
    expect(
      read("docs/architecture/domains/security/todo/records/tool-attribution-audit-1763.md"),
    ).toContain("`mcp_flo_resolve_id`");
  });
});
