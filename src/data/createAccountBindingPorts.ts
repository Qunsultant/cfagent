/**
 * Issue #6874 — composition root for the account-binding store.
 * This is the ONLY module that maps a Worker binding to a store
 * implementation: domain code imports this helper, never a store
 * client and never the D1 binding.
 *
 * Absence of the binding is a normal, non-error state:
 * `getAccountBindingStore` returns null and callers keep their
 * fail direction — binding reads degrade to empty/defaults (a read
 * never breaks the nav or a schedule guard), while binding
 * mutations fail closed with a D1-unbound error.
 *
 * Schema-ensure is memoized per AGENT_DB binding object (the
 * catalog idiom in createCatalogPorts.ts): the first build for a
 * binding runs the idempotent migration pass; later builds over
 * the same binding reuse the settled promise. A FAILED ensure is
 * not memoized — the entry is evicted when the promise rejects,
 * so the next build retries.
 */
import {
  createD1AccountBindingDb,
  D1AccountBindingStore,
  ensureAccountBindingSchema,
  type AccountBindingDb,
} from "./d1AccountBindingAdapter";

export type { AccountBindingDb, D1AccountBindingStore };

const accountBindingSchemaEnsures = new WeakMap<object, Promise<number[]>>();

function ensureAccountBindingSchemaMemoized(
  binding: object,
  db: AccountBindingDb,
): Promise<number[]> {
  const existing = accountBindingSchemaEnsures.get(binding);
  if (existing) return existing;
  const pending = ensureAccountBindingSchema(db);
  accountBindingSchemaEnsures.set(binding, pending);
  pending.catch(() => {
    if (accountBindingSchemaEnsures.get(binding) === pending) {
      accountBindingSchemaEnsures.delete(binding);
    }
  });
  return pending;
}

/**
 * Build the account-binding store from Worker env, or null when
 * AGENT_DB is unbound.
 */
export async function getAccountBindingStore(env: {
  AGENT_DB?: unknown;
}): Promise<D1AccountBindingStore | null> {
  if (!env.AGENT_DB) return null;
  const db = createD1AccountBindingDb(env.AGENT_DB as D1Database);
  await ensureAccountBindingSchemaMemoized(env.AGENT_DB, db);
  return new D1AccountBindingStore(db);
}
