#!/usr/bin/env python3
"""Verify PR / Branch Closure Anti-Work-Loss Guardrail (issue #3437, gitops §11, §24).

Prevents engineering work from being lost when an agent or script closes a PR
as 'superseded' or 'duplicate' without diff verification.

Rules enforced:
1. Diff-before-close: A branch or PR cannot be closed as superseded if it has
   unmerged functional changes (diff against origin/main is non-empty).
2. Delta preservation: If unique code or test coverage exists on the branch,
   the worker must either rebase and merge the delta or carve it out into a
   follow-up issue before closure.
3. Safe closure: Only branches whose delta against base is completely empty
   (fully absorbed by an earlier merge) may be closed without follow-up.

Usage:
    python3 scripts/ci/verify_pr_closure.py <branch_or_commit> [--base <base_ref>] [--ignore-changelog] [--head-ref <branch>]
    python3 scripts/ci/verify_pr_closure.py --parse-supersedes <body_file>
    python3 scripts/ci/verify_pr_closure.py --parse-successor-refs <text_file>
    python3 scripts/ci/verify_pr_closure.py --successor-proof <bundle.json> [--proof-markdown]

Successor-proof mode (#8112): the successor relationship is declared either
by the successor PR body (`Supersedes #<old>`) or by the old PR itself
(body/comments naming its successor: `Superseded by #<new>`,
`Content successor: #<new>`, `successor #<new>`). The second form covers
manual superseded closures and duplicate old PRs a successor declaration
does not name — the closure watchdog builds the proof bundle itself from
that reference instead of requiring a pre-recorded proof marker. Once the
successor has merged, the old PR may close automatically iff both PRs
reference the same issue and every functional file the old PR changed is
also changed by the successor. Old-only docs/changelog files, and old-only
files the bundle proves already absorbed (identical to main/successor head,
or present at the old base but since moved/deleted on main), are allowed
and named. Successor-improved content therefore passes, while an old-only
functional file or an issue mismatch fails closed (alert, no close).
The bundle is JSON: {old_pr, successor_pr, old_files, successor_files,
old_text, successor_text, old_comments, old_only_absorbed} where *_text is
title + body and old_only_absorbed is [{path, reason}].
"""

import argparse
import json
import re
import subprocess
import sys
from typing import Dict, List, Optional, Tuple


def run_git(args: List[str]) -> Tuple[int, str, str]:
    """Execute a git command and return (returncode, stdout, stderr)."""
    res = subprocess.run(
        ["git"] + args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return res.returncode, res.stdout.strip(), res.stderr.strip()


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
            parts = line.strip().split(maxsplit=1)
            if len(parts) == 2:
                status, path = parts[0], parts[1]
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



SUPERSEDES_RE = re.compile(r"(?im)^\s*supersedes\s+#(\d+)\b")
ISSUE_REF_RE = re.compile(
    r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|references?)\s+"
    r"(?:[\w.-]+/[\w.-]+)?#(\d+)\b"
)
TITLE_ISSUE_RE = re.compile(r"\(#(\d+)\)")


def parse_supersedes(body: str) -> List[int]:
    """Old PR numbers declared by structured `Supersedes #<old>` lines."""
    seen: List[int] = []
    for match in SUPERSEDES_RE.finditer(body or ""):
        number = int(match.group(1))
        if number not in seen:
            seen.append(number)
    return seen


SUCCESSOR_REF_RES = (
    # "Superseded by #8235, merged ..." / "superseded by PR #8235"
    re.compile(r"(?i)\bsuperseded\s+by\s+(?:pr\s+)?#(\d+)\b"),
    # "Content successor: #8267 merged" / "successor: #8271"
    re.compile(r"(?i)\b(?:content\s+)?successor\s*:\s*(?:pr\s+)?#(\d+)\b"),
    # "successor #8267" / "successor is #8267" — the number must follow
    # immediately, so "successor prepared unpublished behind #8271" (no
    # published successor yet) deliberately does not match.
    re.compile(r"(?i)\bsuccessor\s+(?:is\s+)?(?:pr\s+)?#(\d+)\b"),
)


def parse_successor_refs(text: str) -> List[int]:
    """Successor PR numbers an old PR names in its body/comments.

    Only structured successor references count; bare `#N` mentions and
    watchdog alert prose do not. Order is first appearance in the text.
    """
    hits: List[Tuple[int, int]] = []
    for pattern in SUCCESSOR_REF_RES:
        for match in pattern.finditer(text or ""):
            hits.append((match.start(), int(match.group(1))))
    refs: List[int] = []
    for _, number in sorted(hits):
        if number not in refs:
            refs.append(number)
    return refs


def extract_issue_refs(text: str, exclude: Optional[List[int]] = None) -> List[int]:
    """Issue numbers a PR references: closing/refs keywords + title `(#N)`.

    Bare `#N` mentions (budget blockers, cross-references) do not count, so
    two PRs merely mentioning the same unrelated issue cannot pass.
    """
    excluded = set(exclude or [])
    refs: List[int] = []
    for pattern in (ISSUE_REF_RE, TITLE_ISSUE_RE):
        for match in pattern.finditer(text or ""):
            number = int(match.group(1))
            if number not in excluded and number not in refs:
                refs.append(number)
    return refs


def is_allowance_file(path: str) -> bool:
    """Docs/changelog files an old PR may hold alone without blocking close."""
    return (
        path.startswith("changelog.d/")
        or path.startswith("docs/")
        or path.endswith(".md")
    )


def verify_successor_proof(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide automatic superseded closure from a successor-proof bundle."""
    old_pr = int(bundle.get("old_pr") or 0)
    successor_pr = int(bundle.get("successor_pr") or 0)
    old_files = [str(f) for f in bundle.get("old_files") or []]
    successor_files = [str(f) for f in bundle.get("successor_files") or []]
    old_issues = extract_issue_refs(
        str(bundle.get("old_text") or ""), exclude=[old_pr, successor_pr]
    )
    successor_issues = extract_issue_refs(
        str(bundle.get("successor_text") or ""), exclude=[old_pr, successor_pr]
    )
    shared_issues = [n for n in old_issues if n in successor_issues]
    successor_set = set(successor_files)
    old_only = [f for f in old_files if f not in successor_set]
    absorbed: Dict[str, str] = {}
    for entry in bundle.get("old_only_absorbed") or []:
        if isinstance(entry, dict) and entry.get("path"):
            absorbed[str(entry["path"])] = str(entry.get("reason") or "absorbed")
        elif isinstance(entry, str):
            absorbed[entry] = "absorbed"
    old_only_absorbed = [
        {"path": f, "reason": absorbed[f]} for f in old_only if f in absorbed
    ]
    old_only_functional = [
        f
        for f in old_only
        if not is_allowance_file(f) and f not in absorbed
    ]
    old_only_allowance = [f for f in old_only if is_allowance_file(f)]
    declared_by_successor = old_pr in parse_supersedes(
        str(bundle.get("successor_text") or "")
    )
    old_ref_text = (
        str(bundle.get("old_text") or "")
        + "\n"
        + str(bundle.get("old_comments") or "")
    )
    declared_by_old = successor_pr in parse_successor_refs(old_ref_text)
    declared = declared_by_successor or declared_by_old
    declaration_source = (
        "successor-declaration"
        if declared_by_successor
        else "old-pr-successor-reference"
        if declared_by_old
        else "none"
    )

    reasons: List[str] = []
    if not declared:
        reasons.append(
            f"no successor declaration: successor PR #{successor_pr} does not "
            f"declare `Supersedes #{old_pr}` and old PR #{old_pr} does not "
            f"name #{successor_pr} as its successor"
        )
    if not shared_issues:
        reasons.append(
            f"issue mismatch: old PR references {old_issues or 'no issue'}, "
            f"successor references {successor_issues or 'no issue'}"
        )
    if old_only_functional:
        reasons.append(
            "old-only functional file(s) not changed by successor: "
            + ", ".join(old_only_functional)
        )

    safe = not reasons
    return {
        "mode": "successor-proof",
        "old_pr": old_pr,
        "successor_pr": successor_pr,
        "declared": declared,
        "declaration_source": declaration_source,
        "safe_to_close": safe,
        "shared_issues": shared_issues,
        "old_issues": old_issues,
        "successor_issues": successor_issues,
        "old_files": old_files,
        "successor_files": successor_files,
        "old_only_functional": old_only_functional,
        "old_only_allowance": old_only_allowance,
        "old_only_absorbed": old_only_absorbed,
        "reasons": reasons,
        "message": (
            f"Safe to close: PR #{old_pr} is superseded by merged PR "
            f"#{successor_pr}; same issue(s) {shared_issues}; old changed-file "
            f"set is a subset of the successor's"
            + (
                f" except docs/changelog allowance {old_only_allowance}"
                if old_only_allowance
                else ""
            )
            + (
                " except already-absorbed "
                f"{[e['path'] for e in old_only_absorbed]}."
                if old_only_absorbed
                else "."
                if old_only_allowance
                else "."
            )
            if safe
            else "Refusing automatic closure: " + "; ".join(reasons)
        ),
    }


def proof_markdown(result: Dict[str, object]) -> str:
    """Proof bundle comment recorded on the old PR before it auto-closes."""
    def bullets(files: object) -> str:
        items = list(files or [])  # type: ignore[arg-type]
        return "\n".join(f"- `{f}`" for f in items) or "- (none)"

    verdict = "PASS" if result["safe_to_close"] else "FAIL"
    return (
        f"<!-- superseded-proof: old={result['old_pr']} "
        f"successor={result['successor_pr']} verdict={verdict} -->\n"
        f"## Superseded proof bundle (#8112)\n\n"
        f"- Old PR: #{result['old_pr']}\n"
        f"- Successor PR: #{result['successor_pr']} "
        f"(declaration: {result.get('declaration_source', 'none')})\n"
        f"- Shared issue(s): {result['shared_issues'] or 'none'} "
        f"(old {result['old_issues']}, successor {result['successor_issues']})\n"
        f"- Verdict: **{verdict}** — {result['message']}\n\n"
        f"### Old PR changed files\n{bullets(result['old_files'])}\n\n"
        f"### Successor PR changed files\n{bullets(result['successor_files'])}\n\n"
        f"### Old-only functional files\n{bullets(result['old_only_functional'])}\n\n"
        f"### Old-only docs/changelog allowance\n{bullets(result['old_only_allowance'])}\n\n"
        f"### Old-only already absorbed on main\n"
        + (
            "\n".join(
                f"- `{e['path']}` ({e['reason']})"
                for e in result.get("old_only_absorbed") or []
            )
            or "- (none)"
        )
        + "\n\n"
        f"*Verifier: `scripts/ci/verify_pr_closure.py --successor-proof` "
        f"(gitops §11/§24, #3437/#8112). The closure watchdog accepts this "
        f"recorded proof only after re-verifying it; a `superseded` label "
        f"alone is never proof.*"
    )



def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify whether a branch or PR can be safely closed as superseded without work loss."
    )
    parser.add_argument(
        "target",
        nargs="?",
        default="",
        help="Branch name, commit SHA, or PR number to evaluate",
    )
    parser.add_argument(
        "--parse-supersedes",
        metavar="BODY_FILE",
        help="Print old PR numbers declared by `Supersedes #<old>` lines, one per line",
    )
    parser.add_argument(
        "--parse-successor-refs",
        metavar="TEXT_FILE",
        help="Print successor PR numbers named by an old PR body/comments file, one per line",
    )
    parser.add_argument(
        "--successor-proof",
        metavar="BUNDLE_JSON",
        help="Verify a successor-proof bundle JSON file (see module docstring)",
    )
    parser.add_argument(
        "--proof-markdown",
        action="store_true",
        help="With --successor-proof, print the proof bundle comment instead of JSON",
    )
    parser.add_argument("--base", default="origin/main", help="Base branch (default: origin/main)")
    parser.add_argument(
        "--ignore-changelog",
        action="store_true",
        help="Ignore unmerged changelog fragments under changelog.d/ if issue was merged",
    )
    parser.add_argument(
        "--allow-override",
        action="store_true",
        help="Emergency override (logs a warning instead of failing)",
    )
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON result")
    parser.add_argument(
        "--head-ref",
        default="",
        help="Head branch name for a SHA target (e.g. the watchdog's "
        "github.event.pull_request.head.ref); included in issue extraction. "
        "Empty (workflow_dispatch runs) is ignored.",
    )

    args = parser.parse_args()

    if args.parse_supersedes:
        with open(args.parse_supersedes, encoding="utf-8") as handle:
            for number in parse_supersedes(handle.read()):
                print(number)
        return 0

    if args.parse_successor_refs:
        with open(args.parse_successor_refs, encoding="utf-8") as handle:
            for number in parse_successor_refs(handle.read()):
                print(number)
        return 0

    if args.successor_proof:
        with open(args.successor_proof, encoding="utf-8") as handle:
            result = verify_successor_proof(json.load(handle))
        if args.proof_markdown:
            print(proof_markdown(result))
        else:
            print(json.dumps(result, indent=2))
        return 0 if result["safe_to_close"] else 1

    if not args.target:
        parser.error("target is required unless --parse-supersedes/--successor-proof is given")

    safe, changes, msg = check_unmerged_diff(
        target=args.target,
        base=args.base,
        ignore_changelog=args.ignore_changelog,
        head_ref=args.head_ref,
    )

    if args.json:
        payload = {
            "target": args.target,
            "base": args.base,
            "safe_to_close": safe,
            "changed_files_count": len(changes),
            "changed_files": changes,
            "message": msg,
        }
        print(json.dumps(payload, indent=2))
        return 0 if (safe or args.allow_override) else 1

    if safe:
        print(f"VERIFY-PR-CLOSURE OK: {msg}")
        return 0
    else:
        if args.allow_override:
            print(f"VERIFY-PR-CLOSURE OVERRIDE WARNING:\n{msg}")
            return 0
        print(f"VERIFY-PR-CLOSURE FAILED:\n{msg}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

