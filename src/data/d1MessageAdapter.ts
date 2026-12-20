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
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masMessages } from "./drizzleSchema";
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
  const rows = await db
    .select()
    .from(masMessages)
    .where(
      and(
        eq(masMessages.sessionId, sessionId),
        ne(masMessages.agent, ACTOR_SESSION_AGENT),
      ),
    )
    .orderBy(desc(masMessages.createdAt), desc(sql`rowid`))
    .limit(limit);
  return rows as unknown as MessageRecord[];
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
      const rows = await db
        .select({ content: masMessages.content })
        .from(masMessages)
        .where(actorRows)
        .orderBy(sql`rowid`);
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
      if (!ids?.length) return;
      await db
        .delete(masMessages)
        .where(
          and(
            actorRows,
            inArray(
              masMessages.id,
              ids.map((id) => actorRowId(sessionId, id)),
            ),
          ),
        );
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
