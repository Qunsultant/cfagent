/**
 * Issue #7385 (#7384 absorbed, #6803) — data-lifecycle store
 * composition, extracted from dataLifecycle.ts on touch
 * (split-on-touch: the handler file is oversized; the store
 * composition it touched moves to its own module).
 *
 * Every store here is deterministic SupraSec state on D1.
 * There is no SessionStore agent, no Durable Object, and no
 * DO-shaped fallback anywhere in this composition:
 *
 * - identity listings (memberships, bindings, aliases,
 *   sessions) read the D1 families that own them through
 *   listSessionFamilyEntries, so values are reconstructed
 *   from the system of record;
 * - genesis-marker listings read `iaaa_genesis_markers`
 *   through the kvWipe builder's D1 routing;
 * - writes go through the D1 family kv, which routes each
 *   key space to its owning D1 family and fails closed on a
 *   key space it does not own;
 * - deletes route by key shape through the kvWipe builder,
 *   including binding rows by (user, issuer);
 * - broker-token listings/deletes read `iaaa_broker_tokens`.
 *
 * Injected test seams are preserved without creating a
 * production fallback: when a test injects `kv`, the KV
 * membership/binding stores over that fake remain available
 * to that test only. Production (no injected kv) always
 * composes the D1 stores, and an unbound AGENT_DB throws as
 * a configuration error instead of degrading to a DO.
 */
import { createKvWipeStores } from "./kvWipe";
import {
  listSessionFamilyEntries,
  wiredMembershipStore,
} from "../../../security/session";
import { createD1FamilyKvForEnv } from "../../../security/d1GenesisMarkerKv";
import { createKvMembershipStore } from "../../../security/iaaaMembershipStore";
import {
  createKvBindingStore,
  createWiredBindingStore,
} from "../../../security/iaaaLogin";
import type { MembershipStore } from "../../../security/authorization";
import type { IdentityBindingStore } from "../../../security/identityBinding";
import type { KvLike } from "../../../security/kvResilience";
import type { Env } from "../../../types";

/** List/get/put/delete seams over the D1 identity families. */
export interface DataLifecycleKvStores {
  listSessions(
    prefix: string,
  ): Promise<Array<{ key: string; value: string }> | null>;
  getSessionKey(key: string): Promise<string | null>;
  putSessionKey(key: string, value: string): Promise<void>;
  deleteSessionKey(key: string): Promise<void>;
  listEtrade(prefix: string): Promise<Array<{ key: string }> | null>;
  deleteEtradeKey(key: string): Promise<void>;
}

const SESSION_FAMILY_PREFIXES = [
  "iaaa-membership:",
  "iaaa-binding:",
  "iaaa-alias:",
] as const;

/**
 * Production stores composition over D1. Supported listing
 * prefixes are answered by the owning D1 family; an unknown
 * prefix (including the retired audit-segment prefix) is
 * unavailable (null), never a pretend listing of a deleted
 * Durable Object. An unbound AGENT_DB is likewise
 * unavailable, so clean-state rows fail honestly and claim
 * no count.
 */
export function createDataLifecycleKvStores(
  env: Env,
): DataLifecycleKvStores {
  const base = createKvWipeStores(env);
  return {
    listSessions: async (prefix) => {
      if (!env.AGENT_DB) return null;
      if (
        prefix === "" ||
        SESSION_FAMILY_PREFIXES.some((p) => prefix.startsWith(p))
      ) {
        return listSessionFamilyEntries(env, prefix);
      }
      if (prefix.startsWith("iaaa-bootstrap:platform-genesis:")) {
        const keys = await base.listSessions(prefix);
        if (keys === null) return null;
        const familyKv = createD1FamilyKvForEnv(env);
        const entries: Array<{ key: string; value: string }> = [];
        for (const { key } of keys) {
          const value = await familyKv.get(key);
          if (value !== null) entries.push({ key, value });
        }
        return entries;
      }
      return null;
    },
    getSessionKey: (key) => base.getSessionKey(key),
    putSessionKey: async (key, value) => {
      await createD1FamilyKvForEnv(env).put(key, value);
    },
    deleteSessionKey: (key) => base.deleteSessionKey(key),
    listEtrade: (prefix) => base.listEtrade(prefix),
    deleteEtradeKey: (key) => base.deleteEtradeKey(key),
  };
}

/**
 * The identity kv for data-lifecycle: the injected test fake
 * when present, otherwise the D1 family kv. Production has
 * no other composition.
 */
export function resolveDataLifecycleKv(
  env: Env,
  injected?: KvLike,
): KvLike {
  return injected ?? createD1FamilyKvForEnv(env);
}

/**
 * Membership store: injected store wins; an injected kv
 * (test seam) keeps the KV membership store over that fake;
 * production reads D1 memberships.
 */
export function resolveDataLifecycleMembershipStore(
  env: Env,
  injectedStore: MembershipStore | undefined,
  injectedKv: KvLike | undefined,
): MembershipStore {
  if (injectedStore) return injectedStore;
  if (injectedKv) return createKvMembershipStore(injectedKv);
  return wiredMembershipStore(env);
}

/**
 * Identity binding store: an injected kv (test seam) keeps
 * the KV binding store over that fake; production reads D1
 * bindings. The D1 family kv deliberately does not route
 * `iaaa-binding:` keys, so production must not build a KV
 * binding store over it.
 */
export function resolveDataLifecycleBindingStore(
  env: Env,
  injectedKv: KvLike | undefined,
): IdentityBindingStore {
  if (injectedKv) return createKvBindingStore(injectedKv);
  return createWiredBindingStore(env);
}
