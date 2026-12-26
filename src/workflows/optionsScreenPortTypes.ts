/**
 * Options screen port contract types (leaf): storage, report
 * shaping/delivery functions, and the persisted run request.
 */
import type { UnifiedOptionsRunRecord } from "../services/optionsRunRecordTypes";
import type { PlannerInput } from "../supra/supraflo/ports/plannerTypes";
import type { SagaTradeIntent } from "./sagaTypes";
import type { SagaRiskLimits } from "./sagaTypes";
import type { Env } from "../types";
import type { CanonicalReportStoreSeam } from "@supra/doc";
import type { DeliverySuppressor } from "@supra/pub";

/** The run's persisted input: a PlannerInput whose classInput carries the options request. */
export interface OptionsPipelineRequest extends PlannerInput {
  classInput: {
    request?: {
      filter?: unknown;
      pushToSlack?: boolean;
      slackChannel?: string;
      universe?: string;
      emailTo?: string;
      deferDelivery?: boolean;
    };
    goalPlan?: {
      optionsFilter?: unknown;
      structures?: string[];
      goalId?: string;
      goalRunId?: string;
    };
    tradeIntent?: SagaTradeIntent;
    riskLimits?: SagaRiskLimits;
    goalId?: string;
  };
}

/**

/** DO-storage-shaped checkpoint store (ctx.storage in production). */
export interface OptionsStageStorage {
  put(key: string, value: unknown): Promise<void>;
  get<T>(key: string): Promise<T | undefined>;
}

export interface OptionsShapeReportFn {
  (input: {
    runId: string;
    userLogin: string;
    request: OptionsPipelineRequest;
    canonical: {
      reportId: string | null;
      created: boolean;
      record: UnifiedOptionsRunRecord;
    };
    /** The screen stage's output ({terminal, result}) - the report is built from the screen result, not from the canonical record alone. */
    screen: unknown;
  }): Promise<unknown>;
}

export interface OptionsDeliverFn {
  (input: {
    runId: string;
    userLogin: string;
    request: OptionsPipelineRequest;
    report: unknown;
  }): Promise<unknown>;
}

/** Inputs the manual options residency delivery builders close over. */
export interface ManualOptionsResidencyInput {
  /** The Worker env — the report pipeline, the blob store, the gates, and the email service all read it. Absent ⇒ the builders refuse at invocation. */
  env?: Env;
  /** The stage storage the stages read/write artifacts through (the host's artifact-store adapter). */
  storage: OptionsStageStorage;
  /** The stored classInput.request envelope (filter + delivery prefs + deferDelivery). */
  request: unknown;
  /** The engine's tenant-aware canonical leg, when bound — the shapeReport re-record rides it. Absent ⇒ no re-record (the report artifact carries the keys). */
  canonicalLeg?: CanonicalReportStoreSeam;
  /** The duplicate-delivery suppressor. Absent ⇒ a fresh in-memory suppressor (the runDeliverJob fallback idiom). */
  suppressor?: DeliverySuppressor;
}
