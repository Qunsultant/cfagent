/**
 * Issue #6989 (#6803) — the login-alias key space over D1.
 *
 * The alias layer (iaaaMigration.ts) reads and writes its
 * records through a KvLike keyed by `iaaa-alias:` keys: a
 * `login:` key and a `user:` key per login alias (both
 * carrying the same login-alias record), and a `migrated:`
 * key per retired-id forward pointer. This module adapts
 * that key space onto the D1 alias store
 * (D1LoginAliasStore over iaaa_identity_aliases), so the
 * login flow records and resolves aliases in D1 and never
 * touches the SessionQuota DO for them.
 *
 * The D1 row holds one mapping (alias key -> internal user
 * id, plus a kind and a timestamp); the adapter reconstructs
 * the JSON record the alias layer expects from the row and
 * the key itself:
 * - `login:<login>` -> the login comes from the key, the
 *   user id and timestamp from the row.
 * - `user:<id>` -> the login comes from the matching
 *   `login:` row for that user (resolveLoginByUserId); a
 *   `user:` row with no `login:` row cannot be reconstructed
 *   and reads as absent.
 * - `migrated:<old>` -> the old id comes from the key, the
 *   new id and timestamp from the row.
 *
 * Writes go to D1 only. The record functions check for a
 * conflicting record before they write (the alias layer's
 * conflict guards), so the store's upsert never silently
 * re-points a live record through this adapter. Reads of a
 * key the adapter does not own return null; writes to one
 * throw (fail-closed, so a caller wiring the wrong key space
 * surfaces immediately instead of scattering rows).
 *
 * Legacy rows: alias rows written before this slice live in
 * the DO and are NOT read by this adapter (zero data
 * migration). The admin stale-identity cleanup still lists
 * and deletes those DO rows through its own DO-backed kv;
 * the login flow reads only D1 aliases from here on.
 */
import type { D1LoginAliasStore } from "../../../data/d1SessionAdapter";
import { IAAA_ALIAS_KEY_PREFIX } from "../core/identity/iaaaMigration";
import type { KvLike } from "../ports/kvResilience";

const LOGIN_PREFIX = `${IAAA_ALIAS_KEY_PREFIX}login:`;
const USER_PREFIX = `${IAAA_ALIAS_KEY_PREFIX}user:`;
const MIGRATED_PREFIX = `${IAAA_ALIAS_KEY_PREFIX}migrated:`;

function isAliasKey(key: string): boolean {
  return key.startsWith(IAAA_ALIAS_KEY_PREFIX);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * The `iaaa-alias:` key space as a KvLike over the D1 alias
 * store. The only writer of alias rows in the login flow;
 * the only reader the login flow consults.
 */
export function createD1AliasKv(aliasStore: D1LoginAliasStore): KvLike {
  const kv: KvLike = {
    async get(key: string): Promise<string | null> {
      if (!isAliasKey(key)) return null;
      if (key.startsWith(MIGRATED_PREFIX)) {
        const row = await aliasStore.get(key);
        if (!row) return null;
        return JSON.stringify({
          oldInternalUserId: key.slice(MIGRATED_PREFIX.length),
          newInternalUserId: row.internalUserId,
          migratedAtMs: row.createdAtMs,
          source: "stable-id-migration",
        });
      }
      if (key.startsWith(LOGIN_PREFIX)) {
        const row = await aliasStore.get(key);
        if (!row) return null;
        return JSON.stringify({
          githubLogin: key.slice(LOGIN_PREFIX.length),
          internalUserId: row.internalUserId,
          recordedAtMs: row.createdAtMs,
          source: "wired-login",
        });
      }
      if (key.startsWith(USER_PREFIX)) {
        const row = await aliasStore.get(key);
        if (!row) return null;
        const login = await aliasStore.resolveLoginByUserId(row.internalUserId);
        if (login === null) return null;
        return JSON.stringify({
          githubLogin: login,
          internalUserId: row.internalUserId,
          recordedAtMs: row.createdAtMs,
          source: "wired-login",
        });
      }
      return null;
    },

    async put(key: string, value: string): Promise<void> {
      if (!isAliasKey(key)) {
        throw new Error(
          `D1 alias kv cannot write non-alias key ${key}: alias rows live under ${IAAA_ALIAS_KEY_PREFIX}`,
        );
      }
      const parsed = parseRecord(value);
      if (key.startsWith(MIGRATED_PREFIX)) {
        if (
          !parsed ||
          !isNonEmptyString(parsed.newInternalUserId) ||
          typeof parsed.migratedAtMs !== "number"
        ) {
          throw new Error(
            `D1 alias kv cannot write ${key}: value is not an id-migration record`,
          );
        }
        await aliasStore.record({
          aliasKey: key,
          internalUserId: parsed.newInternalUserId,
          kind: "migrated",
          createdAtMs: parsed.migratedAtMs,
        });
        return;
      }
      if (
        !parsed ||
        !isNonEmptyString(parsed.internalUserId) ||
        typeof parsed.recordedAtMs !== "number"
      ) {
        throw new Error(
          `D1 alias kv cannot write ${key}: value is not a login-alias record`,
        );
      }
      const kind = key.startsWith(LOGIN_PREFIX)
        ? "login"
        : key.startsWith(USER_PREFIX)
          ? "user"
          : null;
      if (kind === null) {
        throw new Error(
          `D1 alias kv cannot write ${key}: unknown alias key shape`,
        );
      }
      await aliasStore.record({
        aliasKey: key,
        internalUserId: parsed.internalUserId,
        kind,
        createdAtMs: parsed.recordedAtMs,
      });
    },

    async delete(key: string): Promise<void> {
      if (!isAliasKey(key)) {
        throw new Error(
          `D1 alias kv cannot delete non-alias key ${key}: alias rows live under ${IAAA_ALIAS_KEY_PREFIX}`,
        );
      }
      await aliasStore.delete(key);
    },

    async putIfAbsent(key: string, value: string): Promise<boolean> {
      // Best-effort only: D1 has no compare-and-swap here, so
      // two concurrent callers can both observe "absent". No
      // alias operation uses putIfAbsent (the record functions
      // check-then-write with their own conflict guards); this
      // exists so the KvLike shape is complete for callers that
      // route through it.
      if ((await kv.get(key)) !== null) return false;
      await kv.put(key, value);
      return true;
    },
  };
  return kv;
}

/**
 * Route a KvLike by key prefix: `iaaa-alias:` keys go to
 * the D1 alias kv, everything else to the fallback kv. The
 * login flow's post-login work shares one kv between alias
 * rows (D1 now) and genesis markers (still DO-backed until
 * the Memberships slice moves them) — the routing keeps the
 * two key spaces on their own stores with no split-brain in
 * either.
 */
export function createAliasRoutingKv(
  aliasKv: KvLike,
  fallbackKv: KvLike,
): KvLike {
  const route = (key: string): KvLike =>
    isAliasKey(key) ? aliasKv : fallbackKv;
  return {
    get: (key) => route(key).get(key),
    put: (key, value, options) => route(key).put(key, value, options),
    delete: (key) => route(key).delete(key),
    putIfAbsent: async (key, value) => {
      const target = route(key);
      if (typeof target.putIfAbsent === "function") {
        return target.putIfAbsent(key, value);
      }
      if ((await target.get(key)) !== null) return false;
      await target.put(key, value);
      return true;
    },
  };
}
