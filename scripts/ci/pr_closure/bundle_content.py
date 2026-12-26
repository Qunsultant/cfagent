"""Bundle content/tree access (#8112/#8758 slice 1).

Typed Python replacement for the tree/blob helpers in
superseded_proof_bundle.sh. Blob lookups come from recursive trees
fetched once per ref; a truncated tree falls back to the contents
API for that ref, so absence evidence (deleted) is never read off a
partial tree. Content reads use the git blob API by tree sha (no
1MB contents cap) with a contents fallback; unknown text is None,
never empty, so callers fail closed.
"""
from __future__ import annotations

import base64
import re
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from shared.gh import gh_api, gh_api_json

_HEX_RE = re.compile(r"^[0-9a-f]+$")


@dataclass
class Successor:
    pr: int
    merged: bool
    merge_commit: str
    files: List[str]
    renames: List[Dict[str, str]]
    renames_unknown: bool
    text: str

    def as_dict(self) -> Dict[str, Any]:
        return {
            "pr": self.pr,
            "merged": self.merged,
            "merge_commit": self.merge_commit,
            "files": self.files,
            "renames": self.renames,
            "renames_unknown": self.renames_unknown,
            "text": self.text,
        }


@dataclass
class BundleContext:
    repo: str
    old_pr: int
    old_files: List[str]
    old_comments: List[Dict[str, Any]]
    old_base_sha: str
    old_head_sha: str
    successors: List[Successor]
    main_sha: str = ""
    trees: Dict[str, Dict[str, str]] = field(default_factory=dict)
    truncated: Dict[str, str] = field(default_factory=dict)

    def fetch_tree(self, ref: str, name: str) -> None:
        """Fetch recursive tree for ref; failure/truncation marks the
        tree unknown (contents-API fallback), never partial."""
        code, out, _ = gh_api(f"repos/{self.repo}/git/trees/{ref}?recursive=1")
        tree: Dict[str, str] = {}
        ok = False
        if code == 0:
            try:
                import json

                payload = json.loads(out)
                if payload.get("truncated") is not True:
                    for entry in payload.get("tree") or []:
                        if entry.get("type") == "blob":
                            tree[str(entry["path"])] = str(entry["sha"])
                    ok = True
            except Exception:
                ok = False
        self.trees[name] = tree if ok else {}
        if not ok:
            self.truncated[name] = ref

    def blob_sha(self, path: str, ref: str, tree_name: str) -> str:
        if tree_name in self.truncated:
            code, out, _ = gh_api(
                f"repos/{self.repo}/contents/{path}?ref={ref}",
                jq='.sha // ""',
            )
            value = out.strip() if code == 0 else ""
            return value if _HEX_RE.match(value) else ""
        return self.trees.get(tree_name, {}).get(path, "")

    def tree_paths(self, tree_name: str) -> Dict[str, str]:
        return self.trees.get(tree_name, {})

    def content_text(self, path: str, ref: str,
                     tree_name: str) -> Optional[str]:
        """File text at ref, or None when unknown (fail closed).

        "" only when absence is proven (complete untruncated tree
        without the path) or blob size is genuinely 0.
        """
        sha = self.trees.get(tree_name, {}).get(path, "")
        tree_known = tree_name in self.trees
        if not sha and tree_known and tree_name not in self.truncated:
            return ""
        try:
            if sha:
                data = gh_api_json(
                    f"repos/{self.repo}/git/blobs/{sha}", timeout=120
                )
            else:
                quoted = urllib.parse.quote(path)
                data = gh_api_json(
                    f"repos/{self.repo}/contents/{quoted}?ref={ref}",
                    timeout=120,
                )
        except Exception:
            return None
        encoded = "".join((data.get("content") or "").split())
        if not encoded:
            return "" if data.get("size") == 0 else None
        return base64.b64decode(encoded).decode("utf-8", errors="replace")
