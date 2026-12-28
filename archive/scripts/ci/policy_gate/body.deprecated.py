# @deprecated superseded-by: scripts/supraops/verify/policy_gate/__main__.py (#8758 slice 3, CDO verify home)
"""PR body field checks, parameterized by registry.json."""
import json, pathlib
def failures(body):
    reg=json.loads((pathlib.Path(__file__).parent/"registry.json").read_text())
    out=[]
    for c in reg["checks"]:
        for f in c.get("fields",[]):
            if f not in body: out.append(f"({c['id']}) PR body has no '{f}' line")
    return out
