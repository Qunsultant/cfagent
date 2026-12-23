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
that reference instead of requiring a pre-recorded proof marker.

Successor merge-tree absorption rule: a successor file-subset is NOT
proof. The old PR may close automatically iff the successor is merged
(with a named successor_merge_commit — merged without one fails
closed), both PRs reference the same issue, and EVERY functional file
the old PR changed carries named absorption evidence against the
successor's merge-commit tree in the bundle, one of:
  identical — old-head blob equals the blob in the successor merge tree
              (evidence names it);
  moved     — old-head blob equals the blob at a named different path
              in the successor merge tree;
  deleted   — present at the old base, absent in the successor merge
              tree (surface removed by the successor merge), evidence
              named;
Evidence is judged at the successor merge, never against current main:
post-merge main edits/import rewires do not un-absorb a carried file,
and a file that only reached main later was not absorbed by this
successor.
  obsolete  — a structured `Obsolete-Evidence:` claim naming the path and
              the equivalence that makes the old delta unnecessary.
Any functional file without such evidence is an unabsorbed delta and FAILS
closed (alert, no close), even when the successor touched the same file —
the successor may have dropped the old change. Docs/changelog files are a
named allowance. For security/money paths, deleted/obsolete additionally
require an equivalence statement approved by someone other than the
proposer: the claim line names `proposed-by: @<login>` and sits in a
comment authored by the approver (bundle old_comments carry authors), and
approver != proposer. Labels in the bundle are ignored: a `superseded`
label is a claim, never proof, and never bypasses absorption.

The bundle is JSON: {old_pr, successor_pr, successor_merged,
successor_merge_commit, old_files, successor_files, old_text,
successor_text, old_comments, absorption}
where *_text is title + body, old_comments is [{author, body}] (a plain
string is still accepted, but then no obsolete approval can be proven),
and absorption is [{path, kind, evidence, moved_to?}]. The legacy
old_only_absorbed list is honoured only as absorption evidence for the
files it names; it cannot excuse a file the successor touched.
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


# Security/money paths: deleted/obsolete absorption for these needs an
# equivalence statement approved by someone other than the proposer.
SENSITIVE_PATH_RE = re.compile(
    r"(?i)(auth|secur|crypto|credential|password|secret|token|session|"
    r"permission|billing|payment|paywall|ledger|invoice|subscription|"
    r"pricing|wallet|stripe|money|suprapay|suprarev|suprasub)"
)

ABSORPTION_KINDS = ("identical", "moved", "deleted", "obsolete")

# Structured obsolete claim, one per line in an old-PR comment:
#   Obsolete-Evidence: path=src/x.ts proposed-by=@alice equivalence=<text>
# The comment author is the approver. Equivalence runs to end of line.
OBSOLETE_CLAIM_RE = re.compile(
    r"(?im)^\s*obsolete-evidence:\s*path=(\S+)\s+proposed-by=@?([\w.-]+)\s+"
    r"equivalence=(.+?)\s*$"
)


def is_sensitive_path(path: str) -> bool:
    return bool(SENSITIVE_PATH_RE.search(path))


def parse_obsolete_claims(comments: object) -> Dict[str, Dict[str, str]]:
    """Obsolete claims by path from old-PR comments [{author, body}].

    A plain-string comments value carries no authors, so its claims have
    no approver and cannot satisfy the security/money rule.
    """
    entries: List[Tuple[str, str]] = []
    if isinstance(comments, str):
        entries.append(("", comments))
    elif isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                entries.append(
                    (str(entry.get("author") or ""), str(entry.get("body") or ""))
                )
            elif isinstance(entry, str):
                entries.append(("", entry))
    claims: Dict[str, Dict[str, str]] = {}
    for author, body in entries:
        for match in OBSOLETE_CLAIM_RE.finditer(body):
            claims[match.group(1)] = {
                "path": match.group(1),
                "proposer": match.group(2),
                "approver": author,
                "equivalence": match.group(3).strip(),
            }
    return claims


def comments_text(comments: object) -> str:
    if isinstance(comments, str):
        return comments
    if isinstance(comments, list):
        return "\n".join(
            str(e.get("body") or "") if isinstance(e, dict) else str(e)
            for e in comments
        )
    return ""


def verify_successor_proof(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide automatic superseded closure from a successor-proof bundle.

    PASS requires successor merged (with successor_merge_commit naming
    the merge tree the evidence was proven against) + declaration +
    shared issue + named successor merge-tree absorption evidence for
    every old functional file. Successor file-subset alone never
    passes; labels are ignored; unmerged/no-merge-commit fails closed.
    """
    old_pr = int(bundle.get("old_pr") or 0)
    successor_pr = int(bundle.get("successor_pr") or 0)
    successor_merged = bundle.get("successor_merged") is True
    successor_merge_commit = str(bundle.get("successor_merge_commit") or "").strip()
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
    old_only_allowance = [f for f in old_only if is_allowance_file(f)]

    # Absorption evidence by path. Legacy old_only_absorbed counts only
    # for the files it names, with its reason as the named evidence.
    absorption: Dict[str, Dict[str, str]] = {}
    for entry in bundle.get("old_only_absorbed") or []:
        if isinstance(entry, dict) and entry.get("path"):
            reason = str(entry.get("reason") or "")
            kind = "deleted" if "absent" in reason else "identical"
            absorption[str(entry["path"])] = {
                "path": str(entry["path"]),
                "kind": kind,
                "evidence": reason,
            }
    for entry in bundle.get("absorption") or []:
        if isinstance(entry, dict) and entry.get("path"):
            absorption[str(entry["path"])] = {
                "path": str(entry["path"]),
                "kind": str(entry.get("kind") or ""),
                "evidence": str(entry.get("evidence") or ""),
                "moved_to": str(entry.get("moved_to") or ""),
            }
    claims = parse_obsolete_claims(bundle.get("old_comments"))

    absorbed: List[Dict[str, str]] = []
    unabsorbed: List[str] = []
    absorption_reasons: List[str] = []
    for path in old_files:
        if is_allowance_file(path):
            continue
        entry = absorption.get(path)
        claim = claims.get(path)
        # An obsolete claim is itself the named evidence for kind=obsolete,
        # and the equivalence/approval record for kind=deleted.
        if entry is None and claim is not None:
            entry = {"path": path, "kind": "obsolete", "evidence": claim["equivalence"]}
        if entry is None:
            unabsorbed.append(path)
            continue
        kind = entry["kind"]
        evidence = entry.get("evidence", "").strip()
        problem = ""
        if kind not in ABSORPTION_KINDS:
            problem = f"unknown absorption kind '{kind}'"
        elif kind == "moved" and (
            not entry.get("moved_to") or entry["moved_to"] == path
        ):
            problem = "moved absorption must name a different successor merge-tree path (moved_to)"
        elif kind in ("identical", "moved", "deleted") and not evidence:
            problem = f"{kind} absorption must name its evidence"
        elif kind == "obsolete" and not (claim and claim["equivalence"]):
            problem = "obsolete absorption needs an Obsolete-Evidence claim with equivalence"
        if (
            not problem
            and kind in ("deleted", "obsolete")
            and is_sensitive_path(path)
        ):
            if not (claim and claim["equivalence"]):
                problem = (
                    "security/money path: deleted/obsolete needs an "
                    "equivalence statement (Obsolete-Evidence claim)"
                )
            elif not claim["approver"] or claim["approver"] == claim["proposer"]:
                problem = (
                    "security/money path: equivalence approver must differ "
                    f"from proposer (proposed-by @{claim['proposer']}, "
                    f"approved-by @{claim['approver'] or 'unknown'})"
                )
        if problem:
            unabsorbed.append(path)
            absorption_reasons.append(f"{path}: {problem}")
        else:
            record = {"path": path, "kind": kind, "evidence": evidence}
            if entry.get("moved_to"):
                record["moved_to"] = entry["moved_to"]
            if claim and kind in ("deleted", "obsolete"):
                record["equivalence"] = claim["equivalence"]
                record["proposer"] = claim["proposer"]
                record["approver"] = claim["approver"]
            absorbed.append(record)

    old_only_functional = [f for f in unabsorbed if f in old_only]

    declared_by_successor = old_pr in parse_supersedes(
        str(bundle.get("successor_text") or "")
    )
    old_ref_text = (
        str(bundle.get("old_text") or "")
        + "\n"
        + comments_text(bundle.get("old_comments"))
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
    if successor_merged and not successor_merge_commit:
        reasons.append(
            f"successor PR #{successor_pr} is merged but the bundle names "
            "no successor_merge_commit; absorption cannot be proven "
            "against the successor merge tree, failing closed"
        )
    if not successor_merged:
        reasons.append(
            f"successor PR #{successor_pr} is not merged; old PR #{old_pr} "
            "stays open until the successor lands on main"
        )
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
    if unabsorbed:
        reasons.append(
            "unabsorbed functional delta at successor merge (no identical/moved/"
            "deleted/obsolete evidence): " + ", ".join(unabsorbed)
        )
    reasons.extend(absorption_reasons)

    safe = not reasons
    return {
        "mode": "successor-proof",
        "old_pr": old_pr,
        "successor_pr": successor_pr,
        "successor_merged": successor_merged,
        "successor_merge_commit": successor_merge_commit,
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
        "old_only_absorbed": [a for a in absorbed if a["path"] in old_only],
        "absorption": absorbed,
        "unabsorbed_functional": unabsorbed,
        "reasons": reasons,
        "message": (
            f"Safe to close: PR #{old_pr} is superseded by merged PR "
            f"#{successor_pr}; same issue(s) {shared_issues}; every old "
            "functional file is absorbed in the successor merge tree "
            f"{successor_merge_commit} with named evidence "
            f"{[(a['path'], a['kind']) for a in absorbed]}"
            + (
                f"; docs/changelog allowance {old_only_allowance}."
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
        f"- Successor merge commit (absorption judged against its tree, "
        f"not current main): {result.get('successor_merge_commit') or 'none'}\n"
        f"- Shared issue(s): {result['shared_issues'] or 'none'} "
        f"(old {result['old_issues']}, successor {result['successor_issues']})\n"
        f"- Verdict: **{verdict}** — {result['message']}\n\n"
        f"### Old PR changed files\n{bullets(result['old_files'])}\n\n"
        f"### Successor PR changed files\n{bullets(result['successor_files'])}\n\n"
        f"### Old-only functional files\n{bullets(result['old_only_functional'])}\n\n"
        f"### Old-only docs/changelog allowance\n{bullets(result['old_only_allowance'])}\n\n"
        f"### Successor merge-tree absorption evidence (every old functional file)\n"
        + (
            "\n".join(
                f"- `{e['path']}` — {e['kind']}"
                + (f" → `{e['moved_to']}`" if e.get("moved_to") else "")
                + f": {e['evidence']}"
                + (
                    f" (equivalence approved by @{e['approver']}, "
                    f"proposed by @{e['proposer']})"
                    if e.get("approver")
                    else ""
                )
                for e in result.get("absorption") or []
            )
            or "- (none)"
        )
        + f"\n\n### Unabsorbed functional delta\n"
        f"{bullets(result.get('unabsorbed_functional'))}"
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

