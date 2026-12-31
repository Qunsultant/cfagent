/**
 * Issue #7505 — composition root: D1 mas_async_jobs is the only home.
 * Unbound AGENT_DB fails closed; no DO/in-memory fallback in production.
 * In-memory twin remains explicit test/config selection only.
 */
import { D1AsyncJobStore } from "../adapters/d1AsyncJobAdapter";
import { InMemoryAsyncJobStore } from "../adapters/inMemoryAsyncJobAdapter";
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
