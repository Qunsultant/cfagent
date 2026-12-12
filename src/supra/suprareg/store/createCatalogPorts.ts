/**
 * Issue #6604 (P0, #6593) — composition root for the catalog
 * store. This is the ONLY module that maps a bound AGENT_DB to
 * the catalog implementation: domain code imports this helper and
 * the port types, never a store client.
 *
 * The catalog is D1-only (ADR 0040): `createD1CatalogPorts`
 * builds the D1 adapter from a bound AGENT_DB and THROWS when the
 * binding is absent. There is no DO fallback and no
 * code-definition fallback — an unbound host refuses the catalog
 * rather than silently reading code definitions.
 *
 * Env lever (`CATALOG_D1_ENABLED`, the IV-history shape): only
 * the exact string "false" switches the D1 store off. In P0 the
 * lever is wired but not yet switched — it gates P1's cutover, not
 * P0's build: nothing reads the catalog yet, so "off" in P0 means
 * "do not switch consumers" and the code definitions remain the
 * live source until P1. `buildCatalogPorts` returns null when the
 * lever is off; it throws fail-closed when the lever is on and
 * AGENT_DB is unbound.
 */
import {
  createD1CatalogDb,
  D1CatalogStore,
  ensureCatalogSchema,
  type CatalogDb,
} from "./d1CatalogAdapter";
import type { CatalogStore } from "../core/catalogPorts";

/** Env selection for the D1 catalog adapter: only "false" opts out. */
export function catalogD1Enabled(env: { CATALOG_D1_ENABLED?: string }): boolean {
  return env.CATALOG_D1_ENABLED !== "false";
}

export interface D1CatalogPorts {
  /** The async port adapter over D1 — the live store. */
  catalog: CatalogStore;
}

export interface D1CatalogPortInputs {
  /**
   * The bound D1 database (env.AGENT_DB). REQUIRED — a missing
   * binding is a fail-closed error, not a fallback (ADR 0040).
   */
  d1: D1Database | undefined | null;
}

/**
 * Build the D1 catalog ports from a bound AGENT_DB — the one seam
 * for the AGENT_DB-unbound behavior. It lands fail-closed: an
 * unbound host throws here, at construction.
 */
export function createD1CatalogPorts(
  inputs: D1CatalogPortInputs,
): D1CatalogPorts {
  if (!inputs.d1) {
    throw new Error(
      "Catalog store unavailable: AGENT_DB is not bound on this host. " +
        "The strategy catalog lives in D1 only (#6604, fail-closed); " +
        "there is no Durable Object or code-definition fallback — bind AGENT_DB.",
    );
  }
  return {
    catalog: new D1CatalogStore(createD1CatalogDb(inputs.d1)),
  };
}

/**
 * Schema-ensure memoization for the D1 catalog adapter, keyed by
 * the AGENT_DB binding object (the IV-history shape): the first
 * build for a binding runs the idempotent migration pass; later
 * builds over the same binding reuse the settled promise. A FAILED
 * ensure is not memoized — the entry is evicted when the promise
 * rejects, so the next build retries.
 */
const catalogSchemaEnsures = new WeakMap<object, Promise<number[]>>();

function ensureCatalogSchemaMemoized(
  binding: object,
  db: CatalogDb,
): Promise<number[]> {
  const existing = catalogSchemaEnsures.get(binding);
  if (existing) return existing;
  const pending = ensureCatalogSchema(db);
  catalogSchemaEnsures.set(binding, pending);
  pending.catch(() => {
    if (catalogSchemaEnsures.get(binding) === pending) {
      catalogSchemaEnsures.delete(binding);
    }
  });
  return pending;
}

/**
 * The env-aware build: the D1 catalog when AGENT_DB is bound and
 * the lever is not explicitly "false" (schema-ensured here,
 * memoized per AGENT_DB binding). With the lever "false" the build
 * returns null — the caller keeps the code definitions as the live
 * source until P1. With the lever on and the binding absent, the
 * build throws fail-closed.
 */
export async function buildCatalogPorts(env: {
  AGENT_DB?: unknown;
  CATALOG_D1_ENABLED?: string;
}): Promise<D1CatalogPorts | null> {
  if (!catalogD1Enabled(env)) return null;
  if (!env.AGENT_DB) {
    throw new Error(
      "Catalog store unavailable: AGENT_DB is not bound on this host. " +
        "The strategy catalog lives in D1 only (#6604, fail-closed); " +
        "there is no Durable Object or code-definition fallback — bind AGENT_DB.",
    );
  }
  const db = createD1CatalogDb(env.AGENT_DB as D1Database);
  await ensureCatalogSchemaMemoized(env.AGENT_DB, db);
  return { catalog: new D1CatalogStore(db) };
}
