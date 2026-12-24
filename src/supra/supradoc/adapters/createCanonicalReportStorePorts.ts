/**
 * Composition root for the canonical-report store family
 * (mas_reports + usage_events), #7530 DO-exit form: D1 only
 * (AGENT_DB), fail-closed when unbound — no DO-SQLite adapter.
 * Write/read are roles over one D1 table (SupraKno home adapter);
 * usage is the SupraLin D1 usage-event store over the same binding.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { D1CanonicalReportStore } from "./d1CanonicalReportStoreAdapter";
import { D1UsageEventStore } from "@supra/lin";
import {
  InMemoryCanonicalReportStore,
  InMemoryUsageEventStore,
} from "./inMemoryCanonicalReportStoreAdapters";
import type {
  CanonicalReportReadPort,
  CanonicalReportWritePort,
  UsageEventPort,
} from "../ports/canonicalReportStorePorts";

export interface CanonicalReportStorePorts {
  write: CanonicalReportWritePort;
  read: CanonicalReportReadPort;
  usage: UsageEventPort;
}

/** Compose the family's ports over D1. Throws without AGENT_DB. */
export function createCanonicalReportStorePorts(
  db: D1Database | undefined,
): CanonicalReportStorePorts {
  if (!db) {
    throw new BusinessError(
      "Canonical report store unavailable: AGENT_DB is not bound (#7530)",
    );
  }
  const store = new D1CanonicalReportStore(db);
  return { write: store, read: store, usage: new D1UsageEventStore(db) };
}

/** Compose the family's ports over the in-memory adapters (tests). */
export function createInMemoryCanonicalReportStorePorts(): CanonicalReportStorePorts {
  const store = new InMemoryCanonicalReportStore();
  return { write: store, read: store, usage: new InMemoryUsageEventStore() };
}
