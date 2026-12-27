// superseded-by: tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";

/**
 * #7531 retire shrink pin: the live DO adapter set may only shrink.
 * Re-derived 2026-12-23 on latest main: the #7530 DO-exit deleted
 * every src/data/doSqlite*Adapter.ts (the screener-preset adapter
 * archived under #7531), so the baseline is empty — the done state.
 * A new doSqlite adapter fails this pin.
 */
const BASELINE = new Set<string>([]);

describe("#7531 DO adapter retire shrink pin", () => {
  it("live DO adapter set only shrinks", () => {
    const current = readdirSync("src/data")
      .filter((f) => /^doSqlite.*Adapter\.ts$/.test(f))
      .map((f) => `src/data/${f}`);
    expect(
      current.filter((f) => !BASELINE.has(f)),
      "new DO adapters are forbidden",
    ).toEqual([]);
    expect(
      [...BASELINE].filter((f) => !current.includes(f)),
      "retired: delete baseline row in same PR",
    ).toEqual([]);
  });
});
