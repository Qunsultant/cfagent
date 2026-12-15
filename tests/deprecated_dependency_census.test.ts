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
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const lock = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8")
);

const ALLOWED_DEPRECATED = new Set([
  "@esbuild-kit/core-utils",
  "@esbuild-kit/esm-loader",
  "node-domexception",
  "prebuild-install",
  "workers-ai-provider",
]);

describe("deprecated dependency census", () => {
  it("lockfile deprecated set is exactly the allowed census", () => {
    const found = new Set<string>();
    for (const [pkgPath, meta] of Object.entries<any>(lock.packages ?? {})) {
      if (meta?.deprecated && pkgPath.startsWith("node_modules/")) {
        found.add(pkgPath.slice("node_modules/".length).split("/node_modules/").pop()!);
      }
    }
    expect([...found].sort()).toEqual([...ALLOWED_DEPRECATED].sort());
  });
});
