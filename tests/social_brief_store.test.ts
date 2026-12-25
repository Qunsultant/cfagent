import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { SOCIAL_BRIEF_MAX_CHARS, isBriefDate, resolveBriefDate } from "@supra/pub/delivery";
import {
  createD1SocialBriefStore,
  createD1SocialDb,
  createSocialBriefStoreFromEnv,
} from "../src/supra/suprapub/adapters/d1SocialAdapter";
import type { Env } from "../src/types";

function makeStore() {
  const d1 = new MockD1Database();
  const brief = createD1SocialBriefStore(
    createD1SocialDb(d1 as unknown as D1Database),
  );
  return { d1, brief };
}

describe("social brief store", () => {
  it("round-trips a brief under its date row", async () => {
    const { brief, d1 } = makeStore();
    await brief.putBrief("2026-10-26", "Morning market brief.");
    expect(await brief.getBrief("2026-10-26")).toBe("Morning market brief.");
    // The row lands in social_briefs keyed by date, text verbatim.
    const row = d1.sqlite
      .prepare("SELECT date, text FROM social_briefs WHERE date = ?")
      .get("2026-10-26") as { date: string; text: string } | undefined;
    expect(row).toEqual({ date: "2026-10-26", text: "Morning market brief." });
  });

  it("overwrite wins: the most recent provision is the brief", async () => {
    const { brief } = makeStore();
    await brief.putBrief("2026-10-26", "First version.");
    await brief.putBrief("2026-10-26", "Second version wins.");
    expect(await brief.getBrief("2026-10-26")).toBe("Second version wins.");
  });

  it("dates are isolated: one date's brief never leaks to another", async () => {
    const { brief } = makeStore();
    await brief.putBrief("2026-10-26", "Monday brief.");
    await brief.putBrief("2026-10-27", "Tuesday brief.");
    expect(await brief.getBrief("2026-10-26")).toBe("Monday brief.");
    expect(await brief.getBrief("2026-10-27")).toBe("Tuesday brief.");
    expect(await brief.getBrief("2026-10-28")).toBeNull();
  });

  it("corrupt values read as absent and are self-healed by the next put", async () => {
    const { brief, d1 } = makeStore();
    // The D1 text column is typed, so the corrupt shape that can
    // exist is a non-text value planted behind the store's back
    // (a BLOB survives TEXT affinity); it must read as absent,
    // never as a brief.
    d1.sqlite
      .prepare(
        "INSERT INTO social_briefs (date, text, updated_at_ms) VALUES (?, ?, ?)",
      )
      .run("2026-10-26", Buffer.from([0xff, 0xfe]), 1);
    expect(await brief.getBrief("2026-10-26")).toBeNull();
    await brief.putBrief("2026-10-26", "Healed.");
    expect(await brief.getBrief("2026-10-26")).toBe("Healed.");
  });

  it("transport failure throws on both read and write (never a silent no-op)", async () => {
    // A missing table is a store failure: both directions throw.
    const { brief, d1 } = makeStore();
    d1.sqlite.exec("DROP TABLE social_briefs");
    await expect(brief.getBrief("2026-10-26")).rejects.toThrow();
    await expect(brief.putBrief("2026-10-26", "x")).rejects.toThrow();
    // A D1 client that cannot even prepare is the transport
    // failure: the underlying error surfaces, unwrapped.
    const throwing = {
      prepare: () => {
        throw new Error("network down");
      },
    };
    const brief2 = createD1SocialBriefStore(
      createD1SocialDb(throwing as unknown as D1Database),
    );
    await expect(brief2.getBrief("2026-10-26")).rejects.toThrow("network down");
    await expect(brief2.putBrief("2026-10-26", "x")).rejects.toThrow(
      "network down",
    );
  });

  it("putBrief rejects bad dates, empty/whitespace text, and over-long text", async () => {
    const { brief } = makeStore();
    await expect(brief.putBrief("26-10-2026", "x")).rejects.toThrow();
    await expect(brief.putBrief("2026-13-01", "x")).rejects.toThrow();
    await expect(brief.putBrief("2026-10-26", "")).rejects.toThrow();
    await expect(brief.putBrief("2026-10-26", "   ")).rejects.toThrow();
    await expect(brief.putBrief("2026-10-26", "x".repeat(SOCIAL_BRIEF_MAX_CHARS + 1))).rejects.toThrow();
    await brief.putBrief("2026-10-26", "x".repeat(SOCIAL_BRIEF_MAX_CHARS));
    expect(await brief.getBrief("2026-10-26")).toBe("x".repeat(SOCIAL_BRIEF_MAX_CHARS));
  });

  it("getBrief on a malformed date returns null instead of throwing", async () => {
    const { brief } = makeStore();
    expect(await brief.getBrief("garbage")).toBeNull();
  });

  it("from-env returns null without AGENT_DB and a working store with one", async () => {
    expect(createSocialBriefStoreFromEnv({} as Env)).toBeNull();
    const d1 = new MockD1Database();
    const brief = createSocialBriefStoreFromEnv({
      AGENT_DB: d1 as unknown as D1Database,
    } as Env);
    expect(brief).not.toBeNull();
    await brief!.putBrief("2026-10-26", "Via env.");
    expect(await brief!.getBrief("2026-10-26")).toBe("Via env.");
  });
});

describe("brief dates", () => {
  it("isBriefDate accepts YYYY-MM-DD with real month/day ranges", () => {
    expect(isBriefDate("2026-10-26")).toBe(true);
    expect(isBriefDate("2026-02-29")).toBe(true);
    expect(isBriefDate("26-10-2026")).toBe(false);
    expect(isBriefDate("2026-13-01")).toBe(false);
    expect(isBriefDate("2026-10-32")).toBe(false);
    expect(isBriefDate("2026-10-00")).toBe(false);
    expect(isBriefDate("2026/10/26")).toBe(false);
    expect(isBriefDate("")).toBe(false);
  });

  it("resolveBriefDate reads the NY wall-clock date and shifts by dayOffset", () => {
    // 2026-10-26T13:00Z = 09:00 EDT on 2026-10-26.
    expect(resolveBriefDate(Date.parse("2026-10-26T13:00:00Z"), "America/New_York", 0)).toBe("2026-10-26");
    expect(resolveBriefDate(Date.parse("2026-10-26T13:00:00Z"), "America/New_York", 1)).toBe("2026-10-27");
    // 2026-10-26T02:00Z = 22:00 EDT on 2026-10-25: the NY date, not the UTC date.
    expect(resolveBriefDate(Date.parse("2026-10-26T02:00:00Z"), "America/New_York", 0)).toBe("2026-10-25");
    // Month boundary: 2026-10-31 + 1 day = 2026-11-01.
    expect(resolveBriefDate(Date.parse("2026-10-31T13:00:00Z"), "America/New_York", 1)).toBe("2026-11-01");
  });
});
