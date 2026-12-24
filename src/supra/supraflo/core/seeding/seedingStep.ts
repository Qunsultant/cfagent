/**
 * Issue #7523 — the seeding step: the `seed.run` step registration
 * for the one step registry (SupraFlo). The step runs the seeding
 * job (`runSeedingJob`) with the host-wired deps and returns the
 * per-area counts as its output — the engine settles the run with
 * them, so one SupraRec ledger row per run carries what the run
 * wrote.
 */
import type { JobStepRegistry } from "../jobPipelineSteps";
import {
  SEED_RUN_STEP,
  runSeedingJob,
  type SeedingStepDeps,
} from "./seedingJob";


export { SEED_RUN_STEP };
export type { SeedingStepDeps };

/** Register `seed.run` on the one step registry. Host-wired deps only — no store is constructed here. */
export function registerSeedingStep(
  registry: JobStepRegistry,
  deps: SeedingStepDeps,
): void {
  registry.register(SEED_RUN_STEP, async () => {
    const counts = await runSeedingJob(deps);
    return {
      output: {
        providersAdded: counts.providersAdded,
        providersTotal: counts.providersTotal,
        routesAdded: counts.routesAdded,
        routesTotal: counts.routesTotal,
        definitionsWritten: counts.definitionsWritten,
        definitionsTotal: counts.definitionsTotal,
        retiredDisabled: counts.retiredDisabled,
        areas: counts.areas,
        driftBefore: counts.driftBefore,
      },
      descriptor: `seeded ${counts.providersAdded} providers, ${counts.routesAdded} routes, ${counts.definitionsWritten} definitions, disabled ${counts.retiredDisabled} retired`,
    };
  });
}
