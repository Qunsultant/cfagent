/**
 * Assessment P2 item 9 / issue #290: in-repo trading boundary enforcement.
 *
 * Owner verdict (2026-10-18): do NOT extract trading to a worker; enforce the
 * boundary in-repo instead. src/trading/index.ts is the SOLE public import
 * surface of src/trading/. This test fails the suite if any module outside
 * src/trading/ imports a trading-internal path directly (static `from`,
 * `export ... from`, or dynamic `import()`). Issue #4270: the scan covers
 * `.tsx` files as well as `.ts` — a `.tsx` file importing a trading-internal
 * path is the same violation, and the pin must see it.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { TEST_TIMEOUTS } from "../config/timeouts";

const SRC = path.resolve(__dirname, "../src");
const TRADING_DIR = path.join(SRC, "trading");
const INDEX_FILE = path.join(TRADING_DIR, "index.ts");
// Issue #8328: the browser-safe surface. Client code imports trading
// vocabulary from client.ts, never the server barrel (which drags
// node:async_hooks into the browser bundle). Exactly two public
// surfaces: index.ts (server) and client.ts (browser).
const CLIENT_FILE = path.join(TRADING_DIR, "client.ts");

// Type-only imports are erased at runtime: they create no module-graph
// coupling across the boundary (the SupraTap broker adapter names the
// options-chain contract types), so the scan skips `import type`.
const SPECIFIER_RE =
  /(?:import\s+type\s+[^"']*?from\s*|from\s*|import\s*\(\s*|export\s+(?:\*|\{[^}]*\}|type\s*\{[^}]*\})\s*from\s*)["']([^"']+)["']/g;

function isTradingInternal(spec: string, importerFile: string): string | null {
  if (!spec.startsWith(".")) return null;
  const resolved = path.normalize(path.join(path.dirname(importerFile), spec));
  if (!resolved.startsWith(TRADING_DIR + path.sep)) return null;
  // The boundary itself is allowed: ../trading -> src/trading/index.ts
  if (resolved === INDEX_FILE || resolved === CLIENT_FILE || resolved + ".ts" === CLIENT_FILE || resolved === TRADING_DIR) return null;
  return path.relative(SRC, resolved);
}

/**
 * Issue #7213's server-only exception retired in #7800: the two
 * csv-stringify renderers (screenerReportCsv, optionsReportXlsx)
 * moved into the SupraDoc home, so no module outside src/trading
 * needs a trading-internal import for them — the boundary has no
 * exceptions.
 */

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      yield* sourceFiles(full);
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".d.ts")
    ) {
      yield full;
    }
  }
}

describe("trading boundary (issue #290)", () => {
  it("no module outside src/trading imports a trading-internal path", () => {
    const violations: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file.startsWith(TRADING_DIR + path.sep)) continue; // trading-internal files may use relative paths
      const text = fs.readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      SPECIFIER_RE.lastIndex = 0;
      while ((m = SPECIFIER_RE.exec(text)) !== null) {
        if (/^import\s+type\b/.test(m[0])) continue;
      const internal = isTradingInternal(m[1], file);
        if (internal) {
          violations.push(`${path.relative(SRC, file)} -> ${internal}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  // The index pulls the whole trading tree; allow a generous load budget so
  // this stays green on loaded CI runners instead of flaking on timeout.
  it("the boundary index re-exports the capabilities external code used", { timeout: TEST_TIMEOUTS.tradingBoundaryReExportsMs }, async () => {
    // Spot-check representative surface: if a binding below is missing from
    // the index, the import-path rewrite that used it was wrong.
    const index = (await import("../src/trading/index")) as Record<string, unknown>;
    for (const name of [
      "ETradeRestClient",
      "DynamicMarketScreener",
      "DynamicOptionsScreener",
      "runPanelPipelineRetired4068",
      "UnifiedOptionsService",
      // SqlScanRunStore: DO store deleted in DO-exit (#7530); no longer boundary surface.
      // SqlIvHistoryStore: DO store deleted in DO-exit (#7530); no longer boundary surface.
      // SqlStrategyProfileStore: DO store deleted in DO-exit (#7530); no longer boundary surface.
      "ETradeEmailTradingService",
      "ETradeSlackTradingService",
      "ETradeVoiceTradingService",
      "handleCloudflareEmailMessage",
      "handleVoiceWebSocketConnection",
      "verifySlackSignature",
      "fetchPlatformTechnicalsBatch",
      "resolveUniverse",
      "UNIVERSES",
      "DEFAULT_SCREENER_CONFIG",
      "defaultRegistry",
      "buildTypeRollup",
      // Issue #7800: generateScreenerPdf / screenerPdfFileName moved
      // to the SupraDoc home; external code reads them through
      // @supra/doc, so they no longer join this boundary surface.
      // Issue #5824 (#4437 slice 3a): the screener analyze
      // application grades factors through the index.
      "computeFactorGrades",
    ]) {
      expect(index[name], `index should export ${name}`).toBeDefined();
    }
  });

  it("MAX_SCAN_SYMBOLS is pinned to the options binding, not the screener one", { timeout: TEST_TIMEOUTS.tradingBoundaryMaxScanSymbolsMs }, async () => {
    const index = (await import("../src/trading/index")) as Record<string, unknown>;
    const optionsMod = (await import("../src/trading/options/opportunityScanner")) as Record<
      string,
      unknown
    >;
    expect(index["MAX_SCAN_SYMBOLS"]).toBe(optionsMod["MAX_SCAN_SYMBOLS"]);
  });
});
