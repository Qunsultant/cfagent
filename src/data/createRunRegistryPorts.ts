/**
 * Issue #7530 DO-exit — composition root for the run registry
 * family over D1 (AGENT_DB). A missing binding fails closed;
 * there is no Durable Object fallback. Both roles (record /
 * resolve) are served by the one D1 store — they are roles
 * over two tables, so the root hands the same store out twice.
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from runRegistryPorts.ts
 * (type-only), never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import { D1RunRegistryStore } from "@supra/rec";
import { InMemoryRunRegistryStore } from "./inMemoryRunRegistryAdapter";
import type {
  RunRegistryRecordPort,
  RunRegistryResolvePort,
} from "./runRegistryPorts";

/** The in-memory test-double shape (sync port contract). */
export interface RunRegistryPorts {
  record: RunRegistryRecordPort;
  resolve: RunRegistryResolvePort;
}

/** Compose the family's ports over the in-memory adapter (tests). */
export function createInMemoryRunRegistryPorts(): RunRegistryPorts {
  const store = new InMemoryRunRegistryStore();
  return { record: store, resolve: store };
}

/** #7530 DO-exit: async D1 composition root (AGENT_DB). */
export interface D1RunRegistryPorts {
  record: D1RunRegistryStore;
  resolve: D1RunRegistryStore;
}

export function createD1RunRegistryPorts(
  db: D1Database | undefined | null,
): D1RunRegistryPorts {
  if (!db) {
    throw new BusinessError(
      "Run registry storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  const store = new D1RunRegistryStore(db);
  return { record: store, resolve: store };
}
