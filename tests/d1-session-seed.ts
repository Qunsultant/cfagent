/**
 * Test-only: seed a D1 session row under a CHOSEN id (#6989).
 *
 * Sessions live on D1 now, so tests that used to seed("sessions", id, data)
 * into the DO fake (tests/fake-session-store.ts) must seed here instead:
 * getSession reads D1, and the DO fake's session rows are never read.
 * The row is built with the production sessionToRow mapping, so the
 * column shape cannot drift from the store's.
 *
 * Partial payloads are normalized the way a real login would fill them:
 * createdAt defaults to now (a missing createdAt reads back as null
 * through rowToSessionData, so an undefaulted seed would be invisible);
 * githubAvatar/githubName default to "" / the login. Every other field
 * the test passes (internalUserId, providerIssuer, authTimeMs, …) is
 * preserved inside the stored session JSON.
 */
import {
  createD1SessionDb,
  createD1SessionDb,
  D1LoginAliasStore,
  ensureIaaaSessionsSchema,
  sessionToRow,
} from "../src/data/d1SessionAdapter";
import { iaaaSessions } from "../src/data/drizzleSchema";
import { deriveInternalUserId } from "../src/security/identityBinding";
import type { SessionData } from "../src/types";

export async function seedD1LoginAlias(d1: D1Database, login: string): Promise<void> {
  const internalUserId = await deriveInternalUserId("test-fixture", login);
  await new D1LoginAliasStore(createD1SessionDb(d1)).record({
    aliasKey: `iaaa-alias:login:${login}`,
    internalUserId,
    kind: "login",
    createdAtMs: Date.now(),
  });
}

export async function seedD1Session(
  d1: D1Database,
  sessionId: string,
  data: { githubLogin: string; createdAt?: number; [key: string]: unknown },
): Promise<void> {
  const db = createD1SessionDb(d1);
  await ensureIaaaSessionsSchema(db);
  const full = {
    githubAvatar: "",
    githubName: data.githubLogin,
    ...data,
    createdAt:
      typeof data.createdAt === "number" && Number.isFinite(data.createdAt)
        ? data.createdAt
        : Date.now(),
  } as unknown as SessionData;
  await db.insert(iaaaSessions).values(sessionToRow(sessionId, full));
}
