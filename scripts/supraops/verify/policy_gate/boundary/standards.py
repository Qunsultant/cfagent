"""boundary/standards check module: Policy Gate check (ac).

Standards allow/block (owner direction 2026-12-27), externalized in
config/full-verification.json `standards`, read from the trusted base
tree (head only as bootstrap before the block lands), diff-scoped to
added lines. Block wins over a blanket allow; an allow exempts only
the rule ids + path globs it names and only until its expires date;
expired/malformed allows fail closed. Blocked: Stock-hub naming
(Equity, not Stock), PII in telemetry/logs, unstructured raw
console.* logs, raw hex colors in src/client, missing business PR
fields (Use-case / User-journey / Value and impact). Changing a
standard is a config edit, never gate code. checks/
check_ac_standards.py is a thin dispatch to failures() here; (aa) is the duplicate-home
census (#8985); (ab) is the gateway ban, hence (ac).
"""

import datetime
import json
import re
import subprocess
from typing import Any, Dict, List, Set


def _standards_glob_regex(pattern: str) -> str:
    return (
        "^"
        + re.escape(pattern)
        .replace(r"\*\*", r".*")
        .replace(r"\*", r"[^/]*")
        .replace(r"\?", r"[^/]")
        + "$"
    )


def failures(
    merge_base: str, head: str, body: str, check_body_fields: bool
) -> List[str]:
    """Check (ac): standards allow/block, trusted-base, diff-scoped.

    Config: config/full-verification.json `standards` from the
    trusted base tree; head is only the bootstrap fallback before
    the block lands on main (like (o)/(w)), so a PR cannot weaken
    its own gate once the block exists on base. No block anywhere
    means the check is not yet adopted and passes.
    """
    standards = None
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/full-verification.json"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace",
        )
        if proc.returncode != 0:
            continue
        try:
            data = json.loads(proc.stdout)
        except Exception:
            return [
                "(ac) standards: config/full-verification.json at "
                f"{ref} is not valid JSON — fix the config, the "
                "gate fails closed"
            ]
        if isinstance(data.get("standards"), dict):
            standards = data["standards"]
            break
    if standards is None:
        return []
    failures: List[str] = []
    today = datetime.date.today()

    # Allow validation first: expired/malformed allows fail closed
    # whether or not any added line relies on them, so a waiver can
    # never silently outlive its review date.
    allows: List[Dict[str, Any]] = []
    for entry in standards.get("allow") or []:
        if not isinstance(entry, dict):
            failures.append(
                "(ac) standards allow: entry is not an object with "
                "id/rules/paths/reason/expires — fix "
                "config/full-verification.json standards.allow"
            )
            continue
        allow_id = entry.get("id") or "<unnamed>"
        missing = [
            key for key in ("id", "rules", "paths", "reason", "expires")
            if not entry.get(key)
        ]
        if missing:
            failures.append(
                f"(ac) standards allow '{allow_id}': missing "
                f"{', '.join(missing)} — every allow names the rule "
                "ids and path globs it exempts, a reason, and an "
                "expires date (block wins over a blanket allow)"
            )
            continue
        try:
            expires = datetime.date.fromisoformat(str(entry["expires"]))
        except ValueError:
            failures.append(
                f"(ac) standards allow '{allow_id}': expires "
                f"'{entry['expires']}' is not a YYYY-MM-DD date"
            )
            continue
        if expires < today:
            failures.append(
                f"(ac) standards allow '{allow_id}' expired "
                f"{expires.isoformat()} — renew it in "
                "config/full-verification.json standards.allow "
                "with a fresh reason/date or remove the waiver "
                "and fix the code"
            )
            continue
        allows.append(entry)

    def exempt(rule_id: str, path: str) -> bool:
        # Block wins: only an unexpired allow naming this exact
        # rule id and a matching path glob exempts the line.
        for entry in allows:
            if rule_id not in (entry.get("rules") or []):
                continue
            if any(
                re.match(_standards_glob_regex(str(glob)), path)
                for glob in entry.get("paths") or []
            ):
                return True
        return False

    rules: List[Dict[str, Any]] = []
    for rule in standards.get("block") or []:
        if not isinstance(rule, dict) or not rule.get("id") \
                or not rule.get("pattern") or not rule.get("paths"):
            failures.append(
                "(ac) standards block: every rule names id, "
                "pattern, and paths in config/full-verification.json "
                "standards.block"
            )
            continue
        try:
            re.compile(str(rule["pattern"]))
        except re.error as exc:
            failures.append(
                f"(ac) standards block '{rule['id']}': pattern "
                f"does not compile ({exc})"
            )
            continue
        rules.append(rule)

    diff_text = subprocess.run(
        ["git", "diff", "--unified=0", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout
    current_path = None
    reported: Set[Any] = set()
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            target = line[4:].strip()
            current_path = target[2:] if target.startswith("b/") else target
            continue
        if not line.startswith("+") or line.startswith("+++"):
            continue
        if current_path is None or current_path == "/dev/null":
            continue
        if current_path.startswith("archive/") \
                or ".deprecated." in current_path:
            continue
        added = line[1:]
        for rule in rules:
            if not any(
                re.match(_standards_glob_regex(str(glob)), current_path)
                for glob in rule.get("paths") or []
            ):
                continue
            if not re.search(str(rule["pattern"]), added):
                continue
            if exempt(str(rule["id"]), current_path):
                continue
            key = (rule["id"], current_path)
            if key in reported:
                continue
            reported.add(key)
            failures.append(
                f"(ac) standards [{rule['id']}]: {current_path} "
                f"added line violates the standard — "
                f"{rule.get('message') or rule['id']} "
                "(config/full-verification.json standards; "
                "diff-scoped, block wins over any blanket allow)"
            )

    if check_body_fields:
        for field_entry in standards.get("requiredBodyFields") or []:
            if not isinstance(field_entry, dict) \
                    or not field_entry.get("field"):
                failures.append(
                    "(ac) standards requiredBodyFields: every "
                    "entry names a field in "
                    "config/full-verification.json"
                )
                continue
            field = str(field_entry["field"])
            match = re.search(
                r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
                + re.escape(field) + r"\s*:\s*(\S.*)$",
                body,
            )
            value = match.group(1).strip() if match else ""
            if not value or value.startswith("<"):
                failures.append(
                    f"(ac) standards: PR body has no '{field}:' "
                    f"line with a value — "
                    f"{field_entry.get('message') or field} "
                    "(gitops §9 business fields; presence only)"
                )
    return failures
