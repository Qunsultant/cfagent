/**
 * SupraTap manual-surface operations (#7683 slice C): one
 * defineOperation per DataHub manual tab — Universes, Yahoo-only /
 * Broker + gap-fill data modes, providers, feed jobs, Runs
 * provenance. Each definition generates its API route, MCP tool,
 * SupraReg catalogue entry, typed client, contract tests and the
 * ExpHub generated form/table from the same field-level Zod schema;
 * identical api_/mcp_ remainder. Read-only (mcp:read), no scheduling
 * operation: SupraTik owns when under the identical operation name,
 * SupraFlo executes, ExpHub renders.
 */
import { z } from "zod";
import {
  defineOperation,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import type { Env } from "../../../types";
import {
  listDataModes,
  listFeedJobs,
  listProviders,
  listRunProvenance,
  listUniverses,
} from "../core/manualSurfaceService";
import { createFeedDatasetAdapter } from "../feed/ports/createFeedDatasetPorts";
import {
  SUPRATAP_OPERATIONS_SOURCE,
  SUPRATAP_SLUG,
  SUPRATAP_SURFACE_PERMISSION,
  tapApiNameFor,
  tapMcpNameFor,
  tapPathFor,
} from "./operationIdentity";

const envelope = <T extends z.ZodRawShape>(rows: T) =>
  z.object({
    operation: z.string(),
    apiName: z.string(),
    mcpName: z.string(),
    count: z.number().int().nonnegative(),
    ...rows,
  });

const named = (operation: string) => ({
  operation,
  apiName: tapApiNameFor(operation),
  mcpName: tapMcpNameFor(operation),
});

export const universesListInputSchema = z
  .object({
    kind: z.enum(["index", "sector", "listings-derived"]).optional(),
    source: z.enum(["wikipedia", "holdings", "listings"]).optional(),
    screenerOnly: z.boolean().optional(),
  })
  .strict();
export const universesListOutputSchema = envelope({
  universes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      pickerLabel: z.string(),
      kind: z.string(),
      source: z.string(),
      minMembers: z.number().int().nonnegative(),
      alias: z.string().nullable(),
      screener: z.boolean(),
      description: z.string().nullable(),
      gicsName: z.string().nullable(),
      spdrEtf: z.string().nullable(),
    }),
  ),
});

export const dataModesListInputSchema = z
  .object({ mode: z.enum(["yahoo-only", "broker-yahoo"]).optional() })
  .strict();
export const dataModesListOutputSchema = envelope({
  modes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      providerId: z.string(),
      brokerIds: z.array(z.string()),
      gapFillProviderId: z.string().nullable(),
      yahooMode: z.string(),
      yahooModeLabel: z.string(),
      description: z.string(),
    }),
  ),
});

export const providersListInputSchema = z
  .object({ kind: z.enum(["broker", "pure"]).optional() })
  .strict();
export const providersListOutputSchema = envelope({
  providers: z.array(
    z.object({
      id: z.string(),
      displayName: z.string(),
      kind: z.string(),
      adapterKind: z.string(),
      lifecycleState: z.string(),
      precedence: z.number().int(),
      capability: z.string(),
      description: z.string(),
      adapterBacked: z.boolean(),
      executionAdapter: z.boolean(),
    }),
  ),
});

export const feedJobsListInputSchema = z
  .object({
    sourceId: z.string().min(1).optional(),
    dataset: z.string().min(1).optional(),
  })
  .strict();
export const feedJobsListOutputSchema = envelope({
  feedJobs: z.array(
    z.object({
      jobId: z.string(),
      sourceId: z.string(),
      dataset: z.string(),
      family: z.string().nullable(),
      label: z.string(),
      consumers: z.array(z.string()),
      parameterizedUniverse: z.boolean(),
      indices: z.array(z.string()),
      adapterKind: z.string().nullable(),
      freshnessDays: z.number().int().positive().nullable(),
    }),
  ),
});

export const runsListInputSchema = z
  .object({
    sourceId: z.string().min(1),
    dataset: z.string().min(1),
    limit: z.number().int().positive().max(50).optional(),
  })
  .strict();
export const runsListOutputSchema = envelope({
  configured: z.boolean(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  runs: z.array(
    z.object({
      artifactId: z.string(),
      jobId: z.string(),
      sourceId: z.string(),
      dataset: z.string(),
      elements: z.array(z.string()),
      providerId: z.string(),
      asOf: z.string(),
      rowsPersisted: z.number().int().nonnegative(),
      universe: z.object({
        kind: z.string(),
        label: z.string(),
        index: z.string().nullable(),
        snapshotDate: z.string().nullable(),
        sourceLabel: z.string().nullable(),
        size: z.number().int().nonnegative(),
      }),
      run: z.object({
        runId: z.string(),
        trigger: z.string(),
        kind: z.string().nullable(),
        startedAt: z.string(),
        finishedAt: z.string(),
        status: z.string(),
        requested: z.number().int().nonnegative(),
        received: z.number().int().nonnegative(),
        failed: z.number().int().nonnegative(),
        missingSymbols: z.array(z.string()),
        codedError: z.string().nullable(),
        errorMessage: z.string().nullable(),
      }),
    }),
  ),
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
      execute: (input: I, context: { env: Env }) =>
        args.execute(input, context.env),
    },
    execution: "sync",
    audit: { event: `supratap.${args.operation}` },
    limits: { rateLimit: { max: 120, windowMs: 60_000 } },
    source: SUPRATAP_OPERATIONS_SOURCE,
  }) as AnyOperationDeclaration;
}

export const MANUAL_SURFACE_OPERATION_DEFINITIONS: AnyOperationDeclaration[] = [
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
      const result = await listRunProvenance(
        createFeedDatasetAdapter(env),
        input,
      );
      return { ...named("runs_list"), count: result.runs.length, ...result };
    },
  }),
];
