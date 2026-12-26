/**
 * Issue #7523 — the seeding step: the `seed.run` step registration
 * for the one step registry (SupraFlo). The step runs the seeding
 * job (`runSeedingJob`) with the host-wired deps and returns the
 * per-area counts as its output — the engine settles the run with
 * them, so one SupraRec ledger row per run carries what the run
 * wrote.
 *
 * Issue #8436 — `clean.run` and `verify.run` register alongside
 * `seed.run` for the SupraReg clean+reseed chain
 * (clean -> seed -> verify; schema recreation is inside the
 * clean leg via CDO cleanDatabase, #8489). The clean step evaluates
 * the destructive guard from the run's real trigger
 * (ctx.trigger) and params (ctx.params.confirmation / .role,
 * door-stamped after the run door's platform-admin check)
 * before the clean port drops anything: a refusal drops zero
 * tables. The pre-clean table census rides the step hand-off
 * (`cleanReseed` in each step's output) so verify compares
 * expected-vs-actual on the same run, across residencies.
 */
import { BusinessError } from "../../../../outcomes/outcomeAspects";
import {
  assertCleanReseedGuard,
  CLEAN_RUN_STEP,
  cleanReseedJournalMigrations,
  CAPABILITY_ROUTE_SEED_AREA,
  createD1CleanReseedPort,
  PROVIDER_SEED_AREA,
  readCleanReseedCounts,
  VERIFY_RUN_STEP,
  verifyCleanReseedCounts,
  type CleanReseedDb,
} from "@supra/reg";
import type { JobStepRegistry } from "../jobPipelineSteps";
import {
  buildAllCatalogueJobDefinitions,
  SEED_RUN_STEP,
  runSeedingJob,
  type SeedingStepDeps,
} from "./seedingJob";

export { CLEAN_RUN_STEP, SEED_RUN_STEP, VERIFY_RUN_STEP };
export type { SeedingStepDeps };

/** The clean census carried through the chain hand-off to verify. */
interface CleanReseedHandOff {
  tablesBefore: number;
  tablesDropped: number;
}

function handOffFrom(input: unknown): CleanReseedHandOff | null {
  if (!input || typeof input !== "object") return null;
  const carried = (input as { cleanReseed?: unknown }).cleanReseed;
  if (!carried || typeof carried !== "object") return null;
  const { tablesBefore, tablesDropped } = carried as Record<string, unknown>;
  if (typeof tablesBefore !== "number" || typeof tablesDropped !== "number") {
    return null;
  }
  return { tablesBefore, tablesDropped };
}

function cleanReseedDb(deps: SeedingStepDeps): CleanReseedDb {
  if (!deps.agentDb) {
    throw new BusinessError("CLEAN_RESEED_AGENT_DB_UNBOUND");
  }
  return deps.agentDb as CleanReseedDb;
}

/** Register `seed.run` on the one step registry. Host-wired deps only — no store is constructed here. */
export function registerSeedingStep(registry: JobStepRegistry, deps: SeedingStepDeps): void {
  registry.register(CLEAN_RUN_STEP, async (ctx) => {
    // Guard first, before any drop: manual + platform-admin +
    // explicit confirmation, each refusal by name.
    assertCleanReseedGuard({
      trigger: ctx.trigger,
      role: ctx.params.role,
      confirmation: ctx.params.confirmation,
    });
    const result = await createD1CleanReseedPort().clean(cleanReseedDb(deps));
    return {
      output: {
        cleanReseed: {
          tablesBefore: result.tablesBefore,
          tablesDropped: result.tablesDropped,
        } satisfies CleanReseedHandOff,
        tablesCreated: result.tablesCreated,
        migrationsApplied: result.migrationsApplied,
      },
      descriptor: `clean: dropped ${result.tablesDropped} of ${result.tablesBefore} application tables (incl. __drizzle_migrations), recreated ${result.tablesCreated} tables via ${result.migrationsApplied} migrations, foreign_key_check ${result.foreignKeyViolations}`,
      counts: {
        tablesBefore: result.tablesBefore,
        tablesDropped: result.tablesDropped,
        tablesCreated: result.tablesCreated,
        migrationsApplied: result.migrationsApplied,
      },
    };
  });
  registry.register(SEED_RUN_STEP, async (ctx) => {
    const counts = await runSeedingJob(deps);
    const cleanReseed = handOffFrom(ctx.input);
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
        seedSets: counts.seedSets,
        settingsSeeded: counts.settingsSeeded,
        driftBefore: counts.driftBefore,
        ...(cleanReseed ? { cleanReseed } : {}),
      },
      descriptor: `seeded ${counts.providersAdded} providers, ${counts.routesAdded} routes, ${counts.definitionsWritten} definitions, disabled ${counts.retiredDisabled} retired`,
    };
  });
  registry.register(VERIFY_RUN_STEP, async (ctx) => {
    const cleanReseed = handOffFrom(ctx.input);
    if (!cleanReseed) {
      throw new BusinessError("CLEAN_RESEED_VERIFY_HANDOFF_MISSING");
    }
    const expected = {
      tables: cleanReseed.tablesBefore,
      journalMigrations: cleanReseedJournalMigrations(),
      providers: PROVIDER_SEED_AREA.rows.length,
      routes: CAPABILITY_ROUTE_SEED_AREA.rows.length,
      definitions: buildAllCatalogueJobDefinitions(
        deps.env,
        deps.cadenceMinutes,
        deps.feedJobConfig,
      ).length,
    };
    const actual = await readCleanReseedCounts(cleanReseedDb(deps));
    const result = verifyCleanReseedCounts(expected, actual);
    return {
      output: { expected, actual, checks: result.checks },
      descriptor: `verify: tables ${actual.tables}/${expected.tables}, __drizzle_migrations ${actual.drizzleMigrations}/${expected.journalMigrations}, providers ${actual.providers}/${expected.providers}, routes ${actual.routes}/${expected.routes}, definitions ${actual.definitions}/${expected.definitions}, foreign_key_check ${actual.foreignKeyViolations}`,
      counts: {
        tables: actual.tables,
        drizzleMigrations: actual.drizzleMigrations,
        providers: actual.providers,
        routes: actual.routes,
        definitions: actual.definitions,
        foreignKeyViolations: actual.foreignKeyViolations,
      },
    };
  });
}
