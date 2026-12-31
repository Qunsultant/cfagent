"""closed-pr-sweep target: delegate to the one closure verdict core.

The hourly reconciliation sweep lives in pr_closure.workflow_sweep
(mode=sweep, #8921): no label bypass, proof bound to head/main SHA.
This target is only the watchdog cadence/dispatch adapter (#8758
slice 2); it carries no verdict logic of its own.
"""
from __future__ import annotations

from typing import Any, Dict


def run(repo: str, target: Dict[str, Any],
        dry_run: bool = False) -> int:
    from pr_closure.workflow_sweep import SweepArgs, run_sweep

    return run_sweep(SweepArgs(
        repo=repo,
        window_days=int(target["windowDays"]),
        dry_run=dry_run))
