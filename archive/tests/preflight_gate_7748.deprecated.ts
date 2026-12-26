// Superseded by tests/supra/supraivv/component/live-proof.generated.functional.small.i2.test.ts (#8744, titles preserved). Archived path-mirrored, zero callers.
// Preflight gate (quality way suprahub-SW-21, owner 2026-12-15):
// first-attempt merge — stale-base check + pin impact preview +
// affected-test local CI replication, before push.
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs CI script, no types
import { staleBaseVerdict, formatPinImpact } from "../scripts/ci/preflight.mjs";
// @ts-expect-error plain .mjs CI script, no types
import { pinImpact } from "../scripts/ci/select-affected-tests.mjs";

describe("stale-base check", () => {
  it("current base passes, stale base fails, --allow-stale overrides", () => {
    expect(staleBaseVerdict(0).ok).toBe(true);
    expect(staleBaseVerdict(3).ok).toBe(false);
    expect(staleBaseVerdict(3).reason).toContain("rebase");
    expect(staleBaseVerdict(3, true).ok).toBe(true);
  });
});

describe("pin impact preview", () => {
  const root = mkdtempSync(join(tmpdir(), "preflight-7748-"));
  mkdirSync(join(root, "config"), { recursive: true });
  writeFileSync(join(root, "config/pin-registry.json"), JSON.stringify({
    entries: [
      { test: "tests/a_pin.test.ts", triggers: ["src/security", "docs/supra/supraway.md"] },
      { test: "tests/b_census.test.ts", triggers: ["src/client"] },
    ],
  }));
  it("maps changed paths to triggered pin suites with matched triggers", () => {
    const hits = pinImpact(["src/security/auth.ts", "docs/supra/supraway.md"], root);
    expect(hits).toEqual([
      { test: "tests/a_pin.test.ts", triggers: ["src/security", "docs/supra/supraway.md"] },
    ]);
    expect(formatPinImpact(hits)).toContain("tests/a_pin.test.ts");
  });
  it("no trigger, no impact", () => {
    expect(pinImpact(["src/other.ts"], root)).toEqual([]);
    expect(formatPinImpact([])).toContain("no pin/census suite");
  });
});
