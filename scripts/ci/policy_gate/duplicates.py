"""Duplicate census failing gate: identical blob groups must shrink."""
import subprocess, collections
def census(ref="HEAD"):
    out=subprocess.run(["git","ls-tree","-r",ref],capture_output=True,text=True).stdout
    blobs=collections.Counter()
    for line in out.splitlines():
        parts=line.split()
        if len(parts)>=3: blobs[parts[2]]+=1
    return sum(1 for v in blobs.values() if v>1)
def failures(base="origin/main",head="HEAD"):
    b,h=census(base),census(head)
    return [f"(duplicates) identical-blob groups {b}->{h} must decrease"] if h>=b else []
