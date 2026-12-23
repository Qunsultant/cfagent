/**
 * Discrete-job workflow (#6798, SupraFlo R2 parity slice A3).
 *
 * The R2 execution host for discrete scheduled jobs: one workflow class, one
 * step per run. The dispatcher starts an instance with `{ job, ...params }`;
 * the step runs the job's Worker-side executor (env + D1 only, no agentCtx,
 * no DO storage) and returns its outcome, so the step IS the run's durable
 * journal and the awaiter reads the outcome back off the instance.
 *
 * The step name is the job id, so a run's step history names the job that
 * ran. An unknown job id refuses inside the step (the executor's named
 * throw), which the workflow records as a step failure — never a vacuous
 * success.
 */
import { PortThinkWorkflow } from "./portThinkWorkflow";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import type { DefaultProgress } from "agents/workflows";
import type { Env } from "../../../types";
import {
  runDiscreteJobExecutor,
  type DiscreteJobOutcome,
  type DiscreteJobParams,
} from "../../../services/discreteJobExecutors";

/** The workflow's params: the job id plus the dispatch params (JSON). */
export interface DiscreteJobWorkflowPayload extends DiscreteJobParams {
  job: string;
}

export class DiscreteJobWorkflow extends PortThinkWorkflow<
  any,
  DiscreteJobWorkflowPayload,
  DefaultProgress,
  Env
> {
  async run(
    event: WorkflowEvent<DiscreteJobWorkflowPayload>,
    step: WorkflowStep,
  ): Promise<DiscreteJobOutcome> {
    const job = event.payload.job;
    return step.do(job, async () =>
      runDiscreteJobExecutor(this.env, job, {
        ...(event.payload.userLogin
          ? { userLogin: event.payload.userLogin }
          : {}),
        ...(event.payload.scheduleId
          ? { scheduleId: event.payload.scheduleId }
          : {}),
        ...(event.payload.trigger ? { trigger: event.payload.trigger } : {}),
        ...(event.payload.itemsByUser
          ? { itemsByUser: event.payload.itemsByUser }
          : {}),
        ...(event.payload.nowMs !== undefined
          ? { nowMs: event.payload.nowMs }
          : {}),
      }),
    );
  }
}
