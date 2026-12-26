"""security-alerts target: [SecOps self-heal] issue per open alert.

Behavior-identical extraction of the watchdog.yml github-script step
(#766): same marker, cap, severity sort, close-on-resolve pass, and
honest logging when a source is not token-readable.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List

from shared.logging import log
from watchdog.targets.common import (create_issue, gh_json,
                                     open_self_heal_issues, paginate)

MARKER_RE = re.compile(r"<!-- secops-alert:([a-z-]+):(\d+) -->")
SEV_RANK = {"critical": 0, "high": 1, "error": 1, "medium": 2,
            "warning": 2, "low": 3, "note": 4}
SOURCES = {
    "secret-scanning": "secret-scanning/alerts",
    "dependabot": "dependabot/alerts",
}


def filed_markers(issues: List[Dict[str, Any]]) -> Dict[str, int]:
    markers = {}
    for issue in issues:
        match = MARKER_RE.search(issue.get("body") or "")
        if match:
            markers[f"{match.group(1)}:{match.group(2)}"] = issue["number"]
    return markers


def alert_issue(source: str, alert: Dict[str, Any]) -> Dict[str, str]:
    """Pure title/body verdict (replay-fixture tested)."""
    key = f"{source}:{alert['number']}"
    loc = (alert.get("most_recent_instance") or {}).get("location")
    where = f"{loc['path']}:{loc['start_line']}" if loc else "location n/a"
    rule = alert.get("rule") or {}
    title = (f"[SecOps self-heal] {source}: "
             f"{rule.get('name') or rule.get('id') or 'alert'} in "
             f"{loc['path'] if loc else '?'}")
    body = "\n".join([
        f"<!-- secops-alert:{key} -->",
        "## Security Findings Watch", "",
        f"**Source:** {source}",
        f"**Alert:** {alert['html_url']}",
        f"**Rule:** {rule.get('id') or 'n/a'} — {rule.get('name') or ''}",
        f"**Severity:** {rule.get('severity') or alert.get('severity') or 'n/a'}",
        f"**Location:** {where}",
        f"**State at filing:** {alert['state']}", "",
        "Auto-filed by the Security Findings Watch (#766). This issue "
        "closes",
        "automatically when the alert is fixed or dismissed. The Muse "
        "fixer",
        "lane may claim it under branch-as-lock like any self-heal item;",
        "money/secrets/auth surfaces stay owner-gated per the RSI "
        "guardrails.",
        "No secret values or code beyond the alert's own fields are "
        "included.",
    ])
    return {"key": key, "title": title, "body": body}


def run(repo: str, target: Dict[str, Any]) -> int:
    markers = filed_markers(open_self_heal_issues(repo))
    filed = 0

    def file_alert(source: str, alert: Dict[str, Any]) -> None:
        nonlocal filed
        rendered = alert_issue(source, alert)
        key = rendered["key"]
        if key in markers:
            log(f"Already filed: {key} -> #{markers[key]}")
            return
        if filed >= target["cap"]:
            log(f"Per-run filing cap reached; {key} deferred to next "
                "sweep.")
            return
        issue = create_issue(repo, rendered["title"], rendered["body"],
                             target["labels"])
        markers[key] = issue["number"]
        filed += 1
        log(f"Filed {key} as #{issue['number']}")

    code_alerts: List[Dict[str, Any]] = []
    if "code-scanning" in target["sources"]:
        try:
            code_alerts = paginate(
                f"repos/{repo}/code-scanning/alerts"
                "?state=open&per_page=100")
            log(f"code-scanning: {len(code_alerts)} open alert(s)")
            code_alerts.sort(key=lambda a: SEV_RANK.get(
                (a.get("rule") or {}).get("security_severity_level")
                or (a.get("rule") or {}).get("severity"), 5))
            for alert in code_alerts:
                file_alert("code-scanning", alert)
        except RuntimeError as exc:
            log(f"code-scanning source unavailable this run: {exc}")

    for source, path in SOURCES.items():
        if source not in target["sources"]:
            continue
        try:
            alerts = paginate(f"repos/{repo}/{path}"
                              "?state=open&per_page=100")
            log(f"{source}: {len(alerts)} open alert(s)")
            for alert in alerts:
                advisory = alert.get("security_advisory") or {}
                file_alert(source, {
                    "number": alert["number"],
                    "html_url": alert["html_url"],
                    "state": alert["state"],
                    "rule": {
                        "id": advisory.get("ghsa_id")
                        or alert.get("secret_type") or "alert",
                        "name": advisory.get("summary")
                        or alert.get("secret_type_display_name") or source,
                    },
                    "severity": advisory.get("severity")
                    or alert.get("severity"),
                })
        except RuntimeError as exc:
            log(f"{source} source not readable by GITHUB_TOKEN "
                f"(expected without an admin/App token): {exc}")

    if target.get("closeOnResolve"):
        open_code = {f"code-scanning:{a['number']}" for a in code_alerts}
        for key, issue_number in list(markers.items()):
            if not key.startswith("code-scanning:") or key in open_code:
                continue
            try:
                alert = gh_json(["api", f"repos/{repo}/code-scanning"
                                 f"/alerts/{key.split(':')[1]}"])
                if alert["state"] in ("fixed", "dismissed"):
                    gh_json(["api", f"repos/{repo}/issues/{issue_number}"
                             "/comments", "-f",
                             "body=Auto-closed by the Security Findings "
                             f"Watch: alert {alert['html_url']} is now "
                             f"**{alert['state']}**."])
                    gh_json(["api", "-X", "PATCH",
                             f"repos/{repo}/issues/{issue_number}",
                             "-f", "state=closed",
                             "-f", "state_reason=completed"])
                    log(f"Closed #{issue_number} ({key} -> "
                        f"{alert['state']})")
            except RuntimeError as exc:
                log(f"Close pass skipped for {key}: {exc}")

    log(f"Sweep complete. Filed {filed} new issue(s) this run.")
    return 0
