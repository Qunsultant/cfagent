// @vitest-environment node
/**
 * #8127 (6b of #7466) — Options Copilot doors live in the SupraRes
 * doors home, never in the Orchestrator folder. Both directions:
 * new homes exist and are consumed; old homes are absent from src,
 * archived path-mirrored, and no src/test file imports the old paths.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const NEW_HOMES = [
  "src/supra/suprares/doors/optionsStrategyDoor.ts",
  "src/supra/suprares/doors/optionsStageControlDoor.ts",
  "src/supra/suprares/doors/optionsCopilotMcpTools.ts",
];
const OLD_HOMES = [
  "src/agents/orchestrator/meshOptionsStrategyDoor.ts",
  "src/agents/orchestrator/meshOptionsStageControlDoor.ts",
];
const ARCHIVED = [
  "archive/src/agents/orchestrator/meshOptionsStrategyDoor.deprecated.ts",
  "archive/src/agents/orchestrator/meshOptionsStageControlDoor.deprecated.ts",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

describe("options copilot doors home (#8127)", () => {
  it("new SupraRes homes exist and carry the door entry points", () => {
    expect(readFileSync(NEW_HOMES[0], "utf8")).toContain("runOptionsStrategyScreenViaGateway");
    expect(readFileSync(NEW_HOMES[1], "utf8")).toContain("controlOptionsStageViaGateway");
  });

  it("old Orchestrator homes are absent and archived with superseded-by markers", () => {
    for (const old of OLD_HOMES) expect(existsSync(old), old).toBe(false);
    for (const archived of ARCHIVED) {
      expect(existsSync(archived), archived).toBe(true);
      expect(readFileSync(archived, "utf8")).toContain("@deprecated (gitops section 22)");
    }
  });

  it("zero old-path imports remain in src or tests", () => {
    const offenders: string[] = [];
    for (const file of [...walk("src"), ...walk("tests")]) {
      if (file.endsWith("options_doors_home_8127.test.ts")) continue;
      const text = readFileSync(file, "utf8");
      if (
        text.includes("orchestrator/meshOptionsStrategyDoor") ||
        text.includes("orchestrator/meshOptionsStageControlDoor")
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no platform command remains for the options tools (direct doors only)", () => {
    const mesh = readFileSync("src/mcps/openaimp/meshDoorCommands.ts", "utf8");
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    for (const text of [mesh, commands]) {
      expect(text).not.toContain("RunOptionsStrategyScreenCommand");
      expect(text).not.toContain("OptionsCopilotStageControlCommand");
    }
    const door = readFileSync(NEW_HOMES[2], "utf8");
    // #8167: registration goes through the SupraVia framework
    // wrapper; the door home declares, it does not register.
    expect(door).toContain("registerMcpOperations");
    expect(door).not.toMatch(/\.registerTool\s*\(/);
    expect(door).not.toContain("PlatformCommandRegistry");
    expect(door).not.toContain("McpToolFactory");
  });
});
