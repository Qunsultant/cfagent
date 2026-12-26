import { describe, it, expect } from "vitest";
import { MemorySocialLedger, getOrCreateDraft, type SocialDraft } from "@supra/pub/delivery";

function draft(date: string, channel: string, text = "hi"): SocialDraft {
  return {
    id: `${date}-${channel}`,
    date,
    channel: channel as SocialDraft["channel"],
    text,
    status: "draft",
    createdAtMs: 0,
    originalLength: text.length,
    truncated: false,
  };
}

describe("memory ledger", () => {
  it("round-trips a draft through put and get", () => {
    const ledger = new MemorySocialLedger();
    const d = draft("2026-10-26", "x");
    ledger.putDraft(d);
    expect(ledger.getDraft("2026-10-26", "x")).toEqual(d);
    expect(ledger.getDraft("2026-10-26", "threads")).toBeUndefined();
  });

  it("returns the existing draft on a second create and never calls create again", async () => {
    const ledger = new MemorySocialLedger();
    let calls = 0;
    const first = await getOrCreateDraft(ledger, "2026-10-26", "x", () => {
      calls += 1;
      return draft("2026-10-26", "x", "first");
    });
    const second = await getOrCreateDraft(ledger, "2026-10-26", "x", () => {
      calls += 1;
      return draft("2026-10-26", "x", "second");
    });
    expect(calls).toBe(1);
    expect(second).toEqual(first);
    expect(second.text).toBe("first");
  });

  it("lists only the drafts for the requested date", () => {
    const ledger = new MemorySocialLedger();
    ledger.putDraft(draft("2026-10-26", "x"));
    ledger.putDraft(draft("2026-10-26", "threads"));
    ledger.putDraft(draft("2026-10-27", "x"));
    const listed = ledger.listDrafts("2026-10-26").map((d) => d.channel).sort();
    expect(listed).toEqual(["threads", "x"]);
  });

  it("exposes the same idempotency through its method", async () => {
    const ledger = new MemorySocialLedger();
    let calls = 0;
    const mk = () => {
      calls += 1;
      return draft("2026-10-26", "threads");
    };
    await ledger.getOrCreateDraft("2026-10-26", "threads", mk);
    await ledger.getOrCreateDraft("2026-10-26", "threads", mk);
    expect(calls).toBe(1);
  });
});

