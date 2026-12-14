// @vitest-environment node
/**
 * Issue #7381 (#7379, #6803) — privacy preferences off the
 * SessionQuota DO and onto D1: the privacy routes
 * (status / preferences / export / erasure) no longer read
 * `sessionQuota(env)`; the `privacy:prefs:<subject>` key
 * space lives in the new deterministic D1 table
 * `iaaa_privacy_preferences`.
 *
 * Contract under test (the re-point, not the privacy
 * handlers themselves — those are pinned by #1765):
 *  - Migration 0117 creates `iaaa_privacy_preferences` and
 *    the Drizzle schema agrees with its DDL (drift pin: if
 *    they drift, the migration wins and this test is the
 *    alarm).
 *  - The D1 prefs kv round-trips over D1 — set → read,
 *    overwrite → read, delete → absent, unknown subject →
 *    absent — and rejects a non-prefixed key and a
 *    malformed prefs record (fail closed).
 *  - `createD1FamilyKvForEnv` routes `privacy:prefs:` keys
 *    to D1; a key space with no D1 home still reads as
 *    absent and writes fail closed; an unbound AGENT_DB
 *    throws (fail closed, never a DO fallback).
 *  - The privacy route builds its kv lazily: an
 *    unauthenticated caller still gets the handlers' 401
 *    when AGENT_DB is unbound (auth-first, #7388) — the kv
 *    is never constructed for a caller with no session.
 */
import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import { MockD1Database } from "./mock-d1";
import {
  createD1PrivacyPreferencesDb,
  createD1PrivacyPreferencesKv,
  ensureIaaaPrivacyPreferencesSchema,
  PRIVACY_PREFS_KEY_PREFIX,
} from "../src/data/d1PrivacyPreferencesAdapter";
import {
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import { iaaaPrivacyPreferences } from "../src/data/drizzleSchema";
import { createD1FamilyKvForEnv } from "@supra/sec/adapters/d1GenesisMarkerKv";
import { handlePrivacyRoutes } from "../src/server/routes/privacy";
import type { Env } from "../src/types";

const SUBJECT = "v1:7381subject0000000000000000000000000000000000000000000000";
const OTHER = "v1:7381other000000000000000000000000000000000000000000000000";
const PREFS = { saleSharingOptOut: true, admtOptOut: false };
const PREFS_JSON = JSON.stringify(PREFS);

function prefsKey(subject: string): string {
  return `${PRIVACY_PREFS_KEY_PREFIX}${subject}`;
}

describe("privacy preferences on D1 (#7381)", () => {
  it("migration 0117 creates iaaa_privacy_preferences and the Drizzle schema agrees with its DDL", async () => {
    const d1 = new MockD1Database();
    const db = createD1PrivacyPreferencesDb(d1 as unknown as D1Database);
    await ensureIaaaPrivacyPreferencesSchema(db);
    expect(Object.keys(getTableColumns(iaaaPrivacyPreferences)).sort()).toEqual([
      "admtOptOut",
      "internalUserId",
      "saleSharingOptOut",
    ]);
    // The migration constant is registered and applies cleanly twice.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("prefs round-trip over D1 through the adapter kv", async () => {
    const d1 = new MockD1Database();
    const kv = createD1PrivacyPreferencesKv(
      createD1PrivacyPreferencesDb(d1 as unknown as D1Database),
    );
    await expect(kv.get(prefsKey(SUBJECT))).resolves.toBeNull();
    await kv.put(prefsKey(SUBJECT), PREFS_JSON);
    expect(await kv.get(prefsKey(SUBJECT))).toBe(PREFS_JSON);
    // Overwrite replaces, delete removes, unknown subject is absent.
    await kv.put(
      prefsKey(SUBJECT),
      JSON.stringify({ saleSharingOptOut: false, admtOptOut: true }),
    );
    expect(JSON.parse((await kv.get(prefsKey(SUBJECT))) as string)).toEqual({
      saleSharingOptOut: false,
      admtOptOut: true,
    });
    await expect(kv.get(prefsKey(OTHER))).resolves.toBeNull();
    await kv.delete(prefsKey(SUBJECT));
    await expect(kv.get(prefsKey(SUBJECT))).resolves.toBeNull();
    // Deleting an absent key is a no-op, not an error.
    await kv.delete(prefsKey(SUBJECT));
  });

  it("adapter rejects a non-prefixed key and a malformed prefs record", async () => {
    const d1 = new MockD1Database();
    const kv = createD1PrivacyPreferencesKv(
      createD1PrivacyPreferencesDb(d1 as unknown as D1Database),
    );
    await expect(kv.get("iaaa-alias:login:someone")).resolves.toBeNull();
    await expect(kv.put("iaaa-alias:login:someone", PREFS_JSON)).rejects.toThrow(
      /does not carry the privacy:prefs: prefix/,
    );
    await expect(kv.put(prefsKey(SUBJECT), "not-json")).rejects.toThrow(
      /value is not a JSON record/,
    );
    await expect(
      kv.put(prefsKey(SUBJECT), JSON.stringify({ saleSharingOptOut: true })),
    ).rejects.toThrow(/value is not a privacy preferences record/);
    await expect(
      kv.put(
        prefsKey(SUBJECT),
        JSON.stringify({ saleSharingOptOut: "yes", admtOptOut: false }),
      ),
    ).rejects.toThrow(/value is not a privacy preferences record/);
  });

  it("createD1FamilyKvForEnv routes privacy:prefs: keys to D1 and fails closed on other keys", async () => {
    const d1 = new MockD1Database();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const kv = createD1FamilyKvForEnv(env);
    await expect(kv.get(prefsKey(SUBJECT))).resolves.toBeNull();
    await kv.put(prefsKey(SUBJECT), PREFS_JSON);
    expect(await kv.get(prefsKey(SUBJECT))).toBe(PREFS_JSON);
    await kv.delete(prefsKey(SUBJECT));
    await expect(kv.get(prefsKey(SUBJECT))).resolves.toBeNull();
    // A key space with no D1 home reads as absent and writes fail closed.
    await expect(kv.get("legacy:unknown:key")).resolves.toBeNull();
    await expect(kv.put("legacy:unknown:key", "{}")).rejects.toThrow(
      /cannot write non-D1 key/,
    );
  });

  it("fail-closed unbound AGENT_DB: createD1FamilyKvForEnv throws", () => {
    const env = {} as Env;
    expect(() => createD1FamilyKvForEnv(env)).toThrow(/AGENT_DB/);
  });

  it("unauthenticated privacy status still 401 with AGENT_DB unbound (lazy kv, #7388)", async () => {
    const env = {} as Env;
    const request = new Request("https://agent.example/api/privacy/status", {
      method: "GET",
    });
    const url = new URL(request.url);
    const response = await handlePrivacyRoutes(
      request,
      env,
      url,
      "/api/privacy/status",
    );
    expect(response).not.toBeNull();
    expect(response?.status).toBe(401);
  });
});
