#!/usr/bin/env python3
# @deprecated superseded-by: scripts/data/rederive-baselines.py
"""SupraOps automate: re-derive shrink-pin baselines from current main.

Gap fill (#3437 plan): when main moves, pin baselines go stale and
agents re-derive by hand. This script prints current counts for the
known baselines so the fix is one command, verified in code.
"""
import pathlib, re, sys
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
src = root / "src"
do_refs = sorted(str(p.relative_to(root)) for p in src.rglob("*.ts")
                 if "doSqlite" in p.read_text(errors="ignore"))
adapters = sorted(str(p.relative_to(root)) for p in (src / "data").glob("doSqlite*Adapter.ts")
                  if ".deprecated." not in p.name)
print(f"doSqlite consumer files: {len(do_refs)}")
print(f"live DO adapters: {len(adapters)}")
for a in adapters: print(" ", a)
