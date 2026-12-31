"""Generated-output closure proof: source/generator, not output.

Owner 2026-12-27: generated files block closure, watchdog reopens.
A generated delta is proven when every mapped input (generator;
named sources are directories, checked via generator only for
blob proof) is absorbed exactly in successor/main or untouched
by the old PR vs its base. Unknown mapping fails closed.
"""
from pr_closure.parsers import generated_inputs, is_generated_file

def _blob(ctx, path, ref, tree):
    try: return ctx.blob_sha(path, ref, tree)
    except Exception: return ""

def generated_source_entry(ctx, path, hunks, lines_total, successor_trees, main_tree):
    if not is_generated_file(path): return None
    spec = generated_inputs(path)
    if not spec or not spec.get("generator"): return None
    gen = spec["generator"]
    # BundleContext fields are old_head_sha/old_base_sha (#8843:
    # hasattr(ctx, "old_head") was never true, so this proof was dead).
    old = _blob(ctx, gen, ctx.old_head_sha, "old-head") if getattr(ctx, "old_head_sha", "") else ""
    base = _blob(ctx, gen, ctx.old_base_sha, "old-base") if getattr(ctx, "old_base_sha", "") else ""
    absorbed = ""
    for pr, merge_commit, tree in successor_trees:
        if tree.get(gen): absorbed = tree[gen]; break
    if not absorbed: absorbed = main_tree.get(gen,"")
    if old and absorbed and old == absorbed: via="absorbed"
    elif old and base and old == base: via="untouched-by-old"
    else: return None
    n=len(hunks) if hunks else 1; lines=lines_total or 1
    return {"path":path,"kind":"generated-source-proof","generator":gen,
      "inputs":[{"path":gen,"old_blob":old,"absorbed_blob":absorbed,"via":via}],
      "hunks_total":n,"hunks_covered":n,"delta_lines_total":lines,"delta_lines_covered":lines,
      "evidence":f"generated-source-proof: generator {gen} {via} old_blob={old} absorbed_blob={absorbed}; {n} old-delta hunk(s) are generated output, source/generator proven"}

def generated_only_changes(changes):
    """Watchdog leg: every changed file generated+mapped (hash proof
    in successor bundle; here no-successor stale-output leg)."""
    # changes are {"status", "path"} dicts from check_unmerged_diff
    # (plain path strings also accepted); passing the dict itself to
    # is_generated_file crashed the watchdog leg (#8843).
    paths = [c.get("path", "") if isinstance(c, dict) else c for c in changes or []]
    return bool(paths) and all(
        isinstance(p, str) and p and is_generated_file(p) and generated_inputs(p)
        for p in paths
    )
