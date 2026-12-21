#!/usr/bin/env node
/**
 * Merge-queue auto-rebase CLI. Reads config/auto-merge.json, lists
 * open PRs via the GitHub API (GH_TOKEN = GitHub App token in the
 * workflow), plans with the pure logic in mergeQueueAutoRebase.mjs,
 * and rebases eligible heads onto current base with
 * --force-with-lease pinned to the exact head read. Conflict: abort,
 * named PR comment, conflict label, no push. Never enrolls.
 *
 * Usage: node scripts/ci/merge-queue-auto-rebase.mjs [--dry-run] [--pr N]
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  planRebases,
  conflictComment,
  successComment,
  resolveAutoRebaseConfig,
} from "./mergeQueueAutoRebase.mjs";

const dryRun = process.argv.includes("--dry-run");
const prArg = process.argv.indexOf("--pr");
const onlyPr = prArg >= 0 ? Number(process.argv[prArg + 1]) : null;
const config = JSON.parse(readFileSync(new URL("../../config/auto-merge.json", import.meta.url), "utf-8"));
const cfg = resolveAutoRebaseConfig(config);
const repo = process.env.GITHUB_REPOSITORY ?? "";
const [owner, repoName] = repo.split("/");

function gh(args, opts = {}) {
  return execFileSync("gh", args, { encoding: "utf-8", ...opts }).trim();
}
function git(args, opts = {}) {
  return execFileSync("git", args, { encoding: "utf-8", ...opts }).trim();
}

const query = `query($owner:String!,$repo:String!){
  repository(owner:$owner,name:$repo){
    pullRequests(states:OPEN, first:100, orderBy:{field:CREATED_AT,direction:ASC}){
      nodes{ number state isDraft mergeable mergeStateStatus isInMergeQueue
        baseRefName headRefName headRefOid
        author{login} labels(first:50){nodes{name}}
        headRepository{owner{login}} }
    }}}`;
const raw = gh(["api", "graphql", "-f", `query=${query}`, "-F", `owner=${owner}`, "-F", `repo=${repoName}`]);
const nodes = JSON.parse(raw).data.repository.pullRequests.nodes;

// behindBy via compare API per candidate (labelled, ready, unqueued only).
const prs = [];
for (const n of nodes) {
  if (onlyPr && n.number !== onlyPr) continue;
  const labels = n.labels.nodes.map((l) => l.name);
  let behindBy = 0;
  if (!n.isDraft && labels.includes(cfg.label) && !n.isInMergeQueue) {
    try {
      const cmp = JSON.parse(
        gh(["api", `repos/${repo}/compare/${cfg.baseBranch}...${n.headRefOid}`])
      );
      behindBy = cmp.behind_by ?? 0;
    } catch {
      behindBy = 0;
    }
  }
  prs.push({
    number: n.number,
    state: n.state,
    isDraft: n.isDraft,
    labels,
    author: n.author?.login ?? "",
    baseRefName: n.baseRefName,
    headRefName: n.headRefName,
    headRefOid: n.headRefOid,
    isInMergeQueue: n.isInMergeQueue,
    mergeable: n.mergeable,
    mergeStateStatus: n.mergeStateStatus,
    behindBy,
    headRepositoryOwner: n.headRepository?.owner?.login ?? "",
  });
}

const plan = planRebases(prs, config, owner);
for (const s of plan.skips) console.log(`skip #${s.number}: ${s.reason}`);

git(["fetch", "origin", cfg.baseBranch]);
for (const r of plan.rebases) {
  console.log(`${dryRun ? "[dry-run] would rebase" : "rebasing"} #${r.number} ${r.headRefName}: ${r.reason}`);
  if (dryRun) continue;
  git(["fetch", "origin", r.headRefName]);
  git(["checkout", "-B", r.headRefName, r.headRefOid]);
  try {
    git(["rebase", `origin/${cfg.baseBranch}`]);
  } catch {
    let files = [];
    try {
      files = git(["diff", "--name-only", "--diff-filter=U"]).split("\n").filter(Boolean);
    } catch {}
    try { git(["rebase", "--abort"]); } catch {}
    gh(["pr", "comment", String(r.number), "--repo", repo, "--body",
      conflictComment({ number: r.number, baseBranch: cfg.baseBranch, files })]);
    gh(["pr", "edit", String(r.number), "--repo", repo, "--add-label", cfg.conflictLabel]);
    console.log(`conflict #${r.number}: named comment + ${cfg.conflictLabel} label, no push`);
    continue;
  }
  // Force-with-lease pinned to the exact head read: a human push since
  // the read makes this fail loudly instead of being overwritten.
  git(["push", `--force-with-lease=${r.headRefName}:${r.headRefOid}`, "origin", r.headRefName]);
  gh(["pr", "comment", String(r.number), "--repo", repo, "--body",
    successComment({ number: r.number, baseBranch: cfg.baseBranch, behindBy: r.behindBy })]);
  console.log(`rebased #${r.number}; checks re-run on new head`);
}
console.log(`done: ${plan.rebases.length} rebase(s), ${plan.skips.length} skip(s)${dryRun ? " (dry-run)" : ""}`);
