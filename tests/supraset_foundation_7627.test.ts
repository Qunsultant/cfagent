/**
 * #7627 — SupraSet foundation pin.
 *
 * The configuration capability has one home
 * (src/supra/supraset/{core,ports,adapters,doors,index.ts}),
 * addressed only through the @supra/set barrel. The reference
 * resolvers moved out of SupraFlo's config directory; the old
 * homes are gone and no source imports them. Settings families
 * declare once in the contract; doors refuse unknown families
 * and invalid writes by name; a refused batch writes nothing.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  PERSONA_SETTING_KEYS,
  PIPELINE_POLICY_SETTING_KEYS,
  PUB_DELIVER_JOB_SETTING_KEYS,
  PUB_RETRY_SETTING_KEYS,
  QUOTA_POLICY_SETTING_KEYS,
  SUPRASET_SETTING_FAMILIES,
  SupraSetDoorRefusal,
  readSupraSetSettings,
  resolveManualDelivery,
  resolveSettingFamily,
  writeSupraSetSettings,
  type SupraSetSettingsStore,
} from "@supra/set";
import { SUPRASET_DOOR_ENTRY } from "@supra/set";

function memoryStore(): SupraSetSettingsStore & { rows: Map<string, string> } {
  const rows = new Map<string, string>();
  return {
    rows,
    async listSettings(scopeId) {
      const out: Record<string, string> = {};
      for (const [k, v] of rows) {
        if (k.startsWith(`${scopeId}:`)) out[k.slice(scopeId.length + 1)] = v;
      }
      return out;
    },
    async getSetting(scopeId, key) {
      return rows.get(`${scopeId}:${key}`) ?? null;
    },
    async setSetting(scopeId, key, value) {
      rows.set(`${scopeId}:${key}`, value);
    },
    async listSettingSeedRows() {
      return [];
    },
    async applySeedSettings() {
      return { insert: [], update: [], delete: [], preserve: [] };
    },
  };
}

describe("SupraSet foundation (#7627)", () => {
  it("home layout exists and old homes are gone", () => {
    for (const p of [
      "src/supra/supraset/index.ts",
      "src/supra/supraset/core/pipelinePolicy.ts",
      "src/supra/supraset/core/quotaPolicy.ts",
      "src/supra/supraset/core/settingsContract.ts",
      "src/supra/supraset/ports/settingsStore.ts",
      "src/supra/supraset/adapters/d1SettingsStore.ts",
      "src/supra/supraset/doors/settingsDoor.ts",
    ]) {
      expect(existsSync(p), p).toBe(true);
    }
    expect(existsSync("src/supra/supraflo/config/pipelinePolicy.ts")).toBe(false);
    expect(existsSync("src/supra/supraflo/config/quotaPolicy.ts")).toBe(false);
  });

  it("no source file imports the retired resolver paths", () => {
    const scan = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? scan(join(dir, e.name))
          : e.name.endsWith(".ts") || e.name.endsWith(".tsx")
            ? [join(dir, e.name)]
            : [],
      );
    for (const file of scan("src")) {
      if (file.startsWith("src/supra/supraset/")) continue;
      const text = readFileSync(file, "utf8");
      expect(text.includes("supraflo/config/pipelinePolicy"), file).toBe(false);
      expect(text.includes("supraflo/config/quotaPolicy"), file).toBe(false);
      expect(/from\s+"[^"]*supra\/supraset\//.test(text), file).toBe(false);
    }
  });

  it("alias map carries @supra/set in tsconfig and vite", () => {
    expect(readFileSync("tsconfig.json", "utf8")).toContain('"@supra/set"');
    expect(readFileSync("vite.config.ts", "utf8")).toContain('"@supra/set"');
    expect(readFileSync("config/eslint.config.mjs", "utf8")).toContain("SET_BOUNDARY_PATTERNS");
  });

  it("families declare the one key lists", () => {
    expect(SUPRASET_SETTING_FAMILIES.map((f) => f.id)).toEqual([
      "pipeline",
      "pub",
      "startupGate",
      "quota",
      "persona",
    ]);
    expect(resolveSettingFamily("pipeline").keys).toBe(PIPELINE_POLICY_SETTING_KEYS);
    expect(resolveSettingFamily("quota").keys).toBe(QUOTA_POLICY_SETTING_KEYS);
    expect(resolveSettingFamily("persona").keys).toBe(PERSONA_SETTING_KEYS);
    expect(resolveSettingFamily("persona").owner).toBe("SupraExp");
    expect(resolveSettingFamily("pub").keys).toEqual([
      ...PUB_RETRY_SETTING_KEYS,
      ...PUB_DELIVER_JOB_SETTING_KEYS,
    ]);
    expect(() => resolveSettingFamily("nope")).toThrow("unknown SupraSet settings family: nope");
  });

  it("door read/write round-trips and refuses by name, writing nothing", async () => {
    const store = memoryStore();
    const before = await readSupraSetSettings(store, "op", "pipeline");
    expect(before.settings).toEqual({});
    expect(before.defaults["pipeline.fetchTimeoutMs"]).toBe("15000");

    const after = await writeSupraSetSettings(store, "op", "pipeline", {
      "pipeline.fetchTimeoutMs": "20000",
    });
    expect(after.settings["pipeline.fetchTimeoutMs"]).toBe("20000");

    await expect(
      writeSupraSetSettings(store, "op", "pipeline", {
        "pipeline.fetchTimeoutMs": "999999",
        "pipeline.maxParallelShards": "8",
      }),
    ).rejects.toBeInstanceOf(SupraSetDoorRefusal);
    // Refused batch wrote nothing: shards unchanged, timeout kept.
    const reread = await readSupraSetSettings(store, "op", "pipeline");
    expect(reread.settings["pipeline.maxParallelShards"]).toBeUndefined();
    expect(reread.settings["pipeline.fetchTimeoutMs"]).toBe("20000");

    await expect(
      writeSupraSetSettings(store, "op", "quota", { "quota.daily": "0" }),
    ).rejects.toThrow("quota.daily must be 1 or more");
  });

  it("doors are registered in the one door catalogue", () => {
    expect(SUPRASET_DOOR_ENTRY.alias).toBe("@supra/set");
    expect(SUPRASET_DOOR_ENTRY.doors.map((d) => d.mcpTool)).toEqual([
      "set_settings_read",
      "set_settings_write",
    ]);
  });

  it("SupraPub delivery config resolves through SupraSet", () => {
    const resolved = resolveManualDelivery(
      {},
      { "pipeline.delivery.emailTo": "ops@example.com" },
      {},
    );
    expect(resolved.deliver).toBe(true);
    expect(resolved.emailTo).toBe("ops@example.com");
    const skipped = resolveManualDelivery({}, {}, {});
    expect(skipped.deliver).toBe(false);
    expect(skipped.deliverSkipReason).toBe("email_recipient_not_configured");
  });
});
