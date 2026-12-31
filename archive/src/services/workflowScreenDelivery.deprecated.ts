/**
 * @deprecated Superseded by src/supra/suprapub/adapters/workflowScreenDelivery.ts (SupraPub slice 5, #7579).
 * Archived path-mirrored per gitops §22; zero callers.
 */
/**
 * Issue #6699 — the workflow-resident screen store/deliver
 * services: what buildStoreGateway/buildDeliverGateway used to reach
 * through the Orchestrator DO now runs in the workflow runtime
 * over D1/R2 services. The store service writes the canonical
 * rows through the env-only report-dispatch persists; the
 * deliver service runs the followup chain inline (bridge fold,
 * lifecycle notifications, report adoption, per-channel
 * deliveries, delivered notifications) through the shared
 * followup chain services with D1 claims and R2 artifact
 * reads. No DO async-job rows are written from this residency
 * (the queue-row ledger retirement is #5963, evaluated in
 * #5769); stage-transition activity records are a named skip
 * until #6008 lands the D1 convergence; stage-chain
 * serve/deliver delays execute immediately with a named
 * delay-skipped record (stageChain parity in workflow is
 * #4280).
 */
import type { Env } from "../types";
import type { AsyncJobChannel } from "../types";
import { createD1DeliveryClaims } from "../data/d1DeliveryClaimsAdapter";
import { createJobRunRecordAdapter } from "../data/createJobRunRecordPorts";
import { auditEventPort } from "../data/createAuditEventPorts";
import { recordBlockingAuditAsync } from "@supra/sec/audit/auditChain";
import { resolveIaaaTenant } from "@supra/sec/gateway/iaaaGithubEndToEnd";
import { resolvePlatformId } from "@supra/sec/audit/attributionEnvelope";
import { newAsyncJobId } from "./executionTreeIds";
import {
  persistScreenerReportCanonicalFromEnv,
  persistOptionsServeReportFromEnv,
} from "../agents/orchestrator/reportDispatch";
import {
  deliverWorkflowGoalScreenOutcome,
  persistWorkflowGoalScreenReport,
  type WorkflowGoalScreenEnvelope,
} from "../agents/orchestrator/goalScreenDispatch";
import { storeReportAtGeneration } from "./scheduledReports";
import { getCanonicalReport } from "./scheduledReports";
import {
  planDeliveryFollowups,
  planInitialFollowups,
  planLifecycleNotifications,
  plannedDeliveryChannels,
  resolveScreenerFollowupConfig,
  followupChannelLabel,
  type FollowupReportResult,
  type ScreenerRunOutcome,
} from "./screenerFollowups";
import {
  recordKeylessOptionsServeWith,
  runFollowupDeliver,
  runFollowupNotify,
  runFollowupReport,
  type FollowupChainPorts,
} from "./followupChainServices";
import { createFollowupDeliveryPort } from "./screenerFollowupDelivery";
import { getReportPdf } from "./reportBlobStore";
import {
  type AsyncDeliverySuppressor,
  fetchSlackPost,
  type SlackDeliveryEnv,
} from "@supra/pub";
import { maybeAlertServeFailure } from "../observability/alertingList";
import { postSlackText } from "../agents/resourceGoals";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { ScreeningChannel } from "./screeningDelivery";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/workflowScreenDelivery",
});

/** The R2-only blob-meta shim: reads fall through to direct R2. */
const r2OnlyBlobMetaStorage = {
  get: async () => undefined,
  put: async () => undefined,
  delete: async () => false,
};

/**
 * The D1 delivery-claims suppressor: first-wins claims in
 * mas_delivery_claims (migration 0097). An unbound AGENT_DB
 * refuses by name at claim time — a delivery is never sent
 * unclaimed.
 */
export function createD1DeliverySuppressor(env: Env): AsyncDeliverySuppressor {
  const refuse = (): never => {
    throw new Error(
      "DELIVERY_CLAIMS_D1_UNBOUND: AGENT_DB is not bound, so workflow-resident delivery cannot claim suppression durably",
    );
  };
  const claims = () => {
    const d1 = (env as { AGENT_DB?: D1Database }).AGENT_DB;
    if (!d1) refuse();
    return createD1DeliveryClaims(d1 as D1Database);
  };
  return {
    async tryClaim(runId, destination) {
      return claims().claim(runId, destination, new Date().toISOString());
    },
    async wasClaimed(runId, destination) {
      return claims().has(runId, destination);
    },
    async release(runId, destination) {
      await claims().release(runId, destination);
    },
  };
}

async function auditBestEffort(
  env: Env,
  type: string,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const port = await auditEventPort(env as unknown as { AGENT_DB?: unknown });
    if (!port) return;
    await recordBlockingAuditAsync(port, {
      id: crypto.randomUUID(),
      sessionId: typeof payload.userLogin === "string" ? payload.userLogin : "workflow",
      type,
      agent: "orchestrator",
      payload,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    structuredLog.warn("workflowScreenDelivery.audit_failed", {
      message: "[workflowScreenDelivery] audit write failed:",
      type,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function workflowFollowupPorts(env: Env, userLogin: string): FollowupChainPorts {
  const readArtifact = (key: string) => getReportPdf(env, r2OnlyBlobMetaStorage as never, key);
  const reader = {
    getPdfByKey: readArtifact,
    getOptionsPdfByKey: readArtifact,
    getXlsxByKey: readArtifact,
    getOptionsXlsxByKey: readArtifact,
    getCsvByKey: readArtifact,
    getOptionsCsvByKey: readArtifact,
  };
  return {
    env,
    sessionKey: () => userLogin,
    audit: (type, payload) => {
      void auditBestEffort(env, type, { userLogin, ...payload });
    },
    suppressor: createD1DeliverySuppressor(env),
    reportPort: {
      getStockPdf: async (_login, key) => {
        const pdf = await readArtifact(key);
        return pdf ? { fileName: pdf.fileName } : null;
      },
      getOptionsPdf: async (_login, key) => {
        const pdf = await readArtifact(key);
        return pdf ? { fileName: pdf.fileName } : null;
      },
    },
    deliveryPort: createFollowupDeliveryPort({
      env,
      getOrm: () => undefined as never,
      getScreenerGateways: () => reader as never,
    }),
    findCanonicalReport: (id) => getCanonicalReport(env, id),
    recordOptionsServeReport: (outcome) => persistOptionsServeReportFromEnv(env, outcome),
    recordKeylessOptionsServe: (outcome, reason) =>
      recordKeylessOptionsServeWith(
        (record) => persistOptionsServeReportFromEnv(env, record),
        outcome,
        reason,
      ),
  };
}

function noteDelaySkipped(kind: string, runAt: unknown, jobId: string): void {
  if (typeof runAt !== "string" || !runAt) return;
  if (Date.parse(runAt) <= Date.now()) return;
  structuredLog.warn("workflowScreenDelivery.stage_delay_skipped", {
    message:
      "[workflowScreenDelivery] stage-chain delay executed immediately in workflow residency (stageChain parity in workflow is #4280)",
    kind,
    runAt,
    jobId,
  });
}

export interface WorkflowScreenStoreService {
  storeReport: (payload: Parameters<typeof persistScreenerReportCanonicalFromEnv>[1]) => Promise<void>;
  storeGoalReport: (envelope: WorkflowGoalScreenEnvelope, userLogin: string) => Promise<string>;
}

export interface WorkflowScreenDeliverService {
  deliverOutcome: (
    outcome: ScreenerRunOutcome,
    userLogin: string,
    deliveryId?: string,
    chainId?: string,
  ) => Promise<void>;
  deliverGoalOutcome: (
    envelope: WorkflowGoalScreenEnvelope,
    userLogin: string,
    channels: ScreeningChannel[],
    emailTo?: string,
  ) => Promise<void>;
}

function goalDispatchContext(env: Env) {
  return {
    env,
    getOrm: () =>
      ({
        // SupraDoc (#7152): the one writer (storeReportAtGeneration)
        // replaces the retired R2-body spelling — both delegate to
        // the same D1 store; the row now carries the body inline
        // (≤200k chars, the shared cap) instead of an R2 pointer,
        // and reads resolve both shapes.
        storeCanonicalReport: async (input: never) =>
          storeReportAtGeneration(input, env),
      }) as never,
    recordActivity: () => {
      structuredLog.warn("workflowScreenDelivery.activity_skipped", {
        message:
          "[workflowScreenDelivery] screening activity record skipped in workflow residency (mas_screening_activity is DO-resident until #6008)",
      });
      return null;
    },
    activitySql: null,
  };
}

export function createWorkflowScreenStoreService(env: Env): WorkflowScreenStoreService {
  return {
    storeReport: (payload) => persistScreenerReportCanonicalFromEnv(env, payload),
    storeGoalReport: (envelope, userLogin) =>
      persistWorkflowGoalScreenReport(undefined, undefined, goalDispatchContext(env), envelope, userLogin),
  };
}

export function createWorkflowScreenDeliverService(env: Env): WorkflowScreenDeliverService {
  return {
    deliverGoalOutcome: (envelope, userLogin, channels, emailTo) => {
      structuredLog.warn("workflowScreenDelivery.activity_skipped", {
        message:
          "[workflowScreenDelivery] screening activity record skipped in workflow residency (mas_screening_activity is DO-resident until #6008)",
        userLogin,
      });
      return deliverWorkflowGoalScreenOutcome(undefined, undefined, goalDispatchContext(env), envelope, userLogin, channels, emailTo);
    },
    deliverOutcome: async (outcome, userLogin, deliveryId, chainId) => {
      const effectiveOutcome = deliveryId ? { ...outcome, deliveryId } : outcome;
      const jobId = effectiveOutcome.deliveryId ?? newAsyncJobId();
      const now = new Date().toISOString();
      const ports = workflowFollowupPorts(env, userLogin);
      await auditBestEffort(env, "screener.run_bridged", {
        jobId,
        kind: effectiveOutcome.kind,
        success: effectiveOutcome.success,
        userLogin,
      });
      try {
        const ledgerStore = createJobRunRecordAdapter(env);
        if (!ledgerStore) {
          throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
        }
        await ledgerStore.foldJobOutcome(
          {
            id: effectiveOutcome.deliveryId ?? jobId,
            kind: effectiveOutcome.kind,
            trigger: effectiveOutcome.trigger,
            status: effectiveOutcome.success ? "completed" : "failed",
            scanned: effectiveOutcome.totalScanned,
            matched: effectiveOutcome.matchedCount,
            codedError: effectiveOutcome.success ? undefined : effectiveOutcome.error ?? undefined,
            reportUrl: effectiveOutcome.reportUrl,
            pdfKey: effectiveOutcome.pdfKeys?.[0],
            xlsxKey: effectiveOutcome.xlsxKey,
            csvKey: effectiveOutcome.csvKey,
            origin: "job-tree",
            createdAt: now,
          },
          resolveIaaaTenant(env),
resolvePlatformId(env.PLATFORM_ID),
          Date.now(),
        );
      } catch (err) {
        structuredLog.warn("workflowScreenDelivery.job_outcome_record_failed", {
          message: "[workflowScreenDelivery] job outcome record failed:",
          error: err instanceof Error ? err.message : String(err),
        });
      }
      const effectiveChainId = effectiveOutcome.stageChain
        ? (chainId ?? crypto.randomUUID())
        : undefined;
      if (effectiveChainId) {
        structuredLog.warn("workflowScreenDelivery.stage_transition_skipped", {
          message:
            "[workflowScreenDelivery] stage transition record skipped in workflow residency (mas_screening_activity is DO-resident until #6008)",
          stage: "generate",
          chainId: effectiveChainId,
          jobId,
        });
      }
      const config = resolveScreenerFollowupConfig(env as unknown as Record<string, unknown>);
      const initialSpecs = planInitialFollowups(
        effectiveOutcome,
        config,
        jobId,
        userLogin,
        effectiveChainId ? { chainId: effectiveChainId, nowIso: now } : undefined,
      );
      const reportChained = initialSpecs.length > 0;
      const suppressChannels = reportChained
        ? plannedDeliveryChannels(effectiveOutcome, config)
        : undefined;
      const lifecycleSpecs = planLifecycleNotifications(
        effectiveOutcome.success ? "completed" : "failed",
        effectiveOutcome,
        config,
        jobId,
        userLogin,
        undefined,
        { suppressChannels },
      );
      for (const spec of lifecycleSpecs) {
        try {
          await runFollowupNotify(ports, {
            channel: spec.payload.channel as AsyncJobChannel,
            event: spec.payload.event,
            outcome: effectiveOutcome,
            userLogin,
            jobId,
          });
        } catch (err) {
          await auditBestEffort(env, "followup.schedule_failed", {
            jobId,
            userLogin,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      if (!reportChained) return;
      noteDelaySkipped("serve", (initialSpecs[0] as { runAt?: unknown }).runAt, jobId);
      let reportResult: FollowupReportResult;
      try {
        reportResult = (await runFollowupReport(ports, {
          outcome: effectiveOutcome,
          userLogin,
          jobId,
        })) as FollowupReportResult;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await maybeAlertServeFailure(
          {
            jobId,
            capability: "followup.report",
            stage: null,
            chainId: null,
            retryOf: null,
            userLogin,
            error: message,
          },
          {
            recordTransition: () => {
              structuredLog.warn("workflowScreenDelivery.stage_transition_skipped", {
                message:
                  "[workflowScreenDelivery] serve-failure transition record skipped in workflow residency (mas_screening_activity is DO-resident until #6008)",
                jobId,
              });
            },
            audit: (type, _agent, payload) => {
              void auditBestEffort(env, type, { userLogin, ...payload });
            },
            postText: async (text) =>
              postSlackText({ post: fetchSlackPost, env: env as unknown as SlackDeliveryEnv, text }),
          },
        ).catch(() => {
          // maybeAlertServeFailure never throws by contract.
        });
        await auditBestEffort(env, "followup.schedule_failed", { jobId, userLogin, error: message });
        // No async job carries this failure in workflow
        // residency — surface it to the deliver step so the
        // stage record shows the failure, never a false delivered.
        throw new Error(message);
      }
      const deliverySpecs = planDeliveryFollowups(
        effectiveOutcome,
        config,
        reportResult,
        jobId,
        userLogin,
        effectiveChainId ? { chainId: effectiveChainId, nowIso: new Date().toISOString() } : undefined,
      );
      const deliveryFailures: string[] = [];
      for (const spec of deliverySpecs) {
        noteDelaySkipped("deliver", (spec as { runAt?: unknown }).runAt, jobId);
        try {
          const result = (await runFollowupDeliver(ports, {
            channel: spec.payload.channel as AsyncJobChannel,
            outcome: effectiveOutcome,
            artifacts: spec.payload.artifacts,
            userLogin,
            jobId,
            ...(typeof spec.payload.skipReason === "string" && spec.payload.skipReason
              ? { skipReason: spec.payload.skipReason }
              : {}),
          })) as { status?: string };
          if (result?.status === "sent") {
            const deliveredSpecs = planLifecycleNotifications(
              "delivered",
              effectiveOutcome,
              config,
              jobId,
              userLogin,
              `via ${followupChannelLabel(spec.payload.channel as AsyncJobChannel)}`,
              // Issue #7165 (SupraPub): the delivered channel gets NO
              // "delivered via <channel>" notification on itself — the
              // delivery IS the message there. The other channels are
              // still told.
              { suppressChannels: [spec.payload.channel as AsyncJobChannel] },
            );
            for (const notifySpec of deliveredSpecs) {
              try {
                await runFollowupNotify(ports, {
                  channel: notifySpec.payload.channel as AsyncJobChannel,
                  event: notifySpec.payload.event,
                  outcome: effectiveOutcome,
                  userLogin,
                  jobId,
                  detail: `via ${followupChannelLabel(spec.payload.channel as AsyncJobChannel)}`,
                });
              } catch (err) {
                await auditBestEffort(env, "followup.schedule_failed", {
                  jobId,
                  userLogin,
                  error: err instanceof Error ? err.message : String(err),
                });
              }
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          deliveryFailures.push(message);
          await auditBestEffort(env, "followup.schedule_failed", {
            jobId,
            userLogin,
            error: message,
          });
        }
      }
      if (deliveryFailures.length > 0) {
        // Attempt every channel first (claims keep retries from
        // duplicating a sent channel), then surface the failure
        // to the deliver step — no async job carries it here.
        throw new Error(deliveryFailures.join("; "));
      }
    },
  };
}
