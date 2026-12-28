# @deprecated superseded-by: scripts/supraops/verify/policy_gate/__main__.py (#8758 slice 3, CDO verify home)
"""No-grandfather gate: legacy/manual/duplicate census must shrink, owner+expiry named."""
import pathlib, re
PATTERNS=[r"\.deprecated\.",r"legacy",r"grandfather",r"allowlist",r"exempt"]
def census(root="."):
    n=0
    for p in pathlib.Path(root).rglob("*"):
        if p.is_file() and any(re.search(x,p.name) for x in PATTERNS): n+=1
    return n
def failures(body=""):
    return [] if "Grandfather:" in body else ["(grandfather) PR body has no 'Grandfather:' convergence line"]
