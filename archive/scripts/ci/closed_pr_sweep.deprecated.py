# @deprecated superseded-by: scripts/ci/pr_closure/workflow_sweep.py (#8921)
# one verdict core, no label bypass, hourly sweep. Zero live callers.
#!/usr/bin/env python3
"""Closed-unmerged PR reconciliation sweep (#3437, gitops §11, §24).

Backstop for the event-driven closure watchdog (pr-closed.yml): if that
workflow silently does not run (startup_failure, blocked trigger, platform
policy), closed-unmerged PRs are never verified. This sweep runs on the
watchdog schedule, rechecks every PR closed unmerged inside the window
against current main with the pr_closure package, and reopens + labels +
comments any with unmerged functional diff. A missed event self-heals
without human duty.

Skip rule: label `work-harvested` records a human disposition (delta carved
to a follow-up issue); such PRs are not reopened. No other label bypasses.
"""
import argparse, json, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pr_closure.diff import check_unmerged_diff

def gh(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True)
    return r.returncode, r.stdout.strip(), r.stderr.strip()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--window-days", type=int, default=14)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    code, out, err = gh("pr", "list", "--state", "closed", "--limit", "200",
                        "--json", "number,mergedAt,closedAt,labels,title")
    if code: print(err); return 1
    import datetime
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=a.window_days)
    reopened = checked = 0
    for pr in json.loads(out):
        if pr["mergedAt"]: continue
        closed = datetime.datetime.fromisoformat(pr["closedAt"].replace("Z", "+00:00"))
        if closed < cutoff: continue
        labels = {l["name"] for l in pr["labels"]}
        if "work-harvested" in labels: continue
        n = pr["number"]; checked += 1
        subprocess.run(["git", "fetch", "-q", "origin", f"refs/pull/{n}/head:refs/sweep/{n}"], check=False)
        safe, files, _ = check_unmerged_diff(f"refs/sweep/{n}", "origin/main", ignore_changelog=True)
        if safe: continue
        print(f"PR #{n}: {len(files)} unmerged files vs main — reopening")
        reopened += 1
        if a.dry_run: continue
        gh("pr", "reopen", str(n))
        gh("pr", "edit", str(n), "--add-label", "unmerged-work-detected")
        gh("pr", "comment", str(n), "--body",
           f"## Anti-work-loss reconciliation sweep\n\nThis PR was closed unmerged with "
           f"{len(files)} file(s) of unmerged functional diff vs current main, and the "
           f"event-driven closure watchdog did not verify it. Reopened automatically "
           f"(#3437). Absorb the delta, harvest it to a follow-up issue and label "
           f"`work-harvested`, or merge — do not re-close unverified.")
    print(f"sweep: checked={checked} reopened={reopened}")
    return 0

if __name__ == "__main__":
    sys.exit(main())

# Superseded by scripts/ci/watchdog/targets/closed_pr.py (#8758 slice 2).
