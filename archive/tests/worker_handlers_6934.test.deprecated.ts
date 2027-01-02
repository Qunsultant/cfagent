// superseded-by: tests/supra/supraops/component/worker-handlers-6934.generated.contract.small.i2.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOTS = ["src/server", "src/services", "src/api", "src/workflows", "src/mcps"];

function walkTs(dir: string): string[] {
  const fullDir = path.resolve(process.cwd(), dir);
  if (!fs.existsSync(fullDir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const full = path.join(fullDir, entry.name);
    if (entry.isDirectory()) out.push(...walkTs(path.relative(process.cwd(), full)));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

describe("#6934 Worker handlers live in src/server/routes/handlers/", () => {
  it("no platform module imports from server/routes/handlers/", () => {
    const violations: string[] = [];
    for (const root of ROOTS) {
      for (const file of walkTs(root)) {
        const src = fs.readFileSync(file, "utf8");
        if (/(?:from|import\()\s*["'][^"']*agents\/routes\//.test(src)) {
          violations.push(path.relative(process.cwd(), file).replace(/\\/g, "/"));
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
