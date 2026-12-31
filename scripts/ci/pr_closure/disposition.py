"""Rejected-work closure disposition (#8402/#8758 slice 1).

#8843 D2: the latest authoritative disposition decides. An earlier
invalid disposition never poisons a later valid one (claim
shadowing), and a later conflicting/invalid authoritative
disposition fails closed instead of falling back to an earlier
valid one. Outsider/unknown-author dispositions neither pass nor
veto. Self-disposition is allowed only for a merged successor
corroborated by proof data when the bundle provides it, with
structured successor/head fields parsed and surfaced.
"""
import re
from typing import Dict, List, Optional, Set, Tuple


CLOSURE_DISPOSITION_RE = re.compile(
    r"(?im)^\s*closure-disposition:\s*rejected\s+reason=(.+?)\s*$"
)

_AUTHORITATIVE = ("MEMBER", "OWNER", "COLLABORATOR")


def _int_set(values: object) -> Set[int]:
    out: Set[int] = set()
    if isinstance(values, (list, tuple, set)):
        for value in values:
            if isinstance(value, dict):
                value = value.get("pr") or value.get("successor_pr")
            try:
                out.add(int(value))  # type: ignore[arg-type]
            except (TypeError, ValueError):
                continue
    elif values:
        try:
            out.add(int(values))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            pass
    return out


def _structured_fields(reason: str) -> Tuple[List[int], str, str]:
    """(successor_prs, head, proof) from structured reason fields.

    Forms: superseded-by-<N>, successor=<N>, successors=<csv>,
    head=<sha-prefix>, proof=<bundle-hash>.
    """
    successors: List[int] = []
    match = re.match(r"superseded-by-(\d+)\b", reason.strip())
    if match:
        successors.append(int(match.group(1)))
    for field in ("successors", "successor"):
        field_match = re.search(
            rf"\b{field}=([0-9]+(?:,[0-9]+)*)", reason
        )
        if field_match:
            for value in field_match.group(1).split(","):
                if int(value) not in successors:
                    successors.append(int(value))
    head_match = re.search(r"\bhead=([0-9a-fA-F]+)", reason)
    proof_match = re.search(r"\bproof=([A-Za-z0-9._-]+)", reason)
    return (
        successors,
        head_match.group(1).lower() if head_match else "",
        proof_match.group(1) if proof_match else "",
    )


def _proof_corroborates(
    bundle: Dict[str, object],
    successors: List[int],
    proof_field: str,
    merged_successors: Set[int],
) -> Tuple[bool, str]:
    """Self-disposition proof check.

    `merged_successors` is the bundle builder's merged-successor
    evidence. When the bundle also provides proof data
    (successor_proof/proof verdict, proven successor list, or a
    structured proof=<hash>), it must corroborate the named
    successor; a failing or mismatched proof fails closed.
    """
    if not successors or not all(
        n in merged_successors for n in successors
    ):
        return False, (
            "self-disposition requires a structured merged successor "
            f"(reason=superseded-by-<merged PR>); named "
            f"{successors or 'none'}, merged {sorted(merged_successors)}"
        )
    proof = bundle.get("successor_proof") or bundle.get("proof")
    if isinstance(proof, dict) and proof:
        proof_prs = _int_set(proof.get("successor_prs")) | _int_set(
            proof.get("successor_pr")
        )
        if proof.get("safe_to_close") is not True:
            return False, (
                "self-disposition successor proof does not pass "
                f"(safe_to_close={proof.get('safe_to_close')!r}); "
                "merged successor alone is not proof"
            )
        if proof_prs and not set(successors) <= proof_prs:
            return False, (
                "self-disposition successor proof covers "
                f"{sorted(proof_prs)}, not the named successor(s) "
                f"{successors}"
            )
        proof_hash = str(proof.get("bundle_hash") or "")
        if proof_field and proof_hash and proof_field != proof_hash:
            return False, (
                "self-disposition proof= field does not match the "
                "successor proof bundle_hash"
            )
    proven = _int_set(
        bundle.get("proof_pass_successors")
        or bundle.get("proven_successors")
    )
    if proven and not set(successors) <= proven:
        return False, (
            "self-disposition successor(s) "
            f"{successors} are not in the proven successor set "
            f"{sorted(proven)}"
        )
    bundle_hash = str(bundle.get("bundle_hash") or "")
    if proof_field and bundle_hash and proof_field != bundle_hash:
        return False, (
            "self-disposition proof= field does not match the "
            "bundle_hash"
        )
    return True, ""


def verify_closure_disposition(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide a rejected-work closure from a disposition bundle.

    Bundle: {old_pr, old_author, old_head_sha, old_files,
    merged_successors, successor_proof?,
    old_comments: [{author, author_association, body}]}.
    PASS iff the latest authoritative structured rejected
    disposition is valid: MEMBER/OWNER/COLLABORATOR, head= binding
    (when present) matching the current old head, and either
    approver != PR author or a self-disposition naming a merged,
    proof-corroborated successor. Earlier invalid dispositions do
    not poison a later valid one; a later invalid authoritative
    disposition fails closed (no fallback).
    """
    old_pr = int(bundle.get("old_pr") or 0)  # type: ignore[arg-type]
    old_author = str(bundle.get("old_author") or "")
    old_head = str(bundle.get("old_head_sha") or "").lower()
    merged_successors = _int_set(bundle.get("merged_successors"))
    # Merged successors may also be named by a passing proof bundle.
    proof = bundle.get("successor_proof") or bundle.get("proof")
    if isinstance(proof, dict) and proof.get("safe_to_close") is True:
        merged_successors |= _int_set(proof.get("successor_prs"))
        merged_successors |= _int_set(proof.get("successor_pr"))

    latest: Optional[Dict[str, object]] = None
    for entry in bundle.get("old_comments") or []:  # type: ignore[union-attr]
        if not isinstance(entry, dict):
            continue
        match = CLOSURE_DISPOSITION_RE.search(str(entry.get("body") or ""))
        if not match:
            continue
        author = str(entry.get("author") or "")
        association = str(entry.get("author_association") or "")
        # Outsider/unknown dispositions neither pass nor veto.
        if not author or association not in _AUTHORITATIVE:
            continue
        reason = match.group(1).strip()
        successors, head, proof_field = _structured_fields(reason)
        problems: List[str] = []
        if head:
            if not old_head:
                problems.append(
                    "closure disposition is bound to head "
                    f"{head} but the bundle names no current "
                    "old_head_sha to verify it against; failing closed"
                )
            elif len(head) < 7 or not old_head.startswith(head):
                problems.append(
                    "closure disposition is bound to stale head "
                    f"{head}; current head {old_head} "
                    "needs a fresh disposition"
                )
        if author == old_author:
            corroborated, problem = _proof_corroborates(
                bundle, successors, proof_field, merged_successors
            )
            if not corroborated:
                problems.append(
                    "closure disposition approver must differ from "
                    f"the PR author (proposed by "
                    f"@{old_author or 'unknown'}, disposition by "
                    f"@{author}), unless the author's own reason "
                    "names a merged successor with passing proof "
                    f"(reason=superseded-by-...): {problem}"
                )
        # Latest authoritative disposition decides, valid or not.
        latest = {
            "author": author,
            "reason": reason,
            "successor_prs": successors,
            "head": head,
            "proof": proof_field,
            "problems": problems,
        }

    if latest is None:
        reasons = [
            "no structured Closure-Disposition: rejected reason=<...>"
            " comment by a MEMBER/OWNER/COLLABORATOR other than the "
            "PR author (or the author naming a merged, proven "
            "successor)"
        ]
        approver = reason = head = proof_field = ""
        successors = []
        safe = False
    else:
        reasons = list(latest["problems"])  # type: ignore[arg-type]
        safe = not reasons
        approver = str(latest["author"]) if safe else ""
        reason = str(latest["reason"])
        successors = list(latest["successor_prs"])  # type: ignore[arg-type]
        head = str(latest["head"])
        proof_field = str(latest["proof"])
    return {
        "mode": "closure-disposition",
        "old_pr": old_pr,
        "old_head_sha": old_head,
        "disposition": "rejected" if safe else "none",
        "approver": approver,
        "reason": reason,
        "successor_prs": successors,
        "head": head,
        "head_bound": bool(head) and safe,
        "proof": proof_field,
        "safe_to_close": safe,
        "reasons": [] if safe else reasons,
        "message": (
            f"Safe to close: PR #{old_pr} rejected by @{approver} "
            f"(proposer @{old_author}); delta intentionally "
            f"discarded: {reason}"
            if safe
            else "Refusing rejected closure: " + "; ".join(reasons)
        ),
    }
