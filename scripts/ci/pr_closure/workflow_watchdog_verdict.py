"""Watchdog verdict core + remediation (#3437/#3444, #8843).

Split out of workflow_watchdog.py (config module-line-bound contract);
workflow_watchdog re-exports every name here so existing imports
keep working. The proof/harvest/disposition legs stay in
workflow_watchdog, whose module globals are the planted-test
patch point; evaluate_closure resolves them through that module.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import TYPE_CHECKING, List

from pr_closure.generated_source import generated_only_changes
from pr_closure.workflow_common import (
    POLICY,
    SuccessorResolution,
    delete_stale_branch,
    enforcement,
    marker_comment,
    resolve_successor_resolution,
    upsert_marker_comment,
)
from shared.gh import run_gh
from shared.logging import log

if TYPE_CHECKING:
    from pr_closure.workflow_watchdog import WatchdogArgs


def build_alert_body(changes: list, reasons: List[str]) -> str:
    """Anti-work-loss alert naming the exact proof verdict (#8843)."""
    files_list = "\n".join(
        f"- `{c['status']}` `{c['path']}`" for c in changes
    ) or "See commit diff"
    verdict = "\n".join(f"- {r}" for r in reasons) or (
        "- no proof verdict recorded (mechanism defect, #8843)"
    )
    return (
        "## ⚠️ Anti-Work-Loss Guardrail Alert "
        "(gitops §11, §24, #3437)\n\n"
        "This pull request was closed without being merged, but "
        "**contains unmerged functional changes relative to "
        "`main`**:\n\n"
        f"{files_list}\n\n"
        "### Closure proof verdict\n"
        "Successor/disposition proof did not verify:\n"
        f"{verdict}\n\n"
        "Closing without integrating this delta results in lost "
        "engineering effort.\n\n"
        "### Required action\n"
        "1. **Update and merge**: Update this branch onto latest "
        "main and merge via the queue (method per "
        "config/ci/enrollment.json mergeMethod) to merge the additive "
        "changes, OR\n"
        "2. **Harvest the delta**: Carve out the unmerged files "
        "into a follow-up issue before closure.\n\n"
        "*Automated check performed by PR Closure Watchdog "
        "(#3444).*\n"
    )


@dataclass(frozen=True)
class ClosureVerdict:
    """One verdict core, parameterized by mode (door/watchdog/sweep)."""
    safe: bool
    changes: list
    reasons: List[str]
    mode: str
    mechanism_defect: bool = False
    


def evaluate_closure(args: WatchdogArgs, mode: str) -> ClosureVerdict:
    """Shared verdict: zero-diff, else successor proof, else disposition.

    Labels and survivor claims are never proof (policy
    enforcement.label_bypasses is empty, validated in shared.config).
    Any verifier exception fails closed with the reason named.
    """
    # Legs + zero-diff check live in workflow_watchdog, whose
    # module globals are the planted-test patch point (#8843);
    # resolve through that module, imported lazily so this module
    # never imports workflow_watchdog at load time.
    from pr_closure import workflow_watchdog as _watchdog
    if mode not in enforcement()["modes"]:
        raise ValueError(f"unknown closure mode: {mode}")
    import subprocess
    fetched = subprocess.run(
        ["git", "fetch", "origin", args.head_sha],
        capture_output=True, text=True)
    if fetched.returncode != 0:
        subprocess.run(
            ["git", "fetch", "origin",
             f"+refs/pull/{args.pr_number}/head:pr-{args.pr_number}"],
            capture_output=True, text=True)
    safe, changes, message = _watchdog.check_unmerged_diff(
        args.head_sha, base="origin/main", ignore_changelog=True)
    log(json.dumps({"mode": mode, "target": args.head_sha,
                    "safe_to_close": safe,
                    "changed_files_count": len(changes),
                    "message": message}, indent=2))
    if safe:
        return ClosureVerdict(True, changes, [], mode)
    if _watchdog.allowance_only_changes(changes) or generated_only_changes(changes):
        log("Allowance/generated-only delta (is_allowance_file); "
            "closure stands without successor proof.")
        return ClosureVerdict(True, changes, [], mode)
    reasons: List[str] = []
    mechanism_defect = False
    # One shared successor-set resolution for proof/harvest/
    # disposition (J1); sweep reaches this same verdict core.
    try:
        resolution = resolve_successor_resolution(
            args.repo, args.pr_number)
    except Exception as exc:
        mechanism_defect = True
        resolution = SuccessorResolution(errors=[
            f"successor discovery raised {type(exc).__name__}: {exc}"])
    try:
        proof_ok, proof_reasons = _watchdog._successor_proof(args, resolution)
    except Exception as exc:
        proof_ok, mechanism_defect, proof_reasons = False, True, [
            f"successor proof raised {type(exc).__name__}: {exc}"]
    if proof_ok:
        return ClosureVerdict(True, changes, [], mode)
    reasons.extend(proof_reasons)
    try:
        harvest_ok, harvest_reasons = _watchdog._harvest(args, resolution)
    except Exception as exc:
        harvest_ok, mechanism_defect, harvest_reasons = False, True, [
            f"harvest raised {type(exc).__name__}: {exc}"]
    if harvest_ok:
        return ClosureVerdict(True, changes, [], mode)
    reasons.extend(f"harvest: {r}" for r in harvest_reasons)
    try:
        disposition_ok, disposition_reasons = _watchdog._disposition(
            args, resolution)
    except Exception as exc:
        disposition_ok, mechanism_defect, disposition_reasons = False, True, [
            f"disposition raised {type(exc).__name__}: {exc}"]
    if disposition_ok:
        return ClosureVerdict(True, changes, [], mode)
    reasons.extend(f"disposition: {r}" for r in disposition_reasons)
    return ClosureVerdict(False, changes, reasons, mode, mechanism_defect)


def reopen_unproven(args: WatchdogArgs, verdict: ClosureVerdict) -> int:
    """Fail-closed remediation shared by watchdog and sweep.

    Reopen, apply the policy blocked label, and upsert one marker
    comment naming missing files/reasons. If reopen is impossible
    (head branch gone), file the salvage incident instead.
    """
    limits = enforcement()["alert"]
    changes = verdict.changes[: limits["max_files_listed"]]
    reasons = verdict.reasons[: limits["max_reasons_listed"]]
    marker = marker_comment(args.pr_number, args.head_sha, verdict.mode)
    body = marker + "\n" + build_alert_body(changes, reasons)
    code, _, _ = run_gh(["pr", "reopen", str(args.pr_number)])
    if code == 0:
        run_gh(["pr", "edit", str(args.pr_number), "--add-label",
                (enforcement()["blocked_label"] or POLICY["labels"]["unmerged_work_detected"])])
        upsert_marker_comment(args.repo, args.pr_number, marker, body)
        log(f"Reopened unproven closure PR #{args.pr_number} "
            f"(mode={verdict.mode}).")
        return 0
    files_list = "\n".join(
        f"- `{c['status']}` `{c['path']}`" for c in changes
    ) or "See commit diff"
    issue_body = (
        "## Anti-Work-Loss Watchdog Incident (#3444)\n\n"
        f"Pull request [PR #{args.pr_number}: {args.pr_title}]"
        f"({args.pr_url}) was closed unmerged at commit "
        f"`{args.head_sha}`, and could not be automatically reopened.\n\n"
        f"### Unmerged functional files:\n{files_list}\n\n"
        "### Salvage command:\n```bash\n"
        f"git fetch origin {args.head_sha}\n"
        f"git checkout -b rescue/{args.pr_number} {args.head_sha}\n```\n")
    code, out, _ = run_gh([
        "api", f"repos/{args.repo}/issues",
        "-f", f"title=[watchdog] PR #{args.pr_number} closed "
              f"with unmerged work: {args.pr_title}",
        "-f", f"body={issue_body}",
        "-f", "labels=anomaly," + (enforcement()["blocked_label"] or POLICY["labels"]["unmerged_work_detected"]),
        "--jq", ".html_url"])
    if out.strip():
        log(out.strip())
    return 0 if code == 0 else 1


def run_watchdog(args: WatchdogArgs) -> int:
    verdict = evaluate_closure(args, mode="watchdog")
    if verdict.safe:
        log("PR closure verified: proof/disposition/zero-diff PASS.")
        delete_stale_branch(args.repo, args.head_ref, args.is_fork)
        return 0
    if verdict.mechanism_defect:
        log("Mechanism defect in closure verifier; alert/hold, not reopening.")
        marker = marker_comment(args.pr_number, args.head_sha, verdict.mode)
        body = marker + "\nMechanism defect; closure held, PR not reopened.\n" + "\n".join(verdict.reasons)
        upsert_marker_comment(args.repo, args.pr_number, marker, body)
        return 1
    log(f"Unmerged functional differences in closed PR "
        f"#{args.pr_number}; reopening (fail closed).")
    return reopen_unproven(args, verdict)
