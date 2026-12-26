import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Anti-drift manifest gate (#3833, S10 of #3695).
 * Retired from flat tests/anti_drift_gate_3833.test.ts into the
 * mirrored generated suite (#8737, check (r)), titles preserved.
 *
 * The standards doc §6.3 names four anti-drift CI checks (style
 * conformance, color-palette conformance, component re-export
 * conformance, neutrality census). This gate is the single home that
 * proves they still exist and still assert: it loads
 * tests/anti_drift_manifest_3833.json and, for each entry, asserts the
 * enforcing file exists and still contains its marker string — the
 * assertion that gives the check its teeth. Deleting a check, or
 * weakening it (raising the ceiling, dropping pairs) without updating
 * the manifest in the same PR, fails here. Drift is explicit, never
 * silent.
 *
 * This gate does NOT re-run the checks (one of everything — no second
 * enforcement system). Each check runs in CI on its own file; this gate
 * only proves the checks are still there. The manifest also records the
 * adjacent guards (§2.1 contrast drift, §2.4 tokens:gen drift and token
 * tiers, §6.1 Rule-of-Three survivors) so the whole design-system
 * guard set has one inventory.
 */

const ROOT = join(__dirname, "..", "..", "..", "..");
const MANIFEST_PATH = join(ROOT, "tests", "anti_drift_manifest_3833.json");

/** The four §6.3 checks — the manifest must contain all of them. */
const SECTION_6_3 = [
  "style-conformance",
  "color-palette-conformance",
  "component-reexport-conformance",
  "neutrality-census",
];

interface ManifestEntry {
  check: string;
  section: string;
  file: string;
  enforces: string;
  baseline: string;
  marker: string;
}

interface Manifest {
  checks: ManifestEntry[];
}

const manifest: Manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));

/** True when the entry's enforcing file exists and still carries its marker. */
export function manifestEntryHolds(entry: ManifestEntry): boolean {
  const path = join(ROOT, entry.file);
  if (!existsSync(path)) return false;
  return readFileSync(path, "utf8").includes(entry.marker);
}

describe("anti-drift: manifest gate (#3833)", () => {
  it("the manifest covers all four §6.3 checks (completeness)", () => {
    const listed = new Set(manifest.checks.map((c) => c.check));
    for (const required of SECTION_6_3) {
      expect(listed.has(required), `§6.3 check "${required}" is missing from the manifest`).toBe(true);
    }
  });

  it("every manifest entry is well-formed (unique id, file, enforcer, baseline, marker)", () => {
    const ids = manifest.checks.map((c) => c.check);
    expect(new Set(ids).size, "duplicate check ids in the manifest").toBe(ids.length);
    for (const c of manifest.checks) {
      expect(c.check.trim().length, "check id required").toBeGreaterThan(0);
      expect(c.section.trim().length, `${c.check}: section required`).toBeGreaterThan(0);
      expect(c.file.trim().length, `${c.check}: file required`).toBeGreaterThan(0);
      expect(c.enforces.trim().length, `${c.check}: enforces required`).toBeGreaterThan(0);
      expect(c.baseline.trim().length, `${c.check}: baseline required`).toBeGreaterThan(0);
      expect(c.marker.trim().length, `${c.check}: marker required`).toBeGreaterThan(0);
    }
  });

  it("every check still exists and still asserts (marker present)", () => {
    const missing: string[] = [];
    for (const c of manifest.checks) {
      if (!manifestEntryHolds(c)) missing.push(`${c.check} (${c.file} — marker missing: ${c.marker})`);
    }
    expect(missing, `anti-drift checks weakened or deleted: ${missing.join("; ")}`).toEqual([]);
  });
});

describe("anti-drift: negative controls (#3833)", () => {
  it("a deleted check file fails the manifest lookup", () => {
    expect(
      manifestEntryHolds({
        check: "gone",
        section: "§6.3.9",
        file: "tests/no_such_check.test.ts",
        enforces: "nothing",
        baseline: "none",
        marker: "it(",
      }),
    ).toBe(false);
  });

  it("a weakened check (marker removed) fails the manifest lookup", () => {
    const real = manifest.checks.find((c) => c.check === "token-contrast-drift") as ManifestEntry;
    expect(
      manifestEntryHolds({ ...real, marker: "expect(PAIRS.length).toBe(9999);" }),
    ).toBe(false);
  });

  it("a §6.3 check missing from the manifest fails completeness", () => {
    const listed = new Set(manifest.checks.map((c) => c.check));
    expect(listed.has("neutrality-census")).toBe(true);
    expect(listed.has("not-a-real-check")).toBe(false);
  });
});
