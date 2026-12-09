/**
 * Issue #7390 — typed-client migration pin (slice 1: pattern slice).
 *
 * Every UI API call goes through `createPlatformApiClient`
 * (`src/client/v2/apiClient.ts`, typed over the generated OpenAPI spec)
 * instead of the untyped `apiFetch` family. The counts below only
 * ratchet DOWN: a rise means a new untyped call site landed, and the PR
 * that did it must either migrate it or raise the ceiling deliberately
 * with a reason in the PR body — never silently.
 *
 * Baseline (verified on main 26cf3a8a, 2026-12-08, by the counting
 * rules in this file — the issue body's 150/67 and the earlier 286/93
 * were superseded by this exact enumeration):
 *   direct `apiFetch(` call sites: 149 across 66 files
 *   aliased `fetch(` call sites (files importing `apiFetch as fetch`): 112 across 26 files
 *   `api<T>` wrapper calls in `src/client/jobsApi.ts`: 23 (one file)
 *   TOTAL: 284 call sites across 92 files (66 + 26, disjoint)
 *   (Not in the census: direct `globalThis.fetch` callers such as
 *   `BrokerDynamicMenu.tsx` `/api/me` — migrated in slice 1 and named
 *   in the PR body, but never counted here.)
 *
 * Slice 1 removes 2 census sites (the 2 wrapper hunt calls; the
 * `/api/me` migration is a direct `globalThis.fetch` call outside the
 * census), so the ceilings below are the post-slice-1 numbers:
 * 149 / 112 / 21 / 282. Three further slice-1 candidates were verified
 * OUT during per-caller checks and are named in the PR body, not
 * migrated: `ScreenerPresetManager` (route defs reference unregistered
 * `ROUTE_SCHEMAS` names), `replayReport` (same), `ResearchRunDetail`
 * (the spec declares no path parameter for `/api/reports/{id}` —
 * zero of 766 path declarations in the generated spec are non-never),
 * and `SemanticSearchTab` `/api/reports?limit=100` (the spec declares
 * no `limit` query parameter).
 *
 * Slice 2 (feeds) removes 41 census sites (20 direct + 21 aliased):
 * the marketData sites re-verified at build time (the three
 * multi-line ResearchRunsPanel calls at :180/:209/:256 carry their
 * URL on the next line — the hand-enumeration counts 29 marketData
 * sites plus `replayReport`, which is outside the census), the
 * slice-1 areas' remaining callers (saga 2, authPublic 6,
 * messagingSocial 2), and one extra aliased site
 * (`ProviderConnectivityDashboard` `/api/etrade/oauth/status` — it
 * imports `apiFetch as fetch`, so the census counts it as aliased).
 * The direct/aliased split corrects the Dec 8 hand-count: the two
 * `ScheduleRunLedgerPanel` runs sites import `apiFetch` directly,
 * so they are direct, not aliased.
 * Ceilings after slice 2: 129 / 91 / 21 / 241.
 *
 * Verified OUT in slice 2 (named in the PR body, not migrated):
 * `ResearchRunsPanel` `runNow` POST `/api/research/run` (it can
 * answer a 202 async-job receipt under the #3309 contract and only
 * apiFetch polls it through — #5721; the typed client does not
 * poll, so migrating it would surface "Failed: unknown error" on
 * a 202; the polling question is for a later slice, not this one);
 * `TradeHub` POST `/slack/interactions` (form-encoded body; the
 * route declares no requestBody — the handler reads a form payload,
 * not JSON; the typed client is a JSON-over-OpenAPI client and
 * cannot express a body the spec does not declare, and declaring a
 * JSON body for a form endpoint would misrepresent the contract);
 * `GoalScreenPanel` POST `/api/saga/journey-decision` (the spec
 * declares GET only; the handler serves POST only; the route is
 * legacy-served, not in the v2 app); `TradeHub`
 * `/api/trading/slack/test` (trading area, routes not strict yet);
 * the not-in-spec market-data routes (`/api/market-data/providers`,
 * `/research`, `/quote`, `/fundamentals`, `/bars`, `/snapshot`,
 * `/compare`, `/api/market-data/alpaca/*`, `/api/screener/latest`)
 * and their callers (`MarketDataResearchHub`, `StrategyDiscoveryPanel`,
 * `TradeHub`, `StockHub`); `BrokerDynamicMenu` `apiFetch(url)` (the
 * URL comes from `connectStatusEndpoint`, dynamic, not a literal
 * spec path); `ScheduleRunLedgerPanel` `/api/workflow-runs`,
 * `/api/options/latest`, `/api/autopilot/jobs` (other areas' routes).
 *
 * The saga 202 question was checked, not assumed: POST
 * `/api/saga/start` answers 202 (created/adopted) and `apiFetch`
 * passes it through unchanged (the 202 body has a statusUrl but no
 * jobId, so the poller never engages — the caller itself documents
 * this). The typed client returns the same 202 body as `data`, so
 * the migration is behavior-identical for that caller. No migrated
 * caller depends on `apiFetch`'s 202 polling.
 *
 * Counting rules (deliberately line-based and deterministic):
 * - Direct: occurrences of `apiFetch(` in `src/client/**` (*.ts, *.tsx),
 *   excluding `src/client/apiFetch.ts` itself, import lines, lines
 *   whose trimmed text starts a comment (`//`, `*`, `/*`), and text
 *   after `//` on a line.
 * - Aliased: in files importing `apiFetch as fetch`, occurrences of
 *   bare `fetch(` (not preceded by a word character or `.`, so member
 *   calls such as `globalThis.fetch(` do not count), same exclusions.
 * - Wrapper: lines in `src/client/jobsApi.ts` containing `api<`,
 *   excluding the `async function api<T>` definition line and
 *   comment-leading lines. Each wrapper call's generic opens on
 *   exactly one line (multi-line generics included), so one line is
 *   one call site.
 * - Scope: `src/client/**` only. `src/components/**` does not exist
 *   on this main; if it appears, this pin must grow to cover it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const clientDir = join(repoRoot, "src", "client");

/** Ceilings after slice 2 (#7390). Lower them deliberately per slice. */
const CEILING_DIRECT = 129;
const CEILING_ALIASED = 91;
const CEILING_WRAPPER = 21;
const CEILING_TOTAL = 241;

function walkClient(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkClient(full, out);
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function isImportLine(line: string): boolean {
  return /^\s*import\b/.test(line);
}

function isCommentLeading(line: string): boolean {
  const trimmed = line.trimStart();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("/*")
  );
}

/** Code before any trailing `//` comment on the line. */
function codeBeforeComment(line: string): string {
  return line.split("//")[0];
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count += 1;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

function countDirectApiFetch(files: string[]): number {
  let total = 0;
  for (const file of files) {
    if (file.endsWith(`${"src"}/client/apiFetch.ts`)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (isImportLine(line) || isCommentLeading(line)) continue;
      total += countOccurrences(codeBeforeComment(line), "apiFetch(");
    }
  }
  return total;
}

function countAliasedFetch(files: string[]): number {
  let total = 0;
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (!src.includes("apiFetch as fetch")) continue;
    for (const line of src.split("\n")) {
      if (isImportLine(line) || isCommentLeading(line)) continue;
      const code = codeBeforeComment(line);
      // Bare fetch(: not preceded by a word char or '.' (member access).
      const matches = code.match(/(?<![\w.])fetch\(/g);
      total += matches ? matches.length : 0;
    }
  }
  return total;
}

function countWrapperCalls(): number {
  const jobsApi = readFileSync(join(clientDir, "jobsApi.ts"), "utf8");
  let total = 0;
  for (const line of jobsApi.split("\n")) {
    if (isCommentLeading(line)) continue;
    if (/function\s+api</.test(line)) continue;
    if (line.includes("api<")) total += 1;
  }
  return total;
}

describe("typed-client migration #7390 — untyped call-site ceilings", () => {
  it("ratchets the untyped call-site counts down (slice 1: 284 -> 282)", () => {
    const files = walkClient(clientDir);
    const direct = countDirectApiFetch(files);
    const aliased = countAliasedFetch(files);
    const wrapper = countWrapperCalls();
    expect(direct).toBeLessThanOrEqual(CEILING_DIRECT);
    expect(aliased).toBeLessThanOrEqual(CEILING_ALIASED);
    expect(wrapper).toBeLessThanOrEqual(CEILING_WRAPPER);
    expect(direct + aliased + wrapper).toBeLessThanOrEqual(CEILING_TOTAL);
  });

  it("slice 1: the two opportunity-hunt calls no longer go through the api<T> wrapper", () => {
    const jobsApi = readFileSync(join(clientDir, "jobsApi.ts"), "utf8");
    expect(jobsApi).not.toMatch(/api<[^;]*\/api\/opportunity-hunt\/run/);
    expect(jobsApi).not.toMatch(/api<[^;]*\/api\/opportunity-hunt\/report/);
    expect(jobsApi).toContain("platformApiClient");
  });

  it("slice 1: the /api/me call no longer uses globalThis.fetch", () => {
    const menu = readFileSync(join(clientDir, "BrokerDynamicMenu.tsx"), "utf8");
    expect(menu).not.toContain('fetch("/api/me")');
    expect(menu).not.toContain("globalThis.fetch");
    expect(menu).toContain("platformApiClient");
  });

  it("slice 1: apiFetch is deprecated in place, pointing at createPlatformApiClient", () => {
    const apiFetch = readFileSync(join(clientDir, "apiFetch.ts"), "utf8");
    expect(apiFetch).toContain("@deprecated");
    expect(apiFetch).toContain("createPlatformApiClient");
  });
});

describe("typed-client migration #7390 — slice 2 feeds", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 2: fully-migrated direct callers no longer use apiFetch", () => {
    for (const file of [
      "CalibrationDashboard.tsx",
      join("chat", "tabs", "ResearchIdeasBrowser.tsx"),
      join("chat", "tabs", "ResearchRunDetail.tsx"),
      join("chat", "tabs", "ResearchTrackRecord.tsx"),
      join("quotes", "quotesService.ts"),
      join("search", "tabs", "NlqSearchTab.tsx"),
      join("search", "tabs", "SemanticSearchTab.tsx"),
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 2: fully-migrated aliased callers no longer use fetch", () => {
    for (const file of [
      "DocsAndReportsPanel.tsx",
      "RegeneratePdfButton.tsx",
      "ReportsPanel.tsx",
      "ScreenerPresetManager.tsx",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch as fetch");
      expect(src).not.toMatch(/(?<![\w.])fetch\(/);
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 2: ResearchRunsPanel 8 of 9 calls go through the typed client (runNow stays on apiFetch: 202 polling)", () => {
    const src = read(join("options", "ResearchRunsPanel.tsx"));
    // Exactly one apiFetch( call remains — runNow, below. The other
    // 8 sites (stages list/control, settings GET/POST, latest,
    // history, evaluate) are on the typed client.
    expect(src.match(/apiFetch\(/g)?.length ?? 0).toBe(1);
    // runNow stays on apiFetch: POST /api/research/run can answer a
    // 202 async-job receipt ({jobId, statusUrl}) under the #3309
    // contract, and only apiFetch polls it through to the completed
    // job (#5721). The typed client does not poll; migrating this
    // call would surface "Failed: unknown error" on a 202. The
    // pin's direct ceiling (129) counts this site.
    expect(src).toContain('apiFetch("/api/research/run"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: BrokerDynamicMenu quotes/source calls go through the typed client (dynamic apiFetch(url) stays)", () => {
    const src = read("BrokerDynamicMenu.tsx");
    expect(src).not.toContain('apiFetch("/api/market/quotes/source")');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: Chat market-quotes call goes through the typed client", () => {
    const src = read("Chat.tsx");
    expect(src).not.toContain('fetch("/api/market/quotes")');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: GoalScreenPanel saga + runs calls go through the typed client (journey-decision POST stays)", () => {
    const src = read("GoalScreenPanel.tsx");
    expect(src).not.toContain('fetch("/api/saga/start"');
    expect(src).not.toContain('fetch("/api/saga/journey-gates"');
    expect(src).not.toContain("fetch(`/api/runs?kind=all&limit=100`");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: MarketDataResearchHub screen call goes through the typed client", () => {
    const src = read("MarketDataResearchHub.tsx");
    expect(src).not.toContain("fetch(`/api/market-data/screen?");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: TradeHub etrade-oauth calls go through the typed client (slack interactions stays: form-encoded, no requestBody declared)", () => {
    const src = read("TradeHub.tsx");
    expect(src).not.toContain('fetch("/api/etrade/oauth/status"');
    expect(src).not.toContain('fetch("/api/etrade/oauth/start"');
    expect(src).not.toContain('fetch("/api/etrade/oauth/verifier"');
    expect(src).not.toContain('fetch("/api/etrade/oauth/renew"');
    expect(src).not.toContain('fetch("/api/etrade/oauth/revoke"');
    // POST /slack/interactions stays on apiFetch: form-encoded body,
    // the route declares no requestBody, the typed client cannot
    // express it. The pin's aliased ceiling (91) counts this site.
    expect(src).toContain('fetch("/slack/interactions"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: OptionsResearchPanel nlq call goes through the typed client", () => {
    const src = read(join("options", "OptionsResearchPanel.tsx"));
    expect(src).not.toContain('fetch("/api/nlq"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: ScheduleRunLedgerPanel runs calls go through the typed client", () => {
    const src = read("ScheduleRunLedgerPanel.tsx");
    expect(src).not.toContain('apiFetch("/api/runs?kind=all&limit=100")');
    expect(src).not.toContain("apiFetch(`/api/runs/details?");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: replayReport goes through the typed client (outside the census)", () => {
    const src = read("replayReport.ts");
    expect(src).not.toContain('fetch("/api/reports/replay"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: ProviderConnectivityDashboard etrade-status call goes through the typed client (outside the census)", () => {
    const src = read("ProviderConnectivityDashboard.tsx");
    expect(src).not.toContain('fetch("/api/etrade/oauth/status")');
    expect(src).toContain("platformApiClient");
  });
});
