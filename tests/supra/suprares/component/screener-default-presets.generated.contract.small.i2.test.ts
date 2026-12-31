/**
 * Issue #8015 — default (system) preset set: declared ONCE in the
 * SupraReg catalogue, seeded into the ONE D1 ledger
 * (mas_screener_presets, scope='system'), visible to every user,
 * cloneable into a user-scope row (cloned_from), never deletable
 * or editable by users. Criteria use the same filter definition
 * (strict parsers) as user presets and runs.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SCREENER_PRESETS } from "../../../../src/supra/suprares/seeds/screenerPresets";
import { createScreenerPresetService } from "../../../../src/supra/suprares/core/screenerPresetService";
import { resolvePresetFilter } from "../../../../src/services/screenerPresetResolution";
import {
  parseOptionScreenerFilter,
  parseStockScreenerFilter,
} from "../../../../src/trading";
import { MockD1Database } from "../../../mock-d1";

function service() {
  const db = new MockD1Database();
  return { db, svc: createScreenerPresetService({ AGENT_DB: db }) };
}

describe("default screener presets (#8015)", () => {
  it("catalogue declares defaults for both asset classes, criteria parse clean", () => {
    expect(DEFAULT_SCREENER_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_SCREENER_PRESETS.some((p) => p.assetClass === "stocks")).toBe(true);
    expect(DEFAULT_SCREENER_PRESETS.some((p) => p.assetClass === "options")).toBe(true);
    const ids = new Set(DEFAULT_SCREENER_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(DEFAULT_SCREENER_PRESETS.length);
    for (const preset of DEFAULT_SCREENER_PRESETS) {
      expect(preset.id.startsWith("system:")).toBe(true);
      const parsed =
        preset.assetClass === "stocks"
          ? parseStockScreenerFilter(preset.criteria)
          : parseOptionScreenerFilter(preset.criteria);
      expect(parsed.ok, `${preset.id}: ${parsed.ok ? "" : parsed.error}`).toBe(true);
      expect(Object.keys(preset.criteria).length).toBeGreaterThan(0);
    }
  });

  it("list seeds system rows into D1 and shows them to any user, idempotently", async () => {
    const { db, svc } = service();
    const first = await svc.presetsList({}, "alice");
    const system = first.presets.filter((p) => p.scope === "system");
    expect(system.map((p) => p.id).sort()).toEqual(
      DEFAULT_SCREENER_PRESETS.map((p) => p.id).sort(),
    );
    const rows = db.sqlite
      .prepare("SELECT scope, COUNT(*) AS n FROM mas_screener_presets GROUP BY scope")
      .all() as Array<{ scope: string; n: number }>;
    expect(rows).toEqual([{ scope: "system", n: DEFAULT_SCREENER_PRESETS.length }]);
    // Second list (another user) does not duplicate the seed.
    const second = await svc.presetsList({}, "bob");
    expect(second.presets.filter((p) => p.scope === "system")).toHaveLength(
      DEFAULT_SCREENER_PRESETS.length,
    );
    const count = db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_screener_presets")
      .get() as { n: number };
    expect(count.n).toBe(DEFAULT_SCREENER_PRESETS.length);
  });

  it("clone flow: user saves own version with cloned_from, system row untouched", async () => {
    const { svc } = service();
    const listed = await svc.presetsList({}, "alice");
    const source = listed.presets.find((p) => p.scope === "system" && p.assetClass === "stocks")!;
    const customized = { ...(source.criteria as Record<string, unknown>), minVolume: 123456 };
    const created = await svc.presetsCreate(
      { name: "My version", assetClass: "stocks", criteria: customized, clonedFrom: source.id },
      "alice",
    );
    expect(created.preset.scope).toBe("user");
    expect(created.preset.clonedFrom).toBe(source.id);
    const after = await svc.presetsList({}, "alice");
    const mine = after.presets.find((p) => p.id === created.preset.id)!;
    expect(mine.scope).toBe("user");
    expect(mine.clonedFrom).toBe(source.id);
    expect((mine.criteria as Record<string, unknown>).minVolume).toBe(123456);
    // Bob does not see Alice's clone.
    const bobs = await svc.presetsList({}, "bob");
    expect(bobs.presets.some((p) => p.id === created.preset.id)).toBe(false);
  });

  it("users cannot delete a system preset; own clone deletes", async () => {
    const { svc } = service();
    const listed = await svc.presetsList({}, "alice");
    const source = listed.presets.find((p) => p.scope === "system")!;
    await expect(svc.presetsDelete({ id: source.id }, "alice")).rejects.toThrow(
      "Preset not found.",
    );
    const created = await svc.presetsCreate(
      { name: "Mine", assetClass: source.assetClass, criteria: source.criteria, clonedFrom: source.id },
      "alice",
    );
    await expect(svc.presetsDelete({ id: created.preset.id }, "alice")).resolves.toEqual({
      deleted: true,
    });
  });

  it("system preset resolves for a run (service + scheduled D1 resolution)", async () => {
    const { db, svc } = service();
    await svc.presetsList({}, "alice"); // seed
    const source = DEFAULT_SCREENER_PRESETS.find((p) => p.assetClass === "stocks")!;
    const resolved = await svc.resolvePresetForRun(source.id, "alice");
    expect(resolved.assetClass).toBe("stocks");
    expect(Object.keys(resolved.criteria).length).toBeGreaterThan(0);
    const scheduled = await resolvePresetFilter({ AGENT_DB: db } as never, "alice", source.id);
    expect(scheduled.assetClass).toBe("stocks");
  });
});
