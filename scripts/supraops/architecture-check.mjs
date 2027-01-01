// Architecture gate: fail only on violations this change introduces.
//
// No count baseline / pin file: a committed count goes stale whenever
// another lane merges, and flipping it to green hides real regressions.
// Instead run dependency-cruiser on HEAD and on the base ref and diff the
// exact (rule, from, to) violation tuples. Pre-existing violations on the
// base are reported as counts but do not block; any tuple not present on
// the base fails the gate, whoever introduced it. Base tuples are first
// mapped through this change's renames (git diff -M): a pure move of a
// file carrying a pre-existing edge is the same violation at its new
// home, not a new one; a genuinely new edge still fails by name.
//
// Circular tuples need one exact refinement, never a count ratchet (a
// count can mask a new cycle offset by a removed one). dependency-cruiser
// reports only a subset of the edges of each cycle, and a rename
// reshuffles which edges it reports, so a no-circular tuple can appear
// on HEAD for an edge that already existed, already cyclic, on the base.
// Such a tuple is churn, not a new cycle, only when all three hold on
// the rename-mapped base graph: (1) the direct edge from->to already
// existed, (2) from and to were already in the same strongly connected
// component (SCC), so the edge already lay on a cycle, and (3) that
// SCC's member set is identical on base and HEAD. Anything genuinely
// new fails at least one leg and is reported by name: a new edge inside
// an existing SCC fails (1); a new return path closing a cycle fails
// (2); a cycle that merges SCCs or pulls a new module into one fails
// (3) (and its new edges fail (1)). No tuple is excused by counts.
//
// Backstop, so the churn proof can never mask a cycle dependency-cruiser
// happens not to report: diff the exact set of cyclic edges (edges whose
// endpoints share an SCC, honouring the no-circular rule's own path
// exemptions) between the rename-mapped base graph and HEAD. A genuinely
// new cycle always introduces a cyclic edge that was not cyclic on the
// base — its new edge, or a pre-existing edge a new return path just
// closed — so it fails by name even when the reported-tuple subset
// reshuffles around it, and even if another cycle was removed in the
// same change. An excused churn tuple's edge was already cyclic on the
// base, so the two legs agree by construction.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const depcruise = join(root, "node_modules", ".bin", "depcruise");
const config = join(root, "config", "dependency-cruiser.cjs");

function git(args, cwd = root) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function violationsIn(dir) {
  let out = "";
  try {
    out = execFileSync(depcruise, ["src", "--config", config, "--output-type", "json"], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 1e8,
    });
  } catch (e) {
    out = e.stdout;
    if (!out) throw e;
  }
  const parsed = JSON.parse(out);
  const tuples = new Set();
  const counts = {};
  for (const v of parsed.summary.violations) {
    tuples.add(`${v.rule.name}\t${v.from}\t${v.to}`);
    counts[v.rule.name] = (counts[v.rule.name] || 0) + 1;
  }
  // The exact dependency graph dependency-cruiser cruised (every resolved
  // edge, type-only/dynamic/export included), for the SCC churn proof.
  const graph = new Map();
  for (const m of parsed.modules ?? []) {
    if (!graph.has(m.source)) graph.set(m.source, new Set());
    for (const d of m.dependencies ?? []) {
      if (!d.resolved || d.couldNotResolve) continue;
      graph.get(m.source).add(d.resolved);
      if (!graph.has(d.resolved)) graph.set(d.resolved, new Set());
    }
  }
  const circularRule = (parsed.summary.ruleSetUsed?.forbidden ?? []).find(
    (r) => r.name === "no-circular",
  );
  return { tuples, counts, graph, circularRule };
}

/** Map every graph node through this change's renames. */
function renameGraph(graph, renames) {
  const renamed = new Map();
  const name = (n) => renames.get(n) ?? n;
  for (const [from, tos] of graph) {
    if (!renamed.has(name(from))) renamed.set(name(from), new Set());
    for (const to of tos) {
      renamed.get(name(from)).add(name(to));
      if (!renamed.has(name(to))) renamed.set(name(to), new Set());
    }
  }
  return renamed;
}

/**
 * Strongly connected components (Kosaraju, iterative, deterministic):
 * returns a Map from each node to its component's sorted member array.
 * Nodes in one component share the same array reference.
 */
function stronglyConnectedComponents(graph) {
  const visited = new Set();
  const order = [];
  for (const start of [...graph.keys()].sort()) {
    if (visited.has(start)) continue;
    visited.add(start);
    const stack = [[start, [...graph.get(start)].sort(), 0]];
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (top[2] < top[1].length) {
        const next = top[1][top[2]++];
        if (!visited.has(next)) {
          visited.add(next);
          stack.push([next, [...(graph.get(next) ?? [])].sort(), 0]);
        }
      } else {
        order.push(top[0]);
        stack.pop();
      }
    }
  }
  const reverse = new Map([...graph.keys()].map((n) => [n, []]));
  for (const [from, tos] of graph) for (const to of tos) reverse.get(to)?.push(from);
  const componentOf = new Map();
  for (let i = order.length - 1; i >= 0; i--) {
    if (componentOf.has(order[i])) continue;
    const members = [];
    const stack = [order[i]];
    componentOf.set(order[i], members);
    while (stack.length) {
      const node = stack.pop();
      members.push(node);
      for (const prev of reverse.get(node) ?? []) {
        if (!componentOf.has(prev)) {
          componentOf.set(prev, members);
          stack.push(prev);
        }
      }
    }
    members.sort();
  }
  return componentOf;
}

/**
 * Exact circular-churn proof (see header): an introduced no-circular
 * tuple is dependency-cruiser reporting reshuffle, not a new cycle, only
 * when the edge already existed on the rename-mapped base, its endpoints
 * were already in one SCC there, and that SCC's member set is unchanged
 * on HEAD. Every other introduced tuple fails by name.
 */
function isCircularChurn(tuple, baseGraph, baseComponents, headComponents) {
  const [rule, from, to] = tuple.split("\t");
  if (rule !== "no-circular") return false;
  if (!baseGraph.get(from)?.has(to)) return false;
  const baseComponent = baseComponents.get(from);
  if (!baseComponent || baseComponent !== baseComponents.get(to)) return false;
  const headComponent = headComponents.get(from);
  if (!headComponent || headComponent !== headComponents.get(to)) return false;
  return (
    baseComponent.length === headComponent.length &&
    baseComponent.every((member, i) => member === headComponent[i])
  );
}

/**
 * Exact cyclic-edge set of a graph: every edge whose endpoints share an
 * SCC (or a self-loop), excluding endpoints the no-circular rule itself
 * exempts via its from/to path/pathNot, read from the cruised rule set
 * rather than restated here.
 */
function cyclicEdges(graph, components, circularRule) {
  const exempt = (side, node) => {
    const rule = circularRule?.[side];
    if (!rule) return false;
    if (rule.path && !new RegExp(rule.path).test(node)) return true;
    if (rule.pathNot && new RegExp(rule.pathNot).test(node)) return true;
    return false;
  };
  const edges = new Set();
  for (const [from, tos] of graph) {
    if (exempt("from", from)) continue;
    for (const to of tos) {
      if (exempt("to", to)) continue;
      const component = components.get(from);
      if (component && component === components.get(to)) {
        if (component.length > 1 || from === to) edges.add(`${from}\t${to}`);
      }
    }
  }
  return edges;
}

function resolveBase() {
  const candidates = [process.env.BASE_REF, "origin/main"].filter((r) => r && !/^0+$/.test(r));
  for (const ref of candidates) {
    try {
      const sha = git(["rev-parse", "--verify", `${ref}^{commit}`]);
      if (sha !== git(["rev-parse", "HEAD"])) return sha;
      // Base == HEAD (push to main / dispatch): compare against parent.
      try {
        return git(["rev-parse", "--verify", "HEAD^1^{commit}"]);
      } catch {
        return null;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

const head = violationsIn(root);
console.log("architecture violations on HEAD:", head.counts);

const base = resolveBase();
if (!base) {
  console.log("architecture: no base ref available, nothing to diff against");
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), "supraops-arch-base-"));
try {
  git(["worktree", "add", "--detach", "--quiet", tmp, base]);
  const modules = join(root, "node_modules");
  if (existsSync(modules) && !existsSync(join(tmp, "node_modules"))) {
    symlinkSync(modules, join(tmp, "node_modules"), "dir");
  }
  const baseViolations = violationsIn(tmp);
  console.log(`architecture violations on base ${base.slice(0, 12)}:`, baseViolations.counts);
  const renames = new Map();
  for (const line of git(["diff", "--name-status", "-M", base, "HEAD"]).split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status?.startsWith("R") && from && to) renames.set(from, to);
  }
  const baseTuples = new Set(
    [...baseViolations.tuples].map((t) => {
      const [rule, from, to] = t.split("\t");
      return `${rule}\t${renames.get(from) ?? from}\t${renames.get(to) ?? to}`;
    }),
  );
  console.log(`architecture rename-normalized base tuples: ${renames.size} renames mapped`);
  let introduced = [...head.tuples].filter((t) => !baseTuples.has(t)).sort();
  const baseGraph = renameGraph(baseViolations.graph, renames);
  const baseComponents = stronglyConnectedComponents(baseGraph);
  const headComponents = stronglyConnectedComponents(head.graph);
  const churn = introduced.filter((t) =>
    isCircularChurn(t, baseGraph, baseComponents, headComponents),
  );
  for (const t of churn) {
    const [, from, to] = t.split("\t");
    console.log(
      `architecture circular tuple churn (pre-existing edge, unchanged SCC of ${headComponents.get(from).length}): ${from} -> ${to}`,
    );
  }
  if (churn.length) {
    const churnSet = new Set(churn);
    introduced = introduced.filter((t) => !churnSet.has(t));
  }
  const baseCyclicEdges = cyclicEdges(baseGraph, baseComponents, head.circularRule);
  const headCyclicEdges = cyclicEdges(head.graph, headComponents, head.circularRule);
  const introducedCyclicEdges = [...headCyclicEdges].filter((e) => !baseCyclicEdges.has(e));
  console.log(
    `architecture cyclic edges base ${baseCyclicEdges.size} -> head ${headCyclicEdges.size}, introduced ${introducedCyclicEdges.length}`,
  );
  if (introducedCyclicEdges.length) {
    const failureSet = new Set(introduced);
    for (const e of introducedCyclicEdges) failureSet.add(`no-circular\t${e}`);
    introduced = [...failureSet].sort();
  }
  if (introduced.length) {
    console.error(`NEW architecture violations introduced by this change (${introduced.length}):`);
    for (const t of introduced) {
      console.error(`  ${t.replaceAll("\t", "  ")}`);
      console.log(`::error title=ARCHITECTURE_FAIL introduced::${t.replaceAll("\t", " -> ")}`);
    }
    process.exit(1);
  }
  console.log("architecture: no new violations vs base");
} finally {
  try {
    rmSync(join(tmp, "node_modules"), { force: true });
  } catch {}
  try {
    git(["worktree", "remove", "--force", tmp]);
  } catch {
    rmSync(tmp, { recursive: true, force: true });
  }
}
