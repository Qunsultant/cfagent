/**
 * Issue #7385 (#6803, SessionQuota deletion) — the named
 * ClaimPort, the one contract that survives the residual
 * bucket family.
 *
 * The residual families themselves are gone as a bucket
 * dispatch: API keys and service tokens live in their D1
 * tables, payments draft-owner/x402 claims and Slack link
 * codes live in `iaaa_claims` / `iaaa_slack_principal_links`,
 * and every façade composes its D1 store directly. There is
 * no SessionQuota bucket, no `BUCKET_PORTS_ENABLED` flag
 * (its rollback target was the deleted DO), and no generic
 * bucket KvLike dispatch left to resurrect one.
 *
 * THE CLAIM CONTRACT (Q-6, unchanged): `consume` has three
 * outcomes — "consumed" (this caller won), "duplicate" (a
 * live claim exists), and "unavailable" (the store could not
 * be reached). The outcomes are never collapsed: the x402
 * replay guard, the E*TRADE renewal single-flight lock, the
 * draft-owner registry, and Slack link codes each treat
 * duplicate and unavailable differently, and collapsing any
 * pair would silently rewrite a money- or safety-adjacent
 * decision. `release` is the claim's named inverse.
 *
 * Production composition is `claimPortFromEnv` in
 * src/data/d1ClaimAdapter.ts over D1 `iaaa_claims`,
 * unconditionally; an unbound AGENT_DB fails closed as
 * "unavailable", never as a Durable Object fallback.
 *
 * #CDO-mha7
 */

/**
 * The claim contract's three outcomes — never collapsed
 * (see the header).
 */
export type ClaimOutcome = "consumed" | "duplicate" | "unavailable";

/**
 * The buckets a claim may live in — a closed set. A claim in
 * any other bucket is a programming error, refused loud by
 * the implementation, never silently routed.
 */
export type ClaimBucket = "payments" | "slack_principal_links" | "etrade";

export const CLAIM_BUCKETS: readonly ClaimBucket[] = [
  "payments",
  "slack_principal_links",
  "etrade",
];

/**
 * The named ClaimPort (Q-6): the atomic `consume` claim and
 * its release, over D1 `iaaa_claims` — one insert performs
 * the check and the set, so two concurrent claimants cannot
 * both win.
 */
export interface ClaimPort {
  /**
   * Atomically claim `key` in `bucket` for `value`, with an
   * optional TTL (seconds). Returns exactly one of the three
   * outcomes; "unavailable" means the store could not be
   * reached and NO claim state is known — callers must not
   * treat it as "duplicate" or as a win.
   */
  consume(
    bucket: ClaimBucket,
    key: string,
    value: string,
    ttlSeconds?: number,
  ): Promise<ClaimOutcome>;
  /**
   * Release a claim (delete its record). The x402 path
   * releases when the downstream receipt write fails; the
   * renewal releases its lock when done. Releasing a key
   * that was never claimed is a no-op.
   */
  release(bucket: ClaimBucket, key: string): Promise<void>;
}

