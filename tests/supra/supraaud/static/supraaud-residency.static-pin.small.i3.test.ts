/**
 * #8125 slice 2 — SupraAud residency pin.
 * Security-audit units live in src/supra/supraaud/ behind @supra/aud;
 * old data/services locations are archived path-mirrored, zero callers.
 * #CISO-bhdm
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MOVED: Array<[string, string]> = [
  ["src/supra/supraaud/ports/auditLogPorts.ts", "src/supra/supraaud/ports/auditLogPorts.ts"],
  ["src/supra/supraaud/ports/auditPolicyPorts.ts", "src/supra/supraaud/ports/auditPolicyPorts.ts"],
  ["src/supra/supraaud/adapters/d1AuditAdapter.ts", "src/supra/supraaud/adapters/d1AuditAdapter.ts"],
  ["src/supra/supraaud/adapters/d1AuditEventAdapter.ts", "src/supra/supraaud/adapters/d1AuditEventAdapter.ts"],
  ["src/supra/supraaud/adapters/d1AuditPolicyAdapter.ts", "src/supra/supraaud/adapters/d1AuditPolicyAdapter.ts"],
  ["src/supra/supraaud/adapters/inMemoryAuditPolicyAdapter.ts", "src/supra/supraaud/adapters/inMemoryAuditPolicyAdapter.ts"],
  ["src/supra/supraaud/adapters/createAuditEventPorts.ts", "src/supra/supraaud/adapters/createAuditEventPorts.ts"],
  ["src/supra/supraaud/adapters/createAuditPolicyPorts.ts", "src/supra/supraaud/adapters/createAuditPolicyPorts.ts"],
  ["src/supra/supraaud/core/auditGate.ts", "src/supra/supraaud/core/auditGate.ts"],
  ["src/supra/supraaud/core/auditChainVerification.ts", "src/supra/supraaud/core/auditChainVerification.ts"],
  ["src/supra/supraaud/core/auditTamperAlert.ts", "src/supra/supraaud/core/auditTamperAlert.ts"],
];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

describe("SupraAud residency (#8125 slice 2)", () => {
  it("units landed in the home, old locations archived path-mirrored", () => {
    for (const [oldPath, newPath] of MOVED) {
      expect(existsSync(newPath), newPath).toBe(true);
      expect(existsSync(oldPath), oldPath).toBe(false);
      expect(
        existsSync(`archive/${oldPath.replace(/\.ts$/, ".deprecated.ts")}`),
        oldPath,
      ).toBe(true);
    }
  });

  it("zero callers import the old locations; consumers use @supra/aud", () => {
    const bases = MOVED.map(([o]) => o.split("/").pop()!.replace(".ts", ""));
    const offenders: string[] = [];
    for (const root of ["src", "tests"]) {
      for (const file of walk(root)) {
        if (!/\.(ts|tsx)$/.test(file)) continue;
        if (file.endsWith("supraaud-residency.static-pin.small.i3.test.ts")) continue;
        const text = readFileSync(file, "utf8");
        for (const base of bases) {
          const re = new RegExp(`from "[^"]*/${base}"|import\\("[^"]*/${base}"\\)|vi\\.mock\\("[^"]*/${base}"`);
          if (re.test(text) && !file.startsWith("src/supra/supraaud/")) {
            offenders.push(`${file} -> ${base}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
