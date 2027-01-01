"""Staged-file installation absorption (#8549/#8843 S1/S2).

Split from bundle_mechanical.py (config module-line-bound contract);
_installation_entry is re-exported from bundle_mechanical so
existing imports keep working. Declaration/pattern alone never
proves absorption, there is no blanket tmp/ allowance, and a
sensitive target keeps the sensitive gate.
"""
from __future__ import annotations

from pr_closure.bundle_content import (
    actual_contributors,
    successor_touched,
)
from pr_closure.classify_delta import classify_delta
from pr_closure.parsers import (
    is_sensitive_path,
    parse_installed,
    staged_install_targets,
)


def _installation_entry(ctx, path, patch, hunks, lines_total,
                        base_text, successor_trees, main_tree):
    """Staged-file installation (#8549/#8843 S1): a staged path
    (config staged_installations pattern, or a structured
    `Installed: <staged> -> <target>` declaration in a successor
    text / old comment) absorbed at its live target. Judged by
    classify_delta against the union of touched successors'
    target texts, or current main target text (main-absorbed,
    no successor credit); declaration/pattern alone never proves.
    No blanket tmp/: undeclared, unconfigured paths return None.
    Sensitive target (workflow/Dockerfile/compose, S2) keeps the
    sensitive gate: obsolete-import/absent-symbol outcomes fail.
    """
    targets = staged_install_targets(path)
    declared = {}
    texts = [s.text for s in ctx.successors]
    texts += [str(c.get("body") or "") if isinstance(c, dict) else str(c)
              for c in ctx.old_comments or []]
    for text in texts:
        declared.update(parse_installed(text))
    if path in declared and declared[path] not in targets:
        targets.append(declared[path])
    if not targets or not hunks:
        return None
    old_blob = ctx.trees.get("old-head", {}).get(path, "")
    added = [line for h in hunks for line in h["added"]]
    for target in targets:
        if target == path:
            continue
        sensitive = is_sensitive_path(path) or is_sensitive_path(target)
        pairs = []
        identical_prs = []
        for successor, (pr, commit, tree) in zip(
                ctx.successors, successor_trees):
            if successor.renames_unknown:
                continue
            if not successor_touched(successor, target):
                continue
            if old_blob and tree.get(target, "") == old_blob:
                identical_prs.append(pr)
            text = ctx.content_text(target, commit, str(pr))
            if text:
                pairs.append((pr, text))

        def entry(prs, outcome, where):
            return {
                "path": path, "kind": "absorbed-by-installation",
                "moved_to": target, "successor_prs": prs,
                "absent_symbols": (outcome or {}).get(
                    "absent_symbols") or [],
                "hunks_total": (outcome or {}).get(
                    "hunks_total", max(len(hunks), 1)),
                "hunks_covered": (outcome or {}).get(
                    "hunks_covered", max(len(hunks), 1)),
                "delta_lines_total": (outcome or {}).get(
                    "delta_lines_total", max(lines_total, 1)),
                "delta_lines_covered": (outcome or {}).get(
                    "delta_lines_covered", max(lines_total, 1)),
                "evidence": (
                    f"absorbed-by-installation: staged {path} "
                    f"installed at {target}; every old-delta hunk "
                    f"covered in {where} {target}; "
                    + ((outcome or {}).get("evidence")
                       or "old-head blob byte-identical at target "
                          "(hunk coverage by identity)")),
            }

        if identical_prs:
            return entry(identical_prs[:1], None,
                         "successor merge tree union")
        if pairs:
            def judge(texts, selected=None):
                selected = pairs if selected is None else selected
                return classify_delta(
                    path, patch, texts, base_text,
                    tree_paths=[
                        set(ctx.tree_paths(str(pr)))
                        for pr, _ in selected
                    ],
                )

            outcome = judge([text for _, text in pairs])
            if outcome and not (sensitive and (
                    outcome["kind"] == "obsolete-import"
                    or outcome.get("absent_symbols"))):
                return entry(
                    actual_contributors(pairs, judge, added), outcome,
                    "successor merge tree union")
        # Main-absorbed installation: target on current main
        # already covers the staged delta; no successor credit.
        if ctx.main_sha and target in main_tree:
            if old_blob and main_tree.get(target, "") == old_blob:
                return entry([], None, f"current main {ctx.main_sha}")
            text = ctx.content_text(target, ctx.main_sha, "main")
            if text:
                outcome = classify_delta(
                    path, patch, [text], base_text,
                    tree_paths=[set(main_tree)],
                )
                if outcome and not (sensitive and (
                        outcome["kind"] == "obsolete-import"
                        or outcome.get("absent_symbols"))):
                    return entry([], outcome,
                                 f"current main {ctx.main_sha}")
    return None
