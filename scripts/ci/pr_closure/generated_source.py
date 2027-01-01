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
    generated_generator_candidates,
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


def _input_verdict(ctx, path, successor_trees, main_tree,
                   absorbed_paths=None):
    """(via, old_blob, absorbed_blob, successor_prs) or None.

    via: absorbed | untouched-by-old | evolved-judged-separately.
    Evolved requires the input path itself in the old PR files
    (its delta is judged on its own path in the same bundle, so a
    failure there still blocks closure) and the input present in a
    successor/main tree; a changed input the old PR does not carry
    is unjudged and fails closed. Untouched/evolved both require a
    non-empty absorbed blob (#8964 B): an input removed from every
    successor tree and main is never proven. absorbed_paths are
    the successor-tree locations that may carry the absorbed blob
    (generator current + predecessor names); old/base blobs are
    always read at path, the era identity being judged.
    """
    old = _blob(ctx, path, ctx.old_head_sha, "old-head") \
        if getattr(ctx, "old_head_sha", "") else ""
    base = _blob(ctx, path, ctx.old_base_sha, "old-base") \
        if getattr(ctx, "old_base_sha", "") else ""
    paths = list(absorbed_paths or [path])
    # Scan every successor tree + main; a stale blob in an earlier
    # joint tree must not shadow the absorbed blob in a later one.
    candidates = [(pr, tree.get(candidate, ""))
                  for pr, _, tree in successor_trees
                  for candidate in paths]
    main_blobs = [main_tree.get(candidate, "") for candidate in paths]
    absorbed_prs = list(dict.fromkeys(
        pr for pr, blob in candidates if old and blob == old))
    absorbed = old if absorbed_prs or (
        old and old in main_blobs) else next(
            (blob for _, blob in candidates if blob),
            next((blob for blob in main_blobs if blob), ""))
    if old and absorbed and old == absorbed:
        return "absorbed", old, absorbed, absorbed_prs
    if old and absorbed and base and old == base:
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
    # Presence tightening (#8964 B): some path under the prefix
    # must exist in a successor tree or main; a removed source
    # directory is never proven, touched or not.
    present = any(
        blob for _, _, tree in successor_trees
        for candidate, blob in tree.items()
        if candidate.startswith(prefix)
    ) or any(
        blob for candidate, blob in main_tree.items()
        if candidate.startswith(prefix)
    )
    if not present:
        return None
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
    # Generator era resolution (#8964 B): the mapped (current)
    # generator present at the old head is judged alone -- a
    # predecessor can never rescue a changed current generator.
    # Absent at the old head (it moved later), the first config
    # predecessor present at the old head is judged, with the
    # absorbed blob allowed at any candidate name in the
    # successor/main trees; evidence names the predecessor.
    candidates = generated_generator_candidates(spec)
    current_blob = _blob(ctx, gen, ctx.old_head_sha, "old-head") \
        if getattr(ctx, "old_head_sha", "") else ""
    if current_blob:
        judged, absorbed_paths = gen, [gen]
    else:
        judged = next(
            (candidate for candidate in candidates[1:]
             if getattr(ctx, "old_head_sha", "")
             and _blob(ctx, candidate, ctx.old_head_sha, "old-head")),
            gen,
        )
        absorbed_paths = candidates
    if is_sensitive_path(judged):
        return None
    inputs = []
    successor_prs = []
    verdicts = [(judged, _input_verdict(
        ctx, judged, successor_trees, main_tree,
        absorbed_paths=absorbed_paths))]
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
        "generator": judged, "inputs": inputs,
        "successor_prs": successor_prs,
        "hunks_total": n, "hunks_covered": n,
        "delta_lines_total": lines, "delta_lines_covered": lines,
        "evidence": (
            f"generated-source-proof: generator {judged}"
            + (f" (predecessor of mapped generator {gen})"
               if judged != gen else "")
            + " and mapped "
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
        elif present and base and old == base:
            # Presence tightening (#8964 B): untouched requires the
            # generator still present in successor/main.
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
