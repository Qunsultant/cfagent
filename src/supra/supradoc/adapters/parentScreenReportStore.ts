/**
 * Issue #6835 (convergence programme #6832, slice 2) — the
 * parent canonical store as a D1 service seam: one canonical
 * mas_reports/agent_reports row per parent screen run, written
 * from env alone through storeReportAtGeneration (SupraDoc
 * #7152: the one writer; the retired R2-body spelling is gone —
 * the row now carries the body inline instead of an R2 pointer).
 * workflow dispatch wires this directly (R2-stays-R2: an
 * R2-started run never crosses to the Orchestrator DO to
 * record its parent row); the Orchestrator door
 * (recordWorkflowParentScreenReport) delegates here for the
 * surfaces that still call it.
 *
 * Moved verbatim from agents/orchestrator/reportDispatch.ts
 * (persistParentScreenReportCanonical, #2910) — same body,
 * same keying (generationId = jobId, adopt on re-write), same
 * refusal (no owner → null, never a default tenant).
 */
import type { Env } from "../../../types";

import { resolveStockReportFormatStatus } from "../core/stockReportFormatStatus";
import { storeReportAtGeneration } from "../../../services/scheduledReports";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

import type { ParentScreenReportInput } from "../../supraflo/ports/workflowPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/parentScreenReportStore",
});

export async function storeParentScreenReportCanonical(
  env: Env,
  input: ParentScreenReportInput,
): Promise<{ reportId: string } | null> {
  if (!input.userLogin) {
    structuredLog.error("reportDispatch.parent_screen_report_store_refused", {
      message: `[reportDispatch] Parent screen report store refused: no owning userLogin (job: ${input.jobId}).`,
      jobId: input.jobId,
    });
    return null;
  }
  const c = input.collation;
  const done = c.shards.filter((s) => s.status === "completed").length;
  const total = c.shards.length;
  const failed = c.shards.filter((s) => s.status !== "completed");
  const success = c.lifecycle !== "Failed";
  const coverage =
    c.coverage.ratio === null
      ? "no coverage recorded"
      : `${Math.round(c.coverage.ratio * 100)}% coverage (${c.coverage.evaluated} of ${c.coverage.considered} evaluated)`;
  const summary =
    `Parent screen run: ${done}/${total} shards completed, ${coverage}` +
    (c.qualified
      ? `. Qualified partial — failed/timed out shards: ${failed.map((s) => s.shardId).join(", ") || "none"}.`
      : ".") +
    (c.lifecycle === "Failed" ? ` Run failed: ${c.error ?? "no usable shard"}.` : "") +
    ` Shard rows retained (see child linkage in the report body).`;
  // Issue #2911 (G4): per-format statuses through the one vocabulary
  // resolver — a key means generated, a failed run with no key means
  // failed, anything else requested-but-absent means missing. Same
  // mapping this writer hand-rolled before, now shared with the
  // artifact module and the client.
  const formatStatus = (keys: string[] | undefined): string =>
    resolveStockReportFormatStatus({
      key: keys && keys.length > 0 ? keys[0] : null,
      runFailed: !success,
    });
  // Issue #6744: generic-chain linkage evidence aggregated
  // from the shard outcomes — capture ids/provider, counts,
  // generated artifact + canonical evidence, and the stage
  // trace in the body.stages shape existing readers consume.
  // Issue #7146: a format status names "generated" ONLY with a
  // stored key. A format the generate run rendered
  // (formatsGenerated) with no key was rendered without a wired
  // artifact store — a named failure, never a keyless generated
  // whose download cannot resolve.
  const captureIds = [...new Set(c.shards.flatMap((s) => s.captureIds ?? []))];
  const provider = c.shards.find((s) => s.provider)?.provider ?? null;
  const generatedArtifactIds = [
    ...new Set(c.shards.map((s) => s.generatedArtifactId).filter((id): id is string => Boolean(id))),
  ];
  const formatsGenerated = [...new Set(c.shards.flatMap((s) => s.formatsGenerated ?? []))];
  const canonicalStored = c.shards.some(
    (s) => s.canonicalStatus === "stored" || s.canonicalStatus === "deduped",
  );
  const opportunityCount = c.shards.reduce((n, s) => n + (s.opportunityCount ?? 0), 0);
  const hasOpportunityCount = c.shards.some((s) => s.opportunityCount !== undefined);
  const genericFormatStatus = (format: string, keys: string[] | undefined): string =>
    keys && keys.length > 0
      ? "generated"
      : formatsGenerated.includes(format)
        ? "failed"
        : formatStatus(keys);
  const artifactKeyMissingError = (format: string, keys: string[] | undefined): string | null =>
    (!keys || keys.length === 0) && formatsGenerated.includes(format)
      ? `ARTIFACT_KEY_MISSING: the ${format} artifact was rendered but has no stored artifact key — the artifact store was not wired for this run, so there is nothing to download.`
      : null;
  const pdfStatus = genericFormatStatus("pdf", c.reportKeys);
  const xlsxStatus = genericFormatStatus("xlsx", c.xlsxKeys);
  const csvStatus = genericFormatStatus("csv", c.csvKeys);
  const pdfArtifactError = artifactKeyMissingError("pdf", c.reportKeys);
  const xlsxArtifactError = artifactKeyMissingError("xlsx", c.xlsxKeys);
  const csvArtifactError = artifactKeyMissingError("csv", c.csvKeys);
  const transitionStatus = (...stages: string[]): string | null => {
    const t = c.stageTransitions.find((x) => stages.includes(x.stage));
    return t ? t.outcome : null;
  };
  const anyArtifactKeyMissing =
    pdfArtifactError !== null || xlsxArtifactError !== null || csvArtifactError !== null;
  const generationStatus =
    pdfStatus === "generated" || xlsxStatus === "generated" || csvStatus === "generated"
      ? "completed"
      : anyArtifactKeyMissing
        ? "failed"
        : canonicalStored
          ? "completed"
          : success
            ? "unknown"
            : "failed";
  // Issue #6761: a skipped delivery records its coded reason
  // on the parent stage (skipped + reason + evidence), never
  // an unexplained unknown.
  const deliverSkipReason =
    c.shards.find((s) => s.deliverSkipReason)?.deliverSkipReason ??
    (c.deliverSkipReasons ? Object.values(c.deliverSkipReasons)[0] : undefined) ??
    null;
  const deliveryStatus =
    c.deliveredShards.length > 0
      ? "completed"
      : c.deliverErrors && Object.keys(c.deliverErrors).length > 0
        ? "failed"
        : deliverSkipReason
          ? "skipped"
          : "unknown";
  const stages = [
    {
      stage: "feed",
      status: transitionStatus("feed") ?? (success ? "completed" : "failed"),
      inputIds: [] as string[],
      outputIds: captureIds,
      evidence: { captureIds: captureIds.length, provider },
    },
    {
      stage: "gather",
      status: transitionStatus("gather") ?? (success ? "completed" : "failed"),
      inputIds: captureIds,
      outputIds: captureIds,
      evidence: { captureIds: captureIds.length },
    },
    {
      stage: "analysis",
      status: transitionStatus("analysis") ?? (success ? "completed" : "failed"),
      inputIds: captureIds,
      outputIds: [] as string[],
      evidence: {
        resultCount: hasOpportunityCount ? opportunityCount : null,
        totalScanned: c.coverage.evaluated,
      },
    },
    {
      stage: "generation",
      status: generationStatus,
      inputIds: captureIds,
      outputIds: generatedArtifactIds,
      evidence: { pdfStatus, xlsxStatus, csvStatus },
    },
    {
      stage: "recording",
      status: "completed",
      inputIds: generatedArtifactIds,
      outputIds: input.childReportIds,
      evidence: { store: "mas_reports", reportId: input.childReportIds[0] ?? null },
    },
    {
      stage: "delivery",
      status: deliveryStatus,
      ...(deliveryStatus === "skipped" && deliverSkipReason
        ? { reason: deliverSkipReason }
        : {}),
      inputIds: input.childReportIds,
      outputIds: [] as string[],
      evidence: {
        deliveredShards: c.deliveredShards.length,
        ...(deliverSkipReason ? { deliverSkipReason } : {}),
      },
    },
  ];
  // SupraDoc (#7152): the one writer (storeReportAtGeneration)
  // replaces the retired R2-body spelling — both delegate to the
  // same D1 store; oversize bodies offload to R2 past the
  // externalized threshold (config/report-storage.json), never
  // truncated, and reads resolve both shapes.
  const stored = await storeReportAtGeneration({
    runId: input.jobId,
    generationId: input.jobId,
    title: input.goalScreen
      ? `Goal screen (parent run) — ${input.trigger}`
      : `Market screen (parent run) — ${input.trigger}`,
    source: input.goalScreen ? "goal_screen" : "screener",
    summary,
    userLogin: input.userLogin,
    // Issue #6762: stamp the parent body with the resolved
    // dispatch context finalize built from the command.
    ...(input.resolvedRunContext
      ? { resolvedRunContext: input.resolvedRunContext }
      : {}),
    body: {
      parentJobId: input.jobId,
      jobId: input.jobId,
      trigger: input.trigger,
      success,
      lifecycle: c.lifecycle,
      qualified: c.qualified,
      coverage: c.coverage,
      shards: c.shards,
      childRunIds: input.childRunIds,
      childReportIds: input.childReportIds,
      reportKeys: c.reportKeys,
      xlsxKeys: c.xlsxKeys ?? [],
      csvKeys: c.csvKeys ?? [],
      storedShards: c.storedShards,
      deliveredShards: c.deliveredShards,
      storeErrors: c.storeErrors ?? {},
      deliverErrors: c.deliverErrors ?? {},
      deliverSkipReasons: c.deliverSkipReasons ?? {},
      runSource: input.goalScreen ? "goal" : "stock",
      // Issue #6744: linkage evidence + stage trace (see above).
      captureIds,
      provider,
      totalScanned: c.coverage.evaluated,
      // Issue #6752: expected-vs-actual counts on the run
      // record — feed requested/received summed over shards,
      // analyzed (coverage evaluated), and report rows.
      counts: {
        requested: c.shards.reduce((n, s) => n + (s.requestedCount ?? 0), 0),
        received: c.shards.reduce((n, s) => n + (s.receivedCount ?? 0), 0),
        analyzed: c.coverage.evaluated,
        reportRows: c.shards.reduce((n, s) => n + (s.reportRowCount ?? 0), 0),
      },
      ...(hasOpportunityCount ? { opportunityCount } : {}),
      ...(input.universe ?? c.shards.find((s) => s.universe)?.universe
        ? { universe: input.universe ?? c.shards.find((s) => s.universe)!.universe }
        : {}),
      ...(input.symbols && input.symbols.length > 0 ? { symbols: input.symbols } : {}),
      generatedArtifactIds,
      formatsGenerated,
      stages,
      pdfKey: c.reportKeys[0] ?? null,
      pdfStatus,
      ...(pdfArtifactError
        ? { pdfError: pdfArtifactError }
        : success
          ? {}
          : { pdfError: c.error ?? "Parent run failed." }),
      xlsxKey: (c.xlsxKeys ?? [])[0] ?? null,
      xlsxStatus,
      ...(xlsxArtifactError ? { xlsxError: xlsxArtifactError } : {}),
      csvKey: (c.csvKeys ?? [])[0] ?? null,
      csvStatus,
      ...(csvArtifactError ? { csvError: csvArtifactError } : {}),
      error: c.error,
    },
    createdAt: input.createdAt,
  }, env);
  return stored ? { reportId: stored.reportId } : null;
}
