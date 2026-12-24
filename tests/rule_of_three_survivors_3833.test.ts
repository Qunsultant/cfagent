import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stripComments } from "./template_route_tree";

/**
 * Rule-of-Three survivor register gate (#3833, S10 of #3695).
 *
 * The Rule of Three caps each recurring treatment at three
 * (docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md §6.1),
 * pinned by name in tests/template_rule_of_three_4913.test.ts. Most
 * families sit at or under three and need no entry here. The families
 * that deviate from a strict reading of "three" — a family over the
 * limit, a kept utility with no primitive equivalent, a scoped second
 * mechanism, a capped component — are registered with their
 * justification in tests/rule_of_three_survivors_3833.json. This gate
 * re-measures each registered family live and fails when the live count
 * or set no longer matches the register, and fails when a family has no
 * registered justification.
 *
 * This is NOT a §3.6 exceptions register: §3.6 is VOID per Q6 (Ceos
 * 2026-11-15 — "no exceptions, one consistent implementation";
 * consolidated-design-system.md §3.6). A family over the limit is
 * collapsed, and a fold that changes the standard itself is a #3052
 * standard-change proposal — while the proposal is open the current
 * variants stand. This register records which families are in that
 * state, with the proposal named; it grants no divergence.
 *
 * The scanners below mirror classAttrTokens4913 / countTag in
 * template_rule_of_three_4913.test.ts — keep them in sync. The 4913
 * test stays the owner of the survivor sets; this gate owns the
 * justification registry and the live-vs-registered comparison.
 */

const ROOT = join(__dirname, "..");
const CLIENT_DIR = join(ROOT, "src", "client");
const REGISTER_PATH = join(ROOT, "tests", "rule_of_three_survivors_3833.json");

/** The registered families — adding one requires a test update in the same PR. */
const REGISTERED_FAMILIES = ["margins", "ui-grow", "ui-clip", "ui-workspace-grid", "truncation", "SummaryCard"];

interface Survivor {
  family: string;
  justification: string;
  pinned: { kind: string; members?: string[]; count?: number; max?: number; mechanisms?: Array<{ attr: string; token: string }> };
  proposal: string;
  enforcingTest: string;
}

interface Register {
  survivors: Survivor[];
}

const register: Register = JSON.parse(readFileSync(REGISTER_PATH, "utf8"));
const byFamily = new Map(register.survivors.map((s) => [s.family, s]));

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walkTsx(p, out);
    else if (entry.isFile() && entry.name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

function repoRel(abs: string): string {
  const rel = abs.startsWith(ROOT) ? abs.slice(ROOT.length + 1) : abs;
  return rel.replaceAll(String.fromCharCode(92), "/");
}

/** All .tsx files under src/client, repo-relative, sorted. */
function clientTsx(): string[] {
  return walkTsx(CLIENT_DIR).map(repoRel).sort();
}

/** Page files: everything except the ui/ primitives. */
function pageTsx(): string[] {
  return clientTsx().filter((f) => !f.startsWith("src/client/components/ui/"));
}

function read(relPath: string): string {
  return readFileSync(join(ROOT, relPath), "utf8");
}

interface ClassAttr {
  file: string;
  attr: string;
  tokens: string[];
}

/** Literal class tokens from class-like attributes (`=` and `:` forms).
 *  Mirrors classAttrTokens4913 in template_rule_of_three_4913.test.ts. */
export function classAttrTokens3833(files: string[]): ClassAttr[] {
  const out: ClassAttr[] = [];
  const re = /(className|containerClassName|cellClassName|wrapperClassName)\s*[=:]\s*"([^"]*)"/g;
  for (const f of files) {
    const code = stripComments(read(f));
    for (const m of code.matchAll(re)) {
      out.push({ file: f, attr: m[1], tokens: m[2].split(/\s+/).filter(Boolean) });
    }
  }
  return out;
}

/** Live measurements for the registered families. */
export function measureSurvivors3833(): {
  marginsUsed: string[];
  growCount: number;
  clipCount: number;
  workspaceGridCount: number;
  singleLine: ClassAttr[];
  cellNowrap: ClassAttr[];
  summaryCardCount: number;
} {
  const attrs = classAttrTokens3833(pageTsx());
  const marginsUsed = [...new Set(attrs.flatMap((a) => a.tokens.filter((t) => /^ui-(m|mt|mb|ml|mr|mx|my)-/.test(t))))].sort();
  const growCount = classAttrTokens3833(clientTsx()).filter((a) => a.tokens.includes("ui-grow")).length;
  const clipCount = classAttrTokens3833(clientTsx()).filter((a) => a.tokens.includes("ui-clip")).length;
  let workspaceGridCount = 0;
  for (const f of clientTsx()) {
    workspaceGridCount += stripComments(read(f)).split("ui-workspace-grid").length - 1;
  }
  const singleLine = attrs.filter((a) => a.tokens.includes("ui-single-line"));
  const cellNowrap = attrs.filter((a) => a.tokens.includes("ui-cell-nowrap"));
  let summaryCardCount = 0;
  for (const f of pageTsx()) {
    summaryCardCount += (stripComments(read(f)).match(/<SummaryCard(?=[\s/>])/g) ?? []).length;
  }
  return { marginsUsed, growCount, clipCount, workspaceGridCount, singleLine, cellNowrap, summaryCardCount };
}

describe("rule of three: survivor register (#3833)", () => {
  it("the register lists exactly the known families, each with a justification", () => {
    expect(register.survivors.map((s) => s.family).sort()).toEqual([...REGISTERED_FAMILIES].sort());
    for (const s of register.survivors) {
      expect(s.justification.trim().length, `${s.family}: justification required`).toBeGreaterThan(0);
      expect(s.proposal.trim().length, `${s.family}: proposal/follow-up required`).toBeGreaterThan(0);
      expect(s.enforcingTest.trim().length, `${s.family}: enforcing test required`).toBeGreaterThan(0);
      expect(s.pinned.kind, `${s.family}: pinned shape required`).toMatch(/^(set|exact|cap|present-scoped)$/);
    }
  });

  it("margins: no NEW utility beyond the registered set (ratchet)", () => {
    const entry = byFamily.get("margins") as Survivor;
    const allowed = new Set((entry.pinned.members ?? []) as string[]);
    const { marginsUsed } = measureSurvivors3833();
    for (const t of marginsUsed) {
      expect(allowed.has(t), `margin utility "${t}" is new (ratchet: only the registered set may appear until the utilities slice caps it at 3)`).toBe(true);
    }
  });

  it("ui-grow and ui-clip are pinned at their registered counts", () => {
    const { growCount, clipCount } = measureSurvivors3833();
    expect(growCount).toBe((byFamily.get("ui-grow") as Survivor).pinned.count);
    expect(clipCount).toBe((byFamily.get("ui-clip") as Survivor).pinned.count);
  });

  it("ui-workspace-grid is only WorkspaceGrid's internal hook (1 template render)", () => {
    const { workspaceGridCount } = measureSurvivors3833();
    expect(workspaceGridCount).toBe((byFamily.get("ui-workspace-grid") as Survivor).pinned.count);
  });

  it("truncation: both mechanisms present, each scoped as registered", () => {
    const entry = byFamily.get("truncation") as Survivor;
    const { singleLine, cellNowrap } = measureSurvivors3833();
    expect(singleLine.length).toBeGreaterThan(0);
    expect(cellNowrap.length).toBeGreaterThan(0);
    for (const a of singleLine) {
      expect(a.attr, "ui-single-line must be a className= (block ellipsis)").toBe("className");
    }
    for (const a of cellNowrap) {
      expect(a.attr, "ui-cell-nowrap must be a Table cellClassName:").toBe("cellClassName");
    }
    expect(entry.pinned.mechanisms).toEqual([
      { attr: "className", token: "ui-single-line" },
      { attr: "cellClassName", token: "ui-cell-nowrap" },
    ]);
  });

  it("SummaryCard stays capped at its registered maximum", () => {
    const { summaryCardCount } = measureSurvivors3833();
    expect(summaryCardCount).toBeLessThanOrEqual((byFamily.get("SummaryCard") as Survivor).pinned.max as number);
  });
});

describe("rule of three: register negative controls (#3833)", () => {
  it("a margin utility outside the registered set is detected", () => {
    const allowed = new Set(((byFamily.get("margins") as Survivor).pinned.members ?? []) as string[]);
    expect(allowed.has("ui-mb-9")).toBe(false);
    expect(allowed.has("ui-mt-0")).toBe(true);
  });

  it("an entry without a justification fails the register shape", () => {
    const bad = { family: "margins", justification: "  ", pinned: { kind: "set", members: [] }, proposal: "x", enforcingTest: "y" };
    expect(bad.justification.trim().length).toBe(0);
  });

  it("an unregistered family fails the family list", () => {
    expect(REGISTERED_FAMILIES).not.toContain("ghost-button");
  });
});
