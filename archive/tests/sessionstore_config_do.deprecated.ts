/**
 * @deprecated (#7385) — DO NOT IMPORT. Superseded by the migrated D1-fake suites (#7385); the DO subject no longer exists.
 * Frozen per the gitops section 22 deprecation lifecycle: deterministic
 * ownership extracted to the successor, zero callers both ways, archived
 * out of the source tree. Deletion from archive/ needs a Policy Gate
 * amendment.
 */

/**
 * #6191 — the SessionStore's audit ceilings are externalized in
 * config/sessionstore.json, and the DO reads them (not hardcoded
 * constants). This suite proves the wiring at the DO level: with
 * the config mocked to small ceilings, a client that requests
 * LARGE caps is clamped down to the config values, so the store
 * fills at the config total — not at the requested total and not
 * at the old hardcoded 2000/2000/10.
 *
 * The mock overrides only the resolved config (via importOriginal,
 * so the real resolver/defaults stay in place); the DO under test
 * is the real SessionStore over node:sqlite.
 *
 * #7080: the audit client (createAtomicAuditStore) is removed —
 * the canonical store is D1 now — so this suite drives the DO's
 * `audit-append` op directly (the op handler still reads the
 * config ceilings; the DO itself is not deleted by this slice).
 * The pin is the same: the DO clamps requested caps to the
 * config ceilings.
 */
import { describe, it, expect, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";

vi.mock("../src/config/sessionStoreConfig", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/config/sessionStoreConfig")>();
  return {
    ...actual,
    // Small ceilings: live 2 + 1 archive segment x 2 = total 4.
    SESSION_STORE_CONFIG: {
      audit: { liveMax: 2, segmentSize: 2, maxSegments: 1 },
      genesis: { oneTime: false },
      schemaVersion: 1,
    },
    SESSION_STORE_CONFIG_ERRORS: [],
  };
});

import { SessionStore } from "../src/security/sessionStore";
import { IAAA_AUDIT_LOG_KEY } from "../src/security/iaaaAuditStore";
import type { CreateIaaaAuditEventInput } from "../src/security/iaaaAudit";

function makeDoNamespace() {
  const db = new DatabaseSync(":memory:");
  const ctx = {
    storage: {
      sql: {
        exec(sql: string, ...params: unknown[]) {
          const stmt = db.prepare(sql);
          if (/^\s*SELECT/i.test(sql)) {
            const rows = stmt.all(...params);
            return {
              toArray: () => rows,
              rowsRead: rows.length,
              rowsWritten: 0,
            };
          }
          const info = stmt.run(...params);
          return { toArray: () => [], rowsRead: 0, rowsWritten: info.changes };
        },
      },
    },
  };
  const store = new SessionStore(ctx as never, {} as never);
  let queue: Promise<unknown> = Promise.resolve();
  const namespace = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: (request: Request) => {
        const run = queue.then(() => store.fetch(request));
        queue = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    }),
  };
  return { namespace, store };
}

async function callDo(
  store: SessionStore,
  body: Record<string, unknown>,
): Promise<{ status: number; reply: Record<string, unknown> }> {
  const res = await store.fetch(
    new Request("https://session-store.internal/kv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, reply: (await res.json()) as Record<string, unknown> };
}

function auditInput(action: string, timestamp: number): CreateIaaaAuditEventInput {
  return {
    timestamp,
    type: "auth.login",
    actorPrincipalId: "user-1",
    actorType: "human",
    initiatingPrincipalId: "user-1",
    tenantId: "tenant-1",
    correlationId: `corr-${action}`,
    action,
    decision: "allow",
    policyVersion: "iaaa-audit-1",
    outcome: "succeeded",
  };
}

describe("sessionstore config wiring (#6191)", () => {
  it("a non-default audit ceiling takes effect in the real SessionStore", async () => {
    const { store } = makeDoNamespace();
    // The client requests LARGE caps — the DO must clamp them to
    // the config ceilings (live 2, segment 2, maxSegments 1),
    // so the store fills at 4 events, not at 100 + 100*100.
    // #7080: driven through the audit-append op directly (the
    // audit client is removed; the DO op handler still reads
    // the config).
    for (let i = 0; i < 4; i++) {
      const { reply } = await callDo(store, {
        op: "audit-append",
        ns: "sessions",
        key: IAAA_AUDIT_LOG_KEY,
        value: JSON.stringify(auditInput(`event:${i}`, 3_000_000 + i)),
        liveMax: 100,
        segmentSize: 100,
        maxArchiveSegments: 100,
      });
      expect(reply.ok).toBe(true);
    }
    const listed = await callDo(store, {
      op: "audit-list",
      ns: "sessions",
      key: IAAA_AUDIT_LOG_KEY,
    });
    const entries = listed.reply.entries as Array<{ key: string; value: string }>;
    const events = entries.flatMap((e) => JSON.parse(e.value) as unknown[]);
    expect(events).toHaveLength(4);
    // The 5th append hits the config total cap (2 + 1*2 = 4).
    const full = await callDo(store, {
      op: "audit-append",
      ns: "sessions",
      key: IAAA_AUDIT_LOG_KEY,
      value: JSON.stringify(auditInput("event:4", 3_000_004)),
      liveMax: 100,
      segmentSize: 100,
      maxArchiveSegments: 100,
    });
    expect(full.reply.storeFull).toBe(true);
    // Nothing was deleted by the full signal.
    const after = await callDo(store, {
      op: "audit-list",
      ns: "sessions",
      key: IAAA_AUDIT_LOG_KEY,
    });
    const afterEntries = after.reply.entries as Array<{ key: string; value: string }>;
    const afterEvents = afterEntries.flatMap(
      (e) => JSON.parse(e.value) as Array<{ action: string }>,
    );
    expect(afterEvents).toHaveLength(4);
    expect(afterEvents[0].action).toBe("event:0");
  });
});
