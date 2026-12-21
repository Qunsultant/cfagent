/**
 * Merge-queue auto-rebase — pure decision logic (owner direction
 * 2026-12-20). The retired updater (#7712) rebuilt every open PR by
 * merge commit and starved checks. This mechanism is scoped opposite:
 * only ready PRs carrying the auto-merge label (enrolled/window
 * intent), never queued PRs (the queue owns those and refuses branch
 * pushes), never drafts, never excluded authors, rebase only — never
 * a merge commit, never enrollment, never auto-resolution of code
 * conflicts. Conflict fails named; the lane resolves.
 */

export const AUTO_REBASE_ACTIONS = {
  REBASE: "rebase",
  SKIP: "skip",
};

export function resolveAutoRebaseConfig(config = {}) {
  const autoRebase = config.autoRebase ?? {};
  return {
    enabled: autoRebase.enabled !== false,
    label: config.label ?? "auto-merge",
    conflictLabel: autoRebase.conflictLabel ?? "has-conflicts",
    maxPerRun:
      Number.isInteger(autoRebase.maxPerRun) && autoRebase.maxPerRun > 0
        ? autoRebase.maxPerRun
        : 5,
    excludedAuthors: config.excludedAuthors ?? [],
    baseBranch: autoRebase.baseBranch ?? "main",
  };
}

/**
 * @param {object} pr normalized PR payload:
 *   {number, state, isDraft, labels[], author, baseRefName,
 *    headRefName, headRefOid, isInMergeQueue, mergeable,
 *    mergeStateStatus, behindBy, headRepositoryOwner}
 * @param {object} config config/auto-merge.json contents
 * @param {string} repoOwner same-repo head check
 */
export function decidePullRequest(pr, config = {}, repoOwner = "") {
  const cfg = resolveAutoRebaseConfig(config);
  const skip = (reason) => ({ action: AUTO_REBASE_ACTIONS.SKIP, number: pr?.number, reason });
  if (!cfg.enabled) return skip("auto-rebase disabled in config");
  if (!pr || pr.state !== "OPEN") return skip("not open");
  if (pr.isDraft) return skip("draft — merge-held work is never rebased");
  if (cfg.excludedAuthors.includes(pr.author)) return skip("excluded author");
  if (!(pr.labels ?? []).includes(cfg.label))
    return skip(`no ${cfg.label} label — no enrollment/window intent`);
  if (pr.isInMergeQueue) return skip("queued — the merge queue owns this branch");
  if (pr.baseRefName !== cfg.baseBranch) return skip(`base is not ${cfg.baseBranch}`);
  if (repoOwner && pr.headRepositoryOwner && pr.headRepositoryOwner !== repoOwner)
    return skip("fork head — never push to a fork branch");
  const behind = Number(pr.behindBy ?? 0);
  const conflicting = pr.mergeable === "CONFLICTING" || pr.mergeStateStatus === "DIRTY";
  if (behind <= 0 && !conflicting) return skip("up to date with base");
  return {
    action: AUTO_REBASE_ACTIONS.REBASE,
    number: pr.number,
    headRefName: pr.headRefName,
    headRefOid: pr.headRefOid,
    behindBy: behind,
    conflicting,
    reason: conflicting
      ? "conflicting with current base — attempt rebase, fail named on conflict"
      : `behind base by ${behind} — rebase onto current base`,
  };
}

export function planRebases(prs, config = {}, repoOwner = "") {
  const cfg = resolveAutoRebaseConfig(config);
  const decisions = (prs ?? []).map((pr) => decidePullRequest(pr, config, repoOwner));
  const rebases = decisions
    .filter((d) => d.action === AUTO_REBASE_ACTIONS.REBASE)
    .slice(0, cfg.maxPerRun);
  const deferred = decisions
    .filter((d) => d.action === AUTO_REBASE_ACTIONS.REBASE)
    .slice(cfg.maxPerRun)
    .map((d) => ({ ...d, action: AUTO_REBASE_ACTIONS.SKIP, reason: `deferred — maxPerRun ${cfg.maxPerRun} reached` }));
  return {
    rebases,
    skips: [...decisions.filter((d) => d.action === AUTO_REBASE_ACTIONS.SKIP), ...deferred],
  };
}

export function conflictComment({ number, baseBranch, files }) {
  const list = (files ?? []).length
    ? files.map((f) => `- \`${f}\``).join("\n")
    : "- (file list unavailable from rebase output)";
  return [
    `**Auto-rebase conflict — PR #${number} held.**`,
    "",
    `Rebasing this branch onto current \`${baseBranch}\` conflicted. No push was made, enrollment state is unchanged, and no conflict was auto-resolved. The owning lane resolves by rebasing locally (never by merging \`${baseBranch}\` in), then re-requests its merge window.`,
    "",
    "Conflicted files:",
    list,
    "",
    "#ceo-aimp merge-queue auto-rebase",
  ].join("\n");
}

export function successComment({ number, baseBranch, behindBy }) {
  return `Auto-rebased PR #${number} onto current \`${baseBranch}\` (was behind by ${behindBy}). Required checks re-run on the new head; enrollment is unchanged — this mechanism never enrolls. #ceo-aimp`;
}
