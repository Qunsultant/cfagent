"""Policy Gate check (i) — extracted verbatim from policy_gate.py (#8758 slice 3).
Superseded by: scripts/supraops/verify/policy_gate/checks/ (this package) for the monolith.
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext
from .check_i_helpers import _covers, _exact_covers, _is_test_file, _paired_archive_move, _show, _test_names

def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    # (i) No-deletion rule (owner direction 2026-10-27, issue #1894)
    # with the test-rename allowance (owner direction 2026-10-27,
    # issue #1917): NO file may be deleted in a PR — any deletion
    # fails, with no label bypass — EXCEPT a deleted test file whose
    # tests all survive in an added test file (see below). Retire by
    # deprecating in place (see (j)): keep the file, mark it
    # deprecated with its superseding reference, and remove it from
    # exports/indexes instead of deleting it. Pure renames (git R
    # status) are moves, not deletions, and pass. If a listed file is
    # one the branch simply lacks because main moved, update the
    # branch to current main. Genuine exceptions (e.g. removing an
    # accidentally committed secret, legal takedown) are owner
    # emergency exceptions: the gate stays red and only an owner admin
    # bypass with an exception record merges.
    #
    # Rename allowance, and why each condition exists:
    # - Both files must be test files (tests/ dir, or .test./.spec.
    #   in the name). A heavily-edited non-test rename still fails:
    #   source files retire via deprecation in place, not deletion.
    # - Every test name of the deleted file must have a DISTINCT
    #   counterpart in the added file: exact equality, or
    #   SequenceMatcher ratio >= 0.55. Titles may be renamed along
    #   with the file, but none may disappear, and one new title may
    #   not cover two old ones. The 0.55 floor sits below the
    #   observed #1906 minimum (0.615 over 39 names, greedy distinct
    #   assignment) with margin, and above unrelated-title similarity.
    # - The covering file must plausibly be the same file renamed:
    #   git pairs the two at a 20% rename threshold (the #1906 pair
    #   sits at 41%; unrelated files sit near 0%), OR every old title
    #   appears verbatim in the new file (a verbatim move needs no
    #   pairing proof; adding titles does not break exactness).
    # - The deleted file must carry at least one extractable test
    #   name; a file with no literal-named tests cannot use the
    #   allowance. Only literal it/test/describe titles are
    #   extracted — parameterized (it.each/test.each), skipped, and
    #   template-literal titles are not, and such files keep the old
    #   behavior (fail). Matching is by maximum bipartite matching
    #   (Kuhn's algorithm), not greedy order, so assignment cannot
    #   steal a title another old name needs.
    # - Fail-closed: any error inside this block fails (i) outright;
    #   an error never excuses a deletion.
    # - The allowance proves no test TITLE disappeared. It does not
    #   audit assertion strength: a test kept by title but weakened
    #   in body passes this check and is the suite's/review's job.
    try:
        status_lines = subprocess.run(
            ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.splitlines()
        deleted_all = [
            line.split("\t", 1)[1] for line in status_lines if line.startswith("D\t")
        ]
        added_all = [
            line.split("\t", 1)[1] for line in status_lines if line.startswith("A\t")
        ]
        # Archive filename lifecycle (owner, 2026-12-21): code archived
        # under archive/ carries .deprecated before the extension. A
        # deprecation marker in file content is no substitute.
        _archive_targets = list(added_all) + [
            line.split("\t")[2]
            for line in status_lines
            if line.startswith("R") and len(line.split("\t")) == 3
        ]
        _bad_archive = [
            p
            for p in _archive_targets
            if p.startswith("archive/")
            and (p.endswith(".ts") or p.endswith(".tsx"))
            and not (p.endswith(".deprecated.ts") or p.endswith(".deprecated.tsx"))
        ]
        if _bad_archive:
            failures.append(
                "(i) archive filename: archived code must carry .deprecated "
                "before the extension (deprecation lifecycle): "
                + ", ".join(sorted(_bad_archive)[:5])
            )
        allowed: List[str] = []
        if deleted_all:
            paired_lines = subprocess.run(
                ["git", "diff", "--name-status", f"--find-renames={ctx.policy['rename_threshold_percent']}%", f"{merge_base}...{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            paired = set()
            for line in paired_lines:
                parts = line.split("\t")
                if len(parts) == 3 and parts[0].startswith("R"):
                    paired.add((parts[1], parts[2]))
            remaining = []
            for deleted in deleted_all:
                excused_with = None
                # Archive lifecycle (gitops section 22): a file emptied by
                # extraction and moved to repo-root archive/, path mirrored
                # with .deprecated before the extension, is a move not a
                # deletion, even when the archived remainder is a proof
                # ledger with no code bodies (rename similarity near zero).
                _stem, _dot, _ext = deleted.rpartition(".")
                _archive_candidates = {
                    f"archive/{deleted}",
                    f"archive/{_stem}.deprecated.{_ext}" if _dot else f"archive/{deleted}.deprecated",
                    f"{_stem}.deprecated.{_ext}" if _dot else f"{deleted}.deprecated",
                }
                if deleted.startswith("archive/archive/"):
                    _archive_candidates.add(deleted[len("archive/"):])
                for added in added_all:
                    if added in _archive_candidates:
                        excused_with = added
                        break
                if excused_with is None and not _is_test_file(deleted):
                    # Live-successor allowance (2026-12-14): a heavily
                    # edited move git pairs at the 20% threshold with an
                    # added successor is a rename, not a deletion.
                    for old_path, new_path in sorted(paired):
                        if old_path == deleted and new_path in added_all:
                            excused_with = new_path
                            break
                if excused_with is None:
                    # Identical-duplicate allowance (2026-12-22, #8051
                    # slice 5): deleting a file whose identical blob
                    # already lives at another path on head removes a
                    # duplicate, not content — e.g. a loose root copy
                    # byte-identical to the copy in its home folder.
                    _blob = subprocess.run(
                        ["git", "rev-parse", f"{merge_base}:{deleted}"],
                        capture_output=True, text=True,
                    )
                    if _blob.returncode == 0:
                        _sha = _blob.stdout.strip()
                        _tree = subprocess.run(
                            ["git", "ls-tree", "-r", head],
                            capture_output=True, text=True, check=True,
                        ).stdout.splitlines()
                        for _entry in _tree:
                            _meta, _, _path = _entry.partition("\t")
                            _parts = _meta.split()
                            if len(_parts) == 3 and _parts[2] == _sha and _path != deleted:
                                excused_with = _path
                                break
                if excused_with is None:
                    # Already-archived allowance (2026-12-22, #8051
                    # slice 5): the path-mirrored archive copy already
                    # exists on head (archived in an earlier PR), so
                    # deleting the remaining live stub completes the
                    # archive move; content lives in archive/.
                    for _candidate in _archive_candidates:
                        if _show(head, _candidate) is not None:
                            excused_with = _candidate
                            break
                if _is_test_file(deleted):
                    old_content = _show(merge_base, deleted)
                    old_names = _test_names(old_content) if old_content is not None else []
                    if old_names:
                        for added in added_all:
                            if not _is_test_file(added):
                                continue
                            new_content = _show(head, added)
                            if new_content is None:
                                continue
                            new_names = _test_names(new_content)
                            if (deleted, added) in paired or _exact_covers(
                                old_names, new_names
                            ):
                                if _covers(old_names, new_names, ctx.policy['test_title_fuzzy_ratio']):
                                    excused_with = added
                                    break
                if excused_with is not None:
                    allowed.append(f"{deleted} -> {excused_with}")
                else:
                    remaining.append(deleted)
            for pair in allowed:
                print(f"(i) allowed rename: {pair} (test names preserved)")
            deleted_all = remaining

        _commits = subprocess.run(
            ["git", "rev-list", "--no-merges", f"{merge_base}..{head}"],
            capture_output=True, text=True, check=True,
        ).stdout.split()
        # Paired live-successor moves (2026-12-22, #8051): snapshot
        # publishing cannot batch a rename, so a move lands as one
        # snapshot commit adding the successor plus one delete-only
        # commit per old path. When git pairs old and new paths as a
        # rename in the overall diff (20% threshold, same pairing the
        # live-successor allowance above uses), the delete-only commit
        # is part of that rename, not a per-file deletion. Unpaired
        # deletions still count toward the guard.
        _rename_paired_old = set()
        for _line in subprocess.run(
            ["git", "diff", "--name-status", f"--find-renames={ctx.policy['rename_threshold_percent']}%", f"{merge_base}...{head}"],
            capture_output=True, text=True, check=True,
        ).stdout.splitlines():
            _parts = _line.split("\t")
            if len(_parts) == 3 and _parts[0].startswith("R"):
                # Archive successors pair only via _paired_archive_move
                # (identical or deprecation-header copy); a body-edited
                # archive copy must not pair through rename similarity.
                if not _parts[2].startswith("archive/"):
                    _rename_paired_old.add(_parts[1])
        _delete_only = 0
        for _c in _commits:
            _st = subprocess.run(
                ["git", "diff-tree", "--no-commit-id", "--name-status", "-r", _c],
                capture_output=True, text=True, check=True,
            ).stdout.splitlines()
            if len(_st) == 1 and _st[0].startswith("D\t"):
                _deleted_path = _st[0].split("\t", 1)[1]
                _base_content = _show(merge_base, _deleted_path)
                if _base_content is None:
                    continue
                # Restored net-zero (#8843): a path deleted in an
                # intermediate commit but present at head identical
                # to merge-base is not deleted in this PR; the guard
                # counts deletions the PR would land, not history
                # churn that was undone before submission.
                if _show(head, _deleted_path) == _base_content:
                    continue
                if _deleted_path not in _rename_paired_old and not _paired_archive_move(_deleted_path, merge_base, head):
                    _delete_only += 1
        if _delete_only > ctx.policy["max_single_file_delete_commits"]:
            failures.append(
                f"(i) batched-rename guard: PR contains {_delete_only} single-file "
                "delete-only commits not paired with a rename successor or an "
                "identical mirrored archive/ copy. Moves land as one batched rename commit "
                "(deprecate in place, archive path-mirrored with identical "
                "content, or rename to the live successor) — never per-file "
                "deletions."
            )
        if deleted_all:
            sample = ", ".join(sorted(deleted_all)[:5])
            suffix = "..." if len(deleted_all) > 5 else ""
            failures.append(
                f"(i) no deletion: PR deletes {len(deleted_all)} file(s): {sample}{suffix}. "
                "No file may be deleted without an archive or live successor — "
                "and remove it from exports/indexes instead. "
                "The 'allow-test-deletion' label no longer permits deletions. "
                "A deleted test file passes only when an added test file preserves "
                "all of its test names (see (i) rename allowance). "
                "If a listed file is one the branch simply lacks because main moved, "
                "update the branch to current main."
            )
    except Exception as e:
        failures.append(f"(i) no-deletion verification error: {e}")
    return failures
