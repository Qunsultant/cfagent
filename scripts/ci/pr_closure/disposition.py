"""Rejected-work closure disposition (#8402/#8758 slice 1)."""
import re
from typing import Dict, List


CLOSURE_DISPOSITION_RE = re.compile(
    r"(?im)^\s*closure-disposition:\s*rejected\s+reason=(.+?)\s*$"
)


def verify_closure_disposition(bundle: Dict[str, object]) -> Dict[str, object]:
    """Decide a rejected-work closure from a disposition bundle.

    Bundle: {old_pr, old_author, old_files,
    old_comments: [{author, author_association, body}]}.
    PASS iff a structured rejected disposition with a named reason is
    authored by a MEMBER/OWNER/COLLABORATOR other than the PR author,
    or by the PR author themselves when the reason names a merged
    successor (reason=superseded-by-...): the owning lane verifies
    and closes its own superseded PR without waiting on a collaborator
    (owner directive 2026-12-26). Plain self-approval still fails.
    """
    old_pr = int(bundle.get("old_pr") or 0)
    old_author = str(bundle.get("old_author") or "")
    reasons: List[str] = []
    approver = ""
    reason = ""
    for entry in bundle.get("old_comments") or []:
        if not isinstance(entry, dict):
            continue
        match = CLOSURE_DISPOSITION_RE.search(str(entry.get("body") or ""))
        if not match:
            continue
        author = str(entry.get("author") or "")
        association = str(entry.get("author_association") or "")
        if not author:
            reasons.append("closure disposition author is unknown")
            continue
        if author == old_author and not match.group(1).strip().startswith(
            "superseded-by"
        ):
            reasons.append(
                "closure disposition approver must differ from the PR "
                f"author (proposed by @{old_author or 'unknown'}, "
                f"disposition by @{author or 'unknown'}), unless the "
                "author's own reason names a merged successor "
                "(reason=superseded-by-...)"
            )
            continue
        if association not in ("MEMBER", "OWNER", "COLLABORATOR"):
            reasons.append(
                "closure disposition author must be a repo MEMBER/OWNER/COLLABORATOR "
                f"(@{author} association {association or 'unknown'})"
            )
            continue
        approver, reason = author, match.group(1).strip()
        break
    if not approver and not reasons:
        reasons.append(
            "no structured Closure-Disposition: rejected reason=<...>"
            " comment by a MEMBER/OWNER/COLLABORATOR other than the PR author"
        )
    # Absorption gate (#8399): a superseded-by claim is never proof.
    # Safe only when mechanical successor absorption proof already
    # passed (bundle flag set by the watchdog proof path, never by a
    # comment). Without it, closure fails closed exact coded error —
    # this closes the bypass that lost #8870 work in #8890.
    if approver and reason.startswith("superseded-by") and not bundle.get(
        "absorption_proof_passed"
    ):
        reasons.append(
            "CLOSURE_ABSORPTION_UNPROVEN: superseded-by disposition "
            "without mechanical file-by-file absorption proof against "
            "merged successor/main; harvest missing files first"
        )
    safe = bool(approver) and not reasons
    return {
        "mode": "closure-disposition",
        "old_pr": old_pr,
        "disposition": "rejected" if safe else "none",
        "approver": approver,
        "reason": reason,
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


