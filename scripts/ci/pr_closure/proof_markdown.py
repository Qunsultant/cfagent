"""Successor-proof markdown record (#8112/#8758 slice 1)."""
from typing import Dict


def proof_markdown(result: Dict[str, object]) -> str:
    """Proof bundle comment recorded on the old PR before it auto-closes."""
    # GitHub comments cap at 65,536 chars: a large old PR (#8346, 677
    # files) produced a 337 KB proof comment that `gh pr comment`
    # rejects, crashing close-superseded before the close. Lists are
    # capped with counts; full evidence stays in the verifier JSON.
    def bullets(files: object) -> str:
        items = list(files or [])  # type: ignore[arg-type]
        shown = items[:50]
        lines = [f"- `{f}`" for f in shown]
        if len(items) > len(shown):
            lines.append(
                f"- … and {len(items) - len(shown)} more "
                f"({len(items)} total; full list in verifier JSON)"
            )
        return "\n".join(lines) or "- (none)"

    verdict = "PASS" if result["safe_to_close"] else "FAIL"
    successor_prs = result.get("successor_prs") or [result["successor_pr"]]
    joint_suffix = (
        " joint=" + ",".join(str(n) for n in successor_prs)  # type: ignore[union-attr]
        if result.get("joint_successors")
        else ""
    )
    successor_lines = "\n".join(
        f"- Successor PR: #{s['pr']} (merged: {s['merged']}, "
        f"declaration: {s.get('declaration_source', 'none')}, "
        f"merge commit: {s.get('merge_commit') or 'none'})"
        for s in result.get("successors") or []
    ) or f"- Successor PR: #{result['successor_pr']}"
    return (
        f"<!-- superseded-proof: old={result['old_pr']} "
        f"successor={result['successor_pr']} verdict={verdict}{joint_suffix} -->\n"
        f"## Superseded proof bundle (#8112)\n\n"
        f"- Old PR: #{result['old_pr']}\n"
        f"{successor_lines}\n"
        f"- Successor merge commit (absorption judged against its tree, "
        f"not current main): {result.get('successor_merge_commit') or 'none'}\n"
        f"- Shared issue(s): {result['shared_issues'] or 'none'} "
        f"(old {result['old_issues']}, successor {result['successor_issues']})\n"
        f"- Verdict: **{verdict}** — {result['message']}\n\n"
        f"### Old PR changed files\n{bullets(result['old_files'])}\n\n"
        f"### Successor PR changed files\n{bullets(result['successor_files'])}\n\n"
        f"### Old-only functional files\n{bullets(result['old_only_functional'])}\n\n"
        f"### Old-only docs/changelog allowance\n{bullets(result['old_only_allowance'])}\n\n"
        f"### Successor merge-tree absorption evidence (every old functional file)\n"
        + (
            "\n".join(
                f"- `{e['path']}` — {e['kind']}"
                + (f" → `{e['moved_to']}`" if e.get("moved_to") else "")
                + (
                    " via successor(s) "
                    + ", ".join(f"#{n}" for n in e["successor_prs"])
                    if e.get("successor_prs")
                    else ""
                )
                + (
                    f" (old-delta hunks {e['hunks_covered']}/{e['hunks_total']}, "
                    f"delta lines {e['delta_lines_covered']}/{e['delta_lines_total']})"
                    if e.get("hunks_total") is not None
                    else ""
                )
                + f": {e['evidence']}"
                + (
                    f" (equivalence approved by @{e['approver']}, "
                    f"proposed by @{e['proposer']})"
                    if e.get("approver")
                    else ""
                )
                for e in (result.get("absorption") or [])[:50]
            )
            + (
                f"\n- … and {len(result.get('absorption') or []) - 50} more "
                f"({len(result.get('absorption') or [])} total; "
                "full evidence in verifier JSON)"
                if len(result.get("absorption") or []) > 50
                else ""
            )
            or "- (none)"
        )
        + (
            "\n\n### Generated obsolete evidence records (#8478)\n"
            + "\n".join(
                f"- `{r.get('path')}` record={r.get('record_id')} "
                f"sensitive={bool(r.get('sensitive'))} facts={r.get('facts')}"
                for r in (result.get("generated_obsolete") or [])[:50]
            )
            if result.get("generated_obsolete")
            else ""
        )
        + (f"\n\n### Named failure reasons\n" + "\n".join(f"- {r}" for r in result.get("reasons") or []) if result.get("reasons") else "")
        + (f"\n\n### One approval closes this exact bundle\nNon-proposer, non-bot, post exactly:\n\n`{result.get('bundle_approval_line')}`\n\nThen close once. Approval voids if head/successor/hash changes.\n" if not result["safe_to_close"] else f"\n\n- Bundle `{result.get('bundle_hash')}` approved by @{result.get('bundle_approved_by') or 'n/a (mechanical, no approval needed)'}\n")
        + f"\n\n### Unabsorbed functional delta (harvest path: carve into a follow-up issue/PR, or post the one bundle approval above)\n"
        f"{bullets(result.get('unabsorbed_functional'))}"
        + "\n\n"
        f"*Verifier: `python3 -m pr_closure --successor-proof` "
        f"(gitops §11/§24, #3437/#8112). The closure watchdog accepts this "
        f"recorded proof only after re-verifying it; a `superseded` label "
        f"alone is never proof.*"
    )



