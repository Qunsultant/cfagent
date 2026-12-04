/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — port module for
 * the synthesized-records source home on D1.
 *
 * Domain code depends ONLY on these interfaces. This module is
 * deliberately free of any store client, any binding reference, and
 * any query language: no adapter import, no store-specific type.
 * The composition root (src/data/createSynthesizedSourcePorts.ts)
 * wires a store adapter to these ports; domain code never sees the
 * adapter.
 *
 * Read contract: listSource answers from the current source rows
 * for the tenant, oldest first. The source home holds CURRENT state
 * only — one row per record — never version history: a later save
 * overwrites the row, so the home always mirrors the DO KV array.
 *
 * Write contract: syncRecords mirrors the caller's full current
 * record set for the tenant — every row is upserted, and rows whose
 * id is no longer present are deleted. The KV array is the
 * authority; the D1 home is its exact mirror, so the future S6
 * reconcile can compare an independent source against the
 * projection without ever reading the DO.
 *
 * Tenancy: every method takes a tenant id resolved server-side.
 * There is no unscoped read method anywhere in this module;
 * adapters inject the tenant predicate into every query.
 *
 * Scope note: this module covers the source home only. The
 * projection rows (agent_chains / agent_synthesized_schedules) stay
 * in chainSchedulePorts.ts — the source home must never be confused
 * with the projection, which is its target, not its source.
 * No row type here carries auth material of any kind.
 */

export type SynthesizedSourceStatus = "pending" | "approved" | "killed";

/** One row of the synthesized-records source home. */
export interface SynthesizedSourceRow {
  tenantId: string;
  workspaceId: string;
  /** The synthesized record id; the row's primary key. */
  id: string;
  status: SynthesizedSourceStatus;
  kind: "recurring" | "one-shot";
  cron: string | null;
  /** Epoch milliseconds the DO record was created. */
  createdAtMs: number;
  /** Epoch milliseconds this source row was written. */
  updatedAtMs: number;
  /** Writer provenance: which component wrote the row. */
  provenanceWriter: string;
  /** Source durable object that owns the authoritative state. */
  provenanceSourceDo: string;
  /** Row-shape version of the DO record mapping (1 in #7167). */
  provenanceSourceVersion: string;
  /** The lossless synthesized record JSON. */
  recordJson: string;
}

/** Tenant-scoped reads over the source home. */
export interface SynthesizedSourceReader {
  listSource(tenantId: string): Promise<SynthesizedSourceRow[]>;
}

/** The mirror write over the source home. */
export interface SynthesizedSourceWriter {
  /**
   * Mirror the caller's full current record set for the tenant:
   * upsert every row, delete rows whose id is no longer present.
   * Idempotent: syncing the same set twice writes the same rows.
   */
  syncRecords(
    tenantId: string,
    rows: SynthesizedSourceRow[],
  ): Promise<void>;
}

/** The source-home store surface: one reader plus one writer. */
export interface SynthesizedSourceStore
  extends SynthesizedSourceReader,
    SynthesizedSourceWriter {}
