"""Policy Gate check (s) — extracted verbatim from policy_gate.py (#8758 slice 3).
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

def _wrangler_do_surface(ref: str) -> Optional[Dict[str, Any]]:
    """Parse wrangler.jsonc at ref: DO bindings + migration classes."""
    try:
        text = subprocess.run(
            ["git", "show", f"{ref}:wrangler.jsonc"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
    except Exception:
        return None
    # Strip JSONC comments (line + block), preserving strings.
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"(?m)^\s*//.*$", "", text)
    text = re.sub(r"(?m)([\[\{\,])\s*//.*$", r"\1", text)
    try:
        config = json.loads(re.sub(r",\s*([\]\}])", r"\1", text))
    except Exception:
        return None
    bindings = (config.get("durable_objects") or {}).get("bindings") or []
    migrations = config.get("migrations") or []
    return {
        "names": {b.get("name") for b in bindings if isinstance(b, dict)},
        "classes": {b.get("class_name") for b in bindings if isinstance(b, dict)},
        "tags": {m.get("tag") for m in migrations if isinstance(m, dict)},
        "new_classes": {
            cls
            for m in migrations if isinstance(m, dict)
            for cls in (m.get("new_sqlite_classes") or []) + (m.get("new_classes") or [])
        },
        "migrations": migrations,
    }


def _do_growth_failures(merge_base: str, head: str) -> List[str]:
    """Check (s): DO bindings/classes only ever shrink (#8477)."""
    base = _wrangler_do_surface(merge_base)
    current = _wrangler_do_surface(head)
    if base is None or current is None:
        return []  # wrangler absent/unparseable: other checks own it
    failures: List[str] = []
    for name in sorted(current["names"] - base["names"]):
        failures.append(
            f"(s) DO growth ratchet: new Durable Object binding {name} "
            "— DO bindings only shrink (#8477); use Worker/D1/R2"
        )
    for cls in sorted(current["classes"] - base["classes"]):
        failures.append(
            f"(s) DO growth ratchet: new Durable Object class {cls} "
            "bound in wrangler.jsonc — DO classes only shrink (#8477)"
        )
    for migration in current["migrations"]:
        if not isinstance(migration, dict):
            continue
        if migration.get("tag") in base["tags"]:
            continue
        added = (migration.get("new_sqlite_classes") or []) + (
            migration.get("new_classes") or []
        )
        for cls in added:
            failures.append(
                f"(s) DO growth ratchet: migration {migration.get('tag')} "
                f"adds new DO class {cls} — new_sqlite_classes/new_classes "
                "are closed (#8477)"
            )
    return failures




def check(ctx: PolicyContext) -> List[str]:
    base, head, title, body, labels = ctx.base, ctx.head, ctx.title, ctx.body, ctx.labels
    text = full_body = body
    touched_files, is_pure_docs, merge_base = ctx.touched_files, ctx.is_pure_docs, ctx.merge_base
    diff_only, skip_stale_base = ctx.diff_only, ctx.skip_stale_base
    failures: List[str] = []
    if not is_pure_docs:
        try:
            failures.extend(_do_growth_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(s) DO growth ratchet verification error: {e}")
    return failures
