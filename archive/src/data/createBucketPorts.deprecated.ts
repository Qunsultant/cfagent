/**
 * @deprecated (#7385) — DO NOT IMPORT. Superseded by src/data/bucketPorts.ts.
 * Frozen per the gitops section 22 deprecation lifecycle: deterministic
 * ownership extracted to the successor, zero callers both ways, archived
 * out of the source tree. Deletion from archive/ needs a Policy Gate
 * amendment.
 */

/**
 * Issue #2436 (#1976 step 5e) — composition root for the
 * residual bucket family + ClaimPort. This is the ONLY
 * module that maps a host's storage handles to the family's
 * production implementation: consumers import this helper
 * and the port types, never a funnel client for these
 * buckets.
 *
 * Issue #7195 (#6803 DO-exit): the CLAIM moved to D1.
 * `createBucketPorts(env)` composes the family's `claims`
 * from the D1 ClaimPort (src/data/d1ClaimAdapter.ts,
 * migration 0113 `iaaa_claims`) and the bucket Kvs from
 * the DO (the residual families' records still live in
 * the SessionStore DO). The D1ClaimPort owns consume AND
 * release over iaaa_claims — the DO family's release
 * (kvFor.delete) would delete from the DO bucket, not the
 * D1 claims table, so the family's claims are replaced
 * wholesale, not just its consume. An unbound AGENT_DB
 * fails closed through the port's own "unavailable"
 * outcome (consume → "unavailable", release → no-op) —
 * the ClaimPort contract's store-unreachable outcome, the
 * same shape the DO backend returns when its namespace is
 * unbound. `createBucketPortsFromNamespace` (the DO test
 * seam) and `createInMemoryBucketPorts` are unchanged.
 *
 * The root is the family's funnel composition site: it
 * builds the per-bucket KvLikes and the raw consume sender
 * via createStoreKv / createStoreSender, all over the SAME
 * SessionStore instance the flag-off factories use, with
 * `legacyFallback: false` declared. Flag selection lives in
 * the façades (apiKeys' apiKeyStore, serviceTokens'
 * serviceTokenStore, draftOwners' register/resolve,
 * agenticPayments' claim/release, intake's link store
 * factory, etradeOAuth's renewal claim), which call this
 * root only when BUCKET_PORTS_ENABLED is on
 * (isBucketPortsEnabled in bucketPorts.ts, #1169 semantics).
 *
 * This module is SERVER-ONLY in effect (it wires the DO
 * adapter); client-reachable modules must import the port
 * TYPES from bucketPorts.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import {
  createStoreKv,
  createStoreSender,
  type DoNamespaceLike,
} from "./durableKv";
import type { KvLike } from "../security/kvResilience";
import type { Env } from "../types";
import type { BucketFamilyBackend } from "./bucketFamilyKvImpl";
import { DoBucketFamilyAdapter } from "./doBucketFamilyAdapter";
import {
  InMemoryBucketFamilyAdapter,
  type InMemoryBucketFamilyOptions,
} from "./inMemoryBucketFamilyAdapter";
import { createD1ClaimDb, createD1ClaimPort, type D1ClaimPort } from "./d1ClaimAdapter";
import type { BucketFamilyPorts, ClaimPort } from "./bucketPorts";

export type { BucketFamilyPorts };
export { isBucketPortsEnabled } from "./bucketPorts";

function doFamily(
  namespace: DoNamespaceLike | null | undefined,
): BucketFamilyPorts {
  const kvCache = new Map<string, KvLike>();
  const backend: BucketFamilyBackend = {
    kvFor: (bucket) => {
      let kv = kvCache.get(bucket);
      if (!kv) {
        kv = createStoreKv({
          namespace,
          namespaceName: bucket,
          legacyFallback: false,
        });
        kvCache.set(bucket, kv);
      }
      return kv;
    },
    consume: async (bucket, key, value, ttlSeconds) => {
      const send = createStoreSender(namespace, bucket, "kv");
      const reply = await send({
        op: "consume",
        ns: bucket,
        key,
        value,
        ttl: ttlSeconds,
      });
      return reply && typeof reply.consumed === "boolean"
        ? reply.consumed
        : null;
    },
  };
  return new DoBucketFamilyAdapter(backend);
}

/** The store-unreachable ClaimPort: consume → "unavailable", release → no-op. */
const UNAVAILABLE_CLAIM_PORT: ClaimPort = {
  async consume() {
    return "unavailable";
  },
  async release() {
    // No-op: no claim store exists to release from.
  },
};

/** Compose the D1 ClaimPort from an env, or the unreachable port when AGENT_DB is unbound. */
function claimPortFromEnv(env: Env): ClaimPort {
  return d1ClaimPortFromEnv(env) ?? UNAVAILABLE_CLAIM_PORT;
}

/**
 * The concrete D1 ClaimPort for an env (null when AGENT_DB
 * is unbound). Exported for callers that read a claim's
 * value (draft-owner resolution reads the owner the
 * registration claimed) — the ClaimPort interface is the
 * atomic-consume contract and carries no read.
 */
export function d1ClaimPortFromEnv(env: Env): D1ClaimPort | null {
  if (!env.AGENT_DB) return null;
  return createD1ClaimPort(createD1ClaimDb(env.AGENT_DB));
}

/**
 * Compose the family over an env: claims on D1, bucket Kvs on
 * the DO. The DO family's `claims` (the DO consume op) is
 * intentionally discarded — the D1 claim replaces it; the
 * family's `bucketKv` dispatch is reused for the residual
 * families' records, which still live in the SessionStore DO.
 */
export function createBucketPorts(env: Env): BucketFamilyPorts {
  const namespace = env.SESSION_STORE as unknown as
    | DoNamespaceLike
    | undefined;
  const doPorts = doFamily(namespace);
  return {
    claims: claimPortFromEnv(env),
    bucketKv: (family) => doPorts.bucketKv(family),
    legacyFallback: false,
  };
}

/** Compose the family over a DO namespace directly (test seams / fakes). */
export function createBucketPortsFromNamespace(
  namespace: DoNamespaceLike | null | undefined,
): BucketFamilyPorts {
  return doFamily(namespace);
}

/** Compose the in-memory family (conformance / test doubles). */
export function createInMemoryBucketPorts(
  options: InMemoryBucketFamilyOptions = {},
): BucketFamilyPorts {
  return new InMemoryBucketFamilyAdapter(options);
}
