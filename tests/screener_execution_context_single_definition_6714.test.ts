// @vitest-environment node
/**
 * #6714 Phase 4 — the single-definition drift pin for
 * `ScreenerExecutionContext`.
 *
 * Phase 4 retires the 5 structural mirrors of the canonical
 * `ScreenerExecutionContext` (screenerBaselineBinding.ts) and fixes
 * the 2 inline shadows. A 6th mirror — `src/supra/suprareg/api/catalogRoutes.ts`,
 * added by #6604 — was retired the same way, then the site itself
 * was retired by #7543 (catalog path carries no execution context),
 * so it leaves the former-mirror list; the pin's "exactly one definition" holds on the
 * current base. The mirrors existed because of the
 * "routes do not import the orchestrator" idiom, applied by
 * copy-paste instead of by a shared type — and one shadow had
 * already drifted (optional `userLogin` where the canonical
 * requires it). This pin makes that drift impossible to
 * reintroduce silently:
 *
 *  - exactly ONE `ScreenerExecutionContext` definition exists
 *    in `src/`, at the canonical file, and it is exported;
 *  - every former mirror/shadow site imports the canonical
 *    type instead of re-declaring it.
 *
 * The pin reads FILES only — never env, never the network,
 * never git. Scope is `src/` (`.ts`/`.tsx`).
 *
 * Proving it bites: on a scratch branch, re-add a mirror
 * (`type ScreenerExecutionContext = { ... }` in any route
 * file) and this test fails; discard the scratch. The
 * universal-context census pin (tests/universal_context_census_6528.test.ts)
 * also fails on a re-added mirror (a definition outside its
 * baseline), but this pin is the one that asserts the canonical
 * is the ONLY definition — the census pin is shrink-only and
 * would pass if the canonical itself were deleted.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";

const CANONICAL_FILE = "src/supra/suprares/core/screenerBaselineBinding.ts";

/** Every former mirror/shadow site — each must import the canonical type. */
const FORMER_MIRROR_FILES: string[] = [
  "src/supra/supravia/adapters/orchestratorWorkerHost.ts",
  "src/server/routes/handlers/screenerResearch.ts",
  "src/supra/supratik/doors/schedulesHandler.ts",
  "src/server/routes/handlers/copilotChannels.ts",
  "src/server/routes/handlers/stockCopilot.ts",
  "src/server/routes/handlers/reports.ts",
  "src/server/routes/handlers/workspace.ts",
  "src/actors/thinkAdapter.ts",
];

/**
 * Strip `//` and `/* *\/` comments, preserving newlines and string contents.
 * Copied from the census pin (tests/universal_context_census_6528.test.ts):
 * a `//` inside a string (e.g. a URL) or a `/*` inside a `//` comment must
 * not start a comment — the naive regex strip gets this wrong, so this is
 * a char scanner, not a regex.
 */
function stripComments(text: string): string {
  const out: string[] = [];
  let i = 0;
  const n = text.length;
  const interp: number[] = [];
  let mode: "code" | "line" | "block" | "sq" | "dq" | "template" = "code";
  while (i < n) {
    const c = text[i];
    if (mode === "line") {
      if (c === "\n") {
        out.push(c);
        mode = "code";
      }
      i += 1;
      continue;
    }
    if (mode === "block") {
      if (c === "\n") out.push("\n");
      if (c === "*" && i + 1 < n && text[i + 1] === "/") {
        i += 2;
        mode = "code";
      } else {
        i += 1;
      }
      continue;
    }
    if (mode === "sq" || mode === "dq") {
      const q = mode === "sq" ? "'" : '"';
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === q) mode = "code";
      continue;
    }
    if (mode === "template") {
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === "`") {
        mode = "code";
        continue;
      }
      if (c === "$" && i < n && text[i] === "{") {
        out.push(text[i]);
        i += 1;
        interp.push(0);
        mode = "code";
      }
      continue;
    }
    if (c === "'" || c === '"') {
      mode = c === "'" ? "sq" : "dq";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "`") {
      mode = "template";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "/") {
      mode = "line";
      i += 2;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "*") {
      mode = "block";
      i += 2;
      continue;
    }
    if (interp.length > 0) {
      if (c === "{") interp[interp.length - 1] += 1;
      else if (c === "}") {
        if (interp[interp.length - 1] === 0) {
          interp.pop();
          out.push(c);
          i += 1;
          mode = "template";
          continue;
        }
        interp[interp.length - 1] -= 1;
      }
    }
    out.push(c);
    i += 1;
  }
  return out.join("");
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path, out);
    else if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
  }
}

const DEFINITION =
  /^\s*(export\s+)?(declare\s+)?(interface|type)\s+ScreenerExecutionContext\b.*(\{|=|extends\b)/;

function definitionsIn(file: string): string[] {
  const text = stripComments(readFileSync(file, "utf-8"));
  return text.split("\n").filter((line) => DEFINITION.test(line));
}

describe("ScreenerExecutionContext single definition (#6714 Phase 4)", () => {
  it(
    "exactly one ScreenerExecutionContext definition exists in src/, at the canonical file, exported",
    { timeout: TEST_TIMEOUTS.screenerExecutionContextSingleDefinitionMs },
    () => {
      const files: string[] = [];
      walk("src", files);
      const found: Array<{ file: string; line: string }> = [];
      for (const file of files.sort()) {
        for (const line of definitionsIn(file)) {
          found.push({ file, line: line.trim() });
        }
      }
      expect(
        found,
        "exactly one ScreenerExecutionContext definition must exist, at " +
          `${CANONICAL_FILE} (exported) — a second definition is a mirror, ` +
          "and the mirrors are retired by #6714; import the canonical type instead",
      ).toEqual([
        {
          file: CANONICAL_FILE,
          line: "export type ScreenerExecutionContext = { userLogin: string; environment?: TradingMode };",
        },
      ]);
    },
  );

  it("every former mirror/shadow site imports the canonical type instead of re-declaring it", () => {
    const offenders: string[] = [];
    for (const file of FORMER_MIRROR_FILES) {
      const text = readFileSync(file, "utf-8");
      const importsCanonical =
        /import\s*\{[^}]*\btype\s+ScreenerExecutionContext\b[^}]*\}\s*from\s*["'][^"']*(?:screenerBaselineBinding|@supra\/res\/scheduled)["']/.test(
          text,
        ) ||
        /import\s+type\s*\{\s*ScreenerExecutionContext\s*\}\s*from\s*["'][^"']*(?:screenerBaselineBinding|@supra\/res\/scheduled)["']/.test(
          text,
        );
      if (!importsCanonical) {
        offenders.push(
          `${file}: does not import the canonical ScreenerExecutionContext from screenerBaselineBinding or @supra/res/scheduled`,
        );
      }
      if (definitionsIn(file).length > 0) {
        offenders.push(`${file}: re-declares ScreenerExecutionContext locally`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the canonical type requires userLogin (the loosened optional-login shadow is gone)", () => {
    const text = readFileSync(CANONICAL_FILE, "utf-8");
    expect(text).toContain(
      "export type ScreenerExecutionContext = { userLogin: string; environment?: TradingMode };",
    );
    // No `userLogin?` anywhere in the canonical shape, and no
    // `{ userLogin?: string }` anonymous shadow in the route/actor
    // files that used to carry one.
    for (const file of [
      "src/server/routes/handlers/workspace.ts",
      "src/actors/thinkAdapter.ts",
      "src/server/routes/handlers/reports.ts",
    ]) {
      expect(
        readFileSync(file, "utf-8"),
        `${file} must not carry a loosened { userLogin?: string } shadow`,
      ).not.toContain("{ userLogin?: string }");
    }
  });
});
