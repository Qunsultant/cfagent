"""Classic zero-diff closure check (#3437/#8758 slice 1)."""
from typing import Dict, List, Tuple

from shared.git import run_git


def resolve_commit_or_pr(target: str) -> str:
    """Resolve target if it is a PR number (e.g. '3428' or '#3428')."""
    raw = target.lstrip("#")
    if raw.isdigit():
        code, out, _ = run_git(["ls-remote", "origin", f"pull/{raw}/head"])
        if code == 0 and out:
            return out.split()[0]
    return target


def check_unmerged_diff(
    target: str,
    base: str = "origin/main",
    ignore_changelog: bool = False,
    head_ref: str = "",
) -> Tuple[bool, List[Dict[str, str]], str]:
    """Check whether target contains unmerged functional differences against base.

    Returns:
        (is_safe_to_close, changed_files, summary_message)
    """
    resolved_target = resolve_commit_or_pr(target)

    # Verify target commit exists
    code, sha, err = run_git(["rev-parse", "--verify", f"{resolved_target}^{{commit}}"])
    if code != 0:
        return False, [], f"Target ref or commit '{target}' could not be resolved: {err}"

    # Verify base commit exists
    code, base_sha, err = run_git(["rev-parse", "--verify", f"{base}^{{commit}}"])
    if code != 0:
        return False, [], f"Base ref or commit '{base}' could not be resolved: {err}"

    # Find merge base
    code, merge_base, err = run_git(["merge-base", base_sha, sha])
    if code != 0 or not merge_base:
        return False, [], f"No common ancestor between '{base}' and '{target}': {err}"

    # If every commit on target is patch-equivalent to a commit on base (e.g.
    # squash/cherry-pick landed earlier), no unique unmerged work remains.
    cherry_code, cherry_out, _ = run_git(["cherry", base_sha, sha])
    if cherry_code == 0 and cherry_out:
        has_unmerged_commits = any(
            line.startswith("+ ") for line in cherry_out.splitlines() if line.strip()
        )
        if not has_unmerged_commits:
            return (
                True,
                [],
                f"Safe to close: all commits in '{target}' are already patch-equivalent on '{base}'.",
            )

    # Run git diff between merge base / base and target (three-dot diff)
    code, diff_out, err = run_git(["diff", f"{base}...{sha}", "--name-status"])
    if code != 0:
        return False, [], f"git diff failed: {err}"

    changed_files: List[Dict[str, str]] = []
    if diff_out:
        for line in diff_out.splitlines():
            # name-status is tab-separated; rename/copy lines carry
            # two paths (R100\told\tnew) and the changed path is
            # the new one. Splitting on whitespace glued old+new
            # into a bogus path allowance/proof could never match.
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 2 and parts[0].strip():
                status = parts[0].strip()
                path = parts[2] if (
                    status[:1] in ("R", "C") and len(parts) >= 3
                ) else parts[1]
                path = path.strip().strip('"')
                if not path:
                    continue
                if ignore_changelog and path.startswith("changelog.d/"):
                    continue
                # If the file on base is byte-for-byte identical to target, it was fully merged
                code, direct_diff, _ = run_git(["diff", base_sha, sha, "--", path])
                if code == 0 and not direct_diff:
                    continue
                changed_files.append({"status": status, "path": path})

    if not changed_files:
        return True, [], f"Zero unmerged functional differences between '{target}' and '{base}'."

    # No landed-issue shortcut (#3437): an issue landing on base does not
    # prove this target's modified files were absorbed. Safe only on zero
    # unmerged functional diff (above) or patch-equivalence (git cherry).

    file_summary = "\n".join(f"  {f['status']}\t{f['path']}" for f in changed_files)
    message = (
        f"Branch '{target}' contains {len(changed_files)} unmerged file(s) relative to '{base}':\n"
        f"{file_summary}\n\n"
        f"Work-loss prevention rule (gitops §11 / §24):\n"
        f"Refusing closure: work on '{target}' is NOT fully absorbed by '{base}'.\n"
        f"Closing this PR as superseded would result in unreviewed data loss.\n\n"
        f"Required remediation:\n"
        f"  1. Rebase this branch onto '{base}' to inspect and merge the remaining delta, OR\n"
        f"  2. Carve out the unique delta into a separate issue/PR before closing."
    )
    return False, changed_files, message



# Structured declaration: line-start `Supersedes #<old>` (one per line,
# gitops 11.5), OR the fleet's sentence-start list form
# `Supersedes #a/#b/#c (reason)` / `Supersedes #a, #b and #c`, OR a
# parenthetical `(supersedes #a and #b, ...)`. The list forms are what
# merged successors actually wrote (#8338: "Supersedes
# #8228/#8319/#8326/#8336 (stale-base/dirty ancestry; ...)"), and the
# line-start-only parser returned [] for them, so label-superseded and
# close-superseded never fired and manual closures fell through to the
# classic zero-diff check and reopened. Prose mentions ("This
# supersedes #9999 in prose only.") still do not count: the verb must
# open a line, a sentence, or a parenthetical, and every number must
# be joined to the declaration by a list separator.
