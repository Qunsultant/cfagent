/**
 * #7385 — genesis mode externalized into config/genesis.json,
 * resolved by src/config/genesisConfig.ts.
 *
 * The SessionStore config died with the agent: audit caps and
 * schema version were DO-internal policy with no D1 successor
 * (the canonical audit chain is uncapped; schema is applied at
 * deploy time). The one surviving operator setting is genesis
 * mode, and it lives in its own deterministic config home.
 */
import { describe, expect, it } from "vitest";
import {
  GENESIS_CONFIG,
  GENESIS_CONFIG_ERRORS,
  resolveGenesisConfig,
} from "../src/config/genesisConfig";

describe("Genesis config resolution (#6191, #7385)", () => {
  it("the bundled config resolves to the documented defaults", () => {
    expect(GENESIS_CONFIG_ERRORS).toEqual([]);
    expect(GENESIS_CONFIG).toEqual({ oneTime: false });
  });

  it("an empty config resolves to all defaults with no errors", () => {
    const resolved = resolveGenesisConfig({});
    expect(resolved.errors).toEqual([]);
    expect(resolved.config).toEqual({ oneTime: false });
  });

  it("an undefined config resolves to all defaults with no errors", () => {
    const resolved = resolveGenesisConfig(undefined);
    expect(resolved.errors).toEqual([]);
    expect(resolved.config.oneTime).toBe(false);
  });

  it("a configured oneTime=true takes effect", () => {
    const resolved = resolveGenesisConfig({ oneTime: true });
    expect(resolved.errors).toEqual([]);
    expect(resolved.config.oneTime).toBe(true);
  });

  it("an invalid oneTime fails closed to per-identity with a named error", () => {
    const resolved = resolveGenesisConfig({ oneTime: "yes" });
    expect(resolved.config.oneTime).toBe(false);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0]).toMatch(/oneTime/);
  });

  it("an unknown top-level key is a named error, not a silent accept", () => {
    const resolved = resolveGenesisConfig({ bogus: 1 });
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0]).toMatch(/unknown genesis setting 'bogus'/);
    expect(resolved.config.oneTime).toBe(false);
  });

  it("a non-object config fails closed to all defaults with a named error", () => {
    const resolved = resolveGenesisConfig("not-an-object");
    expect(resolved.config).toEqual({ oneTime: false });
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0]).toMatch(/must be an object/);
  });
});
