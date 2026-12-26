/**
 * Planner contract types (leaf): the generic per-asset-class
 * input/plan shapes shared by plan Blocks and port consumers.
 */
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";

export interface PlanDelivery {
  deliver?: boolean;
  emailTo?: string;
  pushToSlack?: boolean;
  slackChannel?: string;
}

export interface PlannerInput {
  assetClass: string;
  runIdentity: { runId?: string; jobId?: string };
  trigger: JobRunTrigger;
  /** Rich provenance (goal | nlq | mesh | research); rides the command. */
  provenanceTrigger?: string;
  provider?: string;
  idempotencyKey?: string;
  delivery?: PlanDelivery;
  /** StockScreenRunSpec | options request/goal-plan | future class input. */
  classInput: unknown;
  timestamp?: string;
}

export interface Plan {
  assetClass: string;
  runIdentity: { runId?: string; jobId?: string };
  trigger: JobRunTrigger;
  provenanceTrigger?: string;
  provider?: string;
  idempotencyKey: string;
  delivery: PlanDelivery;
  classPlan: Record<string, unknown>;
}

export interface PlanBlock {
  assetClass: string;
  plan: (input: PlannerInput) => Plan;
}

export interface PlannerPort {
  supportedClasses: string[];
  plan: (input: PlannerInput) => Plan;
}
