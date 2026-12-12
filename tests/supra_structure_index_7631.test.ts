/**
 * Issue #7631 — SupraHub capability structure index pin.
 *
 * Every ownable capability (29, docs/supra/suprahub.md) has exactly
 * one index entry; every "exists"/"created" home is on disk with
 * core/ ports/ adapters/ doors/ and an index.ts barrel; every such
 * capability has its @supra/<alias> in tsconfig; in-flight homes
 * (SupraSec #7577, SupraReg #7625, SupraSet #7629) are registered,
 * not duplicated.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUPRA_CAPABILITY_HOMES,
  SUPRA_IN_FLIGHT_HOMES,
} from "../src/supra/structureIndex";

const root = join(__dirname, "..");

describe("supra structure index (#7631)", () => {
  it("lists all 29 ownable capabilities exactly once", () => {
    expect(SUPRA_CAPABILITY_HOMES).toHaveLength(29);
    const names = SUPRA_CAPABILITY_HOMES.map((h) => h.capability);
    expect(new Set(names).size).toBe(29);
    const base = SUPRA_CAPABILITY_HOMES.filter((h) => h.group !== "extension");
    expect(base).toHaveLength(12);
  });

  it("every exists/created home has core/ports/adapters/doors + barrel", () => {
    for (const h of SUPRA_CAPABILITY_HOMES) {
      if (h.status === "in-flight") continue;
      for (const dir of ["core", "ports", "adapters", "doors"]) {
        expect(existsSync(join(root, h.home, dir)), `${h.capability} ${dir}`).toBe(true);
      }
      expect(existsSync(join(root, h.home, "index.ts")), `${h.capability} barrel`).toBe(true);
    }
  });

  it("every exists/created capability has its @supra alias in tsconfig", () => {
    const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
    for (const h of SUPRA_CAPABILITY_HOMES) {
      if (h.status === "in-flight") continue;
      if (h.capability === "SupraTap") continue; // barrel is feed/index.ts
      expect(tsconfig, h.alias).toContain(`"${h.alias}"`);
    }
  });

  it("in-flight homes are registered with their creating work", () => {
    const inFlight = SUPRA_CAPABILITY_HOMES.filter((h) => h.status === "in-flight");
    expect(inFlight.map((h) => h.capability).sort()).toEqual([
      "SupraReg",
      "SupraSec",
      "SupraSet",
    ]);
    for (const h of inFlight) {
      expect(SUPRA_IN_FLIGHT_HOMES[h.capability as keyof typeof SUPRA_IN_FLIGHT_HOMES]).toContain(
        "Qunsultant/cfagent#",
      );
    }
  });
});
