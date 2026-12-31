"""Policy Gate check (ae) — security/invariant checks (CEO assignment).

Config: config/ci/security-invariants.json (no literals here).
Rules on added lines / touched paths:
1. No deterministic DO/agent logic (DurableObject/Agent class/SessionStore).
2. Provider/broker code only in owning capability homes.
3. No hardcoded thresholds outside config.
4. No vendor names outside technical home/config.
5. Sensitive paths require Sensitive-path proof line in PR body.
"""
import json
import re
import subprocess
from pathlib import Path
from typing import Dict, List

from ..context import PolicyContext, repo_root


def load_config(root=None):
    p = Path(root or repo_root()) / "config/ci/security-invariants.json"
    return json.loads(p.read_text())


def _allowed(path, prefixes):
    return any(path.startswith(p) for p in prefixes)


def evaluate(added: Dict[str, List[str]], body: str, cfg) -> List[str]:
    if not cfg.get("enabled"):
        return []
    failures = []
    do_res = [re.compile(p) for p in cfg["deterministicDoPatterns"]]
    thr_re = re.compile(cfg["hardcodedThresholdPattern"])
    pb_re = re.compile(cfg["providerBrokerPattern"], re.I)
    for path, lines in sorted(added.items()):
        text = "\n".join(lines)
        if not _allowed(path, cfg["deterministicDoAllowedPrefixes"]):
            for r in do_res:
                if r.search(text):
                    failures.append(f"(ae) deterministic DO/agent logic in {path}: {r.pattern} — deterministic work never runs in a Durable Object/agent")
        if pb_re.search(path) and not _allowed(path, cfg["providerBrokerAllowedPrefixes"]):
            failures.append(f"(ae) provider/broker code outside owning capability home: {path}")
        if not _allowed(path, cfg["hardcodedThresholdAllowedPrefixes"]) and thr_re.search(text):
            failures.append(f"(ae) hardcoded threshold in {path} — externalize to config")
        if not _allowed(path, cfg["vendorAllowedPrefixes"]):
            for v in cfg["vendorNames"]:
                if re.search(rf"\b{v}\b", text, re.I):
                    failures.append(f"(ae) vendor name '{v}' in {path} outside technical home")
    if cfg.get("dashboardLine") and cfg["dashboardLine"] not in (body or ""):
        failures.append(f"(ae) PR body missing generated '{cfg['dashboardLine']}' line — dashboard information is generated per PR (docs/agents/dashboard-generation.md)")
    sensitive = [p for p in added if _allowed(p, cfg["sensitivePathPrefixes"])]
    if sensitive and cfg["sensitiveProofLine"] not in (body or ""):
        failures.append(f"(ae) sensitive paths touched ({', '.join(sorted(sensitive)[:5])}) without '{cfg['sensitiveProofLine']}' proof line in PR body")
    return failures


def check(ctx: PolicyContext) -> List[str]:
    try:
        cfg = load_config()
    except Exception as e:
        return [f"(ae) security-invariants config unreadable, failing closed: {e}"]
    added: Dict[str, List[str]] = {}
    base = ctx.merge_base or ctx.base
    for path in ctx.touched_files:
        try:
            out = subprocess.run(
                ["git", "diff", "--unified=0", f"{base}...{ctx.head}", "--", path],
                capture_output=True, text=True, errors="replace", check=True,
            ).stdout
        except Exception:
            out = ""
        added[path] = [l[1:] for l in out.splitlines() if l.startswith("+") and not l.startswith("+++")]
    return evaluate(added, ctx.body, cfg)
