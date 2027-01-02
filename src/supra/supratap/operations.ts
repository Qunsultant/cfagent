/**
 * SupraTap one-definition operations (#7683 slice C, gateway era):
 * every operation is declared ONCE here via defineOperation
 * (identity, schema, permission, service) and the one SupraVia
 * gateway generates its api_tap_<operation> route, identical
 * mcp_tap_<operation> tool, SupraReg catalogue entry, typed
 * client, OpenAPI and contract tests. Index-list refresh, the
 * manual tabs (Universes, Yahoo-only, Broker + gap-fill, Runs
 * provenance) and the one parameterized acquisition run the
 * manual tabs invoke and SupraTik schedules under the identical
 * operation name. No scheduling operation or UI here: SupraTik
 * owns when, SupraFlo executes, ExpHub renders. Field-level
 * schemas and service execution live in ./operations/* modules
 * and ./core/manualSurfaceService; declarations live only here.
 * No doors: the legacy doors/ barrel is archived, consumers use
 * @supra/tap/operations.
 */
import { z } from "zod";
import { declareToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  defineOperation,
  operationCatalogueDeclaration,
  operationMcpToolMetadata,
  registerMcpOperations,
  type AnyOperationDeclaration,
  type OperationCaller,
} from "@supra/via/gateway";
import type { Env } from "../../types";
import {
  listDataModes,
  listFeedJobs,
  listProviders,
  listRunProvenance,
  listUniverses,
} from "./core/manualSurfaceService";
import { createFeedDatasetAdapter } from "./feed/ports/createFeedDatasetPorts";
import {
  SUPRATAP_OPERATIONS_SOURCE,
  SUPRATAP_SLUG,
  SUPRATAP_SURFACE_PERMISSION,
  tapApiNameFor,
  tapMcpNameFor,
  tapPathFor,
} from "./operations/operationIdentity";
import {
  executeIndexListRefresh,
  indexListRefreshInputSchema,
  indexListRefreshOutputSchema,
  type IndexListRefreshInput,
} from "./operations/indexListOperation";
import {
  acquisitionRunInputSchema,
  acquisitionRunOutputSchema,
  executeAcquisitionRun,
  type AcquisitionRunInput,
} from "./operations/acquisitionRunOperation";
import {
  dataModesListInputSchema,
  dataModesListOutputSchema,
  feedJobsListInputSchema,
  feedJobsListOutputSchema,
  providersListInputSchema,
  providersListOutputSchema,
  runsListInputSchema,
  runsListOutputSchema,
  universesListInputSchema,
  universesListOutputSchema,
} from "./operations/manualSurfaceOperations";

export * from "./operations/operationIdentity";
export * from "./operations/indexListOperation";
export * from "./operations/manualSurfaceOperations";
export * from "./operations/acquisitionRunOperation";

const named = (operation: string) => ({
  operation,
  apiName: tapApiNameFor(operation),
  mcpName: tapMcpNameFor(operation),
});

function readOperation<I, O>(args: {
  operation: string;
  description: string;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  serviceName: string;
  execute: (input: I, env: Env) => Promise<O>;
}): AnyOperationDeclaration {
  return defineOperation({
    capability: "supratap",
    slug: SUPRATAP_SLUG,
    operation: args.operation,
    method: "get",
    path: tapPathFor(args.operation),
    description: args.description,
    schema: { input: { query: args.input }, output: args.output },
    permission: {
      scope: "mcp:read",
      mode: "session",
      hitl: "none",
      ...SUPRATAP_SURFACE_PERMISSION,
    },
    service: {
      name: args.serviceName,
      execute: (input: I, context: { env: Env }) => args.execute(input, context.env),
    },
    execution: "sync",
    audit: { event: `supratap.${args.operation}` },
    limits: { rateLimit: { max: 120, windowMs: 60_000 } },
    source: SUPRATAP_OPERATIONS_SOURCE,
  }) as AnyOperationDeclaration;
}

export const SUPRATAP_OPERATIONS: AnyOperationDeclaration[] = [
  defineOperation({
    capability: "supratap",
    slug: SUPRATAP_SLUG,
    operation: "index_list_refresh",
    method: "post",
    path: tapPathFor("index_list_refresh"),
    description:
      "Refresh stored index lists (Wikipedia/holdings/listings groups) through the one parameterized SupraTap job on SupraFlo",
    schema: {
      input: { body: indexListRefreshInputSchema },
      output: indexListRefreshOutputSchema,
    },
    permission: {
      scope: "mcp:write",
      mode: "session",
      hitl: "none",
      ...SUPRATAP_SURFACE_PERMISSION,
    },
    service: {
      name: "supraTapService.indexListRefresh",
      execute: (input: IndexListRefreshInput, context: { env: Env }) =>
        executeIndexListRefresh(context.env, input),
    },
    execution: "sync",
    audit: { event: "supratap.index_list_refresh" },
    limits: { rateLimit: { max: 60, windowMs: 60_000 } },
    source: SUPRATAP_OPERATIONS_SOURCE,
  }) as AnyOperationDeclaration,
  defineOperation({
    capability: "supratap",
    slug: SUPRATAP_SLUG,
    operation: "acquisition_run",
    method: "post",
    path: tapPathFor("acquisition_run"),
    description:
      "Run one parameterized SupraTap acquisition (universe, dataset, primary and gap-fill source, freshness budget, shard size, sequential/parallel) on SupraFlo; the manual tabs invoke it and SupraTik schedules the identical operation",
    schema: {
      input: { body: acquisitionRunInputSchema },
      output: acquisitionRunOutputSchema,
    },
    permission: {
      scope: "mcp:write",
      mode: "session",
      hitl: "none",
      ...SUPRATAP_SURFACE_PERMISSION,
    },
    service: {
      name: "supraTapService.acquisitionRun",
      execute: (input: AcquisitionRunInput, context: { env: Env }) =>
        executeAcquisitionRun(context.env, input),
    },
    execution: "supraflo",
    audit: { event: "supratap.acquisition_run" },
    limits: { rateLimit: { max: 60, windowMs: 60_000 } },
    source: SUPRATAP_OPERATIONS_SOURCE,
  }) as AnyOperationDeclaration,
  readOperation({
    operation: "universes_list",
    description:
      "List stored-data universes (indices, sectors, listings-derived) from the one SupraTap universe definition list",
    input: universesListInputSchema,
    output: universesListOutputSchema,
    serviceName: "supraTapService.universesList",
    execute: async (input) => {
      const universes = listUniverses(input);
      return { ...named("universes_list"), count: universes.length, universes };
    },
  }),
  readOperation({
    operation: "data_modes_list",
    description:
      "List SupraTap manual data modes: Yahoo-only full-dataset (no broker) and Broker + Yahoo gap-fill, with the run-record mode labels",
    input: dataModesListInputSchema,
    output: dataModesListOutputSchema,
    serviceName: "supraTapService.dataModesList",
    execute: async (input) => {
      const modes = listDataModes(input);
      return { ...named("data_modes_list"), count: modes.length, modes };
    },
  }),
  readOperation({
    operation: "providers_list",
    description:
      "List SupraTap provider and broker definitions (one home per source; brokers never under providers) without credential references",
    input: providersListInputSchema,
    output: providersListOutputSchema,
    serviceName: "supraTapService.providersList",
    execute: async (input) => {
      const providers = listProviders(input);
      return { ...named("providers_list"), count: providers.length, providers };
    },
  }),
  readOperation({
    operation: "feed_jobs_list",
    description:
      "List parameterized SupraTap feed jobs from the seed definitions; scheduling is SupraTik-owned and no cadence is served here",
    input: feedJobsListInputSchema,
    output: feedJobsListOutputSchema,
    serviceName: "supraTapService.feedJobsList",
    execute: async (input) => {
      const feedJobs = listFeedJobs(input);
      return { ...named("feed_jobs_list"), count: feedJobs.length, feedJobs };
    },
  }),
  readOperation({
    operation: "runs_list",
    description:
      "List feed run provenance (run record, universe snapshot, provider, rows persisted) from stored artifacts; dataset rows are never served",
    input: runsListInputSchema,
    output: runsListOutputSchema,
    serviceName: "supraTapService.runsList",
    execute: async (input, env) => {
      const result = await listRunProvenance(createFeedDatasetAdapter(env), input);
      return { ...named("runs_list"), count: result.runs.length, ...result };
    },
  }),
];

/** SupraReg catalogue projection, derived from the one definitions. */
export const SUPRATAP_CATALOGUE = SUPRATAP_OPERATIONS.map(operationCatalogueDeclaration);

export const SUPRATAP_MCP_TOOL_METADATA = operationMcpToolMetadata(SUPRATAP_OPERATIONS);

/**
 * MCP tools generated from the same definitions through the one
 * gateway registrar: SupraSec gate, audit and trace once.
 */
export function registerSupraTapMcpTools(
  server: McpServer,
  env: Env,
  caller: OperationCaller,
): void {
  for (const op of SUPRATAP_OPERATIONS) {
    declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
  }
  registerMcpOperations(server, env, caller, SUPRATAP_OPERATIONS);
}
