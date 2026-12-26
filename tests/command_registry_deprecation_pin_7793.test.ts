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
 * Audit 2026-12-20 (#7793 coordination slice, CLO-arsi): the remaining
 * consumers were re-derived from main. Direct registration already
 * landed for SupraPub/SupraTik/SupraSet/SupraSec/SupraLin/SupraRes
 * (server.registerTool from the capability home, composed in
 * src/mcps/v2/server.ts); SupraDoc direct registration rides its own
 * PR. What remains on the registry: 157 self.registerTool sites in
 * src/mcps/openaimp/commands.ts + 9 bootstrap domain commands, the
 * 8 registry consumers below, and 2 agent platformTurnTools
 * consumers. The audit found three blind spots in this pin, closed
 * here: (1) allowlists were subset checks, so a migrated consumer
 * left a stale entry that silently re-admitted a future consumer;
 * (2) a registration drop without lowering the baseline passed, so
 * the ratchet never actually ratcheted; (3) an agent importing
 * McpToolFactory from mcps/openaimp/commands (src/agents/mcpAdapter.ts,
 * manage_session_memory) bypassed the registry-import census entirely,
 * and executePlatformCommand importers were not censused at all.
 * Allowlists and baselines are now exact: shrinking requires removing
 * the entry / lowering the baseline in the same PR.
 *
 * Shrink 2026-12-21 (#8127 Options Copilot direct doors): the two
 * options command registrations left commands.ts; both tools
 * register directly from the SupraRes home, baseline 164 -> 162.
 *
 * Shrink 2026-12-20 (#7800 SupraDoc direct MCP registration): the three
 * report-asset command registrations left commands.ts; SupraDoc tools
 * register directly from the capability home through one adapter call
 * site, so self.registerTool sites drop 157 -> 155 and the baseline
 * ratchets 166 -> 164 in the same PR.
 *
 * Counting rules:
 *  - Command registrations: `self.registerTool(` call sites in
 *    src/** (129) plus `registerBootstrapDomainCommand("` calls in
 *    src/services/platformDomainCommands.ts (8) = 137 exact recount
 *    2026-12-25 (successor of #8008; main actual was 143 against a
 *    stale 160 baseline — ratchet lowered to exact, never raised).
 *    #7793 BIZ/TENANT slice: five commands
 *    (manage_categories/manage_referrals/manage_external_ads/
 *    get_revenue_summary/manage_tenants) moved to SupraSoc direct
 *    doors (mcp_soc_ + api_soc_ names) plus the get_revenue_summary
 *    bootstrap registration retired with them. The two direct
 *    `PlatformCommandRegistry.registerTool(` sites are the register
 *    function and the bootstrap wrapper themselves, pinned separately
 *    at exactly 2 so a new direct registration anywhere also fails.
 *    `server.registerTool(` is NOT counted: that is the MCP server door
 *    registering its tools, the desired end state.
 *  - Registry consumers: files importing from a `platformCommandRegistry`
 *    module path — the 8-file allowlist below, exact.
 *  - Agent consumers: files under src/agents/** importing
 *    `platformCommandRegistry` (baseline ZERO — no agent may import the
 *    registry, ever), `platformTurnTools` direct execution (the
 *    2-file shrink-only allowlist below, retired when the orchestrator
 *    is back on the built-in MCP client), or `McpToolFactory` from the
 *    commands layer (the 1-file shrink-only allowlist below).
 *  - Execution consumers: files importing `executePlatformCommand` —
 *    the 5-file allowlist below, exact.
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
const REGISTRATION_BASELINE = 137; // exact recount 2026-12-25 successor of #8008: main actual 143 (baseline 160 stale) -5 commands -1 bootstrap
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
  "src/agents/orchestrator/chatTurnContext.ts",
  "src/agents/orchestrator/chatTurnHelpers.ts",
];

/**
 * Agent files importing McpToolFactory from the commands layer —
 * direct in-process execution that bypasses both the registry census
 * and the built-in MCP client. Shrink-only; retired when
 * manage_session_memory moves behind its capability door (#7793).
 */
const AGENT_COMMAND_FACTORY_ALLOWLIST = ["src/agents/mcpAdapter.ts"];

/** Files importing executePlatformCommand — exact, shrink-only. */
const EXECUTE_PLATFORM_COMMAND_ALLOWLIST = [
  "src/mcps/openaimp/index.ts",
  "src/mcps/scanner/workerScannerHandler.ts",
  "src/server/routes/handlers/payments.ts",
  "src/services/platformTurnTools.ts",
  "src/supra/supraflo/core/asyncJobs.ts",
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

function symbolImportersOf(symbol: string): string[] {
  const re = new RegExp(
    `import\\s*\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from\\s*["']`,
    "s",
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
      total > REGISTRATION_BASELINE
        ? `command registrations rose to ${total} (baseline ${REGISTRATION_BASELINE}, #7793 shrink-only): move the operation into its capability service with generated doors instead of registering a command`
        : `command registrations dropped to ${total} (baseline ${REGISTRATION_BASELINE}): lower REGISTRATION_BASELINE to ${total} in this PR so the ratchet holds (#7793)`,
    ).toBe(REGISTRATION_BASELINE);
  });

  it("direct PlatformCommandRegistry.registerTool sites only shrink", () => {
    const direct = FILES.reduce(
      (n, f) =>
        n + countMatches(f.text, /\bPlatformCommandRegistry\.registerTool\(/g),
      0,
    );
    expect(
      direct,
      `direct registry registration sites are ${direct} (baseline ${DIRECT_REGISTRATION_BASELINE}, #7793 shrink-only exact): a rise registers a new command; a drop must lower the baseline in the same PR`,
    ).toBe(DIRECT_REGISTRATION_BASELINE);
  });

  it("registry consumers match the allowlist exactly (no new, no stale)", () => {
    const consumers = importersOf("platformCommandRegistry");
    expect(
      consumers,
      `platformCommandRegistry consumers diverged from the #7793 allowlist: a new consumer must consume the capability service through its v2 API or MCP door; a migrated consumer must remove its allowlist entry in the same PR`,
    ).toEqual([...REGISTRY_CONSUMER_ALLOWLIST].sort());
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

  it("agent direct-execution (platformTurnTools) consumers match exactly", () => {
    const agentConsumers = importersOf("platformTurnTools").filter((c) =>
      c.startsWith("src/agents/"),
    );
    expect(
      agentConsumers,
      `agent platformTurnTools consumers diverged from the #7793 shrink-only allowlist: a new consumer executes in-process instead of through the built-in MCP client; a retired consumer must remove its entry in the same PR`,
    ).toEqual([...AGENT_TURN_TOOLS_ALLOWLIST].sort());
  });

  it("agent McpToolFactory consumers match exactly (commands-layer bypass)", () => {
    const agentConsumers = symbolImportersOf("McpToolFactory").filter((c) =>
      c.startsWith("src/agents/"),
    );
    expect(
      agentConsumers,
      `agent McpToolFactory consumers diverged from the #7793 shrink-only allowlist: agents consume our MCP server through the built-in MCP client, never the commands layer directly; a retired consumer must remove its entry in the same PR`,
    ).toEqual([...AGENT_COMMAND_FACTORY_ALLOWLIST].sort());
  });

  it("executePlatformCommand consumers match the allowlist exactly", () => {
    const consumers = symbolImportersOf("executePlatformCommand");
    expect(
      consumers,
      `executePlatformCommand consumers diverged from the #7793 allowlist: a new consumer executes through the deprecated registry instead of the capability door; a migrated consumer must remove its entry in the same PR`,
    ).toEqual([...EXECUTE_PLATFORM_COMMAND_ALLOWLIST].sort());
  });
});
