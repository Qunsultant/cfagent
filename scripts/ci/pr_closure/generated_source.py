"""Generated-output closure proof: source/generator, not output.

Owner 2026-12-27: generated files block closure, watchdog reopens.
A generated delta is proven when every mapped input (generator and
named sources) is absorbed exactly in successor/main, untouched by
the old PR vs its base, or evolved with its own old-PR path carried
for separate judgement in the same bundle (#8843 G2). Directory
sources are judged by whether the old PR touched anything under
them. Unknown mapping fails closed here; unmapped generated files
take the header-generator route below, also blob-proven, never
presence-only (#8843 G3). Sensitive paths take neither route.
"""
from pr_closure.parsers import (
    generated_generator_refs,
    generated_inputs,
    is_generated_file,
    is_sensitive_path,
)


def _blob(ctx, path, ref, tree):
    try:
        return ctx.blob_sha(path, ref, tree)
    except Exception:
        return ""


def _input_verdict(ctx, path, successor_trees, main_tree):
    """(via, old_blob, absorbed_blob, successor_prs) or None.

    via: absorbed | untouched-by-old | evolved-judged-separately.
    Evolved requires the input path itself in the old PR files
    (its delta is judged on its own path in the same bundle, so a
    failure there still blocks closure) and the input present in a
    successor/main tree; a changed input the old PR does not carry
    is unjudged and fails closed.
    """
    old = _blob(ctx, path, ctx.old_head_sha, "old-head") \
        if getattr(ctx, "old_head_sha", "") else ""
    base = _blob(ctx, path, ctx.old_base_sha, "old-base") \
        if getattr(ctx, "old_base_sha", "") else ""
    # Scan every successor tree + main; a stale blob in an earlier
    # joint tree must not shadow the absorbed blob in a later one.
    candidates = [(pr, tree.get(path, ""))
                  for pr, _, tree in successor_trees]
    absorbed_prs = [pr for pr, blob in candidates if old and blob == old]
    absorbed = old if absorbed_prs or (
        old and main_tree.get(path, "") == old) else next(
            (blob for _, blob in candidates if blob),
            main_tree.get(path, ""))
    if old and absorbed and old == absorbed:
        return "absorbed", old, absorbed, absorbed_prs
    if old and base and old == base:
        return "untouched-by-old", old, absorbed, []
    if old and absorbed and path in (getattr(ctx, "old_files", None) or []):
        return "evolved-judged-separately", old, absorbed, []
    return None


def _source_verdict(ctx, source, successor_trees, main_tree):
    """Mapped source: file sources blob-proven like the generator;
    directory sources untouched iff the old PR touched nothing
    under them, else evolved-judged-separately on those paths."""
    # Directory sources (no file extension in the basename, e.g.
    # "archive", "src/supra") have no blob to prove: judged by
    # old-PR touch under them. File sources are blob-proven.
    if "." in source.rpartition("/")[2]:
        return _input_verdict(ctx, source, successor_trees, main_tree)
    prefix = source.rstrip("/") + "/"
    touched = [p for p in (getattr(ctx, "old_files", None) or [])
               if p.startswith(prefix)]
    if touched:
        return "evolved-judged-separately", "", "", []
    return "untouched-by-old", "", "", []


def generated_source_entry(ctx, path, hunks, lines_total,
                           successor_trees, main_tree):
    if not is_generated_file(path) or is_sensitive_path(path):
        return None
    spec = generated_inputs(path)
    if not spec or not spec.get("generator"):
        return None
    gen = spec["generator"]
    if is_sensitive_path(gen):
        return None
    inputs = []
    successor_prs = []
    verdicts = [(gen, _input_verdict(ctx, gen, successor_trees, main_tree))]
    verdicts += [
        (source, _source_verdict(ctx, source, successor_trees, main_tree))
        for source in spec.get("sources") or []
    ]
    for name, verdict in verdicts:
        if verdict is None:
            return None
        via, old, absorbed, prs = verdict
        inputs.append({"path": name, "old_blob": old,
                       "absorbed_blob": absorbed, "via": via})
        for pr in prs:
            if pr not in successor_prs:
                successor_prs.append(pr)
    n = len(hunks) if hunks else 1
    lines = lines_total or 1
    detail = "; ".join(
        f"{i['path']} {i['via']} old_blob={i['old_blob']} "
        f"absorbed_blob={i['absorbed_blob']}" for i in inputs)
    return {
        "path": path, "kind": "generated-source-proof",
        "generator": gen, "inputs": inputs,
        "successor_prs": successor_prs,
        "hunks_total": n, "hunks_covered": n,
        "delta_lines_total": lines, "delta_lines_covered": lines,
        "evidence": (
            f"generated-source-proof: generator {gen} and mapped "
            f"sources judged ({detail}); {n} old-delta hunk(s) are "
            "generated output, source/generator proven"),
    }


def header_generated_entry(ctx, path, hunks, lines_total,
                           successor_trees, main_tree):
    """Unmapped generated file (#8843 G2/G3): allowance only when
    the header-named generator is blob-proven absorbed (resolving
    successor renames of the generator), untouched by the old PR,
    or evolved-judged-separately. Mere presence of the generator
    in a tree never suffices; sensitive paths excluded."""
    if is_sensitive_path(path):
        return None
    try:
        old_text = ctx.content_text(path, ctx.old_head_sha, "old-head")
    except Exception:
        old_text = None
    refs = generated_generator_refs(old_text or "")
    if not refs:
        return None
    successors = getattr(ctx, "successors", None) or []
    for ref in refs:
        if is_sensitive_path(ref):
            continue
        resolved = []
        for (pr, commit, tree), successor in zip(
                successor_trees, successors):
            target = next(
                (r["to"] for r in successor.renames
                 if r.get("from") == ref and r.get("to")), ref)
            resolved.append((pr, commit, tree, target))
        old = _blob(ctx, ref, ctx.old_head_sha, "old-head") \
            if getattr(ctx, "old_head_sha", "") else ""
        if not old:
            continue
        base = _blob(ctx, ref, ctx.old_base_sha, "old-base") \
            if getattr(ctx, "old_base_sha", "") else ""
        absorbed_prs = [pr for pr, _, tree, target in resolved
                        if tree.get(target, "") == old]
        renamed_to = next(
            (target for pr, _, tree, target in resolved
             if pr in absorbed_prs and target != ref), "")
        present = any(tree.get(target)
                      for _, _, tree, target in resolved) \
            or bool(main_tree.get(ref))
        if absorbed_prs or main_tree.get(ref, "") == old:
            via, prs = "absorbed", absorbed_prs
        elif base and old == base:
            via, prs = "untouched-by-old", []
        elif present and ref in (getattr(ctx, "old_files", None) or []):
            via, prs = "evolved-judged-separately", []
        else:
            continue
        n = max(len(hunks), 1)
        lines = max(lines_total, 1)
        rename_note = f" renamed to {renamed_to}" if renamed_to else ""
        return {
            "path": path, "kind": "generated-evolved",
            "generator": ref, "successor_prs": prs,
            "hunks_total": n, "hunks_covered": n,
            "delta_lines_total": lines, "delta_lines_covered": lines,
            "evidence": (
                f"generated-evolved: hunk delta is generated output; "
                f"generator {ref}{rename_note} blob-proven {via} "
                f"old_blob={old} in successor/main tree; proof "
                "compares source/generator, artifact regenerated "
                "in CI, evolved generated delta is not work loss"),
        }
    return None


def generated_only_changes(changes):
    """Watchdog leg: every changed file generated+mapped (hash proof
    in successor bundle; here no-successor stale-output leg)."""
    paths = [c.get("path", "") if isinstance(c, dict) else c
             for c in changes or []]
    return bool(paths) and all(
        isinstance(p, str) and p and is_generated_file(p)
        and generated_inputs(p)
        for p in paths
    )
