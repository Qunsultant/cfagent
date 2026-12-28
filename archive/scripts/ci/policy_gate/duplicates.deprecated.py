# @deprecated superseded-by: scripts/supraops/verify/policy_gate/__main__.py (#8758 slice 3, CDO verify home)
"""Duplicate gate via jscpd (tool, not custom). Fails on clones."""
import subprocess, json, tempfile, pathlib
def failures():
    with tempfile.TemporaryDirectory() as d:
        r=subprocess.run(["npx","jscpd","src","scripts","--reporters","json","--output",d,"--threshold","0"],capture_output=True,text=True)
        return [] if r.returncode==0 else [f"(duplicates) jscpd clones found: {r.stdout[-500:]}"]
