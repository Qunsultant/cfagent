/** @deprecated superseded-by: src/supra/supraflo/ports/createAsyncJobPorts.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7505 — composition root: D1 mas_async_jobs is the only home.
 * Unbound AGENT_DB fails closed; no DO/in-memory fallback in production.
 * In-memory twin remains explicit test/config selection only.
 */
import { D1AsyncJobStore } from "./d1AsyncJobAdapter";
import { InMemoryAsyncJobStore } from "./inMemoryAsyncJobAdapter";
import type { AsyncJobD1Database, AsyncJobMaintenancePort, AsyncJobQueuePort, AsyncJobReadPort } from "./asyncJobPorts";

export interface AsyncJobPorts {
  queue: AsyncJobQueuePort;
  read: AsyncJobReadPort;
  maintenance: AsyncJobMaintenancePort;
}

export function createAsyncJobPorts(env: { AGENT_DB?: unknown } | null | undefined): AsyncJobPorts {
  const db = env?.AGENT_DB as AsyncJobD1Database | undefined;
  if (!db || typeof db.prepare !== "function") {
    throw new Error("[async-jobs] D1 ledger binding unbound (AGENT_DB) (#7505).");
  }
  const store = new D1AsyncJobStore(db);
  return { queue: store, read: store, maintenance: store };
}

export function createInMemoryAsyncJobPorts(): AsyncJobPorts {
  const store = new InMemoryAsyncJobStore();
  return { queue: store, read: store, maintenance: store };
}
