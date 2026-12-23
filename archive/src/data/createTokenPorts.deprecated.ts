// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/createTokenPorts.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #2434 (#1976 step 5c) — composition root for the
 * OAuth token family. This is the ONLY module that maps a
 * host's storage handles to the family's production
 * implementation: consumers import this helper and the port
 * types, never a funnel client for this family's buckets.
 *
 * Issue #7385: TOKEN_PORTS_ENABLED and the DO composition
 * seam are removed — the façades' direct D1 composition is
 * the serving path; this root remains for the bucket
 * listing seam and the Public credential-reference factory.
 *
 * #7126 (#6803 Credentials family): the production
 * composition is D1, unconditionally — the etrade/public
 * buckets are the D1 broker adapter over `iaaa_broker_tokens`
 * (migration 0105, token sets encrypted at rest via the
 * #6819 seam), the etrade lister reads the same table, and
 * the alias lookup reads the D1 alias store (#7079 rides
 * with this slice). An unbound AGENT_DB is a configuration
 * error, never a DO fallback (#6989 precedent).
 *
 * The host services close over the env: environment
 * resolution is config/environment's resolveEnvironmentConfig
 * (the façade's own resolution, unchanged), and the alias
 * lookup reads the D1 alias store — exactly as the login
 * flow's aliasKv does.
 *
 * This module is SERVER-ONLY in effect (it wires the D1
 * adapter); client-reachable modules must import the port
 * TYPES from tokenPorts.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import { resolveEnvironmentConfig } from "../config/environment";
import {
  createD1BrokerKv,
  createD1CredentialDb,
  type D1BrokerTokenKvStore,
} from "./d1CredentialAdapter";
import { createD1SessionFamilyPorts } from "./d1SessionAdapter";
import { lookupLoginByUserId } from "@supra/sec/identity/iaaaMigration";
import { createD1AliasKv } from "@supra/sec/adapters/d1AliasKv";
import { createFieldEncryptionService } from "@supra/sec/crypto/fieldEncryption";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import type { Env } from "../types";
import { InMemoryTokenFamilyAdapter } from "./inMemoryTokenFamilyAdapter";
import type { TokenFamilyBackend } from "./tokenFamilyKvImpl";
import { createKvBackedTokenFamily } from "./tokenFamilyKvImpl";
import type { TokenFamilyHost, TokenFamilyPorts } from "./tokenPorts";

export type { TokenFamilyPorts };

/** Compose the family over an env's D1 database (#7126). */
export function createTokenPorts(env: Env): TokenFamilyPorts {
  if (!env.AGENT_DB) {
    throw new Error(
      "AGENT_DB is not bound: the Credentials family lives on D1 (#7126); " +
        "no DO fallback remains.",
    );
  }
  const broker = createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB),
    createFieldEncryptionService(env),
  );
  const backend: TokenFamilyBackend = {
    etradeKv: broker,
    publicKv: broker,
    listEtrade: (prefix) => broker.listEntries(prefix),
    bucketKv: (ns) => createTokenFamilyBucketKv(env, ns),
    host: {
      envName: (overrideEnv) =>
        resolveEnvironmentConfig(env, overrideEnv).adapterName,
      aliasLogin: async (internalUserId) => {
        try {
          return await lookupLoginByUserId(
            createD1AliasKv(createD1SessionFamilyPorts(env).aliases),
            internalUserId,
          );
        } catch {
          return null;
        }
      },
    },
  };
  return createKvBackedTokenFamily(backend);
}

/**
 * Issue #7126 — the per-call bucket factory for the Public
 * credential-reference seam (`sessionstore:<ns>:<key>`),
 * over D1. The broker table holds every credential bucket
 * (keys are self-prefixed, so one store serves them all);
 * a namespace outside the credential buckets
 * (public/etrade/ibkr) is refused fail-closed — a reference
 * naming it names a store this family does not own.
 */
export function createTokenFamilyBucketKv(env: Env, ns: string): KvLike {
  if (ns !== "public" && ns !== "etrade" && ns !== "ibkr") {
    throw new Error(
      `D1 token-family bucket cannot serve namespace "${ns}": credential buckets are public, etrade, ibkr`,
    );
  }
  if (!env.AGENT_DB) {
    throw new Error(
      "AGENT_DB is not bound: the Credentials family lives on D1 (#7126); " +
        "no DO fallback remains.",
    );
  }
  return createD1BrokerKv(
    createD1CredentialDb(env.AGENT_DB),
    createFieldEncryptionService(env),
  );
}

/** The D1 broker store behind a family's ports (listEntries). */
export type { D1BrokerTokenKvStore };

/** Compose the in-memory family (conformance / test doubles). */
export function createInMemoryTokenPorts(): TokenFamilyPorts {
  return new InMemoryTokenFamilyAdapter();
}
