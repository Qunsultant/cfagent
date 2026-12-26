/**
 * Issue #8055 — provider/broker folder structure pin (owner 2026-12-20).
 * Provider = data, read-only. Broker = account + execution, write path,
 * human approval before trade. SupraTap and SupraRes each carry both
 * providers/ and brokers/ under adapters/ (standard structure);
 * SupraExe is the execution home. Same company twice, never one file both.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const PROVIDERS = ["alpaca","etrade","tastytrade","ibkr","yahoo","nasdaq","public","ishares","wikipedia"];
const BROKERS = ["alpaca","etrade","tastytrade","ibkr","public"];
const CAPS = ["supratap","suprares","supraexe"];
const EXEC_EXPORT = /export\s+(async\s+)?(function|const|class)\s+\w*(placeOrder|submitOrder|cancelOrder|executeOrder|orderPlacement)\w*/i;
const DATA_EXPORT = /export\s+(async\s+)?(function|const|class)\s+\w*(fetchQuote|fetchBars|fetchChain|marketDataFetch|fetchHoldings|fetchListings)\w*/i;

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? tsFiles(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("provider/broker structure (#8055)", () => {
  it("standard structure complete for supratap, suprares, supraexe", () => {
    for (const cap of CAPS) {
      for (const dir of ["core","ports","adapters","doors","seeds"]) {
        expect(existsSync(join(root,"src/supra",cap,dir)), `${cap}/${dir}`).toBe(true);
      }
      expect(existsSync(join(root,"src/supra",cap,"index.ts")), `${cap} barrel`).toBe(true);
    }
  });

  it("supratap and suprares each carry providers/ and brokers/ with boundary READMEs", () => {
    for (const cap of ["supratap","suprares"]) {
      for (const name of PROVIDERS) {
        const readme = join(root,"src/supra",cap,"adapters/providers",name,"README.md");
        expect(existsSync(readme), `${cap} provider ${name}`).toBe(true);
        expect(readFileSync(readme,"utf8")).toContain("read-only");
      }
      for (const name of BROKERS) {
        const readme = join(root,"src/supra",cap,"adapters/brokers",name,"README.md");
        expect(existsSync(readme), `${cap} broker ${name}`).toBe(true);
        expect(readFileSync(readme,"utf8")).toContain("human approval");
      }
    }
    for (const name of BROKERS) {
      expect(existsSync(join(root,"src/supra/supraexe/adapters/brokers",name,"README.md")), `supraexe broker ${name}`).toBe(true);
    }
  });

  it("provider folders export no execution; broker folders export no market-data fetch", () => {
    for (const cap of CAPS) {
      for (const f of tsFiles(join(root,"src/supra",cap,"adapters/providers"))) {
        expect(EXEC_EXPORT.test(readFileSync(f,"utf8")), f).toBe(false);
      }
      for (const f of tsFiles(join(root,"src/supra",cap,"adapters/brokers"))) {
        expect(DATA_EXPORT.test(readFileSync(f,"utf8")), f).toBe(false);
      }
    }
  });
});
