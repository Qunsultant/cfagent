#!/usr/bin/env python3
"""PR-closure entrypoint (#3437/#8112/#8758 slice 1).

One typed, parameterized entrypoint for the whole closure path;
pr-closed.yml is thin (trigger + permissions + env + one call):

    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure <target> [--base REF]
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --parse-supersedes FILE
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --parse-successor-refs FILE
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --parse-joint-successors FILE
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --successor-proof BUNDLE
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure --closure-disposition BUNDLE
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure bundle OLD SUCC[,SUCC] OUT
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure classify < payload.json
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure watchdog --pr N ...
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure label-superseded --pr N
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure close-superseded --pr N
    PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure preview --pr OLD  # post audit bundle, close nothing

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
from pr_closure.diff import check_unmerged_diff
from pr_closure.disposition import verify_closure_disposition
from pr_closure.parsers import (
    parse_harvest_refs,
    parse_joint_successors,
    parse_successor_refs,
    parse_supersedes,
)
from pr_closure.proof import verify_successor_proof
from pr_closure.proof_markdown import proof_markdown
from pr_closure.workflow_close import (
    CloseArgs,
    LabelArgs,
    run_close_superseded,
    run_label_superseded,
)
from pr_closure.workflow_preview import PreviewArgs, run_preview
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
    "preview": _preview_main,
    "sweep": _sweep_main,
}


def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in _SUBCOMMANDS:
        return _SUBCOMMANDS[argv[0]](argv[1:])
    return _legacy_main(argv)


def _legacy_main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify whether a branch or PR can be safely closed as superseded without work loss."
    )
    parser.add_argument(
        "target",
        nargs="?",
        default="",
        help="Branch name, commit SHA, or PR number to evaluate",
    )
    parser.add_argument(
        "--parse-supersedes",
        metavar="BODY_FILE",
        help="Print old PR numbers declared by `Supersedes #<old>` lines, one per line",
    )
    parser.add_argument(
        "--parse-successor-refs",
        metavar="TEXT_FILE",
        help="Print successor PR numbers named by an old PR body/comments file, one per line",
    )
    parser.add_argument(
        "--parse-joint-successors",
        metavar="TEXT_FILE",
        help="Print joint successor PR numbers from Joint-Successors declarations, one per line",
    )
    parser.add_argument(
        "--parse-harvest-refs",
        metavar="TEXT_FILE",
        help="Print harvest issue numbers from Harvested:/Residue: lines, one per line",
    )
    parser.add_argument(
        "--successor-proof",
        metavar="BUNDLE_JSON",
        help="Verify a successor-proof bundle JSON file (see module docstring)",
    )
    parser.add_argument(
        "--closure-disposition",
        metavar="BUNDLE_JSON",
        help="Verify a rejected-work closure-disposition bundle JSON file",
    )
    parser.add_argument(
        "--proof-markdown",
        action="store_true",
        help="With --successor-proof, print the proof bundle comment instead of JSON",
    )
    parser.add_argument("--base", default="origin/main", help="Base branch (default: origin/main)")
    parser.add_argument(
        "--ignore-changelog",
        action="store_true",
        help="Ignore unmerged changelog fragments under changelog.d/ if issue was merged",
    )
    parser.add_argument(
        "--allow-override",
        action="store_true",
        help="Emergency override (logs a warning instead of failing)",
    )
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON result")
    parser.add_argument(
        "--head-ref",
        default="",
        help="Head branch name for a SHA target (e.g. the watchdog's "
        "github.event.pull_request.head.ref); included in issue extraction. "
        "Empty (workflow_dispatch runs) is ignored.",
    )

    args = parser.parse_args(argv)

    if args.parse_supersedes:
        with open(args.parse_supersedes, encoding="utf-8") as handle:
            for number in parse_supersedes(handle.read()):
                print(number)
        return 0

    if args.parse_successor_refs:
        with open(args.parse_successor_refs, encoding="utf-8") as handle:
            for number in parse_successor_refs(handle.read()):
                print(number)
        return 0

    if args.parse_joint_successors:
        with open(args.parse_joint_successors, encoding="utf-8") as handle:
            for number in parse_joint_successors(handle.read()):
                print(number)
        return 0

    if args.parse_harvest_refs:
        with open(args.parse_harvest_refs, encoding="utf-8") as handle:
            for number in parse_harvest_refs(handle.read()):
                print(number)
        return 0

    if args.closure_disposition:
        with open(args.closure_disposition, encoding="utf-8") as handle:
            result = verify_closure_disposition(json.load(handle))
        print(json.dumps(result, indent=2))
        return 0 if result["safe_to_close"] else 1

    if args.successor_proof:
        with open(args.successor_proof, encoding="utf-8") as handle:
            result = verify_successor_proof(json.load(handle))
        if args.proof_markdown:
            print(proof_markdown(result))
        else:
            print(json.dumps(result, indent=2))
        return 0 if result["safe_to_close"] else 1

    if not args.target:
        parser.error("target is required unless --parse-supersedes/--successor-proof is given")

    safe, changes, msg = check_unmerged_diff(
        target=args.target,
        base=args.base,
        ignore_changelog=args.ignore_changelog,
        head_ref=args.head_ref,
    )

    if args.json:
        payload = {
            "target": args.target,
            "base": args.base,
            "safe_to_close": safe,
            "changed_files_count": len(changes),
            "changed_files": changes,
            "message": msg,
        }
        print(json.dumps(payload, indent=2))
        return 0 if (safe or args.allow_override) else 1

    if safe:
        print(f"VERIFY-PR-CLOSURE OK: {msg}")
        return 0
    else:
        if args.allow_override:
            print(f"VERIFY-PR-CLOSURE OVERRIDE WARNING:\n{msg}")
            return 0
        print(f"VERIFY-PR-CLOSURE FAILED:\n{msg}", file=sys.stderr)
        return 1



if __name__ == "__main__":
    sys.exit(main())
