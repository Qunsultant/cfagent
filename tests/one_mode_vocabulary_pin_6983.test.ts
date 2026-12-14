// @vitest-environment node
/**
 * Phase 5 (#6983) — one-mode-vocabulary pin.
 *
 * The mode vocabulary lives in exactly one place:
 * `src/config/modeSwitch.ts` — one walk (`resolveSwitchWalk`), one
 * carrier (`ScopeLevels` / `ScopedModes`), one result
 * (`ResolvedSwitch`), one set of mode words (`SurfaceMode`,
 * `BooleanMode`, `TradingMode`). The 17 mode-switch families resolve
 * through it; no family defines its own walk, carrier, or result.
 * This pin fails if a second vocabulary appears.
 *
 * What it pins:
 * 1. modeSwitch.ts exports the one walk, carrier, result, and words.
 * 2. No other file defines `resolveSwitchWalk`, `ScopeLevels`,
 *    `ScopedModes`, or `ResolvedSwitch` (no parallel vocabulary).
 * 3. Every mode-family module (`src/config/*Modes.ts`) imports from
 *    `./modeSwitch` — families use the one vocabulary, they do not
 *    redefine it.
 *
 * The 17 families: adsRevenue, agenticPayments, apiIngress,
 * asyncJob, chatNlq, etrade, goalChain, knowledgeMemory, marketData,
 * nlq, otel, paymentsFlow, privacy, quote, restTwins,
 * schemaMigration, screener.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC = path.resolve(__dirname, "../src");
const CONFIG = path.join(SRC, "config");
const MODE_SWITCH = path.join(CONFIG, "modeSwitch.ts");

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("one-mode-vocabulary pin (#6983)", () => {
  it("modeSwitch.ts exports the one walk, carrier, result, and words", () => {
    const text = fs.readFileSync(MODE_SWITCH, "utf8");
    const missing: string[] = [];
    for (const needle of [
      "export function resolveSwitchWalk",
      "export interface ScopeLevels",
      "export interface ScopedModes",
      "export type ResolvedSwitch",
      'export type SurfaceMode = "mcp" | "rest"',
      'export type BooleanMode = "on" | "off"',
      'export type TradingMode = "paper" | "live"',
      "export function levelsFromOutcome",
    ]) {
      if (!text.includes(needle)) missing.push(needle);
    }
    expect(missing, "modeSwitch.ts lost part of the one vocabulary — see #6983").toEqual([]);
  });

  it("no other file defines the walk, carrier, or result", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file === MODE_SWITCH) continue;
      const text = fs.readFileSync(file, "utf8");
      for (const pattern of [
        /export\s+function\s+resolveSwitchWalk\b/,
        /export\s+interface\s+ScopeLevels\b/,
        /export\s+interface\s+ScopedModes\b/,
        /export\s+type\s+ResolvedSwitch\b/,
      ]) {
        if (pattern.test(text)) {
          offenders.push(`${path.relative(SRC, file)}: ${pattern}`);
        }
      }
    }
    expect(
      offenders,
      "a second mode vocabulary appeared — there is one walk, one carrier, one result, in modeSwitch.ts — see #6983",
    ).toEqual([]);
  });

  it("every mode-family module imports from ./modeSwitch", () => {
    // The 17 true mode-switch families (not every *Modes.ts file is a
    // family — cloudflareBrowserMisc, discoveryRanking,
    // portfolioRepair, reportGenerator, runLedger, scheduleList,
    // scheduleRow, scheduleSource, and the universalModes composer are
    // not families and do not resolve through the walk).
    const familyFiles = [
      "adsRevenueModes.ts",
      "agenticPaymentsModes.ts",
      "apiIngressModes.ts",
      "asyncJobModes.ts",
      "chatNlqModes.ts",
      "etradeModes.ts",
      "goalChainModes.ts",
      "knowledgeMemoryModes.ts",
      "marketDataModes.ts",
      "nlqModes.ts",
      "otelModes.ts",
      "paymentsFlowModes.ts",
      "privacyModes.ts",
      "quoteModes.ts",
      "restTwinsModes.ts",
      "schemaMigrationModes.ts",
      "screenerModes.ts",
    ].map((name) => path.join(CONFIG, name));
    expect(familyFiles.length, "expected the 17 mode-family modules").toBe(17);
    const offenders: string[] = [];
    for (const file of familyFiles) {
      const text = fs.readFileSync(file, "utf8");
      if (!text.includes('from "../src/config/modeSwitch"')) {
        offenders.push(path.relative(SRC, file));
      }
    }
    expect(
      offenders,
      "a mode-family module does not import from ./modeSwitch — families use the one vocabulary, they do not redefine it — see #6983",
    ).toEqual([]);
  });
});
