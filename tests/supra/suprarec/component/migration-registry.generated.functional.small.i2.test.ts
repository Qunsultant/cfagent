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
    // Journal order is apply order, not filename order: main's
    // journal idx 0-21 stands as-is (eneo_s8_json_6128 journaled
    // idx 21 on main); research_tasks_7895 appends last (idx 22)
    // so no applied version renumbers (#7895).
    const files = readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const journal = JSON.parse(readFileSync(path.join(MIGRATIONS, "meta/_journal.json"), "utf8"));
    const tags = journal.entries.map((e: { tag: string }) => `${e.tag}.sql`);
    const research = "20261226214246_baseline_8399.sql";
    const expected = files.filter((f) => f !== research).concat(research);
    expect(tags).toEqual(expected);
    expect(journal.entries.map((e: { idx: number }) => e.idx)).toEqual(
      tags.map((_: string, i: number) => i),
    );
    const whens = journal.entries.map((e: { when: number }) => e.when);
    expect(whens[whens.length - 1]).toBeGreaterThan(whens[whens.length - 2]);
  });

  it("no migration chunk is empty or comment-only (libsql batch rejects it)", () => {
    for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith(".sql"))) {
      for (const chunk of readFileSync(path.join(MIGRATIONS, f), "utf8").split(
        "--> statement-breakpoint",
      )) {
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

// Capability residency (#7665): suprarec consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("suprarec capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/suprarec/adapters/d1JobOutcomeAdapter.ts",
      "src/supra/suprarec/adapters/d1ScreeningActivityAdapter.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});
