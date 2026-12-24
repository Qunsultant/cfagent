// @vitest-environment node
/**
 * #8421 — Declared Doors import cycle regression.
 *
 * `defineDoor is not a function` at tradingMcpTools.ts:87 on
 * clean main: Declared Door consumers imported the framework
 * through the whole @supra/via barrel, whose first re-export is
 * routeDispatch. The route-dispatch graph reaches capability
 * door modules, so under bundler module conversion a door
 * module's top-level defineDoor declarations can execute while
 * the barrel is still partially initialized.
 *
 * Fix: declaration consumers import the narrow @supra/via/doors
 * entrypoint (precedent @supra/via/door-identity), which pulls
 * no route-dispatch estate. This file statically imports only
 * vitest, then loads the barrel FIRST — the failing order — and
 * proves every Declared Door family still defines. The derived
 * invariant below is the structural guard: no src module may
 * import the door framework from the whole barrel again.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Declared Doors import order (#8421)", () => {
  it("barrel-first load still defines trading, options, and reports doors", async () => {
    const barrel = await import("@supra/via");
    expect(typeof barrel.defineDoor).toBe("function");
    expect(typeof barrel.registerDoors).toBe("function");

    const trading = await import(
      "../src/supra/supraexe/doors/tradingMcpTools"
    );
    expect(trading.TRADING_DOORS.length).toBeGreaterThan(0);
    expect(trading.TRADING_DOORS.map((d) => d.mcpName)).toContain(
      "propose_stock_trade",
    );

    const options = await import(
      "../src/supra/suprares/doors/optionsCopilotMcpTools"
    );
    expect(options.OPTIONS_COPILOT_DOORS.length).toBeGreaterThan(0);

    const reports = await import("../src/supra/supradoc/doors/mcpTools");
    expect(reports.SUPRADOC_DOORS.length).toBeGreaterThan(0);
  });

  it("no src module imports the door framework from the whole barrel", () => {
    function walk(dir: string, out: string[] = []): string[] {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path, out);
        else if (/\.tsx?$/.test(entry.name)) out.push(path);
      }
      return out;
    }
    const offenders = walk("src").filter((file) =>
      /from\s+"@supra\/via"/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
