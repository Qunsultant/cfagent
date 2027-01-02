/**
 * Generated mirrored suite (#7665 residency, check (r)): flat manual test
 * tests/feature-flags-port-conformance.test.ts retired into this mirrored generated home title-preserved.
 */
// @vitest-environment node
/**
 * Issue #1815: FeatureFlagPort Conformance Suite (ADR 0006).
 *
 * Verifies that all adapters (InMemoryFeatureFlagAdapter, EnvFeatureFlagAdapter,
 * and CfFlagshipAdapter) strictly satisfy the FeatureFlagPort contract:
 *  - Unknown flags fail closed (return false)
 *  - Boolean resolution behaves deterministically across all adapters
 *  - getAllFlags returns the complete dictionary of all registered features
 *  - Composition root createFeatureFlagPort wires the appropriate adapter
 *  - Port definition module (src/supra/supraset/ports/featureFlagPorts.ts) contains zero cloud-specific types.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  ALL_FEATURE_FLAGS,
  type FeatureFlag,
  type FeatureFlagPort,
  isKnownFeatureFlag,
} from "@supra/set";
import { InMemoryFeatureFlagAdapter } from "@supra/set";
import { EnvFeatureFlagAdapter } from "@supra/set";
import { CfFlagshipAdapter, type FlagshipBindingLike } from "@supra/set";
import { createFeatureFlagPort } from "@supra/set";

describe("FeatureFlagPort Conformance Suite (Issue #1815)", () => {
  describe("Port Contract Purity", () => {
    it("src/supra/supraset/ports/featureFlagPorts.ts does not leak any cloud or provider types", () => {
      const src = readFileSync(
        resolve(__dirname, "../../../../src/supra/supraset/ports/featureFlagPorts.ts"),
        "utf8"
      );
      expect(src).not.toContain("cloudflare");
      expect(src).not.toContain("Flagship");
      expect(src).not.toContain("process.env");
      expect(src).not.toContain("D1Database");
      expect(src).not.toContain("Env");
    });
  });

  describe("InMemoryFeatureFlagAdapter", () => {
    it("defaults to closed (false) for all registered flags except payment_assurance (issue #2054) and schedule_chat (issue #4249)", async () => {
      const port: FeatureFlagPort = new InMemoryFeatureFlagAdapter();
      for (const flag of ALL_FEATURE_FLAGS) {
        expect(await port.isEnabled(flag)).toBe(
          flag === "payment_assurance" || flag === "schedule_chat",
        );
      }
      expect(await port.isEnabled("unknown_feature")).toBe(false);
    });

    it("schedule_nlq is closed by default and schedule_chat is open by default (issue #4249)", async () => {
      // Chat is the default scheduling channel (ON when unconfigured);
      // NLQ is secondary and OFF when unconfigured. Explicit
      // initialFlags still win both ways.
      const bare = new InMemoryFeatureFlagAdapter();
      expect(await bare.isEnabled("schedule_chat")).toBe(true);
      expect(await bare.isEnabled("schedule_nlq")).toBe(false);
      const flipped = new InMemoryFeatureFlagAdapter({ schedule_chat: false, schedule_nlq: true });
      expect(await flipped.isEnabled("schedule_chat")).toBe(false);
      expect(await flipped.isEnabled("schedule_nlq")).toBe(true);
      const all = await bare.getAllFlags();
      expect(all.schedule_chat).toBe(true);
      expect(all.schedule_nlq).toBe(false);
    });

    it("respects initial configuration and dynamic setFlag updates", async () => {
      const port = new InMemoryFeatureFlagAdapter({ screener: true, autopilot: false });
      expect(await port.isEnabled("screener")).toBe(true);
      expect(await port.isEnabled("autopilot")).toBe(false);

      port.setFlag("autopilot", true);
      expect(await port.isEnabled("autopilot")).toBe(true);

      const all = await port.getAllFlags();
      expect(all.screener).toBe(true);
      expect(all.autopilot).toBe(true);
      expect(all.trading_orders).toBe(false);
    });

    it("fails closed on unknown flags", async () => {
      const port = new InMemoryFeatureFlagAdapter();
      expect(await port.isEnabled("non_existent_flag")).toBe(false);
      expect(await port.isEnabled("")).toBe(false);
    });
  });

  describe("EnvFeatureFlagAdapter", () => {
    it("evaluates direct FEATURE_<FLAG> environment variables", async () => {
      const port: FeatureFlagPort = new EnvFeatureFlagAdapter({
        FEATURE_SCREENER: "1",
        FEATURE_OPTIONS_RESEARCH: "true",
        FEATURE_AUTOPILOT: "0",
      });

      expect(await port.isEnabled("screener")).toBe(true);
      expect(await port.isEnabled("options_research")).toBe(true);
      expect(await port.isEnabled("autopilot")).toBe(false);
      expect(await port.isEnabled("trading_orders")).toBe(true);
      expect(await port.isEnabled("social_publishing")).toBe(false);
    });

    it("evaluates FEATURE_FLAGS bulk JSON configuration", async () => {
      const port: FeatureFlagPort = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({
          screener: true,
          voice_trading: true,
          payments: false,
          autopilot: false,
        }),
      });

      expect(await port.isEnabled("screener")).toBe(true);
      expect(await port.isEnabled("voice_trading")).toBe(true);
      expect(await port.isEnabled("payments")).toBe(false);
      expect(await port.isEnabled("autopilot")).toBe(false);
      expect(await port.isEnabled("trading_orders")).toBe(true);
    });

    it("preserves documented legacy SOCIAL_POSTING_ENABLED fallback", async () => {
      const port: FeatureFlagPort = new EnvFeatureFlagAdapter({
        SOCIAL_POSTING_ENABLED: "1",
      });
      expect(await port.isEnabled("social_publishing")).toBe(true);
    });

    it("fails closed on unknown flags or null env", async () => {
      const port = new EnvFeatureFlagAdapter(null);
      expect(await port.isEnabled("screener")).toBe(false);
      expect(await port.isEnabled("random_flag")).toBe(false);
    });

    it("payment_assurance is ON by default, OFF only on explicit disable (issue #2054)", async () => {
      // Reverses the #2049 always-closed rule: no explicit setting
      // means the page is visible. Explicit disable still wins.
      const bare = new EnvFeatureFlagAdapter({});
      expect(await bare.isEnabled("payment_assurance")).toBe(true);
      const enabled = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ payment_assurance: true }),
      });
      expect(await enabled.isEnabled("payment_assurance")).toBe(true);
      const direct = new EnvFeatureFlagAdapter({ FEATURE_PAYMENT_ASSURANCE: "1" });
      expect(await direct.isEnabled("payment_assurance")).toBe(true);
      const bulkDisabled = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ payment_assurance: false }),
      });
      expect(await bulkDisabled.isEnabled("payment_assurance")).toBe(false);
      const directDisabled = new EnvFeatureFlagAdapter({ FEATURE_PAYMENT_ASSURANCE: "0" });
      expect(await directDisabled.isEnabled("payment_assurance")).toBe(false);
    });

    it("schedule_chat is ON and schedule_nlq is OFF by default across adapters, explicit settings win (issue #4249)", async () => {
      // Env: bare and configured envs alike — the channel defaults
      // are explicit, not the generic bare/configured fallback.
      const bare = new EnvFeatureFlagAdapter({});
      expect(await bare.isEnabled("schedule_chat")).toBe(true);
      expect(await bare.isEnabled("schedule_nlq")).toBe(false);
      const configured = new EnvFeatureFlagAdapter({ FEATURE_SCREENER: "1" });
      expect(await configured.isEnabled("schedule_chat")).toBe(true);
      expect(await configured.isEnabled("schedule_nlq")).toBe(false);
      const directOff = new EnvFeatureFlagAdapter({ FEATURE_SCHEDULE_CHAT: "0" });
      expect(await directOff.isEnabled("schedule_chat")).toBe(false);
      const directOn = new EnvFeatureFlagAdapter({ FEATURE_SCHEDULE_NLQ: "1" });
      expect(await directOn.isEnabled("schedule_nlq")).toBe(true);
      // Flagship: a missing dashboard flag resolves to the same
      // defaults (chat ON, NLQ OFF); an explicit value wins.
      const defaults = new CfFlagshipAdapter({
        getBooleanValue: vi.fn().mockImplementation((_flag: string, defaultVal: boolean) => Promise.resolve(defaultVal)),
      });
      expect(await defaults.isEnabled("schedule_chat")).toBe(true);
      expect(await defaults.isEnabled("schedule_nlq")).toBe(false);
      const explicitOff = new CfFlagshipAdapter({
        getBooleanValue: vi.fn().mockResolvedValue(false),
      });
      expect(await explicitOff.isEnabled("schedule_chat")).toBe(false);
    });

    it("planned_asset_tabs is retired: unknown to every adapter (issue #2972)", async () => {
      // #2972 removed the Planned menu and its flag. Adapters fail
      // closed on unknown flags, so the retired name resolves false
      // everywhere — including when the old env vars are still set.
      expect(ALL_FEATURE_FLAGS as readonly string[]).not.toContain(
        "planned_asset_tabs",
      );
      expect(isKnownFeatureFlag("planned_asset_tabs")).toBe(false);
      const bare = new EnvFeatureFlagAdapter({});
      expect(
        await bare.isEnabled("planned_asset_tabs" as FeatureFlag),
      ).toBe(false);
      const bulkSet = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ planned_asset_tabs: true }),
      });
      expect(
        await bulkSet.isEnabled("planned_asset_tabs" as FeatureFlag),
      ).toBe(false);
      const directSet = new EnvFeatureFlagAdapter({
        FEATURE_PLANNED_ASSET_TABS: "1",
      });
      expect(
        await directSet.isEnabled("planned_asset_tabs" as FeatureFlag),
      ).toBe(false);
    });

    it("defaults goal_workflow OPEN in a bare env, explicit OFF wins (issue #2051)", async () => {
      // #2051 reverses #1997: goal_workflow gates a shipped path, so an
      // unconfigured flag resolves ON; explicit OFF still wins.
      const bare = new EnvFeatureFlagAdapter({});
      expect(await bare.isEnabled("goal_workflow")).toBe(true);
      const bulkOff = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ goal_workflow: false }),
      });
      expect(await bulkOff.isEnabled("goal_workflow")).toBe(false);
      const directOff = new EnvFeatureFlagAdapter({ FEATURE_GOAL_WORKFLOW: "0" });
      expect(await directOff.isEnabled("goal_workflow")).toBe(false);
      const enabled = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ goal_workflow: true }),
      });
      expect(await enabled.isEnabled("goal_workflow")).toBe(true);
    });

    it("uses the file value (ON) in a bare env while explicit Flagship/env ON/OFF controls it (#2043, #4613)", async () => {
      // #4613: monetization has a single shared default across Flagship and Env
      // (DEFAULT_MONETIZATION_FLAG_VALUE = false, fail-closed). Explicit overrides still win.
      // Phase 3 (#6550): FEATURE_MONETIZATION moved to
      // environment.config.json (defaults.features.monetization, "1"),
      // so a bare env now resolves to the FILE value (ON), not the
      // shared default. The shared default applies only where the
      // file carries no value — for monetization it never does now.
      const bare = new EnvFeatureFlagAdapter({});
      expect(await bare.isEnabled("monetization")).toBe(true);
      const explicitOff = new EnvFeatureFlagAdapter({ FEATURE_MONETIZATION: "0" });
      expect(await explicitOff.isEnabled("monetization")).toBe(false);
      const bulk = new EnvFeatureFlagAdapter({
        FEATURE_FLAGS: JSON.stringify({ monetization: true }),
      });
      expect(await bulk.isEnabled("monetization")).toBe(true);
      const direct = new EnvFeatureFlagAdapter({ FEATURE_MONETIZATION: "1" });
      expect(await direct.isEnabled("monetization")).toBe(true);
      // Phase 3 (#6550): the legacy MONETIZATION_ENABLED env var
      // still beats the file default — FEATURE_MONETIZATION now
      // carries "1" in the file, but an explicitly-set legacy env
      // var wins over the file, exactly as it beat the old code
      // default. Env-wins; the file is the default, not an override.
      const legacy = new EnvFeatureFlagAdapter({ MONETIZATION_ENABLED: "true" });
      expect(await legacy.isEnabled("monetization")).toBe(true);
      const legacyOff = new EnvFeatureFlagAdapter({ MONETIZATION_ENABLED: "false" });
      expect(await legacyOff.isEnabled("monetization")).toBe(false);
      // Flagship is the source of truth when the FLAGS binding is
      // present: ON in Flagship = ON, OFF = OFF, error = OFF.
      const on = new CfFlagshipAdapter({
        getBooleanValue: vi.fn().mockResolvedValue(true),
      });
      expect(await on.isEnabled("monetization")).toBe(true);
      const off = new CfFlagshipAdapter({
        getBooleanValue: vi.fn().mockResolvedValue(false),
      });
      expect(await off.isEnabled("monetization")).toBe(false);
      const broken = new CfFlagshipAdapter({
        getBooleanValue: vi.fn().mockRejectedValue(new Error("Flagship down")),
      });
      expect(await broken.isEnabled("monetization")).toBe(false);
      // Composition root: FLAGS present = Flagship, absent = env.
      expect(createFeatureFlagPort({ FLAGS: { getBooleanValue: vi.fn().mockResolvedValue(true) } })).toBeInstanceOf(CfFlagshipAdapter);
      expect(createFeatureFlagPort({ FEATURE_MONETIZATION: "1" })).toBeInstanceOf(EnvFeatureFlagAdapter);
    });
  });

  describe("CfFlagshipAdapter", () => {
    it("evaluates through Flagship binding getBooleanValue with context", async () => {
      const getBooleanValue = vi.fn().mockImplementation((flag: string) => {
        if (flag === "screener") return Promise.resolve(true);
        if (flag === "autopilot") return Promise.resolve(false);
        return Promise.resolve(false);
      });

      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);

      const ctx = { userLogin: "test-user-1815" };
      expect(await port.isEnabled("screener", ctx)).toBe(true);
      expect(await port.isEnabled("autopilot", ctx)).toBe(false);
      expect(getBooleanValue).toHaveBeenCalledWith("screener", true, ctx);
    });

    it("uses externalized provider defaults from environment.config.json (#2054, #7476)", async () => {
      const getBooleanValue = vi.fn().mockImplementation((flag: string, defaultVal: boolean) => Promise.resolve(defaultVal));
      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);
      expect(await port.isEnabled("payment_assurance")).toBe(true);
      expect(await port.isEnabled("autopilot")).toBe(true);
      expect(await port.isEnabled("social_publishing")).toBe(false);
      expect(getBooleanValue).toHaveBeenCalledWith("payment_assurance", true, undefined);
    });

    it("planned_asset_tabs is retired: Flagship never evaluates it (issue #2972)", async () => {
      // The adapter fails closed on unknown flags before reaching the
      // provider, so the retired name never hits Flagship.
      const getBooleanValue = vi.fn().mockImplementation((flag: string, defaultVal: boolean) => Promise.resolve(defaultVal));
      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);
      expect(
        await port.isEnabled("planned_asset_tabs" as FeatureFlag),
      ).toBe(false);
      expect(getBooleanValue).not.toHaveBeenCalled();
    });

    it("passes goal_workflow default true and default-OFF flags false to Flagship (#2051, #7476)", async () => {
      const getBooleanValue = vi.fn().mockImplementation((flag: string, defaultVal: boolean) => Promise.resolve(defaultVal));
      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);
      expect(await port.isEnabled("goal_workflow")).toBe(true);
      expect(await port.isEnabled("d1_fk_enforcement")).toBe(false);
      expect(getBooleanValue).toHaveBeenCalledWith("goal_workflow", true, undefined);
    });

    it("passes configured monetization default to Flagship consistently with env adapter (#4613, #7476)", async () => {
      const getBooleanValue = vi.fn().mockImplementation((flag: string, defaultVal: boolean) => Promise.resolve(defaultVal));
      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);
      expect(await port.isEnabled("monetization")).toBe(true);
      expect(await port.isEnabled("enrichment_alpaca")).toBe(false);
      expect(getBooleanValue).toHaveBeenCalledWith("monetization", true, undefined);
    });

    it("fails closed when Flagship throws an error", async () => {
      const binding: FlagshipBindingLike = {
        getBooleanValue: vi.fn().mockRejectedValue(new Error("Flagship service unavailable")),
      };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);

      expect(await port.isEnabled("screener")).toBe(false);
      expect(await port.isEnabled("autopilot")).toBe(false);
    });

    it("fails closed on unknown flags without invoking Flagship binding", async () => {
      const getBooleanValue = vi.fn();
      const binding: FlagshipBindingLike = { getBooleanValue };
      const port: FeatureFlagPort = new CfFlagshipAdapter(binding);

      expect(await port.isEnabled("completely_unknown_flag")).toBe(false);
      expect(getBooleanValue).not.toHaveBeenCalled();
    });
  });

  describe("createFeatureFlagPort composition root", () => {
    it("returns InMemoryFeatureFlagAdapter when runtime is in-memory", () => {
      const port = createFeatureFlagPort("in-memory", {
        initialFlags: { screener: true },
      });
      expect(port).toBeInstanceOf(InMemoryFeatureFlagAdapter);
    });

    it("returns CfFlagshipAdapter when FLAGS binding is provided in env", () => {
      const fakeBinding: FlagshipBindingLike = {
        getBooleanValue: vi.fn().mockResolvedValue(true),
      };
      const port = createFeatureFlagPort({ FLAGS: fakeBinding });
      expect(port).toBeInstanceOf(CfFlagshipAdapter);
    });

    it("returns EnvFeatureFlagAdapter when FLAGS binding is absent in env", () => {
      const port = createFeatureFlagPort({ FEATURE_SCREENER: "1" });
      expect(port).toBeInstanceOf(EnvFeatureFlagAdapter);
    });

    it("returns an EnvFeatureFlagAdapter with empty config when env is undefined", () => {
      const port = createFeatureFlagPort();
      expect(port).toBeInstanceOf(EnvFeatureFlagAdapter);
    });
  });

  describe("Adapter Parity (getAllFlags)", () => {
    it("all adapters return identical default flag values and exact same schema structure (#7476)", async () => {
      const inMemoryPort = new InMemoryFeatureFlagAdapter({ screener: true });
      const envPort = new EnvFeatureFlagAdapter({});
      const cfPort = new CfFlagshipAdapter({
        getBooleanValue: (_flag, defaultValue) => Promise.resolve(defaultValue),
      });

      const inMemoryFlags = await inMemoryPort.getAllFlags();
      const envFlags = await envPort.getAllFlags();
      const cfFlags = await cfPort.getAllFlags();

      expect(Object.keys(inMemoryFlags).sort()).toEqual([...ALL_FEATURE_FLAGS].sort());
      expect(Object.keys(envFlags).sort()).toEqual([...ALL_FEATURE_FLAGS].sort());
      expect(Object.keys(cfFlags).sort()).toEqual([...ALL_FEATURE_FLAGS].sort());

      expect(inMemoryFlags.screener).toBe(true);
      expect(cfFlags).toEqual(envFlags);
      expect(envFlags.autopilot).toBe(true);
      expect(cfFlags.autopilot).toBe(true);
      expect(envFlags.social_publishing).toBe(false);
      expect(cfFlags.social_publishing).toBe(false);
    });
  });
});
