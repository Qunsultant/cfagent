"""Absorption-evidence judging for successor proof (#8112/#8758).

Every old functional file needs named merge-tree absorption evidence;
anything else is unabsorbed and fails closed.

#8843 proof/identity slice:
- C1: one cross-source conflict registry over absorption /
  old_only_absorbed (legacy) / generated_obsolete / old_delta,
  compared by normalized semantic fingerprint (evidence wording,
  successor_pr vs successor_prs, volatile facts and record ids do
  not create or hide conflicts). A generated_obsolete discard
  record coexisting with a passing absorption claim conflicts.
- R1: record_id v2, stable across volatile facts
  (present_on_main / touched / patch counts) and evidence wording,
  binding old head/base, path, kind, successors, merge commits,
  moved_to and the normalized delta hash. A presented v2 id that
  does not recompute fails closed.
- G5: missing absorption is a per-file named reason; malformed
  bundle entries surface as bundle_errors.
- G1: mapped generated paths are judged here on source/generator
  proof, never as allowance and never on artifact hunks.
"""
from typing import Dict, List, Optional, Set, Tuple

from pr_closure.parsers import (
    ABSORPTION_KINDS,
    generated_inputs,
    is_allowance_file,
    is_generated_file,
    is_mapped_generated_path,
    is_sensitive_path,
)
from pr_closure.proof_claim import (
    _MAPPED_GENERATED_KINDS,
    _generated_input_proven,
    absorption_problem,
)
from pr_closure.proof_identity import (
    _COUNT_FIELDS,
    _bundle_successors,
    _int_or_none,
    _legacy_kind,
    _normalized_inputs,
    _successor_prs_of,
    VOLATILE_KEYS,
    normalized_delta_hash,
    record_id_v2,
    semantic_fingerprint,
)
from pr_closure.proof_registry import build_claim_registry

# Moved names are re-exported so every existing import from
# pr_closure.proof_absorption keeps working unchanged.
__all__ = [
    "ABSORPTION_KINDS", "VOLATILE_KEYS", "_COUNT_FIELDS",
    "_MAPPED_GENERATED_KINDS", "_bundle_successors",
    "_generated_input_proven", "_int_or_none", "_legacy_kind",
    "_normalized_inputs", "_successor_prs_of", "absorption_problem",
    "build_claim_registry", "generated_inputs", "judge_absorption",
    "normalized_delta_hash", "record_id_v2", "semantic_fingerprint",
]


def judge_absorption(
    bundle: Dict[str, object],
    old_files: List[str],
    successor_set: Set[str],
    successor_prs: List[int],
    old_only: List[str],
) -> Tuple[List[Dict[str, object]], List[str], List[str],
           Dict[str, Dict[str, object]], List[str], List[str]]:
    registry, conflicts, bundle_errors = build_claim_registry(bundle)

    def claim(path: str, source: str) -> Optional[Dict[str, object]]:
        return registry.get(path, {}).get(source)

    old_pr = int(bundle.get("old_pr") or 0)  # type: ignore[arg-type]
    old_head = str(bundle.get("old_head_sha") or "")
    old_base = str(bundle.get("old_base_sha") or "")
    bundle_prs, merge_commits = _bundle_successors(bundle)
    if not bundle_prs:
        bundle_prs = list(successor_prs)

    def v2_for(
        path: str, kind: str, named: List[int], moved_to: str,
        entry: Optional[Dict[str, object]],
    ) -> str:
        prs = named or bundle_prs
        delta_entry = claim(path, "old_delta")
        delta_hash = normalized_delta_hash(entry) or (
            normalized_delta_hash(delta_entry)
        )
        return record_id_v2(
            old_pr=old_pr, old_head_sha=old_head, old_base_sha=old_base,
            path=path, kind=kind, successor_prs=prs,
            merge_commits=[merge_commits.get(pr, "") for pr in prs],
            moved_to=moved_to, delta_hash=delta_hash,
        )

    # Generated records surface with their v2 identity; a presented
    # v2 id that does not recompute is a conflict (R1).
    generated_records: Dict[str, Dict[str, object]] = {}
    for path, sources in registry.items():
        entry = sources.get("generated_obsolete")
        if entry is None:
            continue
        record = dict(entry)
        expected = v2_for(path, "obsolete-generated", [], "", entry)
        record["record_id_v2"] = expected
        presented = str(entry.get("record_id") or "")
        if presented.startswith("v2-") and presented != expected:
            conflict(
                path,
                f"generated_obsolete record_id {presented} does not "
                f"recompute as {expected} for {path}; stale or "
                "forged record identity fails closed",
            )
        generated_records[path] = record

    absorbed: List[Dict[str, object]] = []
    unabsorbed: List[str] = []
    absorption_reasons: List[str] = []
    for path in old_files:
        # Allowance covers docs/changelog in successor proof; a
        # generated path is judged on generator/source proof
        # (mapped) or header-generator proof (unmapped), never
        # allowance-skipped (#8843 G2). The watchdog allowance-only
        # leg is a separate zero-functional-delta verdict.
        if is_allowance_file(path) and not is_generated_file(path):
            continue
        mapped_generated = is_mapped_generated_path(path)
        if path in conflicts:
            unabsorbed.append(path)
            absorption_reasons.extend(
                f"{path}: {message}" if not message.startswith(path)
                else message
                for message in conflicts[path]
            )
            continue
        entry = claim(path, "absorption")
        legacy = claim(path, "old_only_absorbed")
        if entry is None and legacy is not None:
            entry = {
                "path": path,
                "kind": _legacy_kind(legacy),
                "evidence": str(legacy.get("reason") or ""),
                "moved_to": str(legacy.get("moved_to") or ""),
            }
        if entry is None:
            # G5: per-file named missing-absorption reason.
            unabsorbed.append(path)
            if mapped_generated:
                absorption_reasons.append(
                    f"{path}: missing absorption evidence for mapped "
                    "generated path; generated-source-proof naming "
                    "its mapped generator and inputs is required, "
                    "allowance does not cover mapped generated files"
                )
            elif claim(path, "generated_obsolete") is not None:
                absorption_reasons.append(
                    f"{path}: missing absorption evidence; only a "
                    "generated_obsolete discard record is present, "
                    "which is not proven absorption"
                )
            else:
                absorption_reasons.append(
                    f"{path}: missing absorption evidence in the "
                    "proof bundle; every old functional file needs "
                    "named successor merge-tree absorption"
                )
            continue
        kind = str(entry.get("kind") or "")
        evidence = str(entry.get("evidence") or "").strip()
        named = _successor_prs_of(entry)
        moved_to = str(entry.get("moved_to") or "")
        problem = absorption_problem(
            path=path, entry=entry, kind=kind, evidence=evidence,
            named=named, moved_to=moved_to,
            mapped_generated=mapped_generated,
            successor_set=successor_set, successor_prs=successor_prs,
            delta=claim(path, "old_delta"),
        )
        # R1: a presented v2 record_id must recompute exactly.
        expected_v2 = v2_for(path, kind, named, moved_to, entry)
        presented = str(entry.get("record_id") or "")
        if (
            not problem
            and presented.startswith("v2-")
            and presented != expected_v2
        ):
            problem = (
                f"record_id {presented} does not recompute as "
                f"{expected_v2}; stale or forged record identity "
                "fails closed"
            )
        # Sensitive discard gate is structured: kind/absent_symbols
        # decide, never evidence wording alone -- import-rewire
        # evidence legitimately says the old local usage is absent
        # while every exported symbol survives rewired, which is
        # proven absorption, not a discard. Legacy entries with no
        # structured absent_symbols field keep the evidence-wording
        # guard (unknown absence fails closed).
        if (
            not problem
            and (
                kind in ("deleted", "obsolete-import")
                or bool(entry.get("absent_symbols"))
                or (
                    "absent_symbols" not in entry
                    and (
                        "obsolete" in evidence.lower()
                        or "absent" in evidence.lower()
                    )
                )
            )
            and is_sensitive_path(path)
        ):
            problem = (
                "security/money discard exception fails closed "
                "(zero approval, #8818): harvest the delta or prove "
                "it absorbed in the successor merge tree; no approval "
                "or equivalence claim closes it"
            )
        if problem:
            unabsorbed.append(path)
            absorption_reasons.append(f"{path}: {problem}")
        else:
            record: Dict[str, object] = {
                "path": path, "kind": kind, "evidence": evidence,
                "record_id_v2": expected_v2,
            }
            if moved_to:
                record["moved_to"] = moved_to
            if named:
                record["successor_prs"] = named
            for field in _COUNT_FIELDS:
                if entry.get(field) is not None:
                    record[field] = int(entry[field])  # type: ignore[arg-type]
            if presented:
                record["record_id"] = presented
            absorbed.append(record)

    # Conflicts on paths outside old_files still surface as bundle
    # errors: the bundle contradicts itself even off the old delta.
    old_set = set(old_files)
    for path, messages in sorted(conflicts.items()):
        if path not in old_set:
            for message in messages:
                bundle_errors.append(message)

    old_only_functional = [f for f in unabsorbed if f in old_only]
    return (
        absorbed, unabsorbed, absorption_reasons,
        generated_records, old_only_functional, bundle_errors,
    )
