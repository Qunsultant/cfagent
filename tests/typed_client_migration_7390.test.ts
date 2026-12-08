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

/** Ceilings after slice 1 (#7390). Lower them deliberately per slice. */
const CEILING_DIRECT = 149;
const CEILING_ALIASED = 112;
const CEILING_WRAPPER = 21;
const CEILING_TOTAL = 282;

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
