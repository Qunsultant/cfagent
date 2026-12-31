/** Job-pipeline observer port shapes (structural, leaf). */

/** Structural step execution config (mirrors SupraFlo's shape). */
export interface JobStepExecutionConfig {
  retries: { limit: number; delay: number; backoff: "exponential" };
  timeout: number;
}

/** Structural platform step context (mirrors SupraFlo's shape). */
export interface JobPlatformStepContext {
  step: { name: string; count: number };
  attempt: number;
  config: JobStepExecutionConfig;
}
export interface JobStepJournalMeta {
  runId?: string;
  jobId?: string;
  stepName?: string;
  stepCount?: number;
  attempt?: number;
  retriesLimit?: number;
  config?: JobStepExecutionConfig;
}

export interface JobStepJournal {
  do<T>(
    name: string,
    fn: (platform?: JobPlatformStepContext) => Promise<T>,
    meta?: JobStepJournalMeta,
  ): Promise<T>;
}

export const identityJobStepJournal: JobStepJournal = {
  do: async (_name, fn) => fn(undefined),
};

export interface JobRunSettledInfo {
  jobId: string;
  runId: string;
  trigger: string;
  state: "completed" | "failed" | "cancelled";
  error?: string;
  kind?: string;
  originRunId?: string | null;
}

export function chainRunSettledObservers(
  ...observers: Array<((info: JobRunSettledInfo) => Promise<void> | void) | undefined | null>
): (info: JobRunSettledInfo) => Promise<void> {
  return async (info: JobRunSettledInfo): Promise<void> => {
    for (const observer of observers) {
      if (!observer) continue;
      try {
        await observer(info);
      } catch {
        // One observer's failure never blocks the others.
      }
    }
  };
}
