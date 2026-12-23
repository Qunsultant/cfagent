/**
 * src/data/webhookReplayPorts.ts — #2345 (#1976 step 3a, ADR
 * 0022 D-A): the webhook_replay_nonces port (id field =
 * nonce). DO residency (D-0 (a),(b),(e)): replay claims are
 * claimed against the receiving instance's storage (#143).
 *
 * #CDO-mha7
 */
import type { WebhookReplayNonce } from "../../../types";
import type { RepositoryPort } from "../../../data/repositoryPorts";

export interface WebhookReplayPort
  extends RepositoryPort<WebhookReplayNonce> {}

/**
 * Issue #7980 (#7456 PR3) — the async (D1) mirror of
 * WebhookReplayPort. Implemented by D1WebhookReplayAdapter
 * over webhook_replay_nonces in D1. Replay claims become
 * fleet-wide (one shared nonce table), which is the point:
 * a nonce claimed on any instance is claimed everywhere.
 */
import type { AsyncFullRepositoryPort } from "../../../data/repositoryPorts";

export interface AsyncWebhookReplayPort
  extends AsyncFullRepositoryPort<WebhookReplayNonce> {}
