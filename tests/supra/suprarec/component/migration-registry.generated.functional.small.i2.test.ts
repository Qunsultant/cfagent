// @vitest-environment node
/**
 * Generated mirrored contract (#8691): migration registry cases
 * generated from the journal/filesystem registry — Drizzle Kit is
 * the one migration mechanism (vendor-agnostic; target is
 * configuration in drizzle.config.ts). No custom planner.
 * Retired manual test on generated equivalence, titles preserved:
 * tests/migration_registry.test.ts
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const MIGRATIONS = path.join(ROOT, "src/data/migrations");

describe("drizzle-kit migration registry", () => {
  it("journal covers every migration file exactly once, in order", () => {
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    const journal = JSON.parse(readFileSync(path.join(MIGRATIONS, "meta/_journal.json"), "utf8"));
    expect(journal.entries.map((e: { tag: string }) => `${e.tag}.sql`)).toEqual(files);
  });

  it("no migration chunk is empty or comment-only (libsql batch rejects it)", () => {
    for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith(".sql"))) {
      for (const chunk of readFileSync(path.join(MIGRATIONS, f), "utf8").split("--> statement-breakpoint")) {
        expect(chunk.replace(/--.*/g, "").trim(), `${f} has an empty chunk`).not.toBe("");
      }
    }
  });

  it("custom planner is gone; drizzle-kit migrate is the apply path", () => {
    expect(existsSync(path.join(ROOT, "scripts/ci/predeploy-d1-migrate.mjs"))).toBe(false);
    const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts["db:migrate:local"]).toBe("drizzle-kit migrate");
    expect(pkg.scripts["db:migrate:remote"]).toBe("drizzle-kit migrate");
    expect(pkg.scripts["db:generate"]).toBe("drizzle-kit generate");
  });
});
