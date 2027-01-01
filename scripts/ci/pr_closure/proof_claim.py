"""Per-file absorption-kind judging for successor proof (#8843).

Extracted verbatim from proof_absorption.judge_absorption for the
config module-line-bound cap; proof_absorption re-exports the moved names.
Returns "" when the named absorption kind is proven for the path,
else the named problem; anything unproven fails closed.
"""
from typing import Dict, List, Optional, Set

from pr_closure.parsers import (
    ABSORPTION_KINDS,
    generated_generator_candidates,
    generated_inputs,
    is_generated_file,
)
from pr_closure.proof_identity import _normalized_inputs


# Kinds a mapped generated path may pass on: source/generator proof
# or blob identity. Artifact-hunk kinds compare the generated output
# itself, which proof must never do.
_MAPPED_GENERATED_KINDS = frozenset({
    "generated-source-proof",
    "generated-evolved",
    "identical",
    "moved",
})


def _generated_input_proven(item, generator, spec):
    """One generated-source-proof input: generator/mapped source
    blob-proven absorbed, untouched by old, or evolved and judged
    separately on its own old-PR path. Directory sources have no
    blob; empty blobs are proven only for those."""
    path = str(item.get("path") or "")
    old_blob = str(item.get("old_blob") or "")
    absorbed_blob = str(item.get("absorbed_blob") or "")
    via = str(item.get("via") or "")
    sources = [str(v) for v in spec.get("sources") or []]
    if path != generator and path not in sources:
        return False
    if old_blob and old_blob == absorbed_blob:
        return True
    if via == "untouched-by-old":
        # File inputs require old + absorbed blobs (#8964 B): a
        # removed generator/source is never proven untouched.
        # Directory sources have no blob and stay empty-blob.
        return bool(old_blob and absorbed_blob) or (
            path in sources and "." not in path.rpartition("/")[2]
        )
    if via == "evolved-judged-separately":
        return bool(old_blob and absorbed_blob) or (
            path in sources and "." not in path.rpartition("/")[2]
        )
    return False


def absorption_problem(
    *,
    path: str,
    entry: Dict[str, object],
    kind: str,
    evidence: str,
    named: List[int],
    moved_to: str,
    mapped_generated: bool,
    successor_set: Set[str],
    successor_prs: List[int],
    delta: Optional[Dict[str, object]],
) -> str:
    problem = ""
    if mapped_generated and kind not in _MAPPED_GENERATED_KINDS:
        problem = (
            "mapped generated path must pass on source/generator "
            f"proof (generated-source-proof), not kind '{kind}'; "
            "proof compares source/generator, never the artifact"
        )
    elif kind not in ABSORPTION_KINDS:
        problem = f"unknown absorption kind '{kind}'"
    elif named and any(n not in successor_prs for n in named):
        problem = (
            "absorption names successor(s) "
            f"{[n for n in named if n not in successor_prs]} outside "
            f"the bundle successor set {successor_prs}"
        )
    elif kind == "moved" and (not moved_to or moved_to == path):
        problem = "moved absorption must name a different successor merge-tree path (moved_to)"
    elif kind in ("identical", "moved", "deleted") and not evidence:
        problem = f"{kind} absorption must name its evidence"
    elif kind in ("successor-evolved", "obsolete-import", "import-rewire", "census-evolved", "main-absorbed", "archived", "moved-evolved", "generated-evolved", "absorbed-by-installation"):
        hunks_total = int(entry.get("hunks_total") or 0)  # type: ignore[arg-type]
        hunks_covered = int(entry.get("hunks_covered") or 0)  # type: ignore[arg-type]
        lines_total = int(entry.get("delta_lines_total") or 0)  # type: ignore[arg-type]
        lines_covered = int(entry.get("delta_lines_covered") or 0)  # type: ignore[arg-type]
            # delta: the bundle old_delta claim for this path, passed in.
        if kind in ("archived", "moved-evolved", "absorbed-by-installation") and (
            not moved_to or moved_to == path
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
        elif kind == "generated-evolved" and (
            not evidence
            or "generator" not in evidence.lower()
            or "hunk" not in evidence.lower()
        ):
            problem = (
                "generated-evolved absorption must name its "
                "generator and old-delta hunk evidence; proof "
                "compares source/generator, never the artifact"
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
    elif kind == "generated-source-proof":
        spec = generated_inputs(path) or {}
        mapped_generator = str(spec.get("generator") or "")
        # Accepted iff mapped generator or a config predecessor
        # of it (#8964 B); any other generator fails closed.
        candidates = generated_generator_candidates(spec)
        generator = str(entry.get("generator") or "")
        ins = _normalized_inputs(entry)
        if (
            not is_generated_file(path)
            or not spec
            or not ins
            or not generator
        ):
            problem = "generated-source-proof requires mapped generated path, generator and inputs"
        elif mapped_generator and generator not in candidates:
            problem = (
                "generated-source-proof generator "
                f"'{generator}' is not the mapped generator "
                f"'{mapped_generator}' or a declared predecessor "
                f"{candidates[1:]} for this path"
            )
        elif not any(i["path"] == generator for i in ins):
            problem = (
                "generated-source-proof inputs must name the "
                f"generator path '{generator}' with its blobs"
            )
        elif not all(
            _generated_input_proven(i, generator, spec)
            for i in ins
        ):
            problem = "generated-source-proof input hashes unproven; fails closed"
        elif "hunk" not in evidence.lower():
            problem = "generated-source-proof must name hunk evidence"
    elif kind in ("obsolete-generated", "obsolete"):
        problem = (
            "discard exception fails closed (zero approval, #8818): "
            f"{kind} is not proven absorption; harvest the delta or "
            "prove it absorbed in the successor merge tree; no "
            "approval or claim closes it"
        )
    return problem
