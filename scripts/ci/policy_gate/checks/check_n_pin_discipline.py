"""Policy Gate check (n) — extracted verbatim from policy_gate.py (#8758 slice 3).
Behavior-identical: same verdicts and failure messages; see registry.py for order.
"""
import difflib
import json
import os
import posixpath
import re
import subprocess
from typing import Any, Dict, List, Optional, Set

from ..context import PolicyContext

def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    # (n) Pin discipline (suprahub-SW-23): diff-scoped, fail-closed.
    # Scope: added lines in pin/census suites (filename pin|census or
    # registered in config/pin-registry.json at head). Literal counts
    # >=2 and hand-maintained expected lists are change detectors every
    # additive PR must edit (gitops §7 corollary); derive from the one
    # source and assert the invariant instead. 0/1 are invariants
    # (zero outside the home / exactly one home) and pass. A file whose
    # added lines carry a 'pin-source:' marker names its source and is
    # exempt — the marker is reviewable, silence is not. A NEW census
    # suite must show derivation (filesystem/registry/catalogue read);
    # existing suites ratchet on touch via the added-line rules above.
    try:
        registered_pins = set()
        try:
            registry_text = subprocess.run(
                ["git", "show", f"{head}:config/pin-registry.json"],
                capture_output=True, text=True, encoding="utf-8",
                errors="replace", check=True,
            ).stdout
            for entry in json.loads(registry_text).get("entries", []):
                if isinstance(entry, dict) and entry.get("test"):
                    registered_pins.add(entry["test"])
        except Exception:
            pass
        diff_text = subprocess.run(
            ["git", "diff", f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        added_files = set(subprocess.run(
            ["git", "diff", "--name-only", "--diff-filter=A",
             f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout.splitlines())
        literal_count_res = [
            re.compile(r"\.toHaveLength\(\s*(\d+)\s*\)"),
            re.compile(r"\.(?:length|size)\)\s*\.to(?:Be|Equal)\(\s*(\d+)\s*\)"),
            re.compile(r"expect\([^)]*\.(?:length|size)[^)]*\)\s*\.to(?:Be|Equal)\(\s*(\d+)\s*\)"),
        ]
        hand_list_res = [
            re.compile(r"\bconst\s+(?:EXPECTED|ALLOWLIST|KNOWN|REGISTERED)[A-Z0-9_]*\s*(?::[^=]+)?=\s*\["),
            re.compile(r"\.toEqual\(\s*\[(?:\s*[\"'][^\"']*[\"']\s*,){2,}"),
        ]
        derivation_re = re.compile(
            r"readdirSync|readFileSync|glob|pin-registry|catalogue|registry|readdir|walk|scan"
        )
        current_path = None
        current_added: List[str] = []
        pin_chunks = []

        def flush_pin():
            if current_path is not None:
                pin_chunks.append((current_path, list(current_added)))

        for line in diff_text.splitlines():
            if line.startswith("diff --git "):
                flush_pin()
                current_path = None
                current_added = []
                continue
            if line.startswith("+++ "):
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if current_path is not None and line.startswith("+") and not line.startswith("+++"):
                current_added.append(line[1:])
        flush_pin()
        for path, added in pin_chunks:
            is_pin_suite = (
                path.startswith("tests/")
                and path.endswith(".test.ts")
                and (re.search(r"(pin|census)", path) or path in registered_pins)
            )
            if not is_pin_suite:
                continue
            if any("pin-source:" in line for line in added):
                continue
            for line in added:
                for pattern in literal_count_res:
                    match = pattern.search(line)
                    if match and int(match.group(1)) >= ctx.policy["pin_literal_min_count"]:
                        failures.append(
                            f"(n) pin discipline: {path} adds a literal-count pin "
                            f"({line.strip()[:100]}) — derive the size from the "
                            "catalogue/registry/home it describes or assert the "
                            "invariant (suprahub-SW-23, gitops §7); name a fixed "
                            "source with a 'pin-source:' marker if one truly applies"
                        )
                        break
                if any(pattern.search(line) for pattern in hand_list_res):
                    failures.append(
                        f"(n) pin discipline: {path} adds a hand-maintained "
                        f"expected list ({line.strip()[:100]}) — generate the "
                        "expected set from the one source at test time "
                        "(suprahub-SW-23); name a fixed source with a "
                        "'pin-source:' marker if one truly applies"
                    )
            if "census" in path and path in added_files:
                if not any(derivation_re.search(line) for line in added):
                    failures.append(
                        f"(n) pin discipline: new census suite {path} shows no "
                        "derivation (filesystem/registry/catalogue read) — a "
                        "census generates its expected set from the one source, "
                        "never enumerates by hand (suprahub-SW-23)"
                    )
    except Exception as e:
        failures.append(f"(n) pin discipline verification error: {e}")
    return failures
