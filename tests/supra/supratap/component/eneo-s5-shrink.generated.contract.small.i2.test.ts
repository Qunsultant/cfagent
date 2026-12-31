// Generated mirrored suite (check r): retired flat tests/eneo_s5_shrink_6120.test.ts title-preserved; census derived at run time.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ENEO S5 (#6120) shrink pin: derived counter columns in migration SQL may only shrink toward zero (counters are derived, never stored, in 3NF).
 * Baseline derived 2026-12-20 on the #8011 tree (8 entries).
 * New entries fail; eliminating one must delete its baseline row in
 * the same PR. Slice done when this list is empty (or every remaining
 * entry carries a recorded disposition in the slice issue).
 */
const BASELINE = new Set([
  "contract_count",
  "failed_count",
  "failed_unit_count",
  "ideas_count",
  "moved_count",
  "redemption_count",
  "skipped_count",
  "unit_count",
]);

describe("ENEO S5 shrink pin (#6120)", () => {
  it("baseline only shrinks", () => {
    const sql = readdirSync("src/data/migrations")
      .filter((f) => f.endsWith(".sql"))
      .map((f) => readFileSync(join("src/data/migrations", f), "utf8"))
      .join("\n");
    const current = [
      ...new Set([...sql.matchAll(/`([a-z_]+_(?:count|total))`/g)].map((m) => m[1])),
    ];
    expect(
      current.filter((f) => !BASELINE.has(f)),
      "new entries are forbidden",
    ).toEqual([]);
    expect(
      [...BASELINE].filter((f) => !current.includes(f)),
      "eliminated: delete baseline row in same PR",
    ).toEqual([]);
  });
});

// Capability residency (#7665): supratap consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("supratap capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/supratap/adapters/brokers/alpaca/optionsData.ts",
      "src/supra/supratap/adapters/brokers/etrade/quoteTrace.ts",
      "src/supra/supratap/adapters/brokers/public/publicData.ts",
      "src/supra/supratap/adapters/d1EnrichmentAdapter.ts",
      "src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts",
      "src/supra/supratap/feed/pipeline/feedJobOutcomes.ts",
      "src/supra/supratap/feed/pipeline/feedJobs.ts",
      "src/supra/supratap/feed/pipeline/feedProviderWiring.ts",
      "src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring.ts",
      "src/supra/supratap/ports/providerCapturePorts.ts",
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
