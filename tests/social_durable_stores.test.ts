import { describe, it, expect } from "vitest";
import {
  createD1PendingApprovalStore,
  createD1SocialDb,
  createD1SocialLedger,
  createSocialBriefStoreFromEnv,
  createSocialPipelineStoresFromEnv,
  createSocialStoresFromEnv,
} from "../src/supra/suprapub/adapters/d1SocialAdapter";
import type { SocialDraft } from "@supra/pub";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

/**
 * Issue #7385 — the durable social stores on D1 (migration 0011:
 * social_drafts / social_pending_approvals / social_briefs /
 * social_pipeline_runs), replacing the retired DO-backed adapters.
 * Contracts preserved: corrupt stored records read as absent, store
 * failures throw so goal executors retry, and the env factories
 * return null when AGENT_DB is unbound (fail closed).
 */

function mkDraft(channel: string, date = "2026-10-26"): SocialDraft {
  return {
    id: `draft-${channel}`,
    date,
    channel: channel as SocialDraft["channel"],
    text: `post for ${channel}`,
    status: "draft",
    createdAtMs: 0,
    originalLength: 10,
    truncated: false,
  };
}

/** Plant a raw social_drafts row, bypassing the ledger's validation. */
function rawDraftRow(db: MockD1Database, date: string, channel: string, draftJson: string) {
  db.sqlite
    .prepare(
      "INSERT INTO social_drafts (date, channel, status, draft_json, updated_at_ms) " +
        "VALUES (?, ?, 'draft', ?, 0)",
    )
    .run(date, channel, draftJson);
}

describe("D1-backed social ledger", () => {
  it("round-trips drafts and lists by date via fan-out gets over known channels", async () => {
    const db = new MockD1Database();
    const ledger = createD1SocialLedger(createD1SocialDb(db as never));
    await ledger.putDraft(mkDraft("x"));
    await ledger.putDraft(mkDraft("threads"));
    await ledger.putDraft(mkDraft("x", "2026-10-27"));
    expect(await ledger.getDraft("2026-10-26", "x")).toEqual(mkDraft("x"));
    expect(await ledger.getDraft("2026-10-26", "facebook")).toBeUndefined();
    const listed = await ledger.listDrafts("2026-10-26");
    expect(listed.map((d) => d.channel).sort()).toEqual(["threads", "x"]);
    // Rows land in social_drafts keyed by (date, channel).
    const rows = db.sqlite
      .prepare("SELECT date, channel, status FROM social_drafts ORDER BY date, channel")
      .all() as Array<{ date: string; channel: string; status: string }>;
    expect(rows).toEqual([
      { date: "2026-10-26", channel: "threads", status: "draft" },
      { date: "2026-10-26", channel: "x", status: "draft" },
      { date: "2026-10-27", channel: "x", status: "draft" },
    ]);
    // Re-putting the same (date, channel) updates in place.
    await ledger.putDraft({ ...mkDraft("x"), status: "dry-run-posted" });
    expect((await ledger.getDraft("2026-10-26", "x"))?.status).toBe("dry-run-posted");
    const count = db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM social_drafts")
      .get() as { n: number };
    expect(count.n).toBe(3);
  });

  it("treats corrupt stored values as absent, never minting a draft", async () => {
    const db = new MockD1Database();
    const ledger = createD1SocialLedger(createD1SocialDb(db as never));
    rawDraftRow(db, "2026-10-26", "x", "not-json{{{");
    rawDraftRow(db, "2026-10-26", "threads", JSON.stringify({ nope: true }));
    rawDraftRow(db, "2026-10-26", "facebook", "null");
    expect(await ledger.getDraft("2026-10-26", "x")).toBeUndefined();
    expect(await ledger.getDraft("2026-10-26", "threads")).toBeUndefined();
    expect(await ledger.getDraft("2026-10-26", "facebook")).toBeUndefined();
    expect(await ledger.listDrafts("2026-10-26")).toEqual([]);
  });

  it("fails loud on transport failure so the executor can retry", async () => {
    class FailingSocialD1 extends MockD1Database {
      override prepare(sql: string) {
        if (/social_drafts/i.test(sql)) throw new Error("d1 down");
        return super.prepare(sql);
      }
    }
    const ledger = createD1SocialLedger(createD1SocialDb(new FailingSocialD1() as never));
    await expect(ledger.getDraft("2026-10-26", "x")).rejects.toThrow(/d1 down/);
    await expect(ledger.putDraft(mkDraft("x"))).rejects.toThrow(/d1 down/);
  });
});

describe("D1-backed pending approval store", () => {
  it("records, lists, and clears pending approvals", async () => {
    const db = new MockD1Database();
    const store = createD1PendingApprovalStore(createD1SocialDb(db as never));
    await store.recordPending({ date: "2026-10-26", channel: "facebook", draftId: "draft-facebook", requestedAtMs: 1 });
    await store.recordPending({ date: "2026-10-26", channel: "instagram", draftId: "draft-instagram", requestedAtMs: 2 });
    expect((await store.listPending("2026-10-26")).map((p) => p.channel).sort()).toEqual(["facebook", "instagram"]);
    const rows = db.sqlite
      .prepare("SELECT date, channel, draft_id FROM social_pending_approvals ORDER BY channel")
      .all() as Array<{ date: string; channel: string; draft_id: string }>;
    expect(rows).toEqual([
      { date: "2026-10-26", channel: "facebook", draft_id: "draft-facebook" },
      { date: "2026-10-26", channel: "instagram", draft_id: "draft-instagram" },
    ]);
    await store.clearPending("2026-10-26", "facebook");
    expect((await store.listPending("2026-10-26")).map((p) => p.channel)).toEqual(["instagram"]);
  });

  it("treats corrupt pending values as absent", async () => {
    const db = new MockD1Database();
    const store = createD1PendingApprovalStore(createD1SocialDb(db as never));
    // A malformed row planted past the store: requested_at_ms is not a
    // number, so the record fails validation and reads as absent.
    db.sqlite
      .prepare(
        "INSERT INTO social_pending_approvals " +
          "(date, channel, draft_id, requested_at_ms, delivered_draft_id) " +
          "VALUES ('2026-10-26', 'facebook', 'draft-facebook', 'not-a-number', NULL)",
      )
      .run();
    expect(await store.listPending("2026-10-26")).toEqual([]);
  });
});

describe("createSocialStoresFromEnv", () => {
  it("returns null without AGENT_DB, and working stores with one", async () => {
    expect(createSocialStoresFromEnv({} as Env)).toBeNull();
    expect(createSocialBriefStoreFromEnv({} as Env)).toBeNull();
    expect(createSocialPipelineStoresFromEnv({} as Env)).toBeNull();
    const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
    const stores = createSocialStoresFromEnv(env);
    expect(stores).not.toBeNull();
    await stores!.ledger.putDraft(mkDraft("linkedin"));
    expect((await stores!.ledger.getDraft("2026-10-26", "linkedin"))?.id).toBe("draft-linkedin");
  });
});

describe("D1-backed social brief + pipeline stores", () => {
  it("round-trips briefs and pipeline runs; corrupt runs read as absent", async () => {
    const db = new MockD1Database();
    const env = { AGENT_DB: db } as unknown as Env;
    const briefStore = createSocialBriefStoreFromEnv(env)!;
    expect(await briefStore.getBrief("2026-10-26")).toBeNull();
    await briefStore.putBrief("2026-10-26", "Morning brief.");
    expect(await briefStore.getBrief("2026-10-26")).toBe("Morning brief.");
    await expect(briefStore.putBrief("2026-13-40", "x")).rejects.toThrow(/invalid date/);
    await expect(briefStore.putBrief("2026-10-26", "  ")).rejects.toThrow(/non-empty/);

    const pipeline = createSocialPipelineStoresFromEnv(env)!;
    expect(await pipeline.ledger.getRun("social-daily:2026-10-26")).toBeNull();
    const record = {
      pipelineId: "social-daily",
      runKey: "social-daily:2026-10-26",
      date: "2026-10-26",
      status: "completed" as const,
      stages: { feed: "completed" as const, generate: "completed" as const },
      brief: "Morning brief.",
    };
    await pipeline.ledger.putRun(record);
    expect(await pipeline.ledger.getRun("social-daily:2026-10-26")).toEqual(record);
    // A corrupt stored run reads as absent, never as a completed run.
    db.sqlite
      .prepare(
        "INSERT INTO social_pipeline_runs " +
          "(run_key, pipeline_id, date, status, record_json, updated_at_ms) " +
          "VALUES ('bad:2026-10-26', 'social-daily', '2026-10-26', 'completed', 'not-json{{{', 0)",
      )
      .run();
    expect(await pipeline.ledger.getRun("bad:2026-10-26")).toBeNull();
  });
});
