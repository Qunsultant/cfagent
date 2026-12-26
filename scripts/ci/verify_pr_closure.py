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
    python3 scripts/ci/verify_pr_closure.py --parse-joint-successors <text_file>
    python3 scripts/ci/verify_pr_closure.py --successor-proof <bundle.json> [--proof-markdown]
    python3 scripts/ci/verify_pr_closure.py --closure-disposition <bundle.json>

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
  successor-evolved — shared file (a successor changed it too) whose
              merge-tree content is not the old-head blob because the
              successor evolved it further, but EVERY substantive
              old-delta hunk (old head vs old base: added lines present,
              removed lines absent, trimmed exact match) is covered in
              the union of the successors' merge trees. The entry names
              the contributing successor PR(s) and carries
              hunks_covered == hunks_total > 0 and
              delta_lines_covered == delta_lines_total > 0; a single
              uncovered hunk is unabsorbed and FAILS closed. Shared-file
              touch alone is never this evidence.
  obsolete  — a structured `Obsolete-Evidence:` claim naming the path and
              the equivalence that makes the old delta unnecessary;
  main-absorbed — old-delta hunks covered in CURRENT main (incl. census
              baseline superseded by newer main), evidence names main sha;
              judged only after successor merged+declared+same issue;
  archived / moved-evolved — archive/<path> (.deprecated form) or moved
              candidate text covers every old-delta hunk, moved_to named;
  obsolete-generated — bundle-generated evidence record (deterministic
              id + mechanical facts) approved by one
              `Obsolete-Approval: record=<id>` comment whose author
              differs from the old PR author (approver != proposer on
              every path; sensitive rule unchanged). No hand per-file
              claims; the record alone never closes. (#8478)
Evidence is judged at the successor merge, never against current main:
post-merge main edits/import rewires do not un-absorb a carried file,
and a file that only reached main later was not absorbed by this
successor.

Joint successors: content may land jointly through several successor
PRs (e.g. #7813 via #8242 + #8296). The bundle then carries a
`successors` set and absorption is the UNION over their merge trees
(per file, and per old-delta hunk for successor-evolved). The joint
set is declared by a structured `Joint-Successors: #<a>, #<b>` line
(or `Supersedes #<old> jointly with #<other>`) in the old PR or a
successor, or by the old PR naming each successor / each successor
declaring `Supersedes #<old>`. Fail closed: ANY joint successor
unmerged or without a merge commit, any declared joint successor
missing from the bundle, or any successor without a declaration
fails the whole proof — a partial union never closes the old PR.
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
successor_text, old_comments, absorption} for a single successor, or
{old_pr, successors: [{pr, merged, merge_commit, files, text}],
old_files, old_text, old_comments, absorption, old_base_sha,
old_head_sha, old_delta} for a joint set (the legacy single-successor
fields are still emitted alongside, naming the first successor).
*_text is title + body, old_comments is [{author, body}] (a plain
string is still accepted, but then no obsolete approval can be proven),
and absorption is [{path, kind, evidence, moved_to?, successor_pr?,
successor_prs?, hunks_total?, hunks_covered?, delta_lines_total?,
delta_lines_covered?}]. The legacy old_only_absorbed list is honoured
only as absorption evidence for the files it names; it cannot excuse
a file the successor touched.
"""

import argparse
import json
import os
import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pr_closure_bundle import CONFIG, approval_line, bundle_approver, bundle_id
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
SUPERSEDES_DECL_RE = re.compile(
    r"(?m)(?:^\s*|[.!?;]\s+|\()"
    r"[Ss]upersedes\s+"
    r"((?:#\d+)(?:\s*(?:/|,|\band\b)\s*#\d+)*)"
)
ISSUE_REF_RE = re.compile(
    r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|references?"
    r"|related\s*:)\s+"
    r"(?:[\w.-]+/[\w.-]+)?#(\d+)\b"
)
# Title issue refs may carry a slice suffix: "(#8128 6c-0)" (#8193/#8276
# both used it, plus a structured Related: line, and neither parsed, so
# same-issue failed on a genuinely same-issue successor pair).
TITLE_ISSUE_RE = re.compile(r"\(#(\d+)(?:\s[^)]*)?\)")


def parse_supersedes(body: str) -> List[int]:
    """Old PR numbers declared by structured `Supersedes` declarations."""
    seen: List[int] = []
    for match in SUPERSEDES_DECL_RE.finditer(body or ""):
        for number in (int(n) for n in re.findall(r"#(\d+)\b", match.group(1))):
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


JOINT_SUCCESSORS_RE = re.compile(
    r"(?im)^\s*joint[-\s]successors?\s*:\s*(.+?)\s*$"
)
JOINTLY_WITH_RE = re.compile(
    r"(?im)^\s*supersedes\s+#\d+\b[^\n]*\bjointly\s+with\s+"
    r"((?:(?:pr\s+)?#\d+[\s,]*)+)"
)


def parse_joint_successors(text: str) -> List[int]:
    """Joint successor PR numbers from structured declarations.

    `Joint-Successors: #8242, #8296` (old PR or a successor) or
    `Supersedes #7813 jointly with #8242` (a successor naming the other
    joint member; the declaring PR itself is added by the caller when
    it builds the set). Prose mentions do not count.
    """
    refs: List[int] = []
    for pattern in (JOINT_SUCCESSORS_RE, JOINTLY_WITH_RE):
        for match in pattern.finditer(text or ""):
            for number in re.findall(r"#(\d+)\b", match.group(1)):
                value = int(number)
                if value not in refs:
                    refs.append(value)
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
    return any(path.startswith(p) for p in CONFIG["allowancePrefixes"]) or any(
        path.endswith(s) for s in CONFIG["allowanceSuffixes"]
    )


# Security/money paths: deleted/obsolete absorption for these needs an
# equivalence statement approved by someone other than the proposer.
SENSITIVE_PATH_RE = re.compile(r"(?i)" + str(CONFIG["sensitivePathPattern"]))

ABSORPTION_KINDS = ("identical", "moved", "deleted", "successor-evolved", "obsolete", "obsolete-import", "import-rewire", "census-evolved", "main-absorbed", "archived", "moved-evolved", "obsolete-generated")

# Structured obsolete claim, one per line in an old-PR comment:
#   Obsolete-Evidence: path=src/x.ts proposed-by=@alice equivalence=<text>
# The comment author is the approver. Equivalence runs to end of line.
OBSOLETE_PROPOSAL_RE = re.compile(
    r"(?im)^\s*obsolete-proposal:\s*path=(\S+)\s+equivalence=(.+?)\s*$"
)
OBSOLETE_CLAIM_RE = re.compile(
    r"(?im)^\s*obsolete-evidence:\s*path=(\S+)\s+proposed-by=@?([\w.-]+)\s+"
    r"equivalence=(.+?)\s*$"
)


# Generated obsolete record approval (#8478): the bundle mechanically
# generates an evidence record (deterministic record id + facts) for an
# unabsorbed file; one approval line approves that exact record. The
# comment author is the approver and must differ from the old PR author
# (the delta proposer) on every path, sensitive or not — the generated
# record alone never closes anything.
OBSOLETE_APPROVAL_RE = re.compile(
    r"(?im)^\s*obsolete-approval:\s*record=([0-9a-f]{16})\b"
)


def parse_obsolete_approvals(comments: object) -> Dict[str, str]:
    """Generated-record approvals by record id -> approver login."""
    approvals: Dict[str, str] = {}
    if isinstance(comments, list):
        for entry in comments:
            if isinstance(entry, dict):
                author = str(entry.get("author") or "")
                body = str(entry.get("body") or "")
                if author:
                    for match in OBSOLETE_APPROVAL_RE.finditer(body):
                        approvals[match.group(1)] = author
    return approvals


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
    # Proposer must be authenticated by their own proposal comment;
    # free-text proposed-by in the approver's comment proves nothing
    # (one comment could fake approver != proposer).
    def normalize(text: str) -> str:
        return re.sub(r"\s+", " ", text.strip().lower()).rstrip(".")

    # Proposal binds path + proposer + normalized equivalence + order.
    proposals = []
    for index, (author, body) in enumerate(entries):
        if not author:
            continue
        for match in OBSOLETE_PROPOSAL_RE.finditer(body):
            proposals.append(
                (match.group(1), author, normalize(match.group(2)),
                 index, match.start())
            )
    claims: Dict[str, Dict[str, str]] = {}
    for index, (author, body) in enumerate(entries):
        for match in OBSOLETE_CLAIM_RE.finditer(body):
            authenticated = any(
                p_path == match.group(1)
                and p_author == match.group(2)
                and p_equiv == normalize(match.group(3))
                and (p_index, p_pos) < (index, match.start())
                for p_path, p_author, p_equiv, p_index, p_pos in proposals
            )
            claims[match.group(1)] = {
                "path": match.group(1),
                "proposer": match.group(2),
                "approver": author,
                "equivalence": match.group(3).strip(),
                "proposer_authenticated": str(authenticated),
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


def _successor_set(bundle: Dict[str, object]) -> List[Dict[str, object]]:
    """Normalize the bundle's successor set (joint or legacy single)."""
    successors: List[Dict[str, object]] = []
    raw = bundle.get("successors")
    if isinstance(raw, list) and raw:
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            successors.append(
                {
                    "pr": int(entry.get("pr") or entry.get("successor_pr") or 0),
                    "merged": entry.get("merged") is True,
                    "merge_commit": str(
                        entry.get("merge_commit")
                        or entry.get("successor_merge_commit")
                        or ""
                    ).strip(),
                    "files": [str(f) for f in entry.get("files") or []],
                    "text": str(entry.get("text") or ""),
                }
            )
    if not successors:
        successors.append(
            {
                "pr": int(bundle.get("successor_pr") or 0),
                "merged": bundle.get("successor_merged") is True,
                "merge_commit": str(
                    bundle.get("successor_merge_commit") or ""
                ).strip(),
                "files": [str(f) for f in bundle.get("successor_files") or []],
                "text": str(bundle.get("successor_text") or ""),
            }
        )
    # De-duplicate by PR number, first entry wins; a duplicate with a
    # different merged state is ambiguity the proof must not paper over.
    seen: Dict[int, Dict[str, object]] = {}
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if pr in seen and seen[pr] != entry:
            entry = dict(entry)
            entry["merged"] = False
            entry["merge_commit"] = ""
            seen[pr] = entry
        else:
            seen.setdefault(pr, entry)
    return list(seen.values())


def verify_successor_proof(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide automatic superseded closure from a successor-proof bundle.

    PASS requires every successor in the (possibly joint) set merged
    with a named merge commit + declaration for every successor +
    shared issue + named merge-tree absorption evidence (union over
    the set) for every old functional file. Successor file-subset
    alone never passes; labels are ignored; any unmerged joint
    successor, missing declared joint member, or unabsorbed file
    fails closed.
    """
    old_pr = int(bundle.get("old_pr") or 0)
    successors = _successor_set(bundle)
    successor_prs = [int(s["pr"]) for s in successors]  # type: ignore[arg-type]
    successor_pr = successor_prs[0] if successor_prs else 0
    joint = len(successors) > 1
    successor_merged = bool(successors) and all(
        s["merged"] is True for s in successors
    )
    successor_merge_commit = (
        str(successors[0]["merge_commit"]) if successors else ""
    )
    old_files = [str(f) for f in bundle.get("old_files") or []]
    successor_files: List[str] = []
    for entry in successors:
        for path in entry["files"]:  # type: ignore[union-attr]
            if path not in successor_files:
                successor_files.append(path)
    if not successor_files:
        successor_files = [str(f) for f in bundle.get("successor_files") or []]
    exclude = [old_pr] + successor_prs
    old_issues = extract_issue_refs(str(bundle.get("old_text") or ""), exclude=exclude)
    successor_issues: List[int] = []
    per_successor_issues: Dict[str, List[int]] = {}
    for entry in successors:
        issues = extract_issue_refs(str(entry["text"]), exclude=exclude)
        per_successor_issues[str(entry["pr"])] = issues
        for number in issues:
            if number not in successor_issues:
                successor_issues.append(number)
    shared_issues = [n for n in old_issues if n in successor_issues]
    successor_set = set(successor_files)
    old_only = [f for f in old_files if f not in successor_set]
    old_only_allowance = [f for f in old_only if is_allowance_file(f)]

    # Old-delta summary (hunks vs old base) the bundle builder computed;
    # successor-evolved entries must agree with it when present.
    old_delta: Dict[str, Dict[str, object]] = {}
    for entry in bundle.get("old_delta") or []:
        if isinstance(entry, dict) and entry.get("path"):
            old_delta[str(entry["path"])] = entry

    # Absorption evidence by path. Legacy old_only_absorbed counts only
    # for the files it names, with its reason as the named evidence.
    absorption: Dict[str, Dict[str, object]] = {}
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
            record: Dict[str, object] = {
                "path": str(entry["path"]),
                "kind": str(entry.get("kind") or ""),
                "evidence": str(entry.get("evidence") or ""),
                "moved_to": str(entry.get("moved_to") or ""),
                "record_id": str(entry.get("record_id") or ""),
                # Structured absent symbols must survive into the
                # sensitive gate below; dropping them here made the
                # #8475 absent_symbols check dead code (the entry it
                # read never carried the field).
                "absent_symbols": [
                    str(v) for v in entry.get("absent_symbols") or []
                ],
            }
            named: List[int] = []
            if entry.get("successor_pr"):
                named.append(int(entry["successor_pr"]))  # type: ignore[arg-type]
            for value in entry.get("successor_prs") or []:
                if int(value) not in named:  # type: ignore[arg-type]
                    named.append(int(value))  # type: ignore[arg-type]
            record["successor_prs"] = named
            for field in (
                "hunks_total",
                "hunks_covered",
                "delta_lines_total",
                "delta_lines_covered",
            ):
                if entry.get(field) is not None:
                    record[field] = int(entry[field])  # type: ignore[arg-type]
            absorption[str(entry["path"])] = record
    claims = parse_obsolete_claims(bundle.get("old_comments"))
    generated_records: Dict[str, Dict[str, object]] = {}
    for entry in bundle.get("generated_obsolete") or []:
        if isinstance(entry, dict) and entry.get("path"):
            generated_records[str(entry["path"])] = entry
    approvals = parse_obsolete_approvals(bundle.get("old_comments"))
    old_author = str(bundle.get("old_author") or "")
    # One approval for the exact generated bundle (#8816) satisfies every
    # approval-needing entry; per-file lines below are legacy only.
    bundle_approved_by = bundle_approver(bundle)

    absorbed: List[Dict[str, object]] = []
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
        kind = str(entry["kind"])
        evidence = str(entry.get("evidence") or "").strip()
        named = [int(n) for n in entry.get("successor_prs") or []]  # type: ignore[union-attr]
        problem = ""
        if kind not in ABSORPTION_KINDS:
            problem = f"unknown absorption kind '{kind}'"
        elif named and any(n not in successor_prs for n in named):
            problem = (
                "absorption names successor(s) "
                f"{[n for n in named if n not in successor_prs]} outside "
                f"the bundle successor set {successor_prs}"
            )
        elif kind == "moved" and (
            not entry.get("moved_to") or entry["moved_to"] == path
        ):
            problem = "moved absorption must name a different successor merge-tree path (moved_to)"
        elif kind in ("identical", "moved", "deleted") and not evidence:
            problem = f"{kind} absorption must name its evidence"
        elif kind in ("successor-evolved", "obsolete-import", "import-rewire", "census-evolved", "main-absorbed", "archived", "moved-evolved"):
            hunks_total = int(entry.get("hunks_total") or 0)  # type: ignore[arg-type]
            hunks_covered = int(entry.get("hunks_covered") or 0)  # type: ignore[arg-type]
            lines_total = int(entry.get("delta_lines_total") or 0)  # type: ignore[arg-type]
            lines_covered = int(entry.get("delta_lines_covered") or 0)  # type: ignore[arg-type]
            delta = old_delta.get(path)
            if kind in ("archived", "moved-evolved") and (
                not entry.get("moved_to") or entry["moved_to"] == path
            ):
                problem = (
                    f"{kind} absorption must name the archive/moved "
                    "path (moved_to) whose text covers the old delta"
                )
            elif kind == "main-absorbed" and "main" not in evidence.lower():
                problem = (
                    "main-absorbed absorption must name current main "
                    "(sha) in its evidence"
                )
            elif kind == "successor-evolved" and path not in successor_set:
                problem = (
                    "successor-evolved absorption is shared-file evidence: "
                    "no successor in the set changed this file"
                )
            elif not named and kind in (
                "successor-evolved", "obsolete-import",
                "import-rewire", "census-evolved",
            ):
                problem = (
                    "successor-evolved absorption must name the "
                    "contributing successor PR(s)"
                )
            elif not evidence or "hunk" not in evidence.lower():
                problem = (
                    "successor-evolved absorption must name its "
                    "old-delta hunk evidence"
                )
            elif hunks_total <= 0 or hunks_covered != hunks_total:
                problem = (
                    f"successor-evolved old-delta hunks uncovered: "
                    f"{hunks_covered}/{hunks_total} hunks covered in the "
                    "successor merge-tree union; unabsorbed delta fails closed"
                )
            elif lines_total <= 0 or lines_covered != lines_total:
                problem = (
                    f"successor-evolved old-delta lines uncovered: "
                    f"{lines_covered}/{lines_total} substantive delta "
                    "lines covered; unabsorbed delta fails closed"
                )
            elif delta is not None and (
                int(delta.get("hunks_total") or 0) != hunks_total  # type: ignore[arg-type]
                or int(delta.get("delta_lines_total") or 0) != lines_total  # type: ignore[arg-type]
            ):
                problem = (
                    "successor-evolved counts disagree with the bundle "
                    f"old-delta for this path ({delta})"
                )
        elif kind == "obsolete-generated":
            record = generated_records.get(path)
            record_id = str(entry.get("record_id") or "")
            approver = approvals.get(record_id, "")
            if not record or str(record.get("record_id") or "") != record_id:
                problem = (
                    "obsolete-generated absorption needs the bundle's "
                    "generated evidence record for this path/record id"
                )
            elif not evidence:
                problem = "obsolete-generated absorption must name its generated evidence"
            elif not approver and not bundle_approved_by:
                problem = (
                    "generated obsolete record awaits approval: post "
                    f"`{approval_line(bundle)}` "
                    "(one non-author approval for the exact bundle)"
                )
            elif approver and (not old_author or approver == old_author):
                problem = (
                    "generated obsolete approval approver must differ "
                    f"from proposer (old PR author @{old_author or 'unknown'}, "
                    f"approved-by @{approver})"
                )
        elif kind == "obsolete" and not (claim and claim["equivalence"]) and not bundle_approved_by:
            problem = f"obsolete absorption needs one non-author bundle approval: `{approval_line(bundle)}`"
        if (
            not problem
            and (
                kind in ("deleted", "obsolete", "obsolete-import")
                or (
                    # obsolete-generated carries its own approver !=
                    # proposer check above; every other kind whose
                    # evidence is obsolescence (incl. a relabelled
                    # main-absorbed/archived/moved-evolved entry, and
                    # any entry surfacing structured absent_symbols,
                    # #8475) trips the sensitive gate (#8478).
                    kind != "obsolete-generated"
                    and (
                        bool(entry.get("absent_symbols"))
                        or "obsolete" in evidence.lower()
                        or "absent" in evidence.lower()
                    )
                )
            )
            and is_sensitive_path(path)
            and not bundle_approved_by
        ):
            if not (claim and claim["equivalence"]):
                problem = (
                    "security/money path: deleted/obsolete needs an "
                    "equivalence statement (Obsolete-Evidence claim)"
                )
            elif claim.get("proposer_authenticated") != "True":
                problem = (
                    "security/money path: proposer is unauthenticated "
                    "free text; an Obsolete-Proposal comment authored "
                    f"by @{claim['proposer']} is required"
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
            if named:
                record["successor_prs"] = named
            for field in (
                "hunks_total",
                "hunks_covered",
                "delta_lines_total",
                "delta_lines_covered",
            ):
                if entry.get(field) is not None:
                    record[field] = entry[field]
            if entry.get("record_id"):
                record["record_id"] = entry["record_id"]
            if claim and kind in ("deleted", "obsolete"):
                record["equivalence"] = claim["equivalence"]
                record["proposer"] = claim["proposer"]
                record["approver"] = claim["approver"]
            absorbed.append(record)

    old_only_functional = [f for f in unabsorbed if f in old_only]

    # Declaration: every successor must be declared — by its own
    # `Supersedes #<old>`, by the old PR naming it, or by a structured
    # joint-successors declaration naming it. A declared joint member
    # missing from the bundle fails closed (partial union).
    old_ref_text = (
        str(bundle.get("old_text") or "")
        + "\n"
        + comments_text(bundle.get("old_comments"))
    )
    old_named = parse_successor_refs(old_ref_text)
    declared_joint: List[int] = []
    for text in [old_ref_text] + [str(s["text"]) for s in successors]:
        for number in parse_joint_successors(text):
            if number != old_pr and number not in declared_joint:
                declared_joint.append(number)
    # `Supersedes #<old> jointly with #<other>` in a successor's text
    # declares that successor itself as a joint member too.
    for entry in successors:
        if parse_joint_successors(str(entry["text"])) and old_pr in parse_supersedes(
            str(entry["text"])
        ):
            if int(entry["pr"]) not in declared_joint:  # type: ignore[arg-type]
                declared_joint.append(int(entry["pr"]))  # type: ignore[arg-type]
    undeclared: List[int] = []
    declaration_sources: Dict[str, str] = {}
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if old_pr in parse_supersedes(str(entry["text"])):
            declaration_sources[str(pr)] = "successor-declaration"
        elif pr in old_named:
            declaration_sources[str(pr)] = "old-pr-successor-reference"
        elif pr in declared_joint:
            declaration_sources[str(pr)] = "joint-successors-declaration"
        else:
            undeclared.append(pr)
    missing_joint = [n for n in declared_joint if n not in successor_prs]
    declared = not undeclared and bool(successors)
    declaration_source = (
        declaration_sources.get(str(successor_pr), "none")
        if declared
        else "none"
    )

    reasons: List[str] = []
    for entry in successors:
        pr = int(entry["pr"])  # type: ignore[arg-type]
        if entry["merged"] is True and not entry["merge_commit"]:
            reasons.append(
                f"successor PR #{pr} is merged but the bundle names "
                "no successor_merge_commit for it; absorption cannot be proven "
                "against its merge tree, failing closed"
            )
        if entry["merged"] is not True:
            reasons.append(
                f"successor PR #{pr} is not merged; old PR #{old_pr} "
                "stays open until every joint successor lands on main"
                if joint
                else f"successor PR #{pr} is not merged; old PR #{old_pr} "
                "stays open until the successor lands on main"
            )
    if missing_joint:
        reasons.append(
            f"declared joint successor(s) {missing_joint} missing from "
            "the proof bundle; a partial joint union fails closed"
        )
    if undeclared:
        reasons.append(
            f"no successor declaration for {undeclared}: neither "
            f"`Supersedes #{old_pr}`, an old-PR successor reference, "
            "nor a Joint-Successors declaration names them"
        )
    if not shared_issues:
        reasons.append(
            f"issue mismatch: old PR references {old_issues or 'no issue'}, "
            f"successor set references {successor_issues or 'no issue'}"
        )
    if unabsorbed:
        reasons.append(
            "unabsorbed functional delta (no identical/moved/deleted/"
            "successor-evolved/main-absorbed/archived/moved-evolved/obsolete/"
            "obsolete-generated evidence; harvest the delta or approve its "
            "generated obsolete record): "
            + ", ".join(unabsorbed)
        )
    reasons.extend(absorption_reasons)

    safe = not reasons
    successor_label = (
        "joint successor PRs " + ", ".join(f"#{n}" for n in successor_prs)
        if joint
        else f"merged PR #{successor_pr}"
    )
    merge_label = (
        ", ".join(f"#{s['pr']}@{s['merge_commit']}" for s in successors)
        if joint
        else successor_merge_commit
    )
    return {
        "mode": "successor-proof",
        "old_pr": old_pr,
        "successor_pr": successor_pr,
        "successor_prs": successor_prs,
        "joint_successors": joint,
        "successors": [
            {
                "pr": int(s["pr"]),  # type: ignore[arg-type]
                "merged": s["merged"] is True,
                "merge_commit": str(s["merge_commit"]),
                "files": list(s["files"]),  # type: ignore[arg-type]
                "issues": per_successor_issues.get(str(s["pr"]), []),
                "declaration_source": declaration_sources.get(
                    str(s["pr"]), "none"
                ),
            }
            for s in successors
        ],
        "declared_joint_successors": declared_joint,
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
        "generated_obsolete": list(generated_records.values()),
        "bundle_id": bundle_id(bundle),
        "bundle_approval_line": approval_line(bundle),
        "bundle_approved_by": bundle_approved_by,
        "reasons": reasons,
        "message": (
            f"Safe to close: PR #{old_pr} is superseded by {successor_label}; "
            f"same issue(s) {shared_issues}; every old functional file is "
            f"absorbed in the successor merge tree {merge_label} "
            "with named evidence "
            f"({len(absorbed)} file(s): "
            + ", ".join(
                f"{kind}={sum(1 for a in absorbed if a['kind'] == kind)}"
                for kind in sorted({a["kind"] for a in absorbed})
            )
            + "; first: "
            f"{[(a['path'], a['kind']) for a in absorbed[:10]]}"
            + (f" and {len(absorbed) - 10} more" if len(absorbed) > 10 else "")
            + ")"
            + (
                f"; docs/changelog allowance {old_only_allowance}."
                if old_only_allowance
                else "."
            )
            if safe
            else "Refusing automatic closure: " + "; ".join(reasons)
        ),
    }



# Rejected-work disposition: a PR closed because its delta is
# intentionally discarded (owner order, wrong direction) has no
# successor and no absorption, so successor proof can never pass and
# the classic zero-diff check reopens it forever (#8402). The governed
# exit is a structured disposition comment, never a label:
#   Closure-Disposition: rejected reason=<why the delta is discarded>
# authored by a repo MEMBER/OWNER who is not the PR author
# (approver != proposer; authorship/association from GitHub comment
# records in the bundle -- free text proves nothing). The discarded
# delta stays named in the watchdog alert history and the disposition
# comment; nothing is silently lost.
CLOSURE_DISPOSITION_RE = re.compile(
    r"(?im)^\s*closure-disposition:\s*rejected\s+reason=(.+?)\s*$"
)


def verify_closure_disposition(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide a rejected-work closure from a disposition bundle.

    Bundle: {old_pr, old_author, old_files,
    old_comments: [{author, author_association, body}]}.
    PASS iff a structured rejected disposition with a named reason is
    authored by a MEMBER/OWNER other than the PR author.
    """
    old_pr = int(bundle.get("old_pr") or 0)
    old_author = str(bundle.get("old_author") or "")
    reasons: List[str] = []
    approver = ""
    reason = ""
    for entry in bundle.get("old_comments") or []:
        if not isinstance(entry, dict):
            continue
        match = CLOSURE_DISPOSITION_RE.search(str(entry.get("body") or ""))
        if not match:
            continue
        author = str(entry.get("author") or "")
        association = str(entry.get("author_association") or "")
        if not author or author == old_author:
            reasons.append(
                "closure disposition approver must differ from the PR "
                f"author (proposed by @{old_author or 'unknown'}, "
                f"disposition by @{author or 'unknown'})"
            )
            continue
        if association not in CONFIG["dispositionAssociations"]:
            reasons.append(
                "closure disposition author must be a repo MEMBER/OWNER "
                f"(@{author} association {association or 'unknown'})"
            )
            continue
        approver, reason = author, match.group(1).strip()
        break
    if not approver and not reasons:
        reasons.append(
            "no structured Closure-Disposition: rejected reason=<...>"
            " comment by a MEMBER/OWNER other than the PR author"
        )
    safe = bool(approver) and not reasons
    return {
        "mode": "closure-disposition",
        "old_pr": old_pr,
        "disposition": "rejected" if safe else "none",
        "approver": approver,
        "reason": reason,
        "safe_to_close": safe,
        "reasons": [] if safe else reasons,
        "message": (
            f"Safe to close: PR #{old_pr} rejected by @{approver} "
            f"(approver != proposer @{old_author}); delta intentionally "
            f"discarded: {reason}"
            if safe
            else "Refusing rejected closure: " + "; ".join(reasons)
        ),
    }


def proof_markdown(result: Dict[str, object]) -> str:
    """Proof bundle comment recorded on the old PR before it auto-closes."""
    # GitHub comments cap at 65,536 chars: a large old PR (#8346, 677
    # files) produced a 337 KB proof comment that `gh pr comment`
    # rejects, crashing close-superseded before the close. Lists are
    # capped with counts; full evidence stays in the verifier JSON.
    def bullets(files: object) -> str:
        items = list(files or [])  # type: ignore[arg-type]
        shown = items[:50]
        lines = [f"- `{f}`" for f in shown]
        if len(items) > len(shown):
            lines.append(
                f"- … and {len(items) - len(shown)} more "
                f"({len(items)} total; full list in verifier JSON)"
            )
        return "\n".join(lines) or "- (none)"

    verdict = "PASS" if result["safe_to_close"] else "FAIL"
    successor_prs = result.get("successor_prs") or [result["successor_pr"]]
    joint_suffix = (
        " joint=" + ",".join(str(n) for n in successor_prs)  # type: ignore[union-attr]
        if result.get("joint_successors")
        else ""
    )
    successor_lines = "\n".join(
        f"- Successor PR: #{s['pr']} (merged: {s['merged']}, "
        f"declaration: {s.get('declaration_source', 'none')}, "
        f"merge commit: {s.get('merge_commit') or 'none'})"
        for s in result.get("successors") or []
    ) or f"- Successor PR: #{result['successor_pr']}"
    return (
        f"<!-- superseded-proof: old={result['old_pr']} "
        f"successor={result['successor_pr']} verdict={verdict}{joint_suffix} -->\n"
        f"## Superseded proof bundle (#8112)\n\n"
        f"- Old PR: #{result['old_pr']}\n"
        f"{successor_lines}\n"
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
                + (
                    " via successor(s) "
                    + ", ".join(f"#{n}" for n in e["successor_prs"])
                    if e.get("successor_prs")
                    else ""
                )
                + (
                    f" (old-delta hunks {e['hunks_covered']}/{e['hunks_total']}, "
                    f"delta lines {e['delta_lines_covered']}/{e['delta_lines_total']})"
                    if e.get("hunks_total") is not None
                    else ""
                )
                + f": {e['evidence']}"
                + (
                    f" (equivalence approved by @{e['approver']}, "
                    f"proposed by @{e['proposer']})"
                    if e.get("approver")
                    else ""
                )
                for e in (result.get("absorption") or [])[:50]
            )
            + (
                f"\n- … and {len(result.get('absorption') or []) - 50} more "
                f"({len(result.get('absorption') or [])} total; "
                "full evidence in verifier JSON)"
                if len(result.get("absorption") or []) > 50
                else ""
            )
            or "- (none)"
        )
        + (
            "\n\n### Generated obsolete evidence records (#8478)\n"
            + "\n".join(
                f"- `{r.get('path')}` record={r.get('record_id')} "
                f"sensitive={bool(r.get('sensitive'))} facts={r.get('facts')}"
                for r in (result.get("generated_obsolete") or [])[:50]
            )
            if result.get("generated_obsolete")
            else ""
        )
        + (f"\n\n### Named failure reasons\n" + "\n".join(f"- {r}" for r in result.get("reasons") or []) if result.get("reasons") else "")
        + (f"\n\n### One approval closes this exact bundle\nPost exactly this line in a comment by someone other than the old PR author, then close once:\n\n`{result.get('bundle_approval_line')}`\n" if not result["safe_to_close"] else f"\n\n- Bundle: `{result.get('bundle_id')}` approved by @{result.get('bundle_approved_by') or 'n/a (no approval needed)'}\n")
        + f"\n\n### Unabsorbed functional delta (harvest path: carve into a follow-up issue/PR, or post the one bundle approval above)\n"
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
        "--parse-joint-successors",
        metavar="TEXT_FILE",
        help="Print joint successor PR numbers from Joint-Successors declarations, one per line",
    )
    parser.add_argument(
        "--successor-proof",
        metavar="BUNDLE_JSON",
        help="Verify a successor-proof bundle JSON file (see module docstring)",
    )
    parser.add_argument(
        "--closure-disposition",
        metavar="BUNDLE_JSON",
        help="Verify a rejected-work closure-disposition bundle JSON file",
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

    if args.parse_joint_successors:
        with open(args.parse_joint_successors, encoding="utf-8") as handle:
            for number in parse_joint_successors(handle.read()):
                print(number)
        return 0

    if args.closure_disposition:
        with open(args.closure_disposition, encoding="utf-8") as handle:
            result = verify_closure_disposition(json.load(handle))
        print(json.dumps(result, indent=2))
        return 0 if result["safe_to_close"] else 1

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

