// Generation: generated auto-merge-excluded-paths contract retiring flat manual tests/kv_bindings_removed.test.ts and tests/deprecated_dependency_census.test.ts same PR, titles/assertions preserved verbatim (equivalence: same assertions, only relative import/root paths adjusted for the mirrored home). Auto-merge excluded-paths assertions carried from the flat suite already retired on main.
import { readFileSync as readFileSyncKv, readdirSync, statSync } from "node:fs";
import { join as joinKv } from "node:path";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { isPathExcluded } from "../../../../scripts/supraops/deliver/enrollment/check-paths.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "../../../..", relative), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(read("config/ci/enrollment.json")) as {
  excludedAuthors: string[];
  excludedPaths?: Array<{ type: string; path: string }>;
  gatingWorkflows: string[];
};
const enrollment =
  read(".github/workflows/auto-merge-trusted.yml") + read("scripts/supraops/deliver/enrollment/queue.mjs");
const autoReady =
  read(".github/workflows/auto-ready-drafts.yml") + read("scripts/supraops/deliver/enrollment/auto-ready.mjs");

describe("6941 auto-merge eligibility", () => {
  it("allows sensitive policy, CI, deployment and pin-test paths through automation", () => {
    expect(config).not.toHaveProperty("excludedPaths");
    for (const file of [
      ".github/workflows/deploy.yml",
      "scripts/supraops/release/deploy/worker.mjs",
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

/**
 * Deprecated-dependency census pin (dependency currency upgrade, 2026-12-12).
 *
 * Owner direction: no old/unsupported packages. Exactly the entries below
 * remain deprecated upstream with no fix available at pin time; any new
 * deprecated package entering the lockfile fails this test, and any entry
 * fixed upstream must be removed here in the same change.
 *
 * - @esbuild-kit/* — transitive via drizzle-kit (latest stable still
 *   depends on them alongside tsx).
 * - prebuild-install — transitive via just-bash's optional @mongodb-js/zstd.
 * - node-domexception — transitive via wrangler → cloudflare → formdata-node.
 * - workers-ai-provider — direct dependency, deprecated upstream in favour
 *   of createAI from agents/models/ai-sdk; migration is a code change
 *   tracked separately from the currency bump.
 */
const ALLOWED_DEPRECATED = new Set([
  "@esbuild-kit/core-utils",
  "@esbuild-kit/esm-loader",
  "node-domexception",
  "prebuild-install",
  "workers-ai-provider",
]);

describe("deprecated dependency census", () => {
  it("lockfile deprecated set is exactly the allowed census", () => {
    const lock = JSON.parse(read("package-lock.json"));
    const found = new Set<string>();
    for (const [pkgPath, meta] of Object.entries<any>(lock.packages ?? {})) {
      if (meta?.deprecated && pkgPath.startsWith("node_modules/")) {
        found.add(pkgPath.slice("node_modules/".length).split("/node_modules/").pop()!);
      }
    }
    expect([...found].sort()).toEqual([...ALLOWED_DEPRECATED].sort());
  });
});
