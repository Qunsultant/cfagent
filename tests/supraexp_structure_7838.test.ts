import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Structure-first gate (#7838): SupraExp files land in structure folders,
 * never flat. EquityHub naming over existing surfaces; routes migrate later.
 */
const ROOT = join(process.cwd(), "src/supra/supraexp");
const TOP_DIRS = [
  "adapters", "composition", "config", "core", "doors", "generated",
  "hubs", "invhub", "ports", "registry", "seam", "shell",
].sort();
const EQUITYHUB_DIRS = [
  "fluent", "new-screen", "opportunity-hunt", "patterns", "presets", "research", "run-report",
].sort();

function entries(dir: string) {
  return readdirSync(dir).map((name) => ({
    name,
    isDir: statSync(join(dir, name)).isDirectory(),
  }));
}

describe("supraexp structure-first gate (#7838)", () => {
  it("no flat files under supraexp/ except the barrel index.ts", () => {
    const flat = entries(ROOT).filter((e) => !e.isDir && e.name !== "index.ts");
    expect(flat.map((e) => e.name)).toEqual([]);
  });

  it("top-level structure folders are exactly the canonical set", () => {
    const dirs = entries(ROOT).filter((e) => e.isDir).map((e) => e.name).sort();
    expect(dirs).toEqual(TOP_DIRS);
  });

  it("every structure folder carries a barrel index.ts", () => {
    for (const dir of TOP_DIRS) {
      if (dir === "config") continue; // data home (nav-config.json)
      const files = entries(join(ROOT, dir)).filter((e) => !e.isDir).map((e) => e.name);
      expect(files, dir).toContain("index.ts");
    }
  });

  it("EquityHub subfolders are exactly the equity surface set, each with barrel", () => {
    const hub = join(ROOT, "hubs/equityhub");
    const dirs = entries(hub).filter((e) => e.isDir).map((e) => e.name).sort();
    expect(dirs).toEqual(EQUITYHUB_DIRS);
    for (const dir of EQUITYHUB_DIRS) {
      const files = entries(join(hub, dir)).filter((e) => !e.isDir).map((e) => e.name);
      expect(files, dir).toContain("index.ts");
    }
  });
});
