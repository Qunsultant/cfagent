"""Bundle content/tree access (#8112/#8758 slice 1, #8843).

Typed Python replacement for the tree/blob helpers in
superseded_proof_bundle.sh. Trees/blobs/content come from the local
git checkout first (CI checks out fetch-depth 0, so every ref the
bundle names is already on disk): one bundle previously made 363
blob API calls, and parallel watchdog runs rate-limited each other
into fail-closed reopens with no reason named (#8521, #8843). The
GitHub API is fallback only when the object is absent locally.
Local lookup is restricted to full 40-hex refs so a branch name can
never silently resolve to a different tree than the API named.
A truncated API tree falls back to the contents API for that ref,
so absence evidence (deleted) is never read off a partial tree.
Unknown text is None, never empty, so callers fail closed.
"""
from __future__ import annotations

import base64
import re
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from shared.config import fetch_timeout_seconds
from shared.gh import gh_api, gh_api_json
from shared.git import run_git, run_git_bytes

_HEX_RE = re.compile(r"^[0-9a-f]+$")
_FULL_SHA_RE = re.compile(r"^[0-9a-f]{40}$")


def _local_tree(ref: str) -> Optional[Dict[str, str]]:
    """Recursive blob tree from local git, or None when absent."""
    if not _FULL_SHA_RE.match(ref or ""):
        return None
    code, out, _ = run_git_bytes(["ls-tree", "-r", "-z", ref])
    if code != 0:
        return None
    tree: Dict[str, str] = {}
    for entry in out.split(b"\0"):
        if not entry:
            continue
        meta, _, path = entry.partition(b"\t")
        parts = meta.split()
        if len(parts) == 3 and parts[1] == b"blob":
            tree[path.decode("utf-8", "replace")] = parts[2].decode()
    return tree


def _local_blob_text(sha: str) -> Optional[str]:
    if not _FULL_SHA_RE.match(sha or ""):
        return None
    code, out, _ = run_git_bytes(["cat-file", "blob", sha])
    if code != 0:
        return None
    return out.decode("utf-8", errors="replace")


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
    _content_cache: Dict[str, Optional[str]] = field(
        default_factory=dict, repr=False
    )

    def fetch_tree(self, ref: str, name: str) -> None:
        """Tree for ref: local git first, API fallback; failure or
        truncation marks the tree unknown, never partial."""
        local = _local_tree(ref)
        if local is not None:
            self.trees[name] = local
            return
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
            if _FULL_SHA_RE.match(ref or ""):
                code, out, _ = run_git(["rev-parse", f"{ref}:{path}"])
                if code == 0 and _HEX_RE.match(out):
                    return out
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
        without the path) or blob size is genuinely 0. Local git
        first, cached by blob sha; API fallback only.
        """
        sha = self.trees.get(tree_name, {}).get(path, "")
        tree_known = tree_name in self.trees
        if not sha and tree_known and tree_name not in self.truncated:
            return ""
        if sha and sha in self._content_cache:
            return self._content_cache[sha]
        text = _local_blob_text(sha) if sha else None
        if text is None:
            text = self._api_content_text(path, ref, sha)
        if sha:
            self._content_cache[sha] = text
        return text

    def _api_content_text(
        self, path: str, ref: str, sha: str
    ) -> Optional[str]:
        try:
            if sha:
                data = gh_api_json(
                    f"repos/{self.repo}/git/blobs/{sha}", timeout=fetch_timeout_seconds()
                )
            else:
                quoted = urllib.parse.quote(path)
                data = gh_api_json(
                    f"repos/{self.repo}/contents/{quoted}?ref={ref}",
                    timeout=fetch_timeout_seconds(),
                )
        except Exception:
            return None
        encoded = "".join((data.get("content") or "").split())
        if not encoded:
            return "" if data.get("size") == 0 else None
        return base64.b64decode(encoded).decode("utf-8", errors="replace")


def successor_touched(successor: Successor, path: str) -> bool:
    """Successor changed path itself or renamed from/to it (#8843 J6):
    inherited merge-tree presence alone is not successor work."""
    return path in successor.files or any(
        r.get("from") == path or r.get("to") == path
        for r in successor.renames
    )


def actual_contributors(pairs, judge, added_lines=()):
    """PRs actually contributing to a joint-union judgement (#8843 J4).

    pairs: [(pr, merge_text)] already restricted to touched
    successors; judge(merge_texts, selected_pairs) -> outcome or
    None, so per-tree evidence (tree path sets) stays aligned with
    the texts under judgement. A contributor
    is necessary (removing its text breaks the judgement); when
    coverage is redundant so none is necessary, contributors are
    those whose text carries an old added line, else all pairs.
    """
    if len(pairs) <= 1:
        return [pr for pr, _ in pairs]
    necessary = [
        pr for index, (pr, _) in enumerate(pairs)
        if not judge(
            [t for i, (_, t) in enumerate(pairs) if i != index],
            [pair for i, pair in enumerate(pairs) if i != index],
        )
    ]
    if necessary:
        return necessary
    added = set(added_lines)
    carrying = [
        pr for pr, text in pairs
        if added & {line.strip() for line in text.splitlines()}
    ]
    return carrying or [pr for pr, _ in pairs]
