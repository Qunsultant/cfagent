import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SERVICES_DIR = path.resolve(process.cwd(), "src/services");
const ALLOWED_FILES = new Set([
  "cloudflareActorGateway.ts",
  "actorGatewayPorts.ts",
  // `cfpayLedger.ts` writes to DO-SQLite `mas_transactions` in OrchestratorAgent
  // (tracked for D1 ledger migration separately; pinned by cfpay_ledger.test.ts).
  "cfpayLedger.ts",
]);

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

describe("#6930 unidirectional DO boundary: src/services/ makes zero DO calls", () => {
  it("contains no actorGateway.stub/dispatch or DO namespace idFromName/idFromString/.get() calls", () => {
    const violations: string[] = [];
    for (const file of walkTs(SERVICES_DIR)) {
      const base = path.basename(file);
      if (ALLOWED_FILES.has(base)) continue;
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      if (/\bactorGateway\.(stub|dispatch)\b/.test(src)) {
        violations.push(`${rel}: calls actorGateway.stub/dispatch`);
      }
      if (/\.idFromName\(|\.idFromString\(/.test(src)) {
        violations.push(`${rel}: calls DO namespace idFromName/idFromString`);
      }
      if (/env\.[A-Z0-9_]+_(AGENT|STORE)\??\.get\(/.test(src)) {
        violations.push(`${rel}: calls DO namespace .get()`);
      }
    }
    expect(violations).toEqual([]);
  });
});
