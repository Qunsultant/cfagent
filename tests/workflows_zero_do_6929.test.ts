import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WORKFLOWS_DIR = join(__dirname, "..", "src", "workflows");

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walkTs(full));
    } else if (entry.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("#6929 Workflows zero-DO boundary", () => {
  it("src/workflows/ contains zero actorGateway calls or DO namespace usages", () => {
    for (const file of walkTs(WORKFLOWS_DIR)) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toContain("actorGateway");
      expect(src).not.toContain("cloudflareActorGateway");
    }
  });
});
