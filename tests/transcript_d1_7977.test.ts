/**
 * Issue #7977 — transcripts/session KV off the Orchestrator DO
 * onto D1 mas_messages. Adapter behavior over MockD1 plus the
 * mechanical pin: orchestrator.ts must not compose a DO-KV actor
 * session or write the message log through DO orm ports again.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { MockD1Database } from "./mock-d1";
import {
  createD1ActorSession,
  createD1MessageDb,
  deleteMessagesBySessionD1,
  listMessagesBySessionD1,
  recordMessageD1,
  requireMessageDb,
  createD1ActorSessionFromEnv,
  type MessageD1Db  } from "@supra/que/data/adapters/d1MessageAdapter";
import type { UiChatMessage } from "../src/actors/actorPorts";

const msg = (id: string, text: string): UiChatMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

let mock: MockD1Database;
let db: MessageD1Db;

beforeEach(() => {
  mock = new MockD1Database();
  db = createD1MessageDb(mock as unknown as D1Database);
});

describe("D1 actor session (#7977)", () => {
  it("append/get preserves insertion order and upserts by id in place", async () => {
    const session = createD1ActorSession(db, "sess-a");
    await session.appendMessages([msg("m1", "one"), msg("m2", "two")]);
    await session.appendMessages([msg("m1", "one-edited"), msg("m3", "three")]);
    const out = await session.getMessages();
    expect(out.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(out[0].parts[0].text).toBe("one-edited");
  });

  it("sessions are isolated even with identical message ids", async () => {
    await createD1ActorSession(db, "sess-a").appendMessages([msg("m1", "a")]);
    await createD1ActorSession(db, "sess-b").appendMessages([msg("m1", "b")]);
    expect(
      (await createD1ActorSession(db, "sess-a").getMessages())[0].parts[0].text,
    ).toBe("a");
    expect(
      (await createD1ActorSession(db, "sess-b").getMessages())[0].parts[0].text,
    ).toBe("b");
  });

  it("deleteMessages and clear only touch the actor stream of the session", async () => {
    const session = createD1ActorSession(db, "sess-a");
    await session.appendMessages([msg("m1", "one"), msg("m2", "two")]);
    await recordMessageD1(db, {
      id: "log-1",
      sessionId: "sess-a",
      role: "assistant",
      content: "logged",
      agent: "orchestrator",
      createdAt: "2026-12-20T00:00:00.000Z",
    });
    await session.deleteMessages(["m1"]);
    expect((await session.getMessages()).map((m) => m.id)).toEqual(["m2"]);
    await session.clear();
    expect(await session.getMessages()).toEqual([]);
    // Message log row survives actor clear; purge removes both streams.
    expect(await listMessagesBySessionD1(db, "sess-a", 100)).toHaveLength(1);
    expect(await deleteMessagesBySessionD1(db, "sess-a")).toBe(1);
    expect(await listMessagesBySessionD1(db, "sess-a", 100)).toEqual([]);
  });

  it("message-log history excludes actor transcript rows, newest first", async () => {
    await createD1ActorSession(db, "sess-a").appendMessages([msg("m1", "ui")]);
    await recordMessageD1(db, {
      id: "log-1", sessionId: "sess-a", role: "user", content: "first",
      agent: "orchestrator", createdAt: "2026-12-20T00:00:00.000Z",
    });
    await recordMessageD1(db, {
      id: "log-2", sessionId: "sess-a", role: "assistant", content: "second",
      agent: "orchestrator", createdAt: "2026-12-20T00:01:00.000Z",
    });
    const history = await listMessagesBySessionD1(db, "sess-a", 100);
    expect(history.map((m) => m.content)).toEqual(["second", "first"]);
  });

  it("unbound AGENT_DB fails closed, never a DO/in-memory fallback", () => {
    expect(() => requireMessageDb({})).toThrowError(
      expect.objectContaining({ name: "BusinessError" }),
    );
    expect(() => createD1ActorSessionFromEnv({}, "sess-a")).toThrowError(
      expect.objectContaining({ name: "BusinessError" }),
    );
  });
});

describe("pin: no DO transcript/session path in the Orchestrator (#7977)", () => {
  const orchestrator = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
  it("actor session composes from D1, not ctx.storage KV", () => {
    expect(orchestrator).toContain("createD1ActorSessionFromEnv(this.env, this.sessionKey())");
    expect(orchestrator).not.toContain("createCfActorSession");
    expect(orchestrator).not.toContain("actor:session:");
  });
  it("recordMessage writes D1, not DO orm message ports", () => {
    expect(orchestrator).toContain("recordMessageD1(requireMessageDb(this.env)");
    expect(orchestrator).not.toContain("messages.create(");
  });
});
