"""Policy Gate check (ab) — ONE owner mechanism (#9007 + #9037).

Exactly one (ab): review from ALL relevant owners, owner
consultation on capability-touching diffs, and no data migration
(legacy tables/transforms, INSERT..SELECT from legacy) — the
#9037 owner-consultation check is consolidated here, never a
second (ab) check.

Owner correction, evolved 2026-12-29: gate built but OFF by
default — paths, roster and evidence enforcement are all
disabled until MANUAL_APPROVAL_ENABLED is turned on in the one
definition (config only). Automatic generated proof is the
default. When enabled, manual approval is must-have only:
security/auth, workflows/CI gate, payments, live execution,
and destructive/data-loss schema changes in the owning
capability (schema belongs to each capability; additive schema
is automatic, never blanket-sensitive). The
domain registry is the one
definition in src/supra/supraops/generation/reviewOwners.ts,
generated to config/ci/owner-reviews.json; this check reads that
artifact from the trusted tree (package-relative in the trusted
extraction, else `git show <base>:...`) so a PR cannot rewrite
its own reviewer list.

Rules, fail closed throughout:
- non-sensitive touched domains need no manual approval;
- sensitive touched domains need a latest-state APPROVED review
  from the domain owner or a duty-roster approver, on the
  current head commit (a stale-commit approval does not count);
- the PR author never approves, including via the roster;
- a latest CHANGES_REQUESTED fails; DISMISSED is not an approval;
- a touched domain whose lane has no registered account fails,
  naming the lane that must register in reviewOwners.ts;
- a shared account's approval counts only when the approver is
  not the PR author AND the review body carries the lane hashtag
  (#<lane>), so one shared approval cannot cover every domain;
- an approval click alone is not a review (owner 2026-12-29):
  the approving review body must carry substance evidence — a
  `Review domain: <domain>` line naming the domain approved and
  one `pass — <evidence>` line each for Conforming, Converging,
  Optimizing, Mission and Values, with real evidence text, not a
  placeholder. A dimension that does not pass is a
  CHANGES_REQUESTED review, never an approval with a fail line.

No PR context (local run, replay fixtures) skips. PR context with
an unfetchable review list fails closed. PR_REVIEWS_JSON overrides
the fetch for deterministic tests.
"""
from __future__ import annotations

import fnmatch
import re
import json
import os
import subprocess
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..context import PolicyContext

REGISTRY_PATH = "config/ci/owner-reviews.json"
DECISIVE_STATES = {"APPROVED", "CHANGES_REQUESTED", "DISMISSED"}


def load_registry(ctx: PolicyContext) -> Optional[Dict[str, Any]]:
    """Registry record from the trusted tree, or None if absent."""
    # checks/<module> -> policy_gate -> verify -> supraops -> scripts
    # -> tree root (the trusted extraction root in CI, repo root local).
    trusted = Path(__file__).resolve().parents[5] / REGISTRY_PATH
    if trusted.exists():
        try:
            return json.loads(trusted.read_text(encoding="utf-8"))
        except Exception:
            return None
    res = subprocess.run(
        ["git", "show", f"{ctx.base}:{REGISTRY_PATH}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if res.returncode == 0:
        try:
            return json.loads(res.stdout)
        except Exception:
            return None
    return None


def touched_domains(
    domains: List[Dict[str, Any]], touched_files: List[str]
) -> List[Dict[str, Any]]:
    """Every domain owning at least one touched file (fnmatch)."""
    hit = []
    for domain in domains:
        patterns = domain.get("paths") or []
        if any(
            fnmatch.fnmatch(path, pattern)
            for path in touched_files
            for pattern in patterns
        ):
            hit.append(domain)
    return hit


def fetch_reviews(pr_number: int) -> Optional[List[Dict[str, Any]]]:
    """PR reviews via gh api --paginate, or None on any failure."""
    override = os.environ.get("PR_REVIEWS_JSON")
    if override:
        try:
            parsed = json.loads(override)
            return parsed if isinstance(parsed, list) else None
        except Exception:
            return None
    repo = os.environ.get("GITHUB_REPOSITORY") or ""
    if not repo:
        return None
    res = subprocess.run(
        ["gh", "api", f"repos/{repo}/pulls/{pr_number}/reviews", "--paginate"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if res.returncode != 0:
        return None
    # --paginate concatenates one JSON array per page.
    reviews: List[Dict[str, Any]] = []
    decoder = json.JSONDecoder()
    text = res.stdout.strip()
    while text:
        try:
            page, end = decoder.raw_decode(text)
        except Exception:
            return None
        if not isinstance(page, list):
            return None
        reviews.extend(page)
        text = text[end:].strip()
    return reviews


def _login(review: Dict[str, Any]) -> str:
    return ((review.get("user") or {}).get("login") or "").lower()


# Owner 2026-12-29: review must evidence the work is conforming,
# converging, optimizing, advancing SupraLab's mission and aligned
# with its values. The gate verifies the evidence exists and is
# structured; the named reviewer is accountable for its truth.
SUBSTANCE_DIMENSIONS = (
    "Conforming",
    "Converging",
    "Optimizing",
    "Mission",
    "Values",
)
_PLACEHOLDER_EVIDENCE = {
    "ok", "okay", "yes", "none", "n/a", "na", "lgtm", "approved",
    "approve", "pass", "passed", "fine", "good", "done", "checked",
    "reviewed", "looks good", "no issues", "tbd", "todo", "x", "-",
}
_MIN_EVIDENCE_CHARS = 12


def substance_failures(domain_name: str, body: str) -> List[str]:
    """Structured review-substance evidence required in the body."""
    failures: List[str] = []
    if not re.search(
        rf"(?im)^\s*Review domain:\s*{re.escape(domain_name)}\s*$", body
    ):
        failures.append(
            f"(ab) review substance: approval for domain {domain_name} "
            f"has no 'Review domain: {domain_name}' line — an approval "
            "click without a named-domain verdict is not a review"
        )
    for dimension in SUBSTANCE_DIMENSIONS:
        match = re.search(
            rf"(?im)^\s*{dimension}:\s*pass\s*[—–-]\s*(.+?)\s*$", body
        )
        if not match:
            failures.append(
                f"(ab) review substance: domain {domain_name} approval "
                f"has no '{dimension}: pass — <evidence>' line; a "
                "dimension that does not pass requires "
                "CHANGES_REQUESTED, not approval"
            )
            continue
        evidence = match.group(1).strip().strip(".").lower()
        if (
            len(evidence) < _MIN_EVIDENCE_CHARS
            or evidence in _PLACEHOLDER_EVIDENCE
        ):
            failures.append(
                f"(ab) review substance: domain {domain_name} "
                f"'{dimension}:' evidence is a placeholder "
                f"({match.group(1).strip()!r}) — name what was checked "
                "and what it showed"
            )
    return failures


def duty_roster_lanes(
    duty_roster: Optional[Dict[str, Any]], today: Optional[date] = None
) -> List[str]:
    """Lead, co-lead 1, co-lead 2 for today from the one roster."""
    if not duty_roster:
        return []
    sequence = duty_roster.get("sequence") or []
    if not sequence:
        return []
    try:
        anchor = date.fromisoformat(duty_roster.get("anchorDate") or "")
    except ValueError:
        return []
    day = today or date.today()
    offset = (day - anchor).days % len(sequence)
    return [sequence[(offset + i) % len(sequence)] for i in range(3)]


def evaluate_owner_reviews(
    domains: List[Dict[str, Any]],
    reviews: List[Dict[str, Any]],
    pr_author: str,
    head_sha: str,
    touched_files: Optional[List[str]] = None,
    duty_roster: Optional[Dict[str, Any]] = None,
    today: Optional[date] = None,
    extra_sensitive: Optional[Dict[str, List[str]]] = None,
) -> List[str]:
    """Sensitive-only manual approval; automatic proof otherwise.

    `domains` is the full registry (roster lane -> account lookup
    needs every lane); touched domains are derived here.
    """
    failures: List[str] = []
    author = (pr_author or "").lower()
    touched = touched_files or []
    lane_account = {
        d.get("lane"): d.get("account") for d in domains if d.get("account")
    }
    roster_accounts = [
        lane_account[lane]
        for lane in duty_roster_lanes(duty_roster, today)
        if lane_account.get(lane)
    ]
    for domain in touched_domains(domains, touched):
        name, lane, account = domain["domain"], domain["lane"], domain.get("account")
        sensitive = [
            path for path in touched
            if any(fnmatch.fnmatch(path, pattern)
                   for pattern in (domain.get("sensitivePaths") or []))
        ] + list((extra_sensitive or {}).get(name) or [])
        if not sensitive:
            continue  # automatic generated proof; no manual approval
        eligible = []
        for candidate in [account, *roster_accounts]:
            if candidate and candidate.lower() != author \
                    and candidate.lower() not in [e.lower() for e in eligible]:
                eligible.append(candidate)
        if not eligible:
            failures.append(
                f"(ab) owner reviews: sensitive domain {name} ({lane}) "
                f"touched ({', '.join(sensitive)}) but no eligible "
                "approver — domain owner and duty roster are the author "
                "or unregistered (fail closed)"
            )
            continue
        decisive = [
            review for review in reviews
            if _login(review) in [e.lower() for e in eligible]
            and (review.get("state") or "").upper() in DECISIVE_STATES
        ]
        latest = decisive[-1] if decisive else None
        if latest is None or (latest.get("state") or "").upper() != "APPROVED":
            state = (latest.get("state") or "none").upper() if latest else "none"
            failures.append(
                f"(ab) owner reviews: sensitive domain {name} ({lane}) "
                f"touched ({', '.join(sensitive)}) needs an APPROVED "
                f"review on the current head from domain owner or duty "
                f"roster ({', '.join('@' + e for e in eligible)}); "
                f"latest decisive state is {state}"
            )
            continue
        if (latest.get("commit_id") or "") != head_sha:
            failures.append(
                f"(ab) owner reviews: sensitive domain {name} ({lane}) "
                f"approval is stale — reviewed "
                f"{(latest.get('commit_id') or '?')[:12]}, head is "
                f"{head_sha[:12]}; re-review the current head"
            )
            continue
        failures.extend(substance_failures(name, latest.get("body") or ""))
        if domain.get("sharedAccount") and _login(latest) == (account or "").lower():
            body = latest.get("body") or ""
            if f"#{lane}".lower() not in body.lower():
                failures.append(
                    f"(ab) owner reviews: domain {name} ({lane}) uses shared "
                    f"account @{account}; the approval must carry the lane "
                    f"hashtag #{lane} in the review body"
                )
    return failures


_CAPABILITY_PATH = re.compile(r"^src/supra/([a-z0-9]+)/")
_INTRUDER_PATTERNS = [
    (re.compile(r"(?i)CREATE TABLE[^;\n]*_legacy\b"), "legacy table creation"),
    (re.compile(r"(?i)RENAME TO[^;\n]*_legacy\b"), "legacy table rename"),
    (re.compile(r"legacySeed" r"Transforms|LEGACY_" r"TRANSFORMS|runLegacySeed" r"Transforms"),
     "legacy transform"),
    (re.compile(r"(?i)INSERT( OR [A-Z]+)? INTO [^;\n]*\bSELECT\b[^;\n]*_legacy\b"),
     "INSERT..SELECT data migration from legacy table"),
]
_EXEMPT = (
    "scripts/supraops/verify/policy_gate/checks/check_ab_owner_reviews.py",
    "scripts/supraops/verify/policy_gate/registry.py",
)


_SCHEMA_PATH = re.compile(
    r"(?i)(drizzleschema|schema|migration|drizzle/.*\.sql$|\.sql$)"
)
_DESTRUCTIVE_SCHEMA = re.compile(
    r"(?i)\b(DROP\s+(TABLE|COLUMN|INDEX)|ALTER\s+TABLE[^;\n]*\bDROP\b|"
    r"TRUNCATE|DELETE\s+FROM|RENAME\s+(TABLE|COLUMN)|"
    r"ALTER\s+COLUMN[^;\n]*\bTYPE\b|dropTable|dropColumn|renameTable|renameColumn)\b"
)


def destructive_schema_sensitive(ctx: PolicyContext, domains):
    """Destructive schema only, mapped to owning capability domain.

    Additive schema (CREATE TABLE / ADD COLUMN / new table) is
    automatic proof. Schema belongs to each capability, so the
    domain is the one claiming the touched capability; the
    central drizzle schema maps to the data domain.
    """
    try:
        diff = subprocess.run(
            ["git", "diff", f"{ctx.base}...{ctx.head}"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            check=True,
        ).stdout
    except Exception:
        return {}
    cap_domain = {}
    for d in domains:
        for cap in d.get("capabilities") or []:
            cap_domain[cap] = d["domain"]
    out: Dict[str, List[str]] = {}
    current = ""
    for line in diff.splitlines():
        if line.startswith("+++ b/"):
            current = line[6:]
        elif line.startswith("+") and not line.startswith("+++"):
            if not _SCHEMA_PATH.search(current):
                continue
            if not _DESTRUCTIVE_SCHEMA.search(line[1:]):
                continue
            m = _CAPABILITY_PATH.match(current)
            domain = cap_domain.get(m.group(1)) if m else "data"
            if domain and current not in out.setdefault(domain, []):
                out[domain].append(current)
    return out


def consultation_failures(ctx: PolicyContext) -> List[str]:
    """#9037 duties: owner consultation + no data migration."""
    failures: List[str] = []
    if ctx.is_pure_docs:
        return failures
    capabilities = sorted(
        {m.group(1) for f in ctx.touched_files if (m := _CAPABILITY_PATH.match(f))}
    )
    if capabilities and not ctx.diff_only:
        owning = re.search(r"(?im)^Owning capability:\s*(.+)$", ctx.body)
        if not owning:
            failures.append(
                "(ab) owner consultation: capability-touching diff "
                f"({', '.join(capabilities)}) has no 'Owning capability:' line"
            )
        elif not any(c in owning.group(1).lower() for c in capabilities):
            failures.append(
                "(ab) owner consultation: 'Owning capability:' does not name "
                f"a touched capability ({', '.join(capabilities)})"
            )
        consultation = re.search(r"(?im)^Owner consultation:\s*(.+)$", ctx.body)
        if not consultation or not re.search(r"#\d+|\d{4}-\d{2}-\d{2}", consultation.group(1)):
            failures.append(
                "(ab) owner consultation: no 'Owner consultation:' reference "
                "(issue number or date) — capability changes require prior "
                "owner consultation"
            )
    try:
        diff = subprocess.run(
            ["git", "diff", f"{ctx.base}...{ctx.head}", "--", "src", "scripts"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            check=True,
        ).stdout
    except Exception:
        return failures
    current = ""
    for line in diff.splitlines():
        if line.startswith("+++ b/"):
            current = line[6:]
        elif line.startswith("+") and not line.startswith("+++"):
            if current in _EXEMPT or current.startswith("archive/"):
                continue
            for pattern, name in _INTRUDER_PATTERNS:
                if pattern.search(line[1:]):
                    failures.append(
                        f"(ab) no data migration: {name} introduced in {current} "
                        "— canonical seed only, history restarts"
                    )
                    break
    return failures


def check(
    ctx: PolicyContext,
    registry: Optional[Any] = None,
    reviews: Optional[List[Dict[str, Any]]] = None,
) -> List[str]:
    failures = consultation_failures(ctx)
    if os.environ.get("GITHUB_EVENT_NAME") == "merge_group":
        # Approvals bind the PR head and were required before queue
        # enrollment; the queue merge commit can never match them.
        return failures
    if ctx.pr_number is None:
        return failures  # local / replay: consultation only, no reviews
    record = registry if registry is not None else load_registry(ctx)
    if isinstance(record, list):  # test fixtures: bare domain list
        record = {"domains": record, "dutyRoster": None}
    if record is None:
        return failures + [
            "(ab) owner reviews: config/ci/owner-reviews.json missing or "
            "unreadable in the trusted tree — fail closed"
        ]
    if os.environ.get("POLICY_GATE_MANUAL_APPROVAL") != "1":
        if record.get("manualApprovalEnabled") is False:
            return failures  # gate built, OFF by default (owner 2026-12-29)
        if "manualApprovalEnabled" not in record:
            # Bootstrap: base predates the switch; explicit OFF in
            # head applies the owner default. A base with the gate
            # ON cannot be self-disabled by a PR flipping it off.
            head_record = None
            res = subprocess.run(
                ["git", "show", f"{ctx.head}:{REGISTRY_PATH}"],
                capture_output=True, text=True, encoding="utf-8",
                errors="replace",
            )
            if res.returncode == 0:
                try:
                    head_record = json.loads(res.stdout)
                except Exception:
                    head_record = None
            if isinstance(head_record, dict) and \
                    head_record.get("manualApprovalEnabled") is False:
                return failures
    domains = record.get("domains") or []
    extra_sensitive = destructive_schema_sensitive(ctx, domains)
    hit = touched_domains(domains, ctx.touched_files)
    sensitive_hit = [
        d for d in hit
        if any(fnmatch.fnmatch(path, pattern)
               for path in ctx.touched_files
               for pattern in (d.get("sensitivePaths") or []))
        or extra_sensitive.get(d["domain"])
    ]
    if not sensitive_hit:
        return failures  # automatic proof; no manual approval owed
    fetched = reviews if reviews is not None else fetch_reviews(ctx.pr_number)
    if fetched is None:
        return failures + [
            f"(ab) owner reviews: could not fetch reviews for PR "
            f"#{ctx.pr_number} — fail closed"
        ]
    head_sha = subprocess.run(
        ["git", "rev-parse", "--verify", f"{ctx.head}^{{commit}}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout.strip() or ctx.head
    return failures + evaluate_owner_reviews(
        domains, fetched, ctx.pr_author, head_sha,
        touched_files=ctx.touched_files,
        duty_roster=record.get("dutyRoster"),
        extra_sensitive=extra_sensitive,
    )
