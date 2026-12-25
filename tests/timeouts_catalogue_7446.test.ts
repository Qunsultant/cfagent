/**
 * Issue #7446 (slice 1 of program #7445) — pins + census for the timeouts
 * catalogue (`config/timeouts.ts`, test family only).
 *
 * The rule (owner, 2026-12-07, standing): every timeout/limit must live in
 * ONE catalogue file with one env knob per value — no timeout literal
 * anywhere else. This file pins it for the test family:
 *
 * 1. The defaults table is pinned value-for-value: changing a bound updates
 *    this pin in the same PR, reviewed in the diff, never silent.
 * 2. The resolver is pinned: absent knob ⇒ default; set knob ⇒ override;
 *    invalid knob ⇒ throws BY NAME, never a silent default.
 * 3. The census pins "no timeout literal in `tests/`" (both vitest forms)
 *    and "no literal default in `vite.config.ts`".
 * 4. The reference pin: every `TEST_TIMEOUTS.<key>` used in tests/ +
 *    `vite.config.ts` names a real catalogue key (a typo would otherwise
 *    read `undefined` and silently fall back to the 25s default), and every
 *    catalogue key is used somewhere (no stale entries).
 *
 * Out of scope by design (recorded, not silently skipped):
 * - `vi.waitFor(..., { timeout: N })` in `tests/apiFetch.test.ts` — a
 *   polling bound, not a vitest per-test timeout; the census skips lines
 *   containing `vi.waitFor`.
 * - `execFileSync` / workflow-step-config `timeout` values in test fixtures
 *   (`tests/new_page_scaffold.test.ts`, `tests/step_context_5781.test.ts`)
 *   — not vitest timeouts; the census regexes only match the two vitest
 *   forms, so they never trip it.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import {
  TEST_TIMEOUT_DEFAULTS,
  TEST_TIMEOUT_KNOBS,
  TEST_TIMEOUTS,
  TIMEOUTS,
  resolveTestTimeoutMs,
  resolveTestTimeouts,
  type TestTimeouts,
} from "../config/timeouts";

const EXPECTED_DEFAULTS: TestTimeouts = {
  defaultMs: 25_000,
  hookMs: 25_000,
  agenticPaymentsMppChallengeMs: 60_000,
  apiZeroDoBoundaryClaimedPathsMs: 120_000,
  brokerEnvironmentClientStaleKeysMs: 120_000,
  clientMountsWithoutBufferMs: 60_000,
  coldDbRunPathMs: 120_000,
  crossStoreConsistencyPinAMs: 120_000,
  crossStoreConsistencyPinDMs: 120_000,
  dataFoundationOnLegOutcomeMs: 120_000,
  dataFoundationThrowingCallbackMs: 120_000,
  d1RecreateRetryMs: 120_000,
  d1RecreateSecondRunMs: 120_000,
  d1RecreatePlatformScopeMs: 60_000,
  factor8FailClosedProbeMs: 120_000,
  iaaaDoExitConcurrencyProofMs: 30_000,
  iaaaDoExitSameValueTrapMs: 30_000,
  marketDataResearchReportMs: 15_000,
  omnichannelTradingPortfolioBalanceMs: 25_000,
  operationGenerationGenCheckMs: 180_000,
  optionsFlow925LiveMs: 30_000,
  optionsFlow925SummaryMs: 30_000,
  optionsFlowProvenanceLiveMs: 30_000,
  optionsFlowProvenanceHistoricalMs: 30_000,
  screenRunLockRefusesSubmissionMs: 60_000,
  screenRunLockSubmitsMs: 60_000,
  tradingBoundaryReExportsMs: 120_000,
  tradingBoundaryMaxScanSymbolsMs: 120_000,
  turnStepExceedsStepMs: 10_000,
  turnStepPerStepTimerMs: 10_000,
  turnStepCountCapMs: 10_000,
  unidirectionalDoBoundaryDirectCallsMs: 120_000,
  unidirectionalDoBoundaryBannedImportsMs: 120_000,
  unidirectionalDoBoundaryTransitiveImportMs: 300_000,
  universalResolverCensusMs: 120_000,
  commercialUrlCatalogScanMs: 120_000,
  consoleMigrationRatchetCeilingMs: 120_000,
  screenerExecutionContextSingleDefinitionMs: 120_000,
  orchestratorActorCutoverRouteParityMs: 120_000,
  universalContextCensusMs: 120_000,
  oneWayCapabilityDescriptorsMs: 120_000,
  supratapAlpacaBarrelMs: 120_000,
  supratapProvidersRegistryMs: 120_000,
};

describe("timeouts catalogue — test family (#7446)", () => {
  it("defaults table is pinned value-for-value (43 bounds)", () => {
    expect(TEST_TIMEOUT_DEFAULTS).toEqual(EXPECTED_DEFAULTS);
    expect(Object.keys(TEST_TIMEOUT_DEFAULTS)).toHaveLength(43);
  });

  it("every bound has exactly one env knob, named TEST_TIMEOUT_*_MS", () => {
    for (const key of Object.keys(TEST_TIMEOUT_DEFAULTS) as (keyof TestTimeouts)[]) {
      const knob = TEST_TIMEOUT_KNOBS[key];
      expect(knob, `missing knob for ${key}`).toMatch(/^TEST_TIMEOUT_[A-Z0-9_]+_MS$/);
    }
    expect(new Set(Object.values(TEST_TIMEOUT_KNOBS)).size).toBe(
      Object.keys(TEST_TIMEOUT_KNOBS).length,
    );
    expect(TIMEOUTS.test).toBe(TEST_TIMEOUT_DEFAULTS);
  });

  it("resolver: absent knob falls back per bound; set knob overrides only its own bound", () => {
    expect(resolveTestTimeouts({})).toEqual(TEST_TIMEOUT_DEFAULTS);
    const resolved = resolveTestTimeouts({ TEST_TIMEOUT_DEFAULT_MS: "60000" });
    expect(resolved.defaultMs).toBe(60_000);
    expect(resolved.hookMs).toBe(TEST_TIMEOUT_DEFAULTS.hookMs);
    expect(resolveTestTimeouts({ TEST_TIMEOUT_D1_RECREATE_RETRY_MS: 90_000 }).d1RecreateRetryMs).toBe(
      90_000,
    );
  });

  it("resolver: an invalid knob is refused by name, never silently defaulted", () => {
    for (const bad of ["0", "-5", "abc", "", "NaN", "Infinity"]) {
      expect(() =>
        resolveTestTimeouts({ TEST_TIMEOUT_DEFAULT_MS: bad }),
      ).toThrow(/Invalid TEST_TIMEOUT_DEFAULT_MS value/);
    }
    expect(() => resolveTestTimeouts({ TEST_TIMEOUT_DEFAULT_MS: 0 })).toThrow(
      /Invalid TEST_TIMEOUT_DEFAULT_MS value 0/,
    );
    expect(() => resolveTestTimeouts({ TEST_TIMEOUT_DEFAULT_MS: true })).toThrow(
      /Invalid TEST_TIMEOUT_DEFAULT_MS value true/,
    );
  });

  it("the consumed table is the resolved table, not a second copy of the defaults", () => {
    expect(TEST_TIMEOUTS).toEqual(resolveTestTimeouts(process.env));
  });
});

function testFiles(): string[] {
  return readdirSync("tests")
    .filter((f) => /\.test\.tsx?$/.test(f) && f !== "timeouts_catalogue_7446.test.ts")
    .map((f) => `tests/${f}`);
}

describe("timeouts catalogue — census: no timeout literal outside config/timeouts.ts (#7446)", () => {
  it("no per-test timeout literal in any test file (either vitest form)", () => {
    const violations: string[] = [];
    for (const file of testFiles()) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        // Form A: it("...", { timeout: N }, ...) — except vi.waitFor polling bounds.
        if (/\{\s*timeout:\s*\d[\d_]*\s*\}/.test(line) && !line.includes("vi.waitFor")) {
          violations.push(`${file}:${i + 1}: ${line.trim()}`);
        }
        // Form B: the closing `}, N);` of it("...", fn, N) — always line-start.
        if (/^\s*\},\s*\d[\d_]*\s*\);/.test(line)) {
          violations.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it("no literal test/hook default in vite.config.ts — it reads the catalogue", () => {
    const vite = readFileSync("vite.config.ts", "utf8");
    expect(vite).not.toMatch(/testTimeout:\s*\d/);
    expect(vite).not.toMatch(/hookTimeout:\s*\d/);
    expect(vite).toContain("TEST_TIMEOUTS.defaultMs");
    expect(vite).toContain("TEST_TIMEOUTS.hookMs");
  });

  it("every TEST_TIMEOUTS.<key> reference names a real catalogue key, and every key is used", () => {
    const keys = new Set(Object.keys(TEST_TIMEOUT_DEFAULTS));
    const used = new Set<string>();
    const bad: string[] = [];
    const files = [...testFiles(), "vite.config.ts"];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/TEST_TIMEOUTS\.([A-Za-z0-9]+)/g)) {
        used.add(match[1]);
        if (!keys.has(match[1])) bad.push(`${file}: TEST_TIMEOUTS.${match[1]}`);
      }
    }
    expect(bad).toEqual([]);
    const unused = [...keys].filter((k) => !used.has(k));
    expect(unused).toEqual([]);
  });
});
