// @vitest-environment node
/**
 * #8333 — registerTool ratchet (Policy Gate check (v), supravia-SW-11)
 * + #8421 Declared Doors import-order equivalence.
 *
 * Generated mirrored suite retiring the flat manual
 * tests/declared_doors_import_order_8421.test.ts: both manual titles
 * preserved verbatim with the same assertions, plus planted
 * registerTool fixtures proving check (v) fails new/expanded hand
 * registration and passes removal, the approved registrar home, and
 * rename-carried counts. Census is derived by the gate from the
 * tree at base vs head — no hand allowlist/baseline here.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PYTHON_BIN = process.platform === "win32" ? "python" : "python3";
const SCRIPT_PATH = resolve(__dirname, "../../../../scripts/supraops/verify/policy_gate/__main__.py");

function git(dir: string, args: string[]): void {
  execFileSync("git", args, { cwd: dir, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
}

function gateFixture(opts: {
  base?: Record<string, string>;
  head?: Record<string, string>;
  renames?: Array<[string, string]>;
}): { status: number; stdout: string } {
  const dir = mkdtempSync(join(tmpdir(), "cfagent-register-tool-"));
  const writeAll = (files: Record<string, string>) => {
    for (const [rel, content] of Object.entries(files)) {
      const target = join(dir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  };
  try {
    git(dir, ["init", "-b", "main"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    git(dir, ["config", "user.name", "Test Runner"]);
    writeAll({
      "CHANGELOG.md": "# Changelog\n\n## [Unreleased]\n\n- base\n",
      "tests/unit.test.ts": "test('truthy', () => {});\n",
      "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
        "import { it } from 'vitest';\nit('truthy', () => {});\n",
      ...(opts.base ?? {}),
    });
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-m", "chore: base"]);
    git(dir, ["checkout", "-b", "branch-register-tool"]);
    for (const [oldPath, newPath] of opts.renames ?? []) {
      const target = join(dir, newPath);
      mkdirSync(dirname(target), { recursive: true });
      renameSync(join(dir, oldPath), target);
    }
    unlinkSync(join(dir, "tests/unit.test.ts"));
    writeAll({
      "archive/tests/unit.test.deprecated.ts": "test('truthy', () => {});\n",
      "changelog.d/8333-register-tool.md": "### Fixed\n\n- registerTool fixture\n",
      ...(opts.head ?? {}),
    });
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-m", "feat: registerTool fixture"]);
    try {
      const stdout = execFileSync(PYTHON_BIN, [SCRIPT_PATH, "--base", "main", "--head", "HEAD"], {
        cwd: dir,
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: "pull_request",
          PR_TITLE: "feat(supravia): registerTool fixture",
          PR_BODY:
            "Qunsultant/cfagent#8333\n#CBO-mlops\nProcess documentation impact: none — fixture body text\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: behavior — fixture body; no new manual pin/census\nDecision documentation: none — fixture body, no decision made here\nADD.md conformance: fixture",
          PR_LABELS: "lane:cbo-mlops",
        },
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { status: 0, stdout };
    } catch (err: any) {
      return { status: err.status ?? 1, stdout: (err.stdout || "") + "\n" + (err.stderr || "") };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const HAND = "export function reg(server: any) { server.registerTool('thing_read', {}, () => 1); }\n";
const HAND_TWO =
  "export function reg(server: any) { server.registerTool('thing_read', {}, () => 1); server.registerTool('thing_write', {}, () => 2); }\n";

describe("registerTool ratchet (#8333)", () => {
  it("(v) rejects new hand registerTool outside the approved registrar", () => {
    const res = gateFixture({ head: { "src/things/tools.ts": HAND } });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(v) registerTool ratchet: hand registerTool in src/things/tools.ts 0->1");
  });

  it("(v) rejects expanding an existing hand registerTool file, passes removal", () => {
    const expanded = gateFixture({
      base: { "src/things/tools.ts": HAND },
      head: { "src/things/tools.ts": HAND_TWO },
    });
    expect(expanded.status).toBe(1);
    expect(expanded.stdout).toContain("src/things/tools.ts 1->2");
    const removal = gateFixture({
      base: { "src/things/tools.ts": HAND_TWO },
      head: { "src/things/tools.ts": HAND },
    });
    expect(removal.status).toBe(0);
  });

  it("(v) passes the approved registrar home and rename-carried counts", () => {
    const registrar = gateFixture({
      base: { "src/supra/supravia/gateway/registerMcpOperations.ts": HAND },
      head: { "src/supra/supravia/gateway/registerMcpOperations.ts": HAND_TWO },
    });
    expect(registrar.stdout).not.toContain("(v) registerTool ratchet");
    const renamed = gateFixture({
      base: { "src/things/tools.ts": HAND },
      renames: [["src/things/tools.ts", "src/things/movedTools.ts"]],
    });
    expect(renamed.status).toBe(0);
  });

  it("(v) does not count registerTool mentions in comments or strings", () => {
    const res = gateFixture({
      head: {
        "src/things/notes.ts":
          "// server.registerTool('x') is the old way\nexport const note = 'server.registerTool(';\n",
      },
    });
    expect(res.status).toBe(0);
  });
});

describe("Declared Doors import order (#8421)", () => {
  it("barrel-first load still defines trading, options, and reports doors", async () => {
    const barrel = await import("@supra/via");
    expect(typeof barrel.defineOperation).toBe("function");
    expect(typeof barrel.registerMcpOperations).toBe("function");

    const trading = await import("../../../../src/supra/supraexe/doors/tradingMcpTools");
    expect(trading.TRADING_DOORS.length).toBeGreaterThan(0);
    expect(trading.TRADING_DOORS.map((d: any) => d.mcpName)).toContain("propose_stock_trade");

    const options = await import("../../../../src/supra/suprares/doors/optionsCopilotMcpTools");
    expect(options.OPTIONS_COPILOT_DOORS.length).toBeGreaterThan(0);

    const reports = await import("../../../../src/supra/supradoc/doors/mcpTools");
    expect(reports.SUPRADOC_DOORS.length).toBeGreaterThan(0);
  });

  it("no src module imports the door framework from the whole barrel", () => {
    function walk(dir: string, out: string[] = []): string[] {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path, out);
        else if (/\.tsx?$/.test(entry.name)) out.push(path);
      }
      return out;
    }
    const offenders = walk("src").filter((file) =>
      /from\s+"@supra\/via"/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
