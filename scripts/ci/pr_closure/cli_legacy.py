"""Legacy flag CLI for pr_closure (verify_pr_closure.py surface).

Extracted verbatim from pr_closure.__main__ for the config module-line-bound
cap; __main__ re-exports _legacy_main and `python3 -m pr_closure`
dispatch/flags are unchanged.
"""
import argparse
import json
import sys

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
