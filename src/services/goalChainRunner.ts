/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Shared executor-agnostic compiled-chain runner (`runChain`), decoupled
 * from `src/mcps/` so `ScheduledAgent` and Worker services run compiled
 * goal chains with zero MCP dependency.
 */
import {
  compileChain,
  type CompiledChain,
  type CompiledChainStep,
} from "../orchestrate";
import {
  isLegNotExecutable,
  isSubmittedLeg,
} from "../agentic/chainExecutor";
import { createStructuredLogger } from "../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../supra/supraobs/ports/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/goalChainRunner",
});

export type ChainLegStatus =
  | "completed"
  | "failed"
  | "blocked"
  | "unimplemented"
  | "submitted"
  | "skipped";

export interface ChainLegResult {
  stepId: string;
  capabilityId: string;
  stage: string;
  status: ChainLegStatus;
  detail: string;
  result?: unknown;
}

export interface ChainRunResult {
  validated: true;
  goal: string;
  budgetCents: number;
  budgetCapCents: number | null;
  legs: ChainLegResult[];
  /** True only when at least one leg actually executed inline. */
  ranAnything: boolean;
  /** True when at least one leg was submitted to the async-job rails for real execution (serve). */
  submittedAnything: boolean;
  /** Always false: chain.run never creates a scheduled job. */
  scheduledJobCreated: false;
  /** Always false from the MCP command (no executor supplied). */
  paidActionPerformed: false;
  ok: boolean;
}

export interface RunChainOptions {
  executeLeg?: (step: CompiledChainStep) => Promise<unknown>;
  budgetCheck?: (budgetCents: number) => Promise<boolean> | boolean;
  onLegOutcome?: (leg: ChainLegResult) => Promise<unknown> | unknown;
}

export async function runChain(
  chain: CompiledChain,
  opts: RunChainOptions = {},
): Promise<ChainRunResult> {
  const validated = compileChain({
    goal: chain?.goal,
    steps: Array.isArray(chain?.steps)
      ? chain.steps.map((s) => ({ capabilityId: s.capabilityId, args: s.args }))
      : [],
    budgetCents: chain?.budgetCents,
    budgetCapCents: chain?.budgetCapCents ?? null,
    recurrence: chain?.recurrence ?? "one-shot",
    reusesStoredReport: chain?.reusesStoredReport ?? false,
  });
  if (!validated) {
    throw new Error(
      "chain.run refused: chain failed re-validation (unknown or planned capability, out-of-order stage, duplicate step, or budget over cap); nothing was run.",
    );
  }
  const legs: ChainLegResult[] = [];
  let stopped = false;
  let ranAnything = false;
  let submittedAnything = false;
  let ok = true;

  const emitOutcome = async (leg: ChainLegResult): Promise<void> => {
    if (!opts.onLegOutcome) return;
    try {
      await opts.onLegOutcome(leg);
    } catch (err) {
      structuredLog.error("chain.leg_outcome_callback_failed", {
        message: "[chain.run] Leg outcome callback failed (run unaffected)",
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack?.slice(0, 1000) : undefined,
      });
    }
  };

  for (const step of validated.steps) {
    if (stopped) {
      legs.push({
        stepId: step.id,
        capabilityId: step.capabilityId,
        stage: step.stage,
        status: "skipped",
        detail: "Skipped: an earlier leg did not complete.",
      });
      continue;
    }
    if (!opts.executeLeg) {
      legs.push({
        stepId: step.id,
        capabilityId: step.capabilityId,
        stage: step.stage,
        status: "unimplemented",
        detail:
          `No executor callable from the MCP command context for ${step.capabilityId}; ` +
          "the real executor is src/agentic/chainExecutor.ts (createChainLegExecutor over a DO/SQL runtime, " +
          "wired through the governed firing path), which the MCP context cannot supply — it carries no DO/SQL runtime.",
      });
      continue;
    }
    if (validated.budgetCents > 0 && opts.budgetCheck) {
      const allowed = await opts.budgetCheck(validated.budgetCents);
      if (!allowed) {
        ok = false;
        stopped = true;
        legs.push({
          stepId: step.id,
          capabilityId: step.capabilityId,
          stage: step.stage,
          status: "blocked",
          detail:
            "Blocked: the existing PaymentsAgent budget check did not allow this chain's budget; no paid action was performed.",
        });
        continue;
      }
    }
    try {
      const result = await opts.executeLeg(step);
      if (isSubmittedLeg(result)) {
        submittedAnything = true;
        const submittedLeg: ChainLegResult = {
          stepId: step.id,
          capabilityId: step.capabilityId,
          stage: step.stage,
          status: "submitted",
          detail: result.detail,
          result,
        };
        legs.push(submittedLeg);
        await emitOutcome(submittedLeg);
        continue;
      }
      ranAnything = true;
      const completedLeg: ChainLegResult = {
        stepId: step.id,
        capabilityId: step.capabilityId,
        stage: step.stage,
        status: "completed",
        detail: "Completed via the caller-supplied existing execution path.",
        result,
      };
      legs.push(completedLeg);
      await emitOutcome(completedLeg);
    } catch (err) {
      if (isLegNotExecutable(err)) {
        legs.push({
          stepId: step.id,
          capabilityId: step.capabilityId,
          stage: step.stage,
          status: "unimplemented",
          detail: err.message,
        });
        continue;
      }
      ok = false;
      stopped = true;
      const failedLeg: ChainLegResult = {
        stepId: step.id,
        capabilityId: step.capabilityId,
        stage: step.stage,
        status: "failed",
        detail: `Failed: ${err instanceof Error ? err.message : String(err)}`,
      };
      legs.push(failedLeg);
      await emitOutcome(failedLeg);
    }
  }
  return {
    validated: true,
    goal: validated.goal,
    budgetCents: validated.budgetCents,
    budgetCapCents: validated.budgetCapCents,
    legs,
    ranAnything,
    submittedAnything,
    scheduledJobCreated: false,
    paidActionPerformed: false,
    ok,
  };
}
