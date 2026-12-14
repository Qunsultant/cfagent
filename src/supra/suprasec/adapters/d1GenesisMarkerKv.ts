/**
 * Issue #7036 (#6803 Memberships family) — the platform-genesis
 * marker key space over D1.
 *
 * The genesis flow (runPlatformGenesis in iaaaGithubEndToEnd.ts,
 * performGenesis in dataLifecycle.ts) reads and writes its
 * markers through a KvLike keyed by
 * `iaaa-bootstrap:platform-genesis:` keys: one global key per
 * tenant (`...:<tenant>`, the legacy global-once mode) and one
 * per-identity key (`...:<tenant>:<internalUserId>`). This module
 * adapts that key space onto the D1 genesis-marker store
 * (D1GenesisMarkerStore over iaaa_genesis_markers), so genesis
 * claims land in D1 and never touch the SessionQuota DO.
 *
 * The D1 row holds the claim (tenant, identity, grantedTo,
 * roles, claimed time); the adapter reconstructs the JSON
 * marker value the genesis flow expects
 * ({grantedTo, tenantId, atMs}) from the row and the key:
 * - `...:<tenant>` (global) -> the row under the
 *   "__global__" sentinel internal_user_id; grantedTo comes
 *   from the row's granted_to column.
 * - `...:<tenant>:<user>` -> the row for (tenant, user);
 *   grantedTo is the key's user (and the row's granted_to).
 *
 * The claim is atomic, unlike the alias kv's best-effort
 * putIfAbsent: claim() is a single INSERT ... ON CONFLICT DO
 * NOTHING ... RETURNING statement, so exactly one concurrent
 * first-login wins (#1756). put() is the plain upsert for the
 * legacy (non-atomic) path and for operator repair.
 *
 * Writes go to D1 only. Reads of a key the adapter does not
 * own return null; writes to one throw (fail-closed, so a
 * caller wiring the wrong key space surfaces immediately
 * instead of scattering rows). Legacy rows: marker rows written
 * before this slice live in the DO and are NOT read by this
 * adapter (zero data migration) — the owner's identities
 * re-claim on first login after the move, and the DO markers
 * are inert once the login flow stops reading them.
 */
import {
  D1GenesisMarkerStore,
  D1MembershipStore,
  GENESIS_MARKER_GLOBAL_USER,
  createD1MembershipDb,
  createD1MembershipKv,
} from "../../../data/d1MembershipAdapter";
import {
  createD1ProposalsDb,
  createD1ProposalsKv,
} from "../../../data/d1ProposalsAdapter";
import {
  MAIL_SUPPRESSION_KEY_PREFIX,
  createD1MailSuppressionDb,
  createD1MailSuppressionKv,
} from "../../../data/d1MailSuppressionAdapter";
import {
  PRIVACY_PREFS_KEY_PREFIX,
  createD1PrivacyPreferencesDb,
  createD1PrivacyPreferencesKv,
} from "../../../data/d1PrivacyPreferencesAdapter";
import { IAAA_ALIAS_KEY_PREFIX } from "../core/identity/iaaaMigration";
import { IAAA_PLATFORM_GENESIS_KEY_PREFIX } from "../doors/iaaaGithubEndToEnd";
import { IAAA_MEMBERSHIP_KEY_PREFIX } from "../core/membership/iaaaMembershipStore";
import { createD1AliasKv } from "./d1AliasKv";
import { d1SessionFamilyPorts } from "../core/sessions/session";
import type { KvLike } from "../ports/kvResilience";
import type { Env } from "../../../types";

/**
 * Issue #7143 (#6803 Proposals family) — the five
 * proposals key spaces, routed to the D1 proposals kv.
 * The index keys (`iaaa-grant-proposal:index`,
 * `iaaa-access-request:index`) and the policy active key
 * (`iaaa-policy-proposal:active`) and the denial user index
 * (`iaaa-permission-deny:user:<uid>`) all start with their
 * family's record prefix, so one prefix check per family
 * routes the whole key space.
 */
const PROPOSALS_KEY_PREFIXES = [
  "iaaa-grant-proposal:",
  "iaaa-access-request:",
  "iaaa-bootstrap-proposal:",
  "iaaa-policy-proposal:",
  "iaaa-permission-deny:",
] as const;

function isProposalsKey(key: string): boolean {
  return PROPOSALS_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isGenesisKey(key: string): boolean {
  return key.startsWith(IAAA_PLATFORM_GENESIS_KEY_PREFIX);
}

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
 * Split a genesis marker key into its (tenant, identity) pair.
 * The remainder after the prefix is either `<tenant>` (the
 * legacy global-once marker — identity is the "__global__"
 * sentinel) or `<tenant>:<user>` (per-identity). The split is
 * at the FIRST colon: tenant ids carry no colon, while a
 * derived user id (`v1:` + hex) does, so everything after the
 * first colon is the user. Returns null for a malformed key
 * (empty tenant, or an empty user after the colon).
 */
function parseGenesisKey(
  key: string,
): { tenantId: string; internalUserId: string } | null {
  const remainder = key.slice(IAAA_PLATFORM_GENESIS_KEY_PREFIX.length);
  if (remainder === "") return null;
  const splitAt = remainder.indexOf(":");
  if (splitAt === -1) {
    return { tenantId: remainder, internalUserId: GENESIS_MARKER_GLOBAL_USER };
  }
  const tenantId = remainder.slice(0, splitAt);
  const internalUserId = remainder.slice(splitAt + 1);
  if (tenantId === "" || internalUserId === "") return null;
  return { tenantId, internalUserId };
}

/**
 * The `iaaa-bootstrap:platform-genesis:` key space as a KvLike
 * over the D1 genesis-marker store. The only writer of genesis
 * markers in the login / lifecycle flows; the only reader those
 * flows consult.
 */
export function createD1GenesisMarkerKv(
  markerStore: D1GenesisMarkerStore,
): KvLike {
  const kv: KvLike = {
    async get(key: string): Promise<string | null> {
      if (!isGenesisKey(key)) return null;
      const parsed = parseGenesisKey(key);
      if (!parsed) return null;
      const marker = await markerStore.get(parsed.tenantId, parsed.internalUserId);
      if (!marker) return null;
      return JSON.stringify({
        grantedTo: marker.grantedTo,
        tenantId: marker.tenantId,
        atMs: marker.claimedAtMs,
      });
    },

    async put(key: string, value: string): Promise<void> {
      if (!isGenesisKey(key)) {
        throw new Error(
          `D1 genesis marker kv cannot write non-genesis key ${key}: genesis markers live under ${IAAA_PLATFORM_GENESIS_KEY_PREFIX}`,
        );
      }
      const parsed = parseGenesisKey(key);
      const record = parseRecord(value);
      if (
        !parsed ||
        !record ||
        !isNonEmptyString(record.grantedTo) ||
        typeof record.atMs !== "number"
      ) {
        throw new Error(
          `D1 genesis marker kv cannot write ${key}: value is not a genesis marker record`,
        );
      }
      await markerStore.put({
        tenantId: parsed.tenantId,
        internalUserId: parsed.internalUserId,
        grantedTo: record.grantedTo as string,
        roles: ["platform-admin"],
        claimedAtMs: record.atMs as number,
      });
    },

    async delete(key: string): Promise<void> {
      if (!isGenesisKey(key)) {
        throw new Error(
          `D1 genesis marker kv cannot delete non-genesis key ${key}: genesis markers live under ${IAAA_PLATFORM_GENESIS_KEY_PREFIX}`,
        );
      }
      const parsed = parseGenesisKey(key);
      if (!parsed) {
        throw new Error(
          `D1 genesis marker kv cannot delete ${key}: malformed genesis marker key`,
        );
      }
      await markerStore.delete(parsed.tenantId, parsed.internalUserId);
    },

    async putIfAbsent(key: string, value: string): Promise<boolean> {
      // Atomic: the store's claim is one INSERT ... ON
      // CONFLICT DO NOTHING ... RETURNING statement, so exactly
      // one concurrent first-login wins (#1756). A malformed
      // key or value fails closed (false — the claim is lost,
      // never half-written).
      if (!isGenesisKey(key)) return false;
      const parsed = parseGenesisKey(key);
      const record = parseRecord(value);
      if (
        !parsed ||
        !record ||
        !isNonEmptyString(record.grantedTo) ||
        typeof record.atMs !== "number"
      ) {
        return false;
      }
      return markerStore.claim({
        tenantId: parsed.tenantId,
        internalUserId: parsed.internalUserId,
        grantedTo: record.grantedTo as string,
        roles: ["platform-admin"],
        claimedAtMs: record.atMs as number,
      });
    },
  };
  return kv;
}

/**
 * Route a KvLike by key prefix across the D1 key spaces:
 * `iaaa-alias:` keys go to the D1 alias kv, genesis-marker
 * keys go to the D1 genesis kv, membership keys go to the
 * D1 membership kv when one is given (#7036), proposals
 * keys go to the D1 proposals kv when one is given (#7143),
 * mail-suppression keys go to the D1 mail-suppression kv
 * when one is given (#7380), privacy-prefs keys go to the
 * D1 privacy-preferences kv when one is given (#7381), and
 * everything else goes to the fallback kv when one is
 * supplied. With no fallback, a non-D1 key reads as absent
 * (get -> null) and writes fail closed (put / delete /
 * putIfAbsent throw) — the post-login flow's kv carries only
 * alias + genesis + membership keys, so an unknown key there
 * is a wiring error, not a DO read.
 */
export function createD1FamilyKv(
  aliasKv: KvLike,
  genesisKv: KvLike,
  membershipKv?: KvLike,
  fallbackKv?: KvLike,
  proposalsKv?: KvLike,
  mailSuppressionKv?: KvLike,
  privacyPreferencesKv?: KvLike,
): KvLike {
  const route = (key: string): KvLike | null => {
    if (isAliasKey(key)) return aliasKv;
    if (isGenesisKey(key)) return genesisKv;
    if (key.startsWith(IAAA_MEMBERSHIP_KEY_PREFIX)) {
      // A membership key with no membership kv falls through
      // to the fallback (or the fail-closed throw below) — it
      // must never silently land on the DO when D1 owns it.
      return membershipKv ?? fallbackKv ?? null;
    }
    if (isProposalsKey(key)) {
      // A proposals key with no proposals kv falls through
      // to the fallback (or the fail-closed throw below) — it
      // must never silently land on the DO when D1 owns it.
      return proposalsKv ?? fallbackKv ?? null;
    }
    if (key.startsWith(MAIL_SUPPRESSION_KEY_PREFIX)) {
      // A mail-suppression key with no suppression kv falls
      // through to the fallback (or the fail-closed throw
      // below) — it must never silently land on the DO when
      // D1 owns it.
      return mailSuppressionKv ?? fallbackKv ?? null;
    }
    if (key.startsWith(PRIVACY_PREFS_KEY_PREFIX)) {
      // A privacy-prefs key with no prefs kv falls through
      // to the fallback (or the fail-closed throw below) — it
      // must never silently land on the DO when D1 owns it.
      return privacyPreferencesKv ?? fallbackKv ?? null;
    }
    return fallbackKv ?? null;
  };
  const noRouteError = (key: string, op: string): Error =>
    new Error(
      `D1 family kv cannot ${op} non-D1 key ${key}: only ${IAAA_ALIAS_KEY_PREFIX}, ${IAAA_PLATFORM_GENESIS_KEY_PREFIX}, ${IAAA_MEMBERSHIP_KEY_PREFIX}, ${MAIL_SUPPRESSION_KEY_PREFIX}, ${PRIVACY_PREFS_KEY_PREFIX} and the proposals key spaces live on D1`,
    );
  return {
    get: (key) => {
      const target = route(key);
      if (!target) return Promise.resolve(null);
      return target.get(key);
    },
    put: (key, value, options) => {
      const target = route(key);
      if (!target) return Promise.reject(noRouteError(key, "write"));
      return target.put(key, value, options);
    },
    delete: (key) => {
      const target = route(key);
      if (!target) return Promise.reject(noRouteError(key, "delete"));
      return target.delete(key);
    },
    putIfAbsent: async (key, value) => {
      const target = route(key);
      if (!target) return Promise.reject(noRouteError(key, "claim"));
      if (typeof target.putIfAbsent === "function") {
        return target.putIfAbsent(key, value);
      }
      if ((await target.get(key)) !== null) return false;
      await target.put(key, value);
      return true;
    },
  };
}

/**
 * Compose the D1 family kv for an env from its D1 family
 * ports (alias + genesis + membership + proposals kvs),
 * with an optional fallback kv for key spaces that have
 * not moved yet. Throws when AGENT_DB is unbound (a
 * configuration error) — callers that must degrade instead
 * of throwing build it lazily and fall back (kvWipe,
 * dataLifecycle).
 */
export function createD1FamilyKvForEnv(env: Env, fallbackKv?: KvLike): KvLike {
  const ports = d1SessionFamilyPorts(env);
  const d1 = env.AGENT_DB;
  if (!d1) throw new Error("D1 membership storage requires AGENT_DB.");
  const membershipDb = createD1MembershipDb(d1);
  return createD1FamilyKv(
    createD1AliasKv(ports.aliases),
    createD1GenesisMarkerKv(new D1GenesisMarkerStore(membershipDb)),
    createD1MembershipKv(new D1MembershipStore(membershipDb)),
    fallbackKv,
    createD1ProposalsKv(createD1ProposalsDb(d1)),
    createD1MailSuppressionKv(createD1MailSuppressionDb(d1)),
    createD1PrivacyPreferencesKv(createD1PrivacyPreferencesDb(d1)),
  );
}
