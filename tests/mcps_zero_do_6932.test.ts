import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MCPS_DIR = path.resolve(process.cwd(), "src/mcps");

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTs(full));
    } else if (entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("#6932 unidirectional DO boundary: src/mcps/ makes zero DO calls and has no McpAgent classes", () => {
  it("contains no actorGateway calls, DO namespace idFromName/idFromString/.get(), or McpAgent subclasses", () => {
    const violations: string[] = [];
    for (const file of walkTs(MCPS_DIR)) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      if (/\bactorGateway\.(stub|dispatch)\b/.test(src)) {
        violations.push(`${rel}: calls actorGateway.stub/dispatch`);
      }
      if (/\.idFromName\(|\.idFromString\(/.test(src)) {
        violations.push(`${rel}: calls DO namespace idFromName/idFromString`);
      }
      if (/extends\s+McpAgent\b/.test(src)) {
        violations.push(`${rel}: defines McpAgent DO subclass`);
      }
    }
    expect(violations).toEqual([]);
  });
});
