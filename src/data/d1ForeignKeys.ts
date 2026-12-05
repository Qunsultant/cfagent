/**
 * S1 referential spine (#6115) — the `PRAGMA foreign_keys` gate.
 *
 * D1 is SQLite: FK enforcement needs `PRAGMA foreign_keys = ON` per
 * session, and Drizzle does not enable it by default. This module is
 * the ONE place that issues the pragma. It is awaited at the head of
 * every async D1 execution path (the drizzle binding wrapper in
 * `d1QueryLogger.ts` and the transaction aspect's batch backend) and
 * NEVER by the migration runner (§2 rule 4: the migration's own
 * re-creates must not trip on the constraints they are declaring).
 *
 * Flag: `d1_fk_enforcement` (registered in `ALL_FEATURE_FLAGS`,
 * default OFF). Flag OFF → no pragma issued, behavior byte-identical
 * to today. Flag ON → the pragma is issued once per binding, then the
 * memoized (already-resolved) promise is returned. The flag is read
 * once per session, never per query.
 *
 * No env → no gate: a call site without env keeps today's behavior
 * (flag unread, pragma unissued). A pragma failure rejects the gate
 * promise and stays rejected for that binding (fail-closed: a session
 * that cannot enable enforcement must not silently write without it).
 */
import { isFeatureEnabled } from "../config/featureFlags";
import type { Env } from "../types";

export const D1_FK_ENFORCEMENT_FLAG = "d1_fk_enforcement";

/**
 * What the gate accepts as env: the worker Env, or the narrow binding
 * env the ports files actually hold (`{ AGENT_DB?: unknown }` and its
 * variants). This is exactly `isFeatureEnabled`'s input type — the gate
 * never needs more than the flag evaluation does.
 */
export type ForeignKeysEnv = Env | Partial<Env> | Record<string, unknown> | null;

/** One gate promise per binding: one pragma round-trip per session. */
const gateByBinding = new WeakMap<object, Promise<void>>();

/**
 * Wrapped binding → raw binding. Several Drizzle handles can wrap the
 * same raw binding (one per adapter factory); the FK state is
 * per-connection, so the gate memo is keyed by the RAW binding and
 * every wrapper around it shares one memo. The migration runner only
 * ever sees a wrapped binding (`db.$client`), so it resolves through
 * this registry to find the memo to reset.
 */
const rawByWrapped = new WeakMap<object, object>();

/** Record that `wrapped` is the `d1QueryLogger` wrapper around `raw`. */
export function registerD1ForeignKeysBinding(wrapped: object, raw: object): void {
  rawByWrapped.set(wrapped, raw);
}

/** The raw binding behind a (possibly wrapped) binding, else the argument. */
export function resolveD1ForeignKeysKey(maybeWrapped: object): object {
  return rawByWrapped.get(maybeWrapped) ?? maybeWrapped;
}

export async function ensureD1ForeignKeys(
  d1: D1Database,
  env?: ForeignKeysEnv,
): Promise<void> {
  if (env == null) {
    return;
  }
  const binding = d1 as unknown as object;
  let gate = gateByBinding.get(binding);
  if (!gate) {
    gate = (async () => {
      const on = await isFeatureEnabled(env, D1_FK_ENFORCEMENT_FLAG);
      if (!on) {
        return;
      }
      // bind() with no parameters: the real D1 binding and the
      // shared test double (tests/mock-d1.ts, which only implements
      // the bind() shape Drizzle itself uses) both accept it; a
      // bare .run() on the prepared statement does not exist on
      // the double.
      await d1.prepare("PRAGMA foreign_keys = ON").bind().run();
    })();
    gateByBinding.set(binding, gate);
  }
  return gate;
}

/**
 * Forget the gate memo for one binding, so the next `ensureD1ForeignKeys`
 * call re-evaluates the flag and re-issues the pragma if it is ON. The
 * migration runner calls this after issuing its own `PRAGMA
 * foreign_keys = OFF`: without the reset, the memoized (already-resolved)
 * gate would never re-issue ON, and enforcement would silently stay off
 * for the rest of the session even with the flag ON — enforcement would
 * depend on whether an env-created db happened to query before the
 * migration ran. A binding that never went through the wrapper simply
 * has no memo to forget. Never throws.
 */
export function resetD1ForeignKeysGate(key: object): void {
  gateByBinding.delete(key);
}
