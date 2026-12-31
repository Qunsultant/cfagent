/** @deprecated superseded-by: src/supra/supraque/adapters/d1MessageAdapter.ts (#7665 residency slice 3; consumers import @supra/que; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7977 (parent #7456) — transcripts/session on D1.
 *
 * The one D1 home for chat transcripts and the message log is the
 * existing `mas_messages` table (Drizzle `masMessages`, baseline
 * migration; retention already prunes it via d1RetentionAdapters).
 * This adapter is the verified-missing writer/reader: before it,
 * the Orchestrator kept the actor transcript in DO KV
 * (actor:session:*) and the message log in DO mas_messages.
 *
 * Two streams share the table, separated by the `agent` column:
 *  - message log rows: agent = the recording agent, content = text
 *    (the exact row recordMessage used to write to the DO);
 *  - actor transcript rows: agent = ACTOR_SESSION_AGENT, content =
 *    the UiChatMessage as JSON, id session-prefixed so message ids
 *    cannot collide across sessions. Upsert-by-id preserves the
 *    first-insert rowid, so transcript order is insertion order
 *    (Think saveMessages semantics, as ActorSessionQuota had).
 *
 * Every operation is scoped by sessionId (the Orchestrator instance
 * key, itself derived from the authenticated route identity).
 * Fail closed: composing from env without AGENT_DB throws — there
 * is no DO fallback and no in-memory fallback in production.
 */
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masMessages } from "./drizzleSchema";
import { DML_CATALOGUE } from "./schemaComponent/dmlCatalogue";
import { executeDmlSql } from "./schemaComponent/dmlExecutor";
import {
  legacyRowToSessionMessage,
  type ActorSessionPort,
  type LegacyChatRow,
  type UiChatMessage,
} from "../actors/actorPorts";
import type { MessageRecord } from "../types";
import { BusinessError } from "../outcomes/outcomeAspects";

export const ACTOR_SESSION_AGENT = "actor-session";

export type MessageD1Db = DrizzleD1Database<{
  masMessages: typeof masMessages;
}>;

export function createD1MessageDb(d1: D1Database): MessageD1Db {
  return createDrizzleD1Db(d1, { schema: { masMessages } });
}

/** Fail-closed composition: unbound AGENT_DB is an error, never a fallback. */
export function requireMessageDb(env: { AGENT_DB?: unknown }): MessageD1Db {
  const d1 = env?.AGENT_DB as D1Database | undefined;
  if (!d1 || typeof (d1 as D1Database).prepare !== "function") {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
      reason: "transcript/message service requires AGENT_DB D1 binding, fail closed, no DO fallback (#7977)",
    });
  }
  return createD1MessageDb(d1);
}

/** Append one message-log row (the former DO recordMessage write). */
export async function recordMessageD1(
  db: MessageD1Db,
  record: MessageRecord,
): Promise<void> {
  await db.insert(masMessages).values({
    id: record.id,
    sessionId: record.sessionId,
    role: record.role,
    content: record.content,
    agent: record.agent,
    createdAt: record.createdAt,
  });
}

/** Message-log history for one session, newest first (NLQ history read). */
export async function listMessagesBySessionD1(
  db: MessageD1Db,
  sessionId: string,
  limit: number,
): Promise<MessageRecord[]> {
  // Rowid tie-break lives in the DML catalogue (#4384 pin: no
  // raw sql templates in src/data/d1*.ts).
  const rows = (await executeDmlSql(
    DML_CATALOGUE,
    db,
    "dml.d1.mas_messages.read_history",
    { sessionId, agent: ACTOR_SESSION_AGENT, limit },
  )) as Array<{
    id: string;
    session_id: string;
    role: string;
    content: string;
    agent: string;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    agent: row.agent,
    createdAt: row.created_at,
  })) as unknown as MessageRecord[];
}

/** Purge every row of one session, both streams; returns rows removed. */
export async function deleteMessagesBySessionD1(
  db: MessageD1Db,
  sessionId: string,
): Promise<number> {
  const result = await db
    .delete(masMessages)
    .where(eq(masMessages.sessionId, sessionId))
    .run();
  return Number(
    (result as { meta?: { changes?: number } })?.meta?.changes ?? 0,
  );
}

const actorRowId = (sessionId: string, messageId: string): string =>
  `${sessionId}:${messageId}`;

/**
 * ActorSessionPort over D1 mas_messages for one session. Replaces
 * the DO-KV ActorSessionQuota composition in the Orchestrator;
 * the port contract and upsert semantics are unchanged.
 */
export function createD1ActorSession(
  db: MessageD1Db,
  sessionId: string,
): ActorSessionPort {
  const actorRows = and(
    eq(masMessages.sessionId, sessionId),
    eq(masMessages.agent, ACTOR_SESSION_AGENT),
  );
  const session: ActorSessionPort = {
    async getMessages(): Promise<UiChatMessage[]> {
      const rows = (await executeDmlSql(
        DML_CATALOGUE,
        db,
        "dml.d1.mas_messages.read_actor_transcript",
        { sessionId, agent: ACTOR_SESSION_AGENT },
      )) as Array<{ content: string }>;
      const out: UiChatMessage[] = [];
      for (const row of rows) {
        try {
          const msg = JSON.parse(row.content) as UiChatMessage;
          if (msg && typeof msg.id === "string") out.push(msg);
        } catch {
          // A corrupt transcript row is skipped, never served raw.
        }
      }
      return out;
    },
    async appendMessages(messages: UiChatMessage[]): Promise<void> {
      for (const msg of messages ?? []) {
        if (!msg || typeof msg.id !== "string") continue;
        await db
          .insert(masMessages)
          .values({
            id: actorRowId(sessionId, msg.id),
            sessionId,
            role: msg.role,
            content: JSON.stringify(msg),
            agent: ACTOR_SESSION_AGENT,
            createdAt: msg.createdAt ?? new Date().toISOString(),
          })
          .onConflictDoUpdate({
            target: masMessages.id,
            set: { role: msg.role, content: JSON.stringify(msg) },
          });
      }
    },
    async deleteMessages(ids: string[]): Promise<void> {
      // One row per statement (#7523: no unbounded bound id list;
      // D1 binds at most 100 parameters per statement).
      for (const id of ids ?? []) {
        await db
          .delete(masMessages)
          .where(
            and(actorRows, eq(masMessages.id, actorRowId(sessionId, id))),
          );
      }
    },
    async migrateLegacyRows(rows: LegacyChatRow[]): Promise<void> {
      await session.appendMessages(
        (rows ?? []).map(legacyRowToSessionMessage),
      );
    },
    async clear(): Promise<void> {
      await db.delete(masMessages).where(actorRows);
    },
  };
  return session;
}

/** Compose the actor session for one Orchestrator instance, fail-closed. */
export function createD1ActorSessionFromEnv(
  env: { AGENT_DB?: unknown },
  sessionId: string,
): ActorSessionPort {
  return createD1ActorSession(requireMessageDb(env), sessionId);
}
