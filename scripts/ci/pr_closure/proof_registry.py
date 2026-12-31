"""C1 cross-source claim registry for successor proof (#8843).

Extracted verbatim from proof_absorption.judge_absorption for the
config module-line-bound cap. First entry per (source, path) is the claim; a
semantically different duplicate, or the same path claimed
differently by two sources, is shadowing and fails closed, named --
never resolved by last-wins or source priority. Semantically equal
duplicates (reworded evidence, successor_pr vs successor_prs) are
one claim and pass.
"""
from typing import Dict, List, Tuple

from pr_closure.proof_identity import (
    _int_or_none,
    _legacy_kind,
    normalized_delta_hash,
    semantic_fingerprint,
)


def build_claim_registry(
    bundle: Dict[str, object],
) -> Tuple[Dict[str, Dict[str, Dict[str, object]]],
           Dict[str, List[str]], List[str]]:
    """Build (registry, conflicts, bundle_errors) from a bundle."""
    bundle_errors: List[str] = []
    conflicts: Dict[str, List[str]] = {}

    def conflict(path: str, message: str) -> None:
        if message not in conflicts.setdefault(path, []):
            conflicts[path].append(message)

    # --- C1 registry: first entry per (source, path) is the claim;
    # a semantically different duplicate in the same source is
    # shadowing and fails closed, named. Semantically equal
    # duplicates (reworded evidence, successor_pr vs _prs) are one
    # claim and pass.
    registry: Dict[str, Dict[str, Dict[str, object]]] = {}

    def register(source: str, entry: object, index: int) -> bool:
        if not isinstance(entry, dict) or not entry.get("path"):
            bundle_errors.append(
                f"{source}[{index}] is malformed (no path); "
                "bundle evidence fails closed"
            )
            return False
        path = str(entry["path"])
        seen = registry.setdefault(path, {})
        if source in seen:
            if semantic_fingerprint(source, seen[source]) != (
                semantic_fingerprint(source, entry)
            ):
                conflict(
                    path,
                    f"duplicate conflicting {source} entries for "
                    f"{path}: shadowing fails closed, no last-wins",
                )
            return False
        seen[source] = entry
        return True

    for source in (
        "old_delta", "old_only_absorbed", "absorption",
        "generated_obsolete",
    ):
        raw = bundle.get(source) or []
        if not isinstance(raw, list):
            bundle_errors.append(
                f"{source} is not a list; bundle evidence fails closed"
            )
            continue
        for index, entry in enumerate(raw):
            register(source, entry, index)

    # Cross-source conflicts: the same path claimed differently by
    # two sources is ambiguity, never resolved by source priority.
    for path, sources in registry.items():
        absorption_entry = sources.get("absorption")
        legacy_entry = sources.get("old_only_absorbed")
        generated_entry = sources.get("generated_obsolete")
        delta_entry = sources.get("old_delta")
        if absorption_entry is not None and legacy_entry is not None:
            if str(absorption_entry.get("kind") or "") != _legacy_kind(
                legacy_entry
            ) or str(absorption_entry.get("moved_to") or "") != str(
                legacy_entry.get("moved_to") or ""
            ):
                conflict(
                    path,
                    f"cross-source conflict for {path}: absorption "
                    f"kind '{absorption_entry.get('kind')}' vs legacy "
                    f"old_only_absorbed kind "
                    f"'{_legacy_kind(legacy_entry)}'; shadowing "
                    "fails closed, no source priority",
                )
        if generated_entry is not None and legacy_entry is not None:
            conflict(
                path,
                f"cross-source conflict for {path}: generated_obsolete "
                "discard record vs legacy old_only_absorbed pass "
                "claim; shadowing fails closed",
            )
        if generated_entry is not None and absorption_entry is not None:
            kind = str(absorption_entry.get("kind") or "")
            if kind not in ("obsolete-generated", "obsolete"):
                conflict(
                    path,
                    f"cross-source conflict for {path}: "
                    "generated_obsolete discard record coexists with "
                    f"absorption kind '{kind}'; a discard record "
                    "beside a passing claim fails closed",
                )
            else:
                gen_id = str(generated_entry.get("record_id") or "")
                abs_id = str(absorption_entry.get("record_id") or "")
                if gen_id and abs_id and gen_id != abs_id:
                    conflict(
                        path,
                        f"cross-source conflict for {path}: "
                        "generated_obsolete record_id does not match "
                        "the absorption record_id; the discard record "
                        "and its absorption claim are not one record",
                    )
        if delta_entry is not None and absorption_entry is not None:
            for field in ("hunks_total", "delta_lines_total"):
                delta_value = _int_or_none(delta_entry.get(field))
                abs_value = _int_or_none(absorption_entry.get(field))
                if (
                    delta_value is not None and abs_value is not None
                    and delta_value != abs_value
                ):
                    conflict(
                        path,
                        f"cross-source conflict for {path}: absorption "
                        f"{field}={abs_value} disagrees with old_delta "
                        f"{field}={delta_value}; counts must agree "
                        "across sources",
                    )
            delta_hash = normalized_delta_hash(delta_entry)
            abs_hash = normalized_delta_hash(absorption_entry)
            if delta_hash and abs_hash and delta_hash != abs_hash:
                conflict(
                    path,
                    f"cross-source conflict for {path}: absorption "
                    "delta_hash disagrees with old_delta delta_hash",
                )
        if delta_entry is not None and generated_entry is not None:
            facts = generated_entry.get("facts")
            if isinstance(facts, dict):
                for fact_field, delta_field in (
                    ("delta_hunks", "hunks_total"),
                    ("delta_lines", "delta_lines_total"),
                ):
                    fact_value = _int_or_none(facts.get(fact_field))
                    delta_value = _int_or_none(
                        delta_entry.get(delta_field)
                    )
                    if (
                        fact_value is not None
                        and delta_value is not None
                        and fact_value != delta_value
                    ):
                        conflict(
                            path,
                            f"cross-source conflict for {path}: "
                            f"generated_obsolete facts {fact_field}="
                            f"{fact_value} disagrees with old_delta "
                            f"{delta_field}={delta_value}",
                        )
    return registry, conflicts, bundle_errors
