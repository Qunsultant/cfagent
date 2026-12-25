/**
 * Issue #7530 DO-exit — composition root for the research
 * store family over D1 (AGENT_DB). A missing binding fails
 * closed; there is no Durable Object fallback. The ports are
 * the async D1 family (ResearchStorePortsAsync); construction
 * executes nothing and D1 DDL runs pre-deploy.
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from
 * researchStoreD1Ports.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createD1ResearchStoreDb,
  createD1ResearchStorePorts,
} from "./d1ResearchStoreAdapter";
import {
  InMemoryResearchEvaluationStore,
  InMemoryResearchRunStore,
  InMemoryResearchSettingsStore,
  InMemoryResearchTaskStore,
} from "./inMemoryResearchStoreAdapters";
import type { ResearchStorePortsAsync } from "./researchStoreD1Ports";
import type { ResearchStorePorts } from "./researchStorePorts";

/** Compose the family's async ports over the bound AGENT_DB. */
export function createResearchStorePorts(
  d1: D1Database | undefined | null,
): ResearchStorePortsAsync {
  if (!d1) {
    throw new BusinessError(
      "Research store storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  return createD1ResearchStorePorts(createD1ResearchStoreDb(d1));
}

/** Compose the family's in-memory ports (test doubles). */
export function createInMemoryResearchStorePorts(): ResearchStorePorts {
  const settings = new InMemoryResearchSettingsStore();
  const tasks = new InMemoryResearchTaskStore();
  const runs = new InMemoryResearchRunStore();
  const evaluations = new InMemoryResearchEvaluationStore();
  return {
    settings,
    tasks,
    runs,
    evaluations,
    ensureSchema(): void {
      settings.ensureSchema();
      runs.ensureSchema();
      evaluations.ensureSchema();
      tasks.ensureSchema();
    },
  };
}
