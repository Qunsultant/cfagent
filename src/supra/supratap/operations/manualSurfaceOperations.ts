/**
 * SupraTap manual-surface operations (#7683 slice C): field-level schemas per DataHub manual tab; declarations live
 * once in ../operations.ts — Universes, Yahoo-only /
 * Broker + gap-fill data modes, providers, feed jobs, Runs
 * provenance. Each definition generates its API route, MCP tool,
 * SupraReg catalogue entry, typed client, contract tests and the
 * ExpHub generated form/table from the same field-level Zod schema;
 * identical api_/mcp_ remainder. Read-only (mcp:read), no scheduling
 * operation: SupraTik owns when under the identical operation name,
 * SupraFlo executes, ExpHub renders.
 */
import { z } from "zod";

const envelope = <T extends z.ZodRawShape>(rows: T) =>
  z.object({
    operation: z.string(),
    apiName: z.string(),
    mcpName: z.string(),
    count: z.number().int().nonnegative(),
    ...rows,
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
