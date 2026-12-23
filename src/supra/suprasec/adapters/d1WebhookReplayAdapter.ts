/**
 * src/data/d1WebhookReplayAdapter.ts — issue #7980 (#7456
 * PR3): the D1 implementation of AsyncWebhookReplayPort
 * over webhook_replay_nonces (id field = nonce), binding
 * the generic D1 repository engine to the family's drizzle
 * table. Claims become fleet-wide: one shared nonce table,
 * so a nonce claimed on any instance is claimed everywhere
 * (the DO leg claimed per receiving instance).
 */
import { webhookReplayNonces } from "../../../data/drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "../../../data/d1RepositoryAdapter";
import type { AsyncWebhookReplayPort } from "../ports/webhookReplayPorts";
import type { WebhookReplayNonce } from "../../../types";

export class D1WebhookReplayAdapter
  extends D1RepositoryAdapter<WebhookReplayNonce>
  implements AsyncWebhookReplayPort
{
  constructor(db: D1RepositoryDb) {
    super(db, {
      tableName: "webhook_replay_nonces",
      table: webhookReplayNonces,
      idField: "nonce",
    });
  }
}
