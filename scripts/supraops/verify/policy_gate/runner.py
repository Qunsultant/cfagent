"""Policy gate runner: registry dispatch, no check logic."""
import json,pathlib,importlib
def run(ctx):
    reg=json.loads((pathlib.Path(__file__).parent/"registry.json").read_text())
    out=[]
    for c in reg["checks"]:
        mod=importlib.import_module("."+c["module"],__package__)
        out+=mod.failures(ctx)
    return out
