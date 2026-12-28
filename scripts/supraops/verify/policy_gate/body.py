"""PR body field checks, parameterized by registry.json."""
import json, pathlib
def failures(body):
    reg=json.loads((pathlib.Path(__file__).parent/"registry.json").read_text())
    out=[]
    for c in reg["checks"]:
        for f in c.get("fields",[]):
            if f not in body: out.append(f"({c['id']}) PR body has no '{f}' line")
    return out
