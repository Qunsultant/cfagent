import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ALL_PROVIDER_SEEDS, DEFAULT_PROVIDER_SEEDS } from "../src/supra/supratap/seeds/providers";
import { BROKER_SEEDS } from "../src/supra/supraexe/seeds/brokers";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";

const root = process.cwd();
const dirs = (p: string) =>
  existsSync(join(root, p))
    ? readdirSync(join(root, p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

describe("#8059 complete provider + broker seed rows", () => {
  it("nine provider rows, existing five unchanged, precedence unique", () => {
    expect(ALL_PROVIDER_SEEDS.map((s) => s.id).sort()).toEqual(
      ["alpaca", "etrade", "ibkr", "ishares", "nasdaq", "public", "tastytrade", "wikipedia", "yahoo"],
    );
    expect(new Set(ALL_PROVIDER_SEEDS.map((s) => s.precedence)).size).toBe(9);
    for (const s of DEFAULT_PROVIDER_SEEDS) {
      expect(ALL_PROVIDER_SEEDS.find((a) => a.id === s.id)).toEqual(s);
    }
    expect(ALL_PROVIDER_SEEDS.every((s) => s.enabled === false)).toBe(true);
  });

  it("five broker rows, human approval, modes evidenced", () => {
    expect(BROKER_SEEDS.map((s) => s.id).sort()).toEqual(
      ["alpaca", "etrade", "ibkr", "public", "tastytrade"],
    );
    expect(BROKER_SEEDS.every((s) => s.humanApprovalBeforeTrade === true)).toBe(true);
    expect(BROKER_SEEDS.find((s) => s.id === "public")?.modes).toEqual(["live"]);
    expect(BROKER_SEEDS.find((s) => s.id === "alpaca")?.modes).toEqual(["paper", "live"]);
  });

  it("every existing provider/broker folder has exactly one row; no row without folder home", () => {
    const providerIds = new Set(ALL_PROVIDER_SEEDS.map((s) => s.id));
    const brokerIds = new Set(BROKER_SEEDS.map((s) => s.id));
    for (const cap of ["supratap", "suprares", "supraexe"]) {
      for (const d of dirs(`src/supra/${cap}/adapters/providers`)) expect(providerIds.has(d), `${cap}/${d}`).toBe(true);
      for (const d of dirs(`src/supra/${cap}/adapters/brokers`)) expect(brokerIds.has(d), `${cap}/${d}`).toBe(true);
    }
    for (const id of providerIds) expect(existsSync(join(root, `src/supra/supratap/adapters/providers/${id}`)), id).toBe(true);
    for (const id of brokerIds) expect(existsSync(join(root, `src/supra/supraexe/adapters/brokers/${id}`)), id).toBe(true);
  });

  it("both seed sets registered in generated index", () => {
    expect(SEED_INDEX.map((s) => s.id)).toContain("supratap-seeds");
    expect(SEED_INDEX.map((s) => s.id)).toContain("supraexe-seeds");
  });
});
