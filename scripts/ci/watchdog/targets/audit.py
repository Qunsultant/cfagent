"""command target: run the configured audit, file deduped issue.

Behavior-identical extraction of the watchdog.yml command job: audit
output truncated at 4000 chars, marker dedupe, job fails red so the
run stays visible exactly as before.
"""
from __future__ import annotations

import os
import subprocess
from typing import Any, Dict, List, Optional

from shared.logging import log
from watchdog.targets.common import create_issue, open_self_heal_issues


def audit_issue(target: Dict[str, Any], exit_code: int, sha: str,
                output: str) -> Dict[str, str]:
    """Pure title/body verdict (replay-fixture tested)."""
    if len(output) > 4000:
        output = output[:4000] + \
            "\n... (truncated; full output in the workflow run)"
    marker = f"<!-- watchdog-command:{target['id']} -->"
    body = "\n".join([
        marker,
        "## Watchdog — dependency audit", "",
        f"**Command:** `{target['command']}`",
        f"**Exit code:** {exit_code}",
        f"**Commit:** {sha}", "",
        "```", output, "```", "",
        "Auto-filed by the Watchdog command target (#7712), which "
        "replaces",
        "the Scheduled Dependency Audit workflow. The audit job also "
        "fails",
        "so the red run stays visible in Actions, as before; this "
        "issue is",
        "the tracked record the Muse fixer poller claims.",
    ])
    return {"marker": marker,
            "title": f"[QA self-heal] dependency audit failure on "
                     f"{sha[:8]}",
            "body": body}


def existing_issue(issues: List[Dict[str, Any]],
                   marker: str) -> Optional[int]:
    for issue in issues:
        if marker in (issue.get("body") or ""):
            return issue["number"]
    return None


def run(repo: str, target: Dict[str, Any]) -> int:
    result = subprocess.run(["bash", "-c", target["command"]],
                            capture_output=True, text=True)
    output = result.stdout + result.stderr
    with open("audit-output.txt", "w", encoding="utf-8") as handle:
        handle.write(output)
    print(output, end="")
    if result.returncode == 0:
        return 0
    sha = os.environ.get("GITHUB_SHA", "")
    rendered = audit_issue(target, result.returncode, sha, output)
    existing = existing_issue(open_self_heal_issues(repo),
                              rendered["marker"])
    if existing is not None:
        log(f"Already filed: {rendered['marker']} -> #{existing}; "
            "not filing a duplicate.")
    else:
        issue = create_issue(repo, rendered["title"], rendered["body"],
                             target["labels"])
        log(f"Created issue #{issue['number']} for the dependency "
            "audit failure")
    print(f"::error::Dependency audit failed (exit "
          f"{result.returncode}); the deduped [QA self-heal] "
          "dependency audit issue is the tracked record.")
    return 1
