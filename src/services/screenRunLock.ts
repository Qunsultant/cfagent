/**
 * Issue #1993: atomic run lock for screens — #7530 DO-exit form.
 *
 * The lock lives in D1 (`screen_run_locks`, SupraRec home,
 * @supra/rec): acquire is INSERT ... ON CONFLICT DO NOTHING plus a
 * compare-and-swap stale takeover, so exactly one contender wins
 * without instance-local serialization. One row per user +
 * universe, same scope and 5-minute stale takeover as #828/#1993,
 * plus tokenized release (only the holder's token frees the row).
 * Async throughout; fail-closed without AGENT_DB — no DO fallback.
 */
import { D1ScreenRunLock } from "@supra/rec";
import {
  SCREEN_RUN_LOCK_STALE_MS as PORT_SCREEN_RUN_LOCK_STALE_MS,
  type ScreenRunLockAcquisition  } from "@supra/res/data/ports/screenRunLockPorts";
import { BusinessError } from "../outcomes/outcomeAspects";

export const SCREEN_RUN_LOCK_STALE_MS = PORT_SCREEN_RUN_LOCK_STALE_MS;
export type { ScreenRunLockAcquisition };

function lock(db: D1Database | undefined): D1ScreenRunLock {
  if (!db) {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
      reason: "Screen run lock requires the D1 AGENT_DB binding (#7530)",
    });
  }
  return new D1ScreenRunLock(db);
}

/** Acquire the lock for one user + universe. */
export async function acquireScreenRunLock(
  db: D1Database | undefined,
  userLogin: string,
  universe: string,
  now: number = Date.now(),
): Promise<ScreenRunLockAcquisition> {
  return lock(db).acquire(userLogin, universe, now);
}

/** Release only when the token matches: never frees another run's lock. */
export async function releaseScreenRunLock(
  db: D1Database | undefined,
  userLogin: string,
  universe: string,
  token: string | null,
): Promise<void> {
  return lock(db).release(userLogin, universe, token);
}

/** Probe for the sharded submission gate: stale rows do not count. */
export async function isScreenRunning(
  db: D1Database | undefined,
  userLogin: string,
  universe: string,
  now: number = Date.now(),
): Promise<{ running: boolean; startedAt: number | null }> {
  return lock(db).isRunning(userLogin, universe, now);
}
