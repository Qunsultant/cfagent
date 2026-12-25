#!/usr/bin/env python3
"""Derived manual-vs-generated test census (#8606).

Maps every test file to a capability home: mirrored taxonomy
(tests/supra/<capability>/) is mapped; flat tests/ files are
unmapped manual corpus. Generated = *.generated.* in filename.
No hand list: census derives from the tree, delta named per PR,
manual/unmapped counts only shrink (check (r) ratchet input).
CLI: JSON {total, generated, manual, mapped, unmapped, by_capability}
"""
import json
import subprocess
import sys


def census(paths):
    tests = [p for p in paths if ".test." in p and p.startswith("tests/")]
    generated = [p for p in tests if ".generated." in p]
    mapped = [p for p in tests if p.startswith("tests/supra/")]
    by_capability = {}
    for p in mapped:
        cap = p.split("/")[2]
        entry = by_capability.setdefault(cap, {"generated": 0, "manual": 0})
        entry["generated" if ".generated." in p else "manual"] += 1
    return {
        "total": len(tests),
        "generated": len(generated),
        "manual": len(tests) - len(generated),
        "mapped": len(mapped),
        "unmapped": len(tests) - len(mapped),
        "by_capability": dict(sorted(by_capability.items())),
    }


def main():
    ref = sys.argv[1] if len(sys.argv) > 1 else "HEAD"
    out = subprocess.check_output(
        ["git", "ls-tree", "-r", "--name-only", ref], text=True
    )
    print(json.dumps(census(out.splitlines()), indent=1, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
