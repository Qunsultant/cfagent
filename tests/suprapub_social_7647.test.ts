/**
 * #7647 (#7579 slice 4) — social channel in the SupraPub home.
 * Pins: zero imports of the old src/agents/social delivery paths,
 * the social transport behind DeliveryTransportPort (gating
 * preserved: posting off / dry-run default / live fail-closed),
 * and the pub_social_channel door descriptor (one schema,
 * booleans only — no secret values).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_CHANNELS,
  SupraPubSocialChannelSchema,
  createMemoryDryRunSink,
  createSocialTransport,
  supraPubDoorCatalogue,
  supraPubSocialChannel,
  type SocialDraft,
} from "@supra/pub";

const OLD_MODULES = [
  "publisher",
  "liveTransport",
  "config",
  "delivery",
  "tokenHealth",
  "draft",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

function draft(channel: SocialDraft["channel"] = "x"): SocialDraft {
  return {
    id: "draft-1",
    date: new Date().toISOString().slice(0, 10),
    channel,
    text: "hello",
    status: "draft",
    createdAtMs: 0,
    originalLength: 5,
    truncated: false,
  };
}

describe("suprapub social channel (#7647)", () => {
  it("no src file imports an old agents/social delivery path", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      if (file.includes("src/supra/suprapub/")) continue;
      const text = readFileSync(file, "utf8");
      for (const mod of OLD_MODULES) {
        if (new RegExp(`from\\s+["'][^"']*social/${mod}["']`).test(text)) {
          offenders.push(`${file} -> social/${mod}`);
        }
        if (
          file.includes("src/agents/social/") &&
          new RegExp(`from\\s+["']\\./${mod}["']`).test(text)
        ) {
          offenders.push(`${file} -> ./${mod}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("social is registered in the channel registry", () => {
    expect(SUPRAPUB_CHANNELS).toContain("social");
  });

  it("transport refuses when posting is disabled (kill switch preserved)", async () => {
    const transport = createSocialTransport({
      env: {},
      tokens: {},
      dryRunSink: createMemoryDryRunSink(),
    });
    expect(transport.channel).toBe("social");
    const result = await transport.send({ draft: draft(), nowMs: 1 });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("not enabled");
  });

  it("transport dry-runs by default and records the sink entry", async () => {
    const sink = createMemoryDryRunSink();
    const transport = createSocialTransport({
      env: { SOCIAL_POSTING_ENABLED: "1" },
      tokens: {},
      dryRunSink: sink,
    });
    const result = await transport.send({ draft: draft(), nowMs: 42 });
    expect(result).toEqual({ ok: true, platformPostId: "dry-run:draft-1" });
    expect(sink.records).toHaveLength(1);
    expect(sink.records[0]).toMatchObject({ channel: "x", draftId: "draft-1" });
  });

  it("live publishing without a token fails closed, never dry-runs", async () => {
    const sink = createMemoryDryRunSink();
    const transport = createSocialTransport({
      env: { SOCIAL_POSTING_ENABLED: "1", SOCIAL_LIVE_PUBLISHING: "1" },
      tokens: {},
      dryRunSink: sink,
    });
    const result = await transport.send({ draft: draft(), nowMs: 1 });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("missing token");
    expect(sink.records).toHaveLength(0);
  });

  it("live publishing with a token but no transport is a coded failure", async () => {
    const transport = createSocialTransport({
      env: { SOCIAL_POSTING_ENABLED: "1", SOCIAL_LIVE_PUBLISHING: "1" },
      tokens: { X_ACCESS_TOKEN: "present" },
      dryRunSink: createMemoryDryRunSink(),
    });
    const result = await transport.send({ draft: draft(), nowMs: 1 });
    expect(result).toEqual({
      ok: false,
      error: "no transport provided for live publish",
    });
  });

  it("social door descriptor reports flags and presence as booleans only", () => {
    const descriptor = supraPubSocialChannel({
      SOCIAL_POSTING_ENABLED: "1",
      X_ACCESS_TOKEN: "present",
    });
    expect(SupraPubSocialChannelSchema.parse(descriptor)).toEqual(descriptor);
    expect(descriptor.postingEnabled).toBe(true);
    expect(descriptor.platforms).toHaveLength(5);
    // File default (environment.config.json defaults.social):
    // autonomous = threads only; x falls to approval (neither list).
    expect(
      descriptor.platforms.find((p) => p.platform === "threads"),
    ).toMatchObject({ disposition: "autonomous", tokenConfigured: false });
    expect(
      descriptor.platforms.find((p) => p.platform === "x"),
    ).toMatchObject({ disposition: "approval", tokenConfigured: true });
    expect(
      descriptor.platforms.find((p) => p.platform === "linkedin"),
    ).toMatchObject({
      disposition: "approval",
      tokenConfigured: false,
      accountConfigured: false,
    });
    expect(JSON.stringify(descriptor)).not.toContain("present");
    expect(supraPubSocialChannel(undefined).postingEnabled).toBe(false);
  });

  it("door catalogue lists pub_social_channel on api + mcp (slug standard)", () => {
    const doors = supraPubDoorCatalogue().doors.filter(
      (door) => door.name === "pub_social_channel",
    );
    expect(doors.map((door) => door.path).sort()).toEqual([
      "/api/v2/pub/social",
      "/mcp/v2",
    ]);
    expect(supraPubDoorCatalogue().channels).toContain("social");
  });
});
