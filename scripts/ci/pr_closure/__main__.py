#!/usr/bin/env python3
"""PR-closure entrypoint (#3437/#8112/#8758 slice 1).

One typed, parameterized entrypoint for the whole closure path;
pr-closed.yml is thin (trigger + permissions + env + one call):

    PYTHONPATH=scripts/ci python3 -m pr_closure <target> [--base REF]
    PYTHONPATH=scripts/ci python3 -m pr_closure --parse-supersedes FILE
    PYTHONPATH=scripts/ci python3 -m pr_closure --parse-successor-refs FILE
    PYTHONPATH=scripts/ci python3 -m pr_closure --parse-joint-successors FILE
    PYTHONPATH=scripts/ci python3 -m pr_closure --successor-proof BUNDLE
    PYTHONPATH=scripts/ci python3 -m pr_closure --closure-disposition BUNDLE
    PYTHONPATH=scripts/ci python3 -m pr_closure bundle OLD SUCC[,SUCC] OUT
    PYTHONPATH=scripts/ci python3 -m pr_closure classify < payload.json
    PYTHONPATH=scripts/ci python3 -m pr_closure watchdog --pr N ...
    PYTHONPATH=scripts/ci python3 -m pr_closure label-superseded --pr N
    PYTHONPATH=scripts/ci python3 -m pr_closure close-superseded --pr N
    PYTHONPATH=scripts/ci python3 -m pr_closure reconcile-superseded --pr OLD
    PYTHONPATH=scripts/ci python3 -m pr_closure preview --pr OLD  # post audit bundle, close nothing

Legacy flags/verdicts are behavior-identical to
verify_pr_closure.py; bundle replaces superseded_proof_bundle.sh;
classify replaces superseded_classify.py's stdin CLI. Policy:
config/ci/pr-closure.json. Workflow args default from the env
the YAML wires (GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, ...).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import List, Optional

from pr_closure.bundle import build_bundle
from pr_closure.classify_delta import classify_delta
from pr_closure.cli_legacy import _legacy_main
from pr_closure.workflow_close import (
    CloseArgs,
    LabelArgs,
    run_close_superseded,
    run_label_superseded,
)
from pr_closure.workflow_preview import PreviewArgs, run_preview
from pr_closure.workflow_reconcile import (
    ReconcileArgs,
    run_reconcile_superseded,
)
from pr_closure.workflow_sweep import SweepArgs, run_sweep
from pr_closure.workflow_watchdog import WatchdogArgs, run_watchdog


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name) or default


def _repo(value: Optional[str]) -> str:
    repo = value or _env("GITHUB_REPOSITORY")
    if not repo:
        raise SystemExit("GITHUB_REPOSITORY is required")
    return repo


def _bundle_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure bundle")
    parser.add_argument("old_pr", type=int)
    parser.add_argument("successors", help="PR or comma-separated PR set")
    parser.add_argument("out")
    parser.add_argument("--repo", default=None)
    args = parser.parse_args(argv)
    successors = [
        int(n) for n in args.successors.split(",") if n.strip()
    ]
    bundle = build_bundle(_repo(args.repo), args.old_pr, successors)
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(bundle, handle, indent=2)
        handle.write("\n")
    return 0


def _classify_main(argv: List[str]) -> int:
    argparse.ArgumentParser(prog="pr_closure classify").parse_args(argv)
    payload = json.load(sys.stdin)
    outcome = classify_delta(
        payload.get("path", ""),
        payload.get("patch", ""),
        payload.get("merge_texts") or [],
        payload.get("base_text", ""),
        tree_paths=payload.get("tree_paths"),
    )
    print(json.dumps(outcome or {}))
    return 0


def _watchdog_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure watchdog")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--pr", type=int,
                        default=int(_env("PR_NUMBER", "0") or 0))
    parser.add_argument("--head-sha", default=_env("HEAD_SHA"))
    parser.add_argument("--head-ref", default=_env("HEAD_REF"))
    parser.add_argument("--is-fork", default=_env("IS_FORK"))
    parser.add_argument("--pr-title", default=_env("PR_TITLE"))
    parser.add_argument("--pr-url", default=_env("PR_URL"))
    args = parser.parse_args(argv)
    return run_watchdog(WatchdogArgs(
        repo=_repo(args.repo), pr_number=args.pr,
        head_sha=args.head_sha, head_ref=args.head_ref,
        is_fork=args.is_fork, pr_title=args.pr_title,
        pr_url=args.pr_url,
    ))


def _label_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure label-superseded")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--pr", type=int,
                        default=int(_env("SUCCESSOR_PR", "0") or 0))
    parser.add_argument("--pr-body", default=_env("PR_BODY"))
    args = parser.parse_args(argv)
    return run_label_superseded(LabelArgs(
        repo=_repo(args.repo), successor_pr=args.pr,
        pr_body=args.pr_body,
    ))


def _close_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure close-superseded")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--pr", type=int,
                        default=int(_env("SUCCESSOR_PR", "0") or 0))
    args = parser.parse_args(argv)
    return run_close_superseded(CloseArgs(
        repo=_repo(args.repo), successor_pr=args.pr,
    ))


def _sweep_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure sweep")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--window-days", type=int, default=0,
                        help="0 = policy enforcement.sweep.window_days")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    return run_sweep(SweepArgs(repo=_repo(args.repo),
                               window_days=args.window_days,
                               dry_run=args.dry_run))


def _reconcile_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(
        prog="pr_closure reconcile-superseded")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--pr", type=int, action="append",
                        default=None,
                        help="declared old PR (repeatable)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    olds = args.pr or [int(_env("OLD_PR", "0") or 0)]
    return run_reconcile_superseded(ReconcileArgs(
        repo=_repo(args.repo),
        old_prs=tuple(n for n in olds if n),
        dry_run=args.dry_run))


def _preview_main(argv: List[str]) -> int:
    parser = argparse.ArgumentParser(prog="pr_closure preview")
    parser.add_argument("--repo", default=None)
    parser.add_argument("--pr", type=int,
                        default=int(_env("OLD_PR", "0") or 0))
    args = parser.parse_args(argv)
    return run_preview(PreviewArgs(repo=_repo(args.repo), old_pr=args.pr))


_SUBCOMMANDS = {
    "bundle": _bundle_main,
    "classify": _classify_main,
    "watchdog": _watchdog_main,
    "label-superseded": _label_main,
    "close-superseded": _close_main,
    "reconcile-superseded": _reconcile_main,
    "preview": _preview_main,
    "sweep": _sweep_main,
}


def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in _SUBCOMMANDS:
        return _SUBCOMMANDS[argv[0]](argv[1:])
    return _legacy_main(argv)


if __name__ == "__main__":
    sys.exit(main())
