// Generation: generated auto-merge-excluded-paths contract retiring flat manual tests/auto_merge_excluded_paths_6941.test.ts and tests/kv_bindings_removed.test.ts same PR, titles/assertions preserved verbatim (equivalence: same assertions, only relative import/root paths adjusted for the mirrored home).
import { readFileSync as readFileSyncKv, readdirSync, statSync } from "node:fs";
import { join as joinKv } from "node:path";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { isPathExcluded } from "../../../../scripts/ci/enrollment/check-paths.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "../../../..", relative), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(read("config/ci/enrollment.json")) as {
  excludedAuthors: string[];
  excludedPaths?: Array<{ type: string; path: string }>;
  gatingWorkflows: string[];
};
const enrollment =
  read(".github/workflows/auto-merge-trusted.yml") + read("scripts/ci/enrollment/queue.mjs");
const autoReady =
  read(".github/workflows/auto-ready-drafts.yml") + read("scripts/ci/enrollment/auto-ready.mjs");

describe("6941 auto-merge eligibility", () => {
  it("allows sensitive policy, CI, deployment and pin-test paths through automation", () => {
    expect(config).not.toHaveProperty("excludedPaths");
    for (const file of [
      ".github/workflows/deploy.yml",
      "scripts/ci/deploy/worker.mjs",
      "src/config/environment.config.json",
      "wrangler.jsonc",
      "config/ci/enrollment.json",
      "tests/flaky-quarantine.json",
      "tests/dependency_pinning.test.ts",
    ]) {
      expect(isPathExcluded(file, config.excludedPaths ?? []), file).toBe(false);
    }
    for (const workflow of [enrollment, autoReady]) {
      expect(workflow).not.toContain("check-auto-merge-paths.mjs");
      expect(workflow).not.toContain("EXCLUDED_PATHS");
    }
  });

  it("retains Dependabot's owner-directed exemption and checks for all other authors", () => {
    expect(config.excludedAuthors).toEqual(["app/dependabot", "dependabot[bot]"]);
    expect(config.gatingWorkflows).toEqual(
      expect.arrayContaining([
        "Continuous Integration & Test Verification",
        "Policy Gate",
        "CodeQL",
        "Secret Scanning",
      ]),
    );
    for (const workflow of [enrollment, autoReady]) {
      expect(workflow).toContain("excludedAuthors");
    }
  });
});

/**
 * Issue #606 (phase 4 of #415): KV bindings are gone.
 *
 * Sessions and broker credentials live on D1 (#7385);
 * the fallback code was removed in #604 and PDFs moved to R2 in #605.
 * What remains is config hygiene: wrangler.jsonc must declare no KV
 * namespaces, and no src code may reference the old bindings.
 */

function stripJsonc(src: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += c;
  }
  return out;
}

function* tsFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const p = joinKv(dir, entry);
    if (statSync(p).isDirectory()) yield* tsFiles(p);
    else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) yield p;
  }
}

describe("#606 KV bindings removed", () => {
  it("wrangler.jsonc declares no kv_namespaces and no SESSIONS_KV_FALLBACK var", () => {
    const cfg = JSON.parse(stripJsonc(readFileSyncKv("wrangler.jsonc", "utf8"))) as Record<string, any>;
    expect(cfg.kv_namespaces).toBeUndefined();
    expect(cfg.vars?.SESSIONS_KV_FALLBACK).toBeUndefined();
    // The R2 replacement stays declared; the SessionQuota DO is
    // deleted (#7385) and must not be bound.
    expect(JSON.stringify(cfg.durable_objects)).not.toContain("SessionQuota");
    expect(JSON.stringify(cfg.r2_buckets)).toContain("REPORTS_BUCKET");
  });

  it("no src code references env.SESSIONS or env.ETRADE_KV", () => {
    const offenders: string[] = [];
    for (const file of tsFiles("src")) {
      const text = readFileSyncKv(file, "utf8");
      if (/env\.SESSIONS\b|env\.ETRADE_KV\b|\benv\[["']SESSIONS["']\]|\benv\[["']ETRADE_KV["']\]/.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
