/**
 * Issue #8484 (Orchestrator DO exit) — pipeline store/deliver
 * doors, Worker-resident. GoF Facade: `createPipelineDoDoors`
 * composes the ONE env-only SupraPub services behind the
 * `PipelineDoDoors` port; GoF Adapter: each port member adapts
 * an existing env-only service, never a Durable Object stub.
 *
 * The six former Orchestrator stub RPCs map onto services that
 * already run in workflow residency (#6699), so no second
 * implementation and no hand-built door/gateway is added:
 * - recordWorkflowScreenReport / recordWorkflowGoalScreenReport
 *   -> buildWorkflowStoreService (SupraPub workflowScreenDelivery
 *   store service over D1/R2 canonical persists)
 * - deliverWorkflowScreenOutcome / deliverWorkflowGoalScreenOutcome
 *   -> buildWorkflowDeliverService (inline followup chain, D1
 *   claims, R2 artifacts; goal stage-chain outcome construction
 *   lives there, once)
 * - recordPipelineGenerateReport -> recordPipelineGenerateReportFromEnv
 * - recordOptionsServeSummary -> persistOptionsServeReportFromEnv
 * - options-chain deliverWorkflowScreenOutcome
 *   -> createWorkflowScreenDeliverService(env).deliverOutcome
 *
 * SOLID: this module has one responsibility — composition.
 * Store/deliver behaviour stays in SupraPub, pipeline stage
 * wiring stays in SupraFlo adapters, and callers depend only on
 * the `PipelineDoDoors` port (DIP). No DO namespace is read, so
 * Worker, workflow, and ScheduledAgent hosts all run the same
 * D1/R2 path.
 */
import type { Env } from "../../../types";
import type { ScreenerRunOutcome } from "@supra/pub/delivery";
import { createWorkflowScreenDeliverService } from "@supra/pub/screen";
import {
  persistOptionsServeReportFromEnv,
  recordPipelineGenerateReportFromEnv,
} from "@supra/pub/research";
import {
  buildWorkflowDeliverService,
  buildWorkflowStoreService,
} from "../adapters/screenerPipelineJobs";
import { createScreenerStageServices } from "../../../services/screenerStageServices";
import type { PipelineDoDoors } from "../core/scheduledTasksPipeline";

/**
 * Construct the pipeline doors from Worker env alone (#8484).
 * Name retained for the existing `PipelineDoDoors` port and its
 * one caller; the doors are no longer DO-resident.
 */
export function createPipelineDoDoors(env: Env): PipelineDoDoors {
  return {
    screenerAgentFor: createScreenerStageServices(env),
    storeReport: buildWorkflowStoreService(env),
    deliverOutcome: buildWorkflowDeliverService(env),
    optionsChainStoreReport: (input) => recordPipelineGenerateReportFromEnv(env, input),
    optionsChainRecordServeReport: (outcome) => persistOptionsServeReportFromEnv(env, outcome),
    optionsChainDeliverOutcome: (payload, userLogin, deliveryId, chainId) =>
      createWorkflowScreenDeliverService(env).deliverOutcome(
        payload as ScreenerRunOutcome,
        userLogin,
        deliveryId,
        chainId,
      ),
  };
}
