/**
 * The `feed.acquire` pipeline step (plan Slice 3 consumer, #7665):
 * the wired consumer of the one parameterized acquisition job.
 * SupraFlo's composed step registry
 * (src/supra/supraflo/adapters/enrichPipelineJobs.ts) reaches this
 * registration through createFeedStepRegistry, so every pipeline
 * residency can execute a declared acquisition definition; the
 * generated interface and SupraTik scheduling surface that submit
 * definitions remain plan Slice 4.
 *
 * The adapter owns no acquisition logic: it binds the runner's
 * ports to the feed machinery already wired on the host — the
 * stored index-list universe (declared dependency; hydration
 * dispatches the index-refresh job, never embedded), the
 * capture-wired provider for the declared source, and the step
 * output as the merged artifact's summary. Quotes is the dataset
 * leg bound here because the batch provider port serves it;
 * other declared datasets refuse by name until their adapter leg
 * lands (plan Slice 5), never silently substituting a dataset.
 */
import type { DataProvider, IndexId, QuoteResult } from "../../../../trading";
import type { IndexListStore } from "../../../../data/indexListPorts";
import type { JobStepContext, JobStepRegistry } from "../../../supraflo/core/jobPipelineSteps";
import {
  ACQUISITION_ERROR_CODES,
  ACQUISITION_STEP,
  AcquisitionJobError,
  runAcquisitionJob,
  type AcquisitionParameters,
} from "../../core/acquisition/acquisitionJob";
import { executeIndexListRefreshJob } from "../../core/indexListJob";
import type { IndexListFetchService } from "../../core/indexListProducer";
import type { AcquisitionSourcePort, AcquisitionSourceRow } from "../../ports/acquisitionPorts";
import type { FeedJobDefinition, FeedJobRegistry } from "./feedJobs";

export interface AcquisitionStepDeps {
  registry: FeedJobRegistry;
  providerFor: (def: FeedJobDefinition) => DataProvider | undefined;
  universeStore: IndexListStore | null;
  indexRefresh?: {
    store: IndexListStore;
    service: IndexListFetchService;
    minMembersByIndex?: Record<string, number>;
  } | null;
}

function paramsFromStep(ctx: JobStepContext): AcquisitionParameters {
  const p = ctx.params;
  return {
    universe: String(p.universe ?? ""),
    dataset: String(p.dataset ?? ""),
    primarySource: String(p.primarySource ?? ""),
    gapFillSource:
      p.gapFillSource === null || p.gapFillSource === undefined ? null : String(p.gapFillSource),
    freshnessBudgetMs: Number(p.freshnessBudgetMs),
    shardSize: Number(p.shardSize),
    concurrency: p.concurrency as AcquisitionParameters["concurrency"],
    maxParallel: Number(p.maxParallel),
    universeDependency: p.universeDependency as AcquisitionParameters["universeDependency"],
  };
}

function quoteRow(quote: QuoteResult, sourceId: string): AcquisitionSourceRow {
  const q = quote as {
    symbol?: string;
    price?: number;
    lastPrice?: number;
    timestamp?: string;
    provenance?: string;
    quoteStatus?: string;
  };
  const asOf = q.timestamp ?? new Date().toISOString();
  return {
    symbol: String(q.symbol ?? "").toUpperCase(),
    sourceId,
    fields: { price: q.price ?? q.lastPrice ?? null, asOf },
    asOf,
    // Timeliness is read from the row's own provenance/status,
    // never assumed from the source name.
    timeliness:
      q.provenance !== undefined
        ? q.provenance === "live"
          ? "live"
          : "delayed"
        : q.quoteStatus === "DELAYED"
          ? "delayed"
          : "live",
  };
}

function sourcePort(
  deps: AcquisitionStepDeps,
  params: AcquisitionParameters,
  sourceId: string,
): AcquisitionSourcePort {
  return {
    async fetch(request) {
      if (request.dataset !== "quotes") {
        throw new AcquisitionJobError(
          ACQUISITION_ERROR_CODES.datasetNotWired,
          `dataset "${request.dataset}" has a declared strategy but no feed-step adapter leg yet (plan Slice 5); the run was refused, not substituted.`,
        );
      }
      const def = deps.registry
        .list()
        .find((j) => j.sourceId === sourceId && j.dataset === "quotes");
      const provider = def ? deps.providerFor(def) : undefined;
      if (!provider || typeof provider.getQuotesBatch !== "function") {
        throw new AcquisitionJobError(
          ACQUISITION_ERROR_CODES.sourceNotConfigured,
          `source "${sourceId}" has no capture-wired batch quotes provider on this host; the run was refused rather than fetching through an unwired path.`,
        );
      }
      const envelope = await provider.getQuotesBatch([...request.symbols]);
      if (envelope.providerId !== sourceId) {
        throw new AcquisitionJobError(
          ACQUISITION_ERROR_CODES.sourceIdentity,
          `provider envelope named "${envelope.providerId}" for a "${sourceId}" acquisition; the result was refused, not relabelled.`,
        );
      }
      void params;
      return (envelope.result ?? []).map((q) => quoteRow(q, sourceId));
    },
  };
}

/** Register `feed.acquire` on the feed step registry. */
export function registerAcquisitionStep(
  registry: JobStepRegistry,
  deps: AcquisitionStepDeps,
): void {
  registry.register(ACQUISITION_STEP, async (ctx: JobStepContext) => {
    if (!deps.universeStore) {
      throw new AcquisitionJobError(
        ACQUISITION_ERROR_CODES.universeNotConfigured,
        "The index-list (universe) store is not wired on this host.",
      );
    }
    const params = paramsFromStep(ctx);
    const universeStore = deps.universeStore;
    const artifact = await runAcquisitionJob(params, {
      universeDependency: {
        async resolve(universe) {
          const stored = await universeStore.latest(universe as IndexId);
          if (!stored) return null;
          return {
            universe,
            snapshotId: stored.id,
            symbols: stored.symbols.map((m) => m.symbol),
            asOf: stored.createdAt,
          };
        },
        async dispatchHydration(universe) {
          if (!deps.indexRefresh) {
            throw new AcquisitionJobError(
              ACQUISITION_ERROR_CODES.universeNotConfigured,
              "Universe hydration dispatch needs the index-refresh wiring on this host.",
            );
          }
          await executeIndexListRefreshJob({
            store: deps.indexRefresh.store,
            service: deps.indexRefresh.service,
            indices: [universe as IndexId],
            ...(deps.indexRefresh.minMembersByIndex
              ? { minMembersByIndex: deps.indexRefresh.minMembersByIndex }
              : {}),
          });
        },
      },
      sourceFor: (sourceId) => sourcePort(deps, params, sourceId),
    });
    return {
      output: {
        feedJobId: ctx.jobId,
        jobId: artifact.jobId,
        universe: artifact.universe,
        universeSnapshotId: artifact.universeSnapshotId,
        dataset: artifact.dataset,
        primarySource: artifact.primarySource,
        gapFillSource: artifact.gapFillSource,
        shards: artifact.shards,
        completeness: artifact.completeness,
        rows: artifact.rows,
        asOf: artifact.asOf,
      },
      descriptor: `${artifact.dataset} acquisition over ${artifact.universe}: ${artifact.completeness.complete}/${artifact.completeness.requested} complete (${artifact.completeness.verdict})`,
    };
  });
}
