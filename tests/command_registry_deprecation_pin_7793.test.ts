/**
 * Issue #7793 — enforcement pin for the command-registry deprecation.
 *
 * Owner ruling 2026-12-15: the orchestrator remains a Think agent owning
 * only the chat turn and delegation; it consumes capabilities through its
 * built-in MCP client calling our MCP server (supravia-SW-7, corrected in
 * this PR). `PlatformCommandRegistry` is deprecated shrink-only in the
 * deprecation ledger: no new command registrations, no new consumers,
 * retired per capability as its service lands, deleted at zero
 * consumers. This pin is the guarantee that lands with the rule — a way
 * alone is how the bypass got taught in the first place.
 *
 * Baselines captured 2026-12-16 (base main 667edf79), re-derived
 * 2026-12-18 on main 9713f06e: unchanged 166 registrations
 * (157+9), 2 direct, 8 consumers, 0 agent registry imports,
 * 2 agent direct-execution consumers.
 * Every baseline only ratchets DOWN: a rise fails CI, and the PR that
 * caused it must move the operation into its capability service with
 * generated v2 API + MCP doors instead — never raise a baseline.
 *
 * Counting rules:
 *  - Command registrations: `self.registerTool(` call sites in
 *    src/mcps/openaimp/commands.ts (157) plus
 *    `registerBootstrapDomainCommand("` calls in
 *    src/services/platformDomainCommands.ts (9) = 166. The two direct
 *    `PlatformCommandRegistry.registerTool(` sites are the register
 *    function and the bootstrap wrapper themselves, pinned separately
 *    at <= 2 so a new direct registration anywhere also fails.
 *    `server.registerTool(` is NOT counted: that is the MCP server door
 *    registering its tools, the desired end state.
 *  - Registry consumers: files importing from a `platformCommandRegistry`
 *    module path — the 8-file allowlist below.
 *  - Agent consumers: files under src/agents/** importing
 *    `platformCommandRegistry` (baseline ZERO — no agent may import the
 *    registry, ever) or `platformTurnTools` direct execution (the
 *    2-file shrink-only allowlist below, retired when the orchestrator
 *    is back on the built-in MCP client).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const SRC_DIR = path.join(REPO_ROOT, "src");
const SCANNED_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);

/** #7793 shrink-only baselines — lower these as slices land, never raise. */
const REGISTRATION_BASELINE = 166;
const DIRECT_REGISTRATION_BASELINE = 2;

const REGISTRY_CONSUMER_ALLOWLIST = [
  "src/mcps/openaimp/commands.ts",
  "src/mcps/openaimp/index.ts",
  "src/mcps/scanner/workerScannerHandler.ts",
  "src/server/routes/handlers/payments.ts",
  "src/server/routes/handlers/restToolBridge.ts",
  "src/services/platformDomainCommands.ts",
  "src/services/platformTurnTools.ts",
  "src/supra/supraflo/core/asyncJobs.ts",
];

const AGENT_TURN_TOOLS_ALLOWLIST = [
  "src/agents/orchestrator.ts",
  "src/agents/orchestrator/chatTurnHelpers.ts",
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (SCANNED_EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const FILES = walk(SRC_DIR).map((full) => ({
  rel: path.relative(REPO_ROOT, full).split(path.sep).join("/"),
  text: readFileSync(full, "utf8"),
}));

function countMatches(text: string, re: RegExp): number {
  return [...text.matchAll(re)].length;
}

function importersOf(moduleName: string): string[] {
  const re = new RegExp(
    `(?:from\\s+|import\\s*\\(\\s*)["'][^"']*${moduleName}["']`,
  );
  return FILES.filter((f) => re.test(f.text)).map((f) => f.rel).sort();
}

describe("issue #7793 — command registry deprecation pin", () => {
  it("command registrations only shrink (no new registrations)", () => {
    const selfRegistrations = FILES.reduce(
      (n, f) => n + countMatches(f.text, /\bself\.registerTool\(/g),
      0,
    );
    const bootstrapRegistrations = FILES.reduce(
      (n, f) =>
        n + countMatches(f.text, /\bregisterBootstrapDomainCommand\(\s*"/g),
      0,
    );
    const total = selfRegistrations + bootstrapRegistrations;
    expect(
      total,
      `command registrations rose to ${total} (baseline ${REGISTRATION_BASELINE}, #7793 shrink-only): move the operation into its capability service with generated doors instead of registering a command`,
    ).toBeLessThanOrEqual(REGISTRATION_BASELINE);
  });

  it("direct PlatformCommandRegistry.registerTool sites only shrink", () => {
    const direct = FILES.reduce(
      (n, f) =>
        n + countMatches(f.text, /\bPlatformCommandRegistry\.registerTool\(/g),
      0,
    );
    expect(
      direct,
      `direct registry registration sites rose to ${direct} (baseline ${DIRECT_REGISTRATION_BASELINE}, #7793 shrink-only)`,
    ).toBeLessThanOrEqual(DIRECT_REGISTRATION_BASELINE);
  });

  it("no new consumers of platformCommandRegistry beyond the allowlist", () => {
    const consumers = importersOf("platformCommandRegistry");
    const fresh = consumers.filter(
      (c) => !REGISTRY_CONSUMER_ALLOWLIST.includes(c),
    );
    expect(
      fresh,
      `new platformCommandRegistry consumer(s) ${fresh.join(", ")} (#7793: consume the capability service through its v2 API or MCP door)`,
    ).toEqual([]);
  });

  it("no agent imports the command registry (baseline zero)", () => {
    const agentImporters = importersOf("platformCommandRegistry").filter(
      (c) => c.startsWith("src/agents/"),
    );
    expect(
      agentImporters,
      `agent file(s) importing the command registry: ${agentImporters.join(", ")} (#7793: agents consume our MCP server through the built-in MCP client, supravia-SW-7)`,
    ).toEqual([]);
  });

  it("agent direct-execution (platformTurnTools) consumers only shrink", () => {
    const agentConsumers = importersOf("platformTurnTools").filter((c) =>
      c.startsWith("src/agents/"),
    );
    const fresh = agentConsumers.filter(
      (c) => !AGENT_TURN_TOOLS_ALLOWLIST.includes(c),
    );
    expect(
      fresh,
      `new agent platformTurnTools consumer(s) ${fresh.join(", ")} (#7793 shrink-only allowlist; retired when the orchestrator is back on the built-in MCP client)`,
    ).toEqual([]);
  });
});
