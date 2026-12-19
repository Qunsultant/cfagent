// @vitest-environment node
/**
 * Issue #7949 — generated screener client pin.
 * The callable typed client is generated from the one definition
 * (scripts/generate-screener-client.mjs); this pin fails when the
 * generated file drifts from the definition or a consumer goes
 * back to hand-carried screener paths.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  SCREENER_OPERATION_METHODS,
  SCREENER_OPERATION_NAMES,
  screenerRoutePath,
} from "../src/supra/suprares/doors/screenerNames";

const camel = (name: string) =>
  name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

describe("generated screener client (#7949)", () => {
  it("generated file is in sync with the one definition (drift check)", () => {
    const out = execFileSync(
      "node",
      ["scripts/generate-screener-client.mjs", "--check"],
      { encoding: "utf8" },
    );
    expect(out).toContain("in sync");
  });

  it("all 12 operations are callable with generated method + path", () => {
    const client = readFileSync("src/client/v2/screenerClient.ts", "utf8");
    expect(SCREENER_OPERATION_NAMES).toHaveLength(12);
    for (const name of SCREENER_OPERATION_NAMES) {
      expect(client, name).toContain(`export function ${camel(name)}(`);
      expect(client, name).toContain(
        `client.${SCREENER_OPERATION_METHODS[name].toUpperCase()}("${screenerRoutePath(name)}"`,
      );
    }
  });

  it("consumers use the generated client, never hand-carried screener calls", () => {
    for (const file of [
      "src/client/ScreenerPresetManager.tsx",
      "src/client/MarketDataResearchHub.tsx",
      "src/client/RegeneratePdfButton.tsx",
      "src/client/EquityHub.tsx",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toContain('from "./v2/screenerClient"');
      expect(src, file).not.toMatch(
        /platformApiClient\.(GET|POST|DELETE)\("\/api\/v2\/screener/,
      );
      expect(src, file).not.toContain('fetch("/api/v2/screener');
    }
  });
});
