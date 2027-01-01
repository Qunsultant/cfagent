"""Policy Gate check (ak) — architecture homes, diff-scoped.

Pre-merge gate (owner 2026-12-30, CEO-aimp sole owner). Check (s)
ratchets the Durable Object count; a new DO could still land when
another retired. Here new DO classes fail outright, SupraRes
adapters fail (SupraRes consumes via SupraTap, owns no adapters),
and provider/broker adapter homes are enforced by source
(externalized name lists): brokers never under providers/, data
providers never under brokers/.
"""
from __future__ import annotations

import re
from typing import List

from ..context import PolicyContext
from .premerge_helpers import (added_lines, body_field, is_archive,
                               is_exempt, name_status, require)


def check(ctx: PolicyContext) -> List[str]:
    block, failures = require(
        ctx, "ak", "durableObjectPattern", "supraresAdapterPrefix",
        "providersPrefix", "brokersPrefix", "brokerNames",
        "providerNames", "archivePrefix", "deprecatedMarker",
        "exemptPathPrefixes", "exemptPathContains",
        "capabilityClassHomes", "classHomeField",
        "classHomePattern", "capabilityPrefix")
    if failures:
        return failures
    do_pattern = block["durableObjectPattern"]
    for path, lines in sorted(added_lines(ctx).items()):
        if is_archive(path, block) or is_exempt(path, block):
            continue
        if any(re.search(do_pattern, line) for line in lines):
            failures.append(
                f"(ak) architecture: {path} adds a Durable Object "
                "class — deterministic work is SupraFlo/stateless, "
                "never a DO; move preserving behavior"
            )
    suprares_prefix = block["supraresAdapterPrefix"]
    providers_prefix = block["providersPrefix"]
    brokers_prefix = block["brokersPrefix"]
    broker_names = [n.lower() for n in block["brokerNames"]]
    provider_names = [n.lower() for n in block["providerNames"]]
    for status, _old, new in name_status(ctx):
        if status not in ("A", "R", "C") or is_archive(new, block):
            continue
        lower = new.lower()
        if new.startswith(suprares_prefix):
            failures.append(
                f"(ak) architecture: {new} adds a SupraRes adapter "
                "— SupraRes consumes via SupraTap and owns no "
                "adapters; the adapter home is SupraTap"
            )
        if new.startswith(providers_prefix) and any(
            name in lower for name in broker_names
        ):
            failures.append(
                f"(ak) architecture: {new} puts a broker under "
                "providers/ — provider vs broker is by SOURCE; "
                "brokers live under supratap/adapters/brokers/"
            )
        if new.startswith(brokers_prefix) and any(
            name in lower for name in provider_names
        ):
            failures.append(
                f"(ak) architecture: {new} puts a data provider "
                "under brokers/ — provider vs broker is by "
                "SOURCE; providers live under "
                "supratap/adapters/providers/"
            )
    # Per-capability generated/custom/hybrid residency: new code
    # outside src/supra/<capability>/generated|custom|hybrid
    # fails; touched code outside class home requires moved or
    # named dedicated conversion slice/dispensation declaration.
    prefix = block["capabilityPrefix"]
    homes = block["capabilityClassHomes"]
    declared = body_field(ctx.body, block["classHomeField"]) \
        if ctx.body else ""
    declared_ok = bool(declared and re.search(
        block["classHomePattern"], declared))
    for status, _old, new in name_status(ctx):
        if status == "D" or is_archive(new, block):
            continue
        if not new.startswith(prefix):
            continue
        parts = new[len(prefix):].split("/")
        if len(parts) < 2 or parts[1] in homes:
            continue
        if status in ("A", "C"):
            failures.append(
                f"(ak) class home: new code {new} is outside "
                "src/supra/<capability>/generated|custom|hybrid "
                "— every capability file is classified generated, "
                "custom, or hybrid in its capability home")
        elif status in ("M", "R") and ctx.body and not declared_ok:
            failures.append(
                f"(ak) class home: touched code {new} is outside "
                "its capability generated/custom/hybrid home "
                "with no 'Class home conversion:' declaration — "
                "move whole touched code consumer-wired and "
                "archive the original, or name the dedicated "
                "conversion slice/dispensation")
    return failures
