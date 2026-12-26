"""Absorption-evidence judging for successor proof (#8112/#8758).

Extracted verbatim from verify_pr_closure.py verify_successor_proof:
every old functional file needs named merge-tree absorption evidence;
anything else is unabsorbed and fails closed.
"""
from typing import Dict, List, Set, Tuple

from pr_closure.bundle_approval import approval_line, bundle_approver
from pr_closure.parsers import (
    ABSORPTION_KINDS,
    is_allowance_file,
    is_sensitive_path,
    parse_obsolete_approvals,
    parse_obsolete_claims,
)


def judge_absorption(
    bundle: Dict[str, object],
    old_files: List[str],
    successor_set: Set[str],
    successor_prs: List[int],
    old_only: List[str],
) -> Tuple[List[Dict[str, object]], List[str], List[str],
           Dict[str, Dict[str, object]], List[str]]:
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
    bundle_approved_by = bundle_approver(bundle)  # one approval, exact bundle (#8818)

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
                    "discard exception awaits one bundle approval: post "
                    f"`{approval_line(bundle)}` (non-proposer, non-bot)"
                )
            elif approver and (not old_author or approver == old_author):
                problem = (
                    "generated obsolete approval approver must differ "
                    f"from proposer (old PR author @{old_author or 'unknown'}, "
                    f"approved-by @{approver})"
                )
        elif kind == "obsolete" and not (claim and claim["equivalence"]) and not bundle_approved_by:
            problem = f"discard exception awaits one bundle approval: `{approval_line(bundle)}`"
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
    return (
        absorbed, unabsorbed, absorption_reasons,
        generated_records, old_only_functional,
    )
