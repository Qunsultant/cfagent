/**
 * Policy Gate check (r) — generated mirrored tests (#8621, census/pairing #8643).
 * Owner direction 2026-12-25: every PR manual tests retire, generated
 * tests come in, test folders mirror capability folders. Cases are
 * generated from the rule matrix below against an isolated git repo;
 * the gate derives everything from the diff, no hand pin/list.
 * GoF: Strategy (case strategy per rule); SOLID: SRP/DIP (gate depends
 * on diff shape, not capability internals).
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import * as fs from "node:fs";
import * as os from "node:os";

const PYTHON_BIN = process.platform === "win32" ? "python" : "python3";
const SCRIPT_PATH = path.resolve(
  __dirname,
  "../../../../scripts/supraops/verify/policy_gate/__main__.py",
);

function git(dir: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function write(dir: string, rel: string, content: string): void {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

const BODY = [
  "Qunsultant/cfagent#8643",
  "#CBO-mlops",
  "Process documentation impact: none — fixture",
  "Out of scope: none",
  "Reuse class: enhancement",
  "Dependencies: none",
  "Generation: generated — tests/supra/supratik/component/qa-generated-tools.property.small.i2.test.ts family=supratik/flat-manual-generated; retires tests/flat_manual.test.ts; no new manual pin/census",
  "Decision documentation: none — fixture body, no decision made",
  "ADD.md conformance: fixture",
].join("\n");

function fixture(
  mutate: (dir: string) => void,
  body: string = BODY,
): { status: number; stdout: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-ivv-8621-"));
  try {
    git(dir, ["init", "-b", "main"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    git(dir, ["config", "user.name", "Test Runner"]);
    write(dir, "CHANGELOG.md", "# Changelog\n\n## [Unreleased]\n\n- base\n");
    write(dir, "src/supra/supratik/core/x.ts", "export const x = 1;\n");
    write(
      dir,
      "tests/flat_manual.test.ts",
      'import { it, expect } from "vitest";\nit("flat alpha", () => { expect(1).toBe(1); });\n',
    );
    write(
      dir,
      "tests/flat_manual_tsx.test.tsx",
      'import { it, expect } from "vitest";\nit("flat tsx alpha", () => { expect(1).toBe(1); });\n',
    );
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-m", "chore: base"]);
    git(dir, ["checkout", "-b", "branch-8621"]);
    mutate(dir);
    write(dir, "changelog.d/8621-fixture.md", "### Added\n\n- fixture\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-m", "feat: fixture"]);
    try {
      const stdout = execFileSync(PYTHON_BIN, [SCRIPT_PATH, "--base", "main", "--head", "HEAD"], {
        cwd: dir,
        encoding: "utf-8",
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: "pull_request",
          PR_TITLE: "feat: fixture",
          PR_BODY: body,
          PR_LABELS: "lane:cbo-mlops",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { status: 0, stdout };
    } catch (err: any) {
      return {
        status: err.status ?? 1,
        stdout: (err.stdout || "") + "\n" + (err.stderr || ""),
      };
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const retireFlat = (dir: string): void => {
  fs.unlinkSync(path.join(dir, "tests/flat_manual.test.ts"));
  write(
    dir,
    "tests/supra/supratik/component/flat-manual-generated.functional.small.i1.test.ts",
    'import { it, expect } from "vitest";\nit("flat alpha", () => { expect(1).toBe(1); });\n',
  );
};

const CASES: Array<{
  name: string;
  mutate: (dir: string) => void;
  status: number;
  contains?: string;
  body?: string;
}> = [
  {
    name: "rejects a new flat manual test",
    mutate: (dir) =>
      write(dir, "tests/new_flat.test.ts", 'import { it } from "vitest";\nit("x", () => {});\n'),
    status: 1,
    contains: "(r) generated mirrored tests: new flat manual test",
  },
  {
    name: "rejects flat generated artifacts",
    mutate: (dir) => write(dir, "tests/generated/cases.json", "{}\n"),
    status: 1,
    contains: "tests/generated/cases.json",
  },
  {
    name: "capability code without generated mirrored delta fails",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      fs.unlinkSync(path.join(dir, "tests/flat_manual.test.ts"));
      write(
        dir,
        "tests/supra/supratik/component/flat-manual.functional.small.i1.test.ts",
        'import { it, expect } from "vitest";\nit("flat alpha", () => { expect(1).toBe(1); });\n',
      );
    },
    status: 1,
    contains: "without a generated test delta",
  },
  {
    name: "capability code without manual retirement fails",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      write(
        dir,
        "tests/supra/supratik/component/x-generated.functional.small.i1.test.ts",
        'import { it } from "vitest";\nit("generated x", () => {});\n',
      );
    },
    status: 1,
    contains: "retires no flat manual test",
  },
  {
    name: "planted net manual growth fails the census (#8643)",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      retireFlat(dir);
      write(
        dir,
        "tests/supra/supratik/component/extra-manual.functional.small.i1.test.ts",
        'import { it, expect } from "vitest";\nit("extra manual", () => { expect(1).toBe(1); });\n',
      );
      write(
        dir,
        "tests/supra/supratik/component/second-manual.functional.small.i1.test.ts",
        'import { it, expect } from "vitest";\nit("second manual", () => { expect(1).toBe(1); });\n',
      );
    },
    status: 1,
    contains: "net manual growth",
  },
  {
    name: "generated family without named retirement fails pairing (#8643)",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      retireFlat(dir);
    },
    status: 1,
    contains: "without named equivalent manual retirement",
    body: BODY.replace("retires tests/flat_manual.test.ts; ", ""),
  },
  {
    name: "scripts-only PR without census decrease fails (#8643)",
    mutate: (dir) => {
      write(dir, "scripts/tool.mjs", "export const y = 1;\n");
    },
    status: 1,
    contains: "manual census does not decrease",
  },
  {
    name: "tsx manual retirement named in Generation line passes pairing (#8157)",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      fs.unlinkSync(path.join(dir, "tests/flat_manual_tsx.test.tsx"));
      write(
        dir,
        "tests/supra/supratik/component/flat-manual-generated.functional.small.i1.test.tsx",
        'import { it, expect } from "vitest";\nit("flat tsx alpha", () => { expect(1).toBe(1); });\n',
      );
    },
    status: 0,
    contains: "Policy gate passed",
    body: BODY.replace(
      "retires tests/flat_manual.test.ts;",
      "retires tests/flat_manual_tsx.test.tsx;",
    ),
  },
  {
    name: "capability code with generated delta + retirement passes",
    mutate: (dir) => {
      write(dir, "src/supra/supratik/core/x.ts", "export const x = 2;\n");
      retireFlat(dir);
    },
    status: 0,
    contains: "Policy gate passed",
  },
];

describe("Policy Gate check (r) generated mirrored tests (#8621)", () => {
  for (const c of CASES) {
    it(c.name, () => {
      const res = fixture(c.mutate, c.body);
      expect(res.status).toBe(c.status);
      if (c.contains) expect(res.stdout).toContain(c.contains);
    });
  }
});
