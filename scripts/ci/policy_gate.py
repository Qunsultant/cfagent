#!/usr/bin/env python3
"""Policy Gate for cfagent (issue #1487, #1684).

Evaluates GitOps compliance:
(a) Linked issue reference
(b) Lane label (lane:*)
(c) Agent hashtag (#<agent>-<id>)
(d) CHANGELOG entry under ## [Unreleased], or a changelog.d fragment
    (issue #1801: fragments end the prepend race — a PR adds one file
    under changelog.d/ and never touches CHANGELOG.md)
(e) Docs scope guard (docs PR cannot touch src/ or tests/)
(f) Stale base reversion guard (cannot delete files added to main since branching)
(g) superseded by (i) (owner direction 2026-10-27, issue #1894):
    no file may be deleted at all — see (i), including its
    test-rename allowance (owner direction 2026-10-27, issue #1917)
(i) No-deletion rule (owner direction 2026-10-27, issue #1894;
    rename allowance owner direction 2026-10-27, issue #1917):
    any file deletion fails, with no label bypass. Retire by deprecating
    in place (see (j)), never by deleting. Pure renames pass. A deletion
    is excused only with an archive successor (archive/, path mirrored,
    .deprecated) or a rename-paired live successor. Moves land as one
    batched rename commit: >5 single-file delete-only commits fail
    (owner direction 2026-12-14, #7666 email-burst incident).
    Exception: a deleted TEST file passes when an added test file
    preserves every one of its test names (exact match, or fuzzy match
    at ratio >= 0.55 under a distinct assignment, so titles may be
    renamed along with the file but none may disappear) and git pairs
    the two as a rename at a 20% threshold (or the coverage is exact).
    The rule proves no test title disappeared; it does not audit
    assertion strength — that is the suite's and review's job.
(j) Deprecation completeness (owner direction 2026-10-27, issue #1894):
    a new deprecation marker in code must name what superseded it, e.g.
    'superseded by src/new_module.ts'. Deprecated code must not be used.
Head evaluation: a merge-commit HEAD (CI checkout default on
pull_request events) resolves to its second parent, the PR branch head,
so (d)/(e)/(f)/(i)/(j) evaluate the branch tree, not the merge tree.
Attribution: (a)/(b)/(c) read the PR body and labels ONLY — commit
messages are not fallback context.
(h) Process documentation line (gitops §23: PR body must carry the §9
    "Process documentation impact:" checklist line — presence only,
    never a judgment of the decision's quality)
(k) Out-of-scope line (gitops §5/§9, issue #4099): PR body must carry
    the §9 "Out of scope:" line — presence only, never a judgment of
    whether the [Out-of-Scope] sub-issues it names are the right ones.
    "None" is a valid value.
(n) Pin discipline (suprahub-SW-23, gitops §7 pin corollary): added
    lines in pin/census suites must not assert a literal count (>=2) or
    a hand-maintained expected list; derive the expected set from the
    one source (catalogue/registry/home) and assert the invariant
    (0/1 allowed), or name the source with a 'pin-source:' marker.
    A new census suite must derive (filesystem/registry/catalogue
    read), never enumerate by hand.
(l) Reuse class + dependencies lines (gitops §5/§9, issue #5124): PR body
    must carry the §9 "Reuse class:" line naming one of reuse /
    enhancement / new, and the §9 "Dependencies:" line — presence only,
    never a judgment of whether the class is right or the dependencies
    are complete. "None" is a valid Dependencies value.
(o) Doc-sync (owner direction 2026-12-20; minimum broadened
    2026-12-25, #8685): a PR touching code mapped in
    config/doc-sync-map.json must touch every mapped/minimum owning
    doc in the same diff — for a capability slice the minimum is
    capability doc + SupraWay doc + plan + solution doc, never a cap —
    and must carry a "Relevant documents:" line naming every other
    relevant document updated (each verified in the diff) or
    "none beyond minimum — <reason>", unless the body declares
    "Process documentation impact: none — <reason>". The map is read
    from the base tree so a PR cannot weaken its own gate; head is
    the bootstrap fallback.
(p) Client bundle boundary (#8518, mechanism for #8328/#8517):
    diff-scoped; an added VALUE import in src/client/** or
    src/supra/supraexp/** of a server capability barrel fails —
    bare @supra/<slug> (except @supra/exp, the client capability)
    and @supra/<slug>/<subpath> unless the subpath is client[/...]
    or config[/...] (the generated client entry / pure config).
    Relative specifiers resolving into src/supra/<capability>/
    outside client/config fail the same way (components/ included:
    SupraExp owns experiences, so a new client import of another
    capability's components is the same boundary breach; existing
    untouched imports are diff-scoped out). Statements are read
    whole across added lines, so multiline and inline type-only
    imports — erased by the bundler — pass, while a mixed
    type+value clause fails. The client consumes doors/API and
    generated constants/types via /client entries (Adapter/Facade,
    DIP), never the server barrel that drags node: modules into
    the browser graph.
(y) No code imports from docs/ (#8550): diff-scoped like (p); an
    added value import in src/** or scripts/** whose specifier
    resolves into docs/ fails. Documentation is not a runtime
    home: seed/reference data lives in its owning capability
    (e.g. src/supra/<capability>/seeds/), so a docs move can never
    break the build or the Docker context again (the #8405 ->
    #8442 manifest regression). Type-only imports are erased and
    pass, mirroring (p); comments naming a docs path are not
    imports and pass.
(r) Generated mirrored tests (#8621, owner direction 2026-12-25):
    test structure mirrors capability structure and manual tests
    retire per PR. Diff-derived only, no hand pin/list: (1) no new
    flat manual test file — added tests are classified mirrored per
    the QA standard (#8187):
    tests/supra/<capability>/<level>/<subject>.<type>.<size>.
    <integrity>.test.ts (flat tests/generated/ fails); (2) touching
    src/supra/<capability>/** requires a
    generated mirrored test delta for that capability, from the
    one CTO generation pipeline (#8163/#8116), never a private
    generator; (3) a capability-code PR retires at least one flat
    manual test (rename/move into the mirrored suite preserving
    titles per (i), or delete on generated-equivalence) until none
    remain — manual count never increases. CISO SupraIVV owns the
    verdict (#7770/#7772); check (q) (#8610) carries the
    Generation: declaration, (r) proves the delta mechanically.
    Extension (#8643, owner direction 2026-12-25): derived manual
    census (tree-derived base vs head, no stored baseline/pin) —
    net manual growth fails named with counts, per-family manual
    counts never increase, and a code/generated PR must move the
    total census strictly down while manual tests remain. A new
    generated family pairs same-PR with named retired equivalent
    manual test(s) in the Generation: line; the gate verifies the
    named retirements are in the actual deleted set and that the
    (q) declaration matches the delta. Rename flat->mirrored
    manual is not census retirement; deletion/archive on
    generated equivalence (titles preserved, check (i)) is.
    Census definition: a manual test is a live test file whose
    name carries no `generated` marker and which does not live
    under a `generated/` directory; generated suites/artifacts
    are reproducible from the one definition and drift-checked
    (SupraOps QA), authored inputs are neither.
(u) Capability-definition manual-surface gate (#8695, under #8116;
    conformance extension #8743): a PR may not add or expand a
    hand-maintained catalogue/registry/door surface. New surfaces
    are authored once in the capability definition
    (docs/architecture/standards/application-integration-standard.md)
    and generated by the one CTO pipeline (#8116/#8152/#8163, drift
    gate #8646) into SupraReg/API/MCP/UI/tests. Added/renamed/copied
    files under a catalogue/catalog/registry/doors directory, or
    named *Catalogue/*Catalog/*Registry/*Door(s), fail unless the
    exemption is proven: generated only with a header naming the
    generator that produced it, definition only for an exact
    definition/definitions filename or definition/ directory whose
    content declares identity/operations/data/ui/testInvariants as
    structured keys, or a CONFORMING defineDoor/defineOperation
    declaration in the same file (owner exact bypass 2026-12-26,
    #8716: a defineDoor mention, a comment, or one conforming call
    beside a hand registry exempts nothing). Content scan
    (#8743): added lines in src/** at any path carrying net-new
    *_DOOR_OPERATIONS/*_OPERATIONS hand arrays, scope: 'mcp:'
    operation entries with inputSchema/handler, or fake
    *_GENERATED_DEFINITIONS projection maps fail the same way —
    renaming a hand registry to operations.ts outside doors/, or
    expanding an existing manual file, is not a bypass; removing
    such patterns (net decrease) passes. Retired operation shapes
    (scope/inputSchema/outputSchema/handler entries), fake
    *_GENERATED_DEFINITIONS .map projections, push-expansion of a
    hand operations array, and incomplete/retired-spelling
    defineDoor/defineOperation declarations fail even in a file
    that also contains a conforming declaration. registerTool
    outside approved registrar homes is check (v) (#8333), not
    duplicated here; (p) is CEO #8450, residency is check (w).
    Diff-derived, no hand pin/list; the derived manual-surface
    census never increases, and existing files shrink by
    deprecation proof, never by this gate deleting them.
(q) Generation declaration (#8610; conformance extension #8743):
    the Generation: line names generated/behavior/not-applicable
    plus the no-new-manual-pin/census declaration. When a PR
    touches src/supra/** capability code, behavior/not-applicable
    must also name a residue issue and why generation does not
    cover the surface, else it fails — the declaration is not a
    blanket bypass. Generation: generated must name its evidence
    (generated test path or generator) in the same line (#8716).
    Check (r) proves the test delta mechanically.
(s) Durable Object growth ratchet (#8477): derived from wrangler.jsonc
    at base and head — binding names and class_names at head must be
    subsets of base, and no new migration tag may add
    new_sqlite_classes/new_classes. Shrinking always passes; growth
    requires editing this trusted gate itself. No hand pin/list.
(t) Root reorganization ratchet (#8667, owner direction 2026-12-25):
    no files in root — a PR may not add or rename-to a file directly
    under scripts/ or tests/, modifying a root script requires moving
    it into its category subfolder in the same PR, and no PR may add
    a root file or top-level folder outside the externalized
    config/root-layout.json allowlist (trusted-base read, #8698).
    Residual root entries are named there with owner/blocker and move
    on touch. Existing root entries only shrink.
(v) registerTool ratchet (#8333, supravia-SW-11): derived census
    of hand `.registerTool(` call sites in src/** outside the one
    approved registrar home
    src/supra/supravia/gateway/registerMcpOperations.ts (generated-header and
    deprecated files exempt, comments/strings not counted). Total
    and per-file counts never increase (renames carry their base
    count); no hand allowlist/baseline — existing hand sites only
    shrink as families migrate to defineOperation/registerMcpOperations or the
    generated gateway, end state wrapper only. Extends, never
    duplicates, check (u) manual-surface gate (#8695). Alias and
    bracket forms (server["registerTool"](, const rt =
    server.registerTool) count as hand sites (#8716).
(w) Capability residency census (#8716, under #8117): derived
    base-vs-head census of live src/** code outside
    src/supra/<capability>/, per top-level family, externalized
    allowlist in config/residency.json read from the trusted base
    (framework/entry/generated homes only, each with a reason).
    Per-family and total counts never increase; a PR touching
    src/supra/** capability code moves the total strictly down
    until zero. No stored baseline/pin — counts derive from the
    tree at both refs.
(z) Archive convergence (owner direction 2026-12-27, SupraOne
    #8287): archive/deprecate is proof, not a label. Every archive
    entry a PR adds, renames to, or modifies must carry the
    canonical superseded-by marker naming a successor that exists
    on head and is itself live (not archived/deprecated), and may
    never be an archive/archive/** double-archive copy. The derived
    census (successorLess, deprecatedSuccessor, doubleArchive, same
    definitions as scripts/ci/archive-census.mjs) never increases
    base->head — counts derive from both trees, so no stored
    baseline can be raised in the same PR to pass, and
    successor-less debt only shrinks toward zero.
(aa) Standards allow/block (owner direction 2026-12-27):
    externalized in config/full-verification.json `standards`,
    read from the trusted base tree (head only as bootstrap
    before the block lands, like (o)/(w)) so a PR cannot weaken
    its own gate, and diff-scoped to added lines. Block wins:
    a blanket allow (no rule ids named) exempts nothing; an
    allow exempts only the rule ids + path globs it names and
    only until its `expires` date — an expired or malformed
    allow (missing reason/expires/paths/rules) fails closed.
    Blocked standards: Stock-hub naming (Equity, not Stock),
    PII in telemetry/logs, unstructured raw console.* logs,
    raw hex colors in src/client (design tokens instead), and
    missing business PR fields (Use-case / User-journey /
    Value and impact, presence with a non-placeholder value).
    Changing a standard is a config edit, never gate code.
"""

import argparse
import datetime
import json
import os
import posixpath
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Set


def _repo_root() -> Path:
    # Trusted-base extraction (#2556) runs this file from /tmp, where
    # parents[2] does not exist; fall back to the checkout cwd (#8843).
    parents = Path(__file__).resolve().parents
    if len(parents) > 2 and (parents[2] / "CHANGELOG.md").exists():
        return parents[2]
    return Path.cwd()


REPO_ROOT = _repo_root()


def unreleased_section(text_content: str) -> List[str]:
    """Extract non-empty lines under the ## [Unreleased] section."""
    lines = text_content.splitlines()
    section = []
    in_section = False
    for line in lines:
        if line.startswith("## [Unreleased]"):
            in_section = True
            continue
        if in_section and line.startswith("## "):
            break
        if in_section:
            section.append(line)
    return section


def resolve_effective_head(head: str, base: str = "origin/main") -> str:
    """Resolve the tree the gate must evaluate.

    In CI, actions/checkout on pull_request events checks out the MERGE
    commit (the workflow passes no ref), and the gate runs with HEAD set
    to it. Evaluating the merge tree makes check (f) vacuous: the merge
    base of main and a merge commit is main itself, so no file ever
    counts as added-to-main-since-branching. A merge commit's second
    parent is the PR branch head in GitHub-synthesized merge commits (where
    parent 0 is main). When main has been merged into a PR branch, parent 0
    is the PR branch and parent 1 is main. The gate dynamically selects the
    parent that is NOT an ancestor of base so it always inspects the branch
    tree, falling back to parent 1 or head. A single-parent head resolves to
    itself. Unresolvable heads fall back to the given ref rather than
    crashing the gate.
    """
    try:
        sha = subprocess.run(
            ["git", "rev-parse", "--verify", f"{head}^{{commit}}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.strip()
    except Exception:
        return head
    try:
        out = subprocess.run(
            ["git", "cat-file", "-p", sha],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        parents = [line.split()[1] for line in out.splitlines() if line.startswith("parent ")]
    except Exception:
        return head
    if len(parents) >= 2:
        try:
            r0 = subprocess.run(
                ["git", "merge-base", "--is-ancestor", parents[0], base],
                capture_output=True,
            ).returncode
            r1 = subprocess.run(
                ["git", "merge-base", "--is-ancestor", parents[1], base],
                capture_output=True,
            ).returncode
            if r0 == 0 and r1 != 0:
                return parents[1]
            if r1 == 0 and r0 != 0:
                # Parent 1 is an ancestor of base (e.g. main was merged into the PR branch).
                # The tree at head already integrates base. Returning parents[0] would strip
                # away the merge of base and evaluate an outdated tree lacking files added to base.
                return head
        except Exception:
            pass
        return parents[1]
    return head


def _doc_sync_failures(base: str, head: str, body: str, touched: List[str]) -> List[str]:
    """Check (m): mapped code requires a mapped owning doc in the diff."""
    raw = None
    for ref in (base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/doc-sync-map.json"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
        if proc.returncode == 0:
            raw = proc.stdout
            break
    if raw is None:
        return []
    try:
        registry = json.loads(raw)
    except Exception:
        return ["(o) doc-sync: config/doc-sync-map.json is not valid JSON"]
    exemption = (registry.get("exemption") or {}).get("bodyPattern", "")
    if exemption and re.search(exemption, body, re.IGNORECASE):
        return []
    touched_set = set(touched)
    failures: List[str] = []
    mapped_hits: List[str] = []

    def _pattern_regex(pattern: str) -> str:
        return (
            "^"
            + re.escape(pattern)
            .replace(r"\{cap\}", r"(?P<cap>[^/]+)")
            .replace(r"\*\*", r".*")
            .replace(r"\*", r"[^/]*")
            + "$"
        )

    _own_m = re.search(
        r"(?im)^[^\S\n]*(?:[-*]\s*)?owning capability\s*:\s*`?"
        r"([A-Za-z][A-Za-z0-9_-]*)`?",
        body,
    )
    _owning_cap = (
        _own_m.group(1).lower().replace("-", "").replace("_", "")
        if _own_m else None
    )
    for rule in registry.get("rules", []):
        # Group code hits by template capture (e.g. capability name).
        groups: Dict[str, List[str]] = {}
        for pattern in rule.get("code", []):
            regex = _pattern_regex(pattern)
            for path in touched:
                match = re.match(regex, path)
                if match:
                    key = match.groupdict().get("cap") or ""
                    groups.setdefault(key, []).append(path)
        for cap, hits in sorted(groups.items()):
            if str(rule.get("id", "")).startswith("decision-") and _owning_cap:
                hits = [
                    h for h in hits
                    if not (
                        h.startswith("src/supra/")
                        and h.split("/")[2].lower() != _owning_cap
                    )
                ]
                if not hits:
                    continue
            mapped_hits.extend(hits)
            docs_all = [d.replace("{cap}", cap) for d in rule.get("docsAll", [])]
            missing = [d for d in docs_all if d not in touched_set]
            if missing:
                failures.append(
                    f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                    + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                    + f" missing required document(s) {', '.join(missing)} "
                    f"({rule.get('owner')}); update each in this PR, "
                    f"or declare 'Process documentation impact: none — <reason>'"
                )
            docs = [d.replace("{cap}", cap) for d in rule.get("docsAny", [])]
            if docs and not any(d in touched_set for d in docs):
                failures.append(
                    f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                    + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                    + f" touches mapped code without its owning doc in the diff; "
                    f"update one of {', '.join(docs)} ({rule.get('owner')}) in this PR, "
                    f"or declare 'Process documentation impact: none — <reason>'"
                )
            # docsGroups: each named group (e.g. the plan in the
            # minimum four, #8685) requires at least one touched path
            # matching one of its patterns, {cap} substituted.
            for group in rule.get("docsGroups", []):
                patterns = [
                    p.replace("{cap}", cap) for p in group.get("any", [])
                ]
                if patterns and not any(
                    re.match(_pattern_regex(p), path)
                    for p in patterns
                    for path in touched
                ):
                    failures.append(
                        f"(o) doc-sync [{rule.get('id')}]: code {hits[0]}"
                        + (f" (+{len(hits) - 1} more)" if len(hits) > 1 else "")
                        + f" missing required {group.get('id')} document; "
                        f"update one of {', '.join(patterns)} "
                        f"({rule.get('owner')}) in this PR, or declare "
                        f"'Process documentation impact: none — <reason>'"
                    )
    # Owning capability (owner 2026-12-26): one declared owner;
    # touched/consumed capabilities create no doc obligation.
    own_cfg = registry.get("owningCapability") or {}
    if own_cfg:
        field = own_cfg.get("bodyField", "Owning capability")
        m = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?" + re.escape(field)
            + r"\s*:\s*`?([A-Za-z][A-Za-z0-9_-]*)`?",
            body,
        )
        cap_hits = [
            path for path in touched
            if re.match(_pattern_regex(own_cfg.get("codePattern", "")), path)
        ] if own_cfg.get("codePattern") else []
        if cap_hits and not m:
            failures.append(
                "(o) doc-sync [owning-capability]: capability code "
                f"{cap_hits[0]} touched but PR declares no "
                f"'{field}: supraX' line; declare the ONE owning "
                "capability (touched/consumed capabilities create "
                "no doc obligation)"
            )
        elif m:
            cap = m.group(1).lower().replace("-", "").replace("_", "")
            mapped_hits.extend(cap_hits or [f"owning:{cap}"])
            nc_field = own_cfg.get("noChangeField", "Doc-sync no-change")
            min_reason = int(own_cfg.get("noChangeMinReasonChars", 10))
            no_change = {}
            for nm in re.finditer(
                r"(?im)^[^\S\n]*(?:[-*]\s*)?" + re.escape(nc_field)
                + r"\s*:\s*(\S+)\s*[\u2014\u2013-]\s*(.+)$",
                body,
            ):
                if len(nm.group(2).strip()) >= min_reason:
                    no_change[nm.group(1).strip("`").lower()] = True
            required = [
                d.replace("{cap}", cap) for d in own_cfg.get("docsAll", [])
            ]
            if own_cfg.get("wayDoc"):
                required.append(own_cfg["wayDoc"].replace("{cap}", cap))
            for doc in required:
                if doc not in touched_set and doc.lower() not in no_change \
                        and not (
                            doc == own_cfg.get("wayDoc", "").replace("{cap}", cap)
                            and "way" in no_change
                        ):
                    failures.append(
                        f"(o) doc-sync [owning-capability:{cap}]: missing "
                        f"owning document {doc}; update it with distinct "
                        f"content in this PR, or declare "
                        f"'{nc_field}: {doc} \u2014 <reason>'"
                    )
            for group in own_cfg.get("docsGroups", []):
                patterns = [
                    q.replace("{cap}", cap) for q in group.get("any", [])
                ]
                gid = str(group.get("id", "group")).lower()
                if patterns and gid not in no_change and not any(
                    re.match(_pattern_regex(q), path)
                    for q in patterns for path in touched
                ):
                    failures.append(
                        f"(o) doc-sync [owning-capability:{cap}]: missing "
                        f"owning {gid} document; update one of "
                        f"{', '.join(patterns)} in this PR, or declare "
                        f"'{nc_field}: {gid} \u2014 <reason>'"
                    )
    # Duplicate-stamp rejection (owner 2026-12-26): identical added
    # paragraph in > maxDocs docs; one home + pointers.
    stamp_cfg = registry.get("duplicateStamp") or {}
    if stamp_cfg:
        max_docs = int(stamp_cfg.get("maxDocs", 2))
        min_chars = int(stamp_cfg.get("minParagraphChars", 80))
        doc_pats = stamp_cfg.get("docPatterns", ["docs/**/*.md"])
        doc_files = [
            path for path in touched
            if any(re.match(_pattern_regex(q), path) for q in doc_pats)
        ]
        if len(doc_files) > max_docs:
            proc = subprocess.run(
                ["git", "diff", "--unified=0", f"{base}...{head}", "--"]
                + doc_files,
                capture_output=True, text=True,
                encoding="utf-8", errors="replace",
            )
            seen: Dict[str, set] = {}
            current = None
            para: List[str] = []
            def _flush() -> None:
                if current and para:
                    norm = " ".join(" ".join(para).lower().split())
                    if len(norm) >= min_chars:
                        seen.setdefault(norm, set()).add(current)
            for line in proc.stdout.splitlines():
                if line.startswith("+++ b/"):
                    _flush(); para = []; current = line[6:]
                elif line.startswith("+") and not line.startswith("+++"):
                    text = line[1:].strip()
                    if text:
                        para.append(text)
                    else:
                        _flush(); para = []
                elif line.startswith("@@"):
                    _flush(); para = []
            _flush()
            for norm, files in sorted(seen.items()):
                if len(files) > max_docs:
                    failures.append(
                        "(o) doc-sync [duplicate-stamp]: identical added "
                        f"paragraph in {len(files)} docs "
                        f"({', '.join(sorted(files))}) exceeds "
                        f"duplicateStamp.maxDocs={max_docs}; cross-cutting "
                        "rule one home + pointers, presence is not "
                        f"documentation: '{norm[:80]}...'"
                    )
    # Relevant documents beyond the minimum/mapped set (#8685): the
    # minimum is never a cap. Mapped code requires the PR body line
    # identifying every other relevant document; each named document
    # must be in this diff, or the line declares none beyond minimum
    # with a reason. Identification + same-diff proof only.
    if mapped_hits:
        rel = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"relevant documents\s*:\s*(.+)$",
            body,
        )
        if not rel:
            failures.append(
                "(o) doc-sync [relevant-documents]: mapped code "
                f"{mapped_hits[0]} has no 'Relevant documents:' line; "
                "name every actually relevant document "
                "updated in this PR, or 'none beyond owning — "
                "<reason>' (doc-sync, owner 2026-12-26)"
            )
        else:
            value = rel.group(1).strip().strip("`")
            if re.match(r"(?i)none\b", value):
                if not re.match(
                    r"(?i)none\s+beyond\s+(?:minimum|owning)\s*[—–-]\s*\S.{9,}", value
                ):
                    failures.append(
                        "(o) doc-sync [relevant-documents]: 'none' must "
                        "read 'none beyond owning — <reason>' "
                        "(doc-sync, owner 2026-12-26)"
                    )
            else:
                named = re.findall(r"(docs/[\w./-]+\.md|AGENTS\.md)", value)
                if not named:
                    failures.append(
                        "(o) doc-sync [relevant-documents]: line names "
                        "no document path (docs/…md or AGENTS.md) and "
                        "is not 'none beyond owning — <reason>' "
                        "(doc-sync, owner 2026-12-26)"
                    )
                else:
                    absent = [p for p in named if p not in touched_set]
                    if absent:
                        failures.append(
                            "(o) doc-sync [relevant-documents]: named "
                            f"document(s) {', '.join(absent)} not in "
                            "this PR's diff; update each in this PR "
                            "(doc-sync, owner 2026-12-26)"
                        )
    return failures


_TEST_FILE_RE = re.compile(r"\.(test|spec)\.(ts|tsx|js|jsx|mts|mjs)$")


def _is_test_file(path: str) -> bool:
    return path.startswith("tests/") and bool(_TEST_FILE_RE.search(path))


def _mirrored_capability(path: str) -> Optional[str]:
    parts = path.split("/")
    if len(parts) >= 4 and parts[0] == "tests" and parts[1] == "supra":
        return parts[2]
    return None


def _is_flat_manual_test(path: str) -> bool:
    return _is_test_file(path) and _mirrored_capability(path) is None


_MIRRORED_GRAMMAR_RE = re.compile(
    r"^tests/supra/(?P<cap>[^/]+)/"
    r"(component|component-integration|system|system-integration|"
    r"acceptance|static)/[^/]+\.[a-z][a-z-]*\.(small|medium|large)"
    r"\.(i1|i2|i3)\.test\.(ts|tsx)$"
)


def _generated_capability(path: str, head: str) -> Optional[str]:
    match = _MIRRORED_GRAMMAR_RE.match(path)
    if not match:
        return None
    if "generated" in path.rsplit("/", 1)[-1]:
        return match.group("cap")
    try:
        content = subprocess.run(
            ["git", "show", f"{head}:{path}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout[:4000]
    except Exception:
        return None
    if "@generated" in content or "generated from" in content.lower():
        return match.group("cap")
    return None


def _wrangler_do_surface(ref: str) -> Optional[Dict[str, Any]]:
    """Parse wrangler.jsonc at ref: DO bindings + migration classes."""
    try:
        text = subprocess.run(
            ["git", "show", f"{ref}:wrangler.jsonc"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
    except Exception:
        return None
    # Strip JSONC comments (line + block), preserving strings.
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"(?m)^\s*//.*$", "", text)
    text = re.sub(r"(?m)([\[\{\,])\s*//.*$", r"\1", text)
    try:
        config = json.loads(re.sub(r",\s*([\]\}])", r"\1", text))
    except Exception:
        return None
    bindings = (config.get("durable_objects") or {}).get("bindings") or []
    migrations = config.get("migrations") or []
    return {
        "names": {b.get("name") for b in bindings if isinstance(b, dict)},
        "classes": {b.get("class_name") for b in bindings if isinstance(b, dict)},
        "tags": {m.get("tag") for m in migrations if isinstance(m, dict)},
        "new_classes": {
            cls
            for m in migrations if isinstance(m, dict)
            for cls in (m.get("new_sqlite_classes") or []) + (m.get("new_classes") or [])
        },
        "migrations": migrations,
    }


def _do_growth_failures(merge_base: str, head: str) -> List[str]:
    """Check (s): DO bindings/classes only ever shrink (#8477)."""
    base = _wrangler_do_surface(merge_base)
    current = _wrangler_do_surface(head)
    if base is None or current is None:
        return []  # wrangler absent/unparseable: other checks own it
    failures: List[str] = []
    for name in sorted(current["names"] - base["names"]):
        failures.append(
            f"(s) DO growth ratchet: new Durable Object binding {name} "
            "— DO bindings only shrink (#8477); use Worker/D1/R2"
        )
    for cls in sorted(current["classes"] - base["classes"]):
        failures.append(
            f"(s) DO growth ratchet: new Durable Object class {cls} "
            "bound in wrangler.jsonc — DO classes only shrink (#8477)"
        )
    for migration in current["migrations"]:
        if not isinstance(migration, dict):
            continue
        if migration.get("tag") in base["tags"]:
            continue
        added = (migration.get("new_sqlite_classes") or []) + (
            migration.get("new_classes") or []
        )
        for cls in added:
            failures.append(
                f"(s) DO growth ratchet: migration {migration.get('tag')} "
                f"adds new DO class {cls} — new_sqlite_classes/new_classes "
                "are closed (#8477)"
            )
    return failures


def _is_generated_test(path: str) -> bool:
    return _is_test_file(path) and (
        "generated" in path.rsplit("/", 1)[-1] or "/generated/" in path
    )


def _manual_census(ref: str) -> Dict[str, int]:
    """Derived manual-test census at a ref (#8643): total + per-family.

    Family is the mirrored capability, or ``flat`` for tests outside
    tests/supra/<capability>/. Tree-derived only; no stored baseline.
    """
    paths = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "tests"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout.splitlines()
    census: Dict[str, int] = {"total": 0}
    for path in paths:
        if not _is_test_file(path) or _is_generated_test(path):
            continue
        family = _mirrored_capability(path) or "flat"
        census[family] = census.get(family, 0) + 1
        census["total"] += 1
    return census
def _root_layout(merge_base: str, head: str) -> Dict[str, Any]:
    """Externalized root layout, trusted base first (#8698)."""
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/root-layout.json"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
        if proc.returncode == 0:
            try:
                return json.loads(proc.stdout)
            except Exception:
                return {}
    return {}


def _root_ratchet_failures(merge_base: str, head: str) -> List[str]:
    """Check (t): root layout ratchet (#8667 scripts/tests, #8698 repo root)."""
    failures: List[str] = []
    layout = _root_layout(merge_base, head)
    allowed_dirs = set(layout.get("allowedRootDirs") or [])
    allowed_files = set(layout.get("allowedRootFiles") or [])
    residual_dirs = {
        entry.get("path") for entry in layout.get("residualRootDirs") or []
    }
    residual_files = {
        entry.get("path") for entry in layout.get("residualRootFiles") or []
    }
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
    ).stdout
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        status, path = parts[0], parts[-1]
        seg = path.split("/")
        if len(seg) == 2 and seg[0] in ("scripts", "tests"):
            if status.startswith("A") or status.startswith("R"):
                failures.append(
                    f"(t) root reorganization: new root file {path} — place it in "
                    "its category/capability subfolder, no files in root (#8667)"
                )
            elif status.startswith("M") and seg[0] == "scripts":
                failures.append(
                    f"(t) root reorganization: root script {path} modified in place "
                    "— move it into its category subfolder in the same PR (#8667)"
                )
            continue
        if not layout:
            continue
        if len(seg) == 1:
            if (status.startswith("A") or status.startswith("R")) and path not in allowed_files:
                failures.append(
                    f"(t) root reorganization: new root file {path} — place it "
                    "where it belongs under src/tests/scripts/docs/config, "
                    "no files in root (#8698)"
                )
            elif status.startswith("M") and path in residual_files:
                failures.append(
                    f"(t) root reorganization: residual root file {path} modified "
                    "in place — move it into its home in the same PR (#8698)"
                )
        elif status.startswith("A") or status.startswith("R"):
            top = seg[0]
            if top not in allowed_dirs and top not in residual_dirs:
                failures.append(
                    f"(t) root reorganization: new top-level folder {top}/ "
                    f"({path}) — place it under an existing root folder, "
                    "no new root folders (#8698)"
                )
    return failures


def _test_structure_failures(
    merge_base: str, head: str, touched: List[str], body: str = ""
) -> List[str]:
    """Check (r): generated mirrored tests + manual retirement (#8621)."""
    failures: List[str] = []
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout
    added: List[str] = []
    deleted: List[str] = []
    renamed: List[tuple] = []
    modified: List[str] = []
    for line in status_text.splitlines():
        fields = line.split("\t")
        if len(fields) < 2:
            continue
        code = fields[0]
        if code.startswith("R") and len(fields) >= 3:
            renamed.append((fields[1], fields[2]))
        elif code in ("A", "C", "T"):
            added.append(fields[-1])
        elif code == "D":
            deleted.append(fields[1])
        elif code == "M":
            modified.append(fields[1])

    # (1) No new flat manual tests / flat generated artifacts.
    for path in added:
        if _is_flat_manual_test(path) or path.startswith("tests/generated/"):
            failures.append(
                f"(r) generated mirrored tests: new flat manual test "
                f"{path} — tests mirror capabilities: place it under "
                "classified mirrored tests/supra/<capability>/<level>/ "
                "per QA grammar (#8187/#8621, "
                "owner direction 2026-12-25)"
            )
    for path in added:
        if (
            _is_test_file(path)
            and _mirrored_capability(path)
            and not _MIRRORED_GRAMMAR_RE.match(path)
        ):
            failures.append(
                f"(r) generated mirrored tests: unclassified mirrored "
                f"test {path} — QA standard grammar is "
                "tests/supra/<capability>/<level>/<subject>.<type>."
                "<size>.<integrity>.test.ts (#8187/#8621)"
            )
    for _old, new in renamed:
        if (
            _is_test_file(new)
            and _mirrored_capability(new)
            and not _MIRRORED_GRAMMAR_RE.match(new)
        ):
            failures.append(
                f"(r) generated mirrored tests: unclassified mirrored "
                f"test {new} — QA standard grammar is "
                "tests/supra/<capability>/<level>/<subject>.<type>."
                "<size>.<integrity>.test.ts (#8187/#8621)"
            )
        if _is_flat_manual_test(new):
            failures.append(
                f"(r) generated mirrored tests: test renamed to flat "
                f"manual path {new} — rename into the mirrored suite "
                "tests/supra/<capability>/<level>/ per QA grammar "
                "so the manual suite shrinks (#8621)"
            )

    # Capability code touched in this diff.
    touched_caps = set()
    for path in touched:
        parts = path.split("/")
        if (
            len(parts) >= 4
            and parts[0] == "src"
            and parts[1] == "supra"
            and not path.endswith(".md")
        ):
            touched_caps.add(parts[2])
    # (4) Derived census (#8643): net manual growth fails, always.
    base_census = _manual_census(merge_base)
    head_census = _manual_census(head)
    if head_census["total"] > base_census["total"]:
        failures.append(
            "(r) generated mirrored tests: net manual growth "
            f"{base_census['total']}->{head_census['total']} manual "
            "test file(s) — manual census never increases; retire "
            "the equivalent manual test in the same PR on generated "
            "equivalence (#8643, owner direction 2026-12-25)"
        )
    for family in sorted(set(base_census) | set(head_census)):
        if family == "total":
            continue
        if head_census.get(family, 0) > base_census.get(family, 0):
            failures.append(
                "(r) generated mirrored tests: manual census growth "
                f"in family {family} "
                f"{base_census.get(family, 0)}->{head_census.get(family, 0)} "
                "— per-family manual counts never increase (#8643)"
            )
    generated_added = [
        path for path in added if _is_generated_test(path)
    ] + [
        new for _old, new in renamed if _is_generated_test(new)
    ]
    code_touched = any(
        (path.startswith("src/") or path.startswith("scripts/"))
        and not path.endswith(".md")
        for path in touched
    )
    if (
        (code_touched or generated_added)
        and base_census["total"] > 0
        and head_census["total"] >= base_census["total"]
    ):
        failures.append(
            "(r) generated mirrored tests: manual census does not "
            f"decrease {base_census['total']}->{head_census['total']} "
            "— a code/generated PR retires at least one equivalent "
            "manual test in the same PR until none remain; rename "
            "to a mirrored manual suite is not retirement (#8643)"
        )
    # (5) Family pairing + (q) cross-check (#8643). Skipped when the
    # body is unavailable (diff-only aggregate); per-PR evaluation
    # carries the body and enforces it.
    if body and generated_added:
        gen_line = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$",
            body,
        )
        if gen_line and gen_line.group(1).lower() != "generated":
            failures.append(
                "(r) generated mirrored tests: generated test delta "
                "with Generation: "
                f"{gen_line.group(1).lower()} declaration — check (q) "
                "declaration must match the delta (#8643)"
            )
        named_retired = set(
            re.findall(r"tests/[\w./-]+\.(?:test|spec)\.(?:tsx|ts|jsx|js)\b", gen_line.group(2) if gen_line else "")
        )
        actual_retired = {
            path for path in deleted
            if _is_test_file(path) and not _is_generated_test(path)
        } | {
            old for old, new in renamed
            if _is_test_file(old) and not _is_generated_test(old)
            and _is_generated_test(new)
        }
        if len(named_retired & actual_retired) < len(generated_added):
            failures.append(
                "(r) generated mirrored tests: new generated family "
                f"({', '.join(sorted(generated_added))}) without named "
                "equivalent manual retirement in the Generation: line "
                "— name each retired manual test path; it must be "
                "deleted/archived in this same PR on generated "
                "equivalence (#8643)"
            )
    if not touched_caps:
        return failures

    # (2) Generated mirrored delta per touched capability.
    generated_delta = set()
    for path in added + modified:
        cap = _generated_capability(path, head)
        if cap:
            generated_delta.add(cap)
    for _old, new in renamed:
        cap = _generated_capability(new, head)
        if cap:
            generated_delta.add(cap)
    for cap in sorted(touched_caps - generated_delta):
        failures.append(
            f"(r) generated mirrored tests: src/supra/{cap}/ touched "
            f"without a generated test delta under "
            f"tests/supra/{cap}/<level>/ (generated, QA grammar) — generate from the one "
            "definition through the CTO generation pipeline "
            "(#8163/#8116), no private generator, no manual-only "
            "coverage (#8621)"
        )

    # (3) Manual retirement ratchet until no flat manual tests remain.
    retired = sum(1 for path in deleted if _is_flat_manual_test(path))
    retired += sum(
        1
        for old, new in renamed
        if _is_flat_manual_test(old) and _mirrored_capability(new)
    )
    if retired == 0:
        head_tests = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", head, "tests"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout.splitlines()
        flat_remaining = sum(1 for path in head_tests if _is_flat_manual_test(path))
        if flat_remaining > 0:
            failures.append(
                "(r) generated mirrored tests: capability-code PR "
                "retires no flat manual test — rename/move at least "
                "one flat manual test into the mirrored generated suite "
                "preserving its titles (check (i)), or "
                "delete it on named generated-equivalence, until "
                f"none remain ({flat_remaining} flat manual test "
                "file(s) at head) (#8621, owner direction 2026-12-25)"
            )
    return failures


_MANUAL_SURFACE_DIRS = {"catalogue", "catalog", "registry", "doors"}
_MANUAL_SURFACE_NAME = re.compile(
    r"(catalogue|catalog|registry|doors?)(\.[a-z]+)?\.(ts|tsx|js|mjs|json)$",
    re.IGNORECASE,
)
# Check (u) content patterns (#8743): hand operation registries at any
# src/** path, however the file is named or wherever it is moved.
_HAND_OPERATIONS_RE = re.compile(
    r"\b[A-Z][A-Z0-9_]*_(?:DOOR_OPERATIONS|OPERATIONS)\b\s*(?::[^=\n]*)?=\s*[\[{]"
)
_FAKE_GENERATED_DEFINITIONS_RE = re.compile(
    r"\b[A-Z][A-Z0-9_]*_GENERATED_DEFINITIONS\b"
)
_SCOPE_MCP_ENTRY_RE = re.compile(r"""\bscope\s*:\s*["']mcp:[^"']*["']\s*[,}]""")
_OPERATION_ENTRY_FIELD_RE = re.compile(r"\b(?:inputSchema|handler)\s*:")
_DEFINE_OPERATION_RE = re.compile(
    r"\bdefine(Door|Operation)(?:<[^>]*>)?\s*\("
)
# A generated claim is proven only by a header naming its generator
# (#8716): a bare "@generated DO NOT EDIT" typed by hand proves
# nothing. Real headers read "GENERATED by `scripts/generate/...`".
_GENERATED_HEADER_RE = re.compile(
    r"(?:auto-)?generated\s+by\s+`?[^\s`]+|@generated\s+by\s+\S+",
    re.IGNORECASE,
)
# Structured definition keys only (#8716): the marker words in a
# comment or prose string are not a capability definition.
_DEFINITION_MARKERS = {
    "identity": re.compile(r"\bidentity\s*:"),
    "operations": re.compile(r"\boperations\s*:"),
    "data": re.compile(r"\bdata\s*:"),
    "ui": re.compile(r"\bui\s*:"),
    "testInvariants": re.compile(r"\btestInvariants\s*:"),
}
# Retired operation-entry shape (#8716): scope/inputSchema/
# outputSchema beside a handler, however the entry is named.
_RETIRED_ENTRY_RE = re.compile(
    r"\b(?:scope|inputSchema|outputSchema)\s*:"
)
_HANDLER_FIELD_RE = re.compile(r"\bhandler\s*:")
_PUSH_EXPANSION_RE = re.compile(
    r"\b[A-Z][A-Z0-9_]*_(?:DOOR_OPERATIONS|OPERATIONS)\s*\.\s*push\s*\("
)
_FAKE_PROJECTION_RE = re.compile(
    r"\b[A-Za-z][A-Za-z0-9_]*_GENERATED_DEFINITIONS\b[^=\n]*=\s*"
    r"[^;\n]*\.map\s*\("
    r"|\bgeneratedDefinitions\b[^=\n]*=\s*[^;\n]*\.map\s*\("
)
# The one definition/registrar homes may name the retired
# projections they derive; everywhere else they are hand shapes.
_DEFINITION_HOME_FILES = {
    "src/supra/supravia/doors/defineDoor.ts",
    "src/supra/supravia/doors/registerDoors.ts",
    "src/supra/supravia/doors/gatewayRegistrar.ts",
    "src/supra/supravia/gateway/defineOperation.ts",
    "src/supra/supravia/gateway/registerMcpOperations.ts",
    "src/supra/supravia/gateway/registerApiOperations.ts",
    "src/supra/suprareg/catalogue/operations.ts",
}
_DEFINE_DOOR_REQUIRED = {
    "capability", "slug", "operation", "method", "path",
    "description", "schema", "permission", "service",
    "execution", "audit", "source",
}
_DEFINE_OPERATION_REQUIRED = {
    "capability", "slug", "operation", "method", "path",
    "description", "source",
}
_DEFINE_DOOR_RETIRED = {
    "operationId", "inputSchema", "outputSchema", "mcpInputSchema",
    "auth", "handler", "scope", "hitl",
}


def _contents_at(ref: str, paths: List[str]) -> Dict[str, str]:
    """Batch-read file contents at a ref (missing paths map to '')."""
    contents: Dict[str, str] = {path: "" for path in paths}
    if not paths:
        return contents
    proc = subprocess.run(
        ["git", "cat-file", "--batch"],
        input="".join(f"{ref}:{path}\n" for path in paths).encode(),
        capture_output=True,
    )
    out = proc.stdout
    pos = 0
    for path in paths:
        newline = out.find(b"\n", pos)
        if newline < 0:
            break
        header = out[pos:newline].decode("utf-8", "replace")
        pos = newline + 1
        parts = header.split(" ")
        if len(parts) < 3 or parts[1] == "missing":
            continue
        try:
            size = int(parts[2])
        except ValueError:
            continue
        contents[path] = out[pos:pos + size].decode("utf-8", "replace")
        pos += size + 1  # blob plus the batch trailing newline
    return contents

def _strip_comments_and_strings(content: str) -> str:
    """Blank comments/strings so prose mentions are not call sites."""
    out = []
    i, n = 0, len(content)
    while i < n:
        pair = content[i:i + 2]
        if pair == "//":
            end = content.find("\n", i)
            end = n if end < 0 else end
            out.append(" " * (end - i)); i = end
        elif pair == "/*":
            end = content.find("*/", i + 2)
            end = n if end < 0 else end + 2
            out.append("".join("\n" if c == "\n" else " " for c in content[i:end])); i = end
        elif content[i] in "\"'`":
            quote = content[i]; j = i + 1
            while j < n:
                if content[j] == "\\":
                    j += 2; continue
                if content[j] == quote:
                    j += 1; break
                if quote != "`" and content[j] == "\n":
                    break
                j += 1
            out.append("".join("\n" if c == "\n" else " " for c in content[i:j])); i = j
        else:
            out.append(content[i]); i += 1
    return "".join(out)


def _top_level_keys(obj: str) -> set:
    """Keys at brace-depth 1 of an object literal (stripped code)."""
    keys = set()
    depth = 0
    i = 0
    while i < len(obj):
        char = obj[i]
        if char in "{[(":
            depth += 1
        elif char in "}])":
            depth -= 1
        elif depth == 1 and (char.isalpha() or char == "_"):
            match = re.match(r"([A-Za-z_]\w*)\s*([:,}])", obj[i:])
            if match:
                keys.add(match.group(1))
                i += match.end() - 1
        i += 1
    return keys


def _define_call_problems(content: str) -> List[str]:
    """Incomplete/retired defineDoor/defineOperation declarations.

    A declaration is conforming only with every required key of the
    one definition (spread of an in-file const object resolves) and
    no retired top-level spelling (#8716). Comments/strings naming
    defineDoor are not declarations.
    """
    problems: List[str] = []
    code = _strip_comments_and_strings(content)
    const_objects: Dict[str, set] = {}
    for match in re.finditer(
        r"\bconst\s+([A-Za-z_]\w*)\s*(?::[^=]+)?=\s*\{", code
    ):
        start = match.end() - 1
        depth = 0
        i = start
        while i < len(code):
            depth += (code[i] == "{") - (code[i] == "}")
            i += 1
            if depth == 0:
                break
        const_objects[match.group(1)] = _top_level_keys(code[start:i])
    for match in _DEFINE_OPERATION_RE.finditer(code):
        kind = match.group(1)
        # Skip the mechanism's own function definition.
        if re.search(r"function\s+$", code[:match.start()]):
            continue
        i = match.end()
        depth = 1
        while i < len(code) and depth:
            depth += (code[i] == "(") - (code[i] == ")")
            i += 1
        arg = code[match.end():i - 1].strip()
        if not arg.startswith("{"):
            problems.append(
                f"define{kind} declaration is not an object definition"
            )
            continue
        keys = _top_level_keys(arg)
        for spread in re.findall(r"\.\.\.([A-Za-z_]\w*)", arg):
            keys |= const_objects.get(spread, set())
        required = (
            _DEFINE_DOOR_REQUIRED if kind == "Door"
            else _DEFINE_OPERATION_REQUIRED
        )
        missing = sorted(required - keys)
        if missing:
            problems.append(
                f"define{kind} declaration missing {', '.join(missing)}"
            )
        if kind == "Door":
            retired = sorted(_DEFINE_DOOR_RETIRED & keys)
            if retired:
                problems.append(
                    "defineDoor declaration uses retired spelling(s) "
                    + ", ".join(retired)
                )
    return problems


def _has_conforming_define(content: str) -> bool:
    code = _strip_comments_and_strings(content)
    return bool(_DEFINE_OPERATION_RE.search(code)) and not _define_call_problems(content)


def _is_manual_surface_path(path: str) -> bool:
    seg = path.split("/")
    return bool(
        _MANUAL_SURFACE_DIRS.intersection(seg[:-1])
        or _MANUAL_SURFACE_NAME.search(seg[-1].lower())
    )


def _is_generated_claim(path: str) -> bool:
    seg = path.split("/")
    return ".generated." in seg[-1].lower() or "generated" in seg[:-1]


def _has_generated_header(content: str) -> bool:
    return bool(_GENERATED_HEADER_RE.search("\n".join(content.splitlines()[:40])))


def _definition_claim(path: str) -> bool:
    seg = path.split("/")
    stem = seg[-1].lower().split(".")[0]
    return stem in ("definition", "definitions") or bool(
        {"definition", "definitions"}.intersection(seg[:-1])
    )


def _definition_exact_name(path: str) -> bool:
    return path.split("/")[-1].lower().split(".")[0] in ("definition", "definitions")


def _missing_definition_markers(content: str) -> List[str]:
    code = _strip_comments_and_strings(content)
    return [
        name for name, pattern in _DEFINITION_MARKERS.items()
        if not pattern.search(code)
    ]


def _manual_surface_exempt(path: str, content: str) -> bool:
    """Proven exemption only (#8743): no name-only bypasses."""
    if ".deprecated." in path:
        return True
    if path in _DEFINITION_HOME_FILES:
        return True
    if _has_conforming_define(content):
        return True
    if _is_generated_claim(path) and _has_generated_header(content):
        return True
    if _definition_claim(path) and not _missing_definition_markers(content):
        return True
    return False


def _manual_surface_failures(merge_base: str, head: str) -> List[str]:
    """Check (u): no new/expanded manual catalogue/registry/door (#8695/#8743)."""
    failures: List[str] = []
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    added: List[str] = []
    modified: List[str] = []
    renamed: List[tuple] = []
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        code = parts[0]
        if code.startswith("R") and len(parts) >= 3:
            renamed.append((parts[1], parts[2]))
        elif code.startswith(("A", "C")):
            added.append(parts[-1])
        elif code.startswith("M"):
            modified.append(parts[-1])

    def _src_code(path: str) -> bool:
        return (
            path.startswith("src/")
            and ".test." not in path
            and ".spec." not in path
            and not path.endswith(".md")
        )

    introduced = [p for p in added if _src_code(p)] + [
        new for _old, new in renamed if _src_code(new)
    ]
    touched = introduced + [p for p in modified if _src_code(p)]
    contents = _contents_at(head, sorted(set(touched)))

    # (1) Filename/dir gate with proven exemptions (#8743 tightened):
    # a generated/definition name alone no longer exempts anything.
    for path in introduced:
        content = contents.get(path, "")
        if _manual_surface_exempt(path, content):
            continue
        if _is_manual_surface_path(path):
            failures.append(
                f"(u) capability definition: new manual surface {path} — "
                "author it once in the capability definition and generate "
                "catalogue/API/MCP/UI/tests via the one CTO pipeline "
                "(#8116/#8695/#8743, application-integration-standard.md); "
                "hand-maintained catalogue/registry/door files are rejected. "
                "Exemption is proven only: @generated/DO NOT EDIT header, "
                "exact definition name/dir declaring "
                "identity/operations/data/ui/test markers, or "
                "defineDoor/defineOperation in the same file"
            )
        elif _definition_exact_name(path) and _missing_definition_markers(content):
            failures.append(
                f"(u) capability definition: incomplete definition {path} "
                "missing marker(s) "
                f"{', '.join(_missing_definition_markers(content))} — a "
                "capability definition declares identity/operations/data/"
                "ui/test invariants in the one definition (#8695/#8743); "
                "a definition filename alone is not an exemption"
            )
        elif _is_generated_claim(path) and not _has_generated_header(content):
            failures.append(
                f"(u) capability definition: fake generated surface {path} "
                "has no @generated/DO NOT EDIT header — generated output "
                "carries the header and regenerates from the one "
                "definition; hand files may not claim generated "
                "(#8695/#8743)"
            )

    # (2) Content scan (#8743): added lines in src/** at any path.
    # Net-new per file: expanding an existing manual registry fails,
    # removing entries (conformance migration) passes. Introduced
    # files (added/renamed/copied) scan whole, so a rename of a hand
    # registry to operations.ts outside doors/ still fails.
    diff_text = subprocess.run(
        ["git", "diff", "--unified=0", "-M", f"{merge_base}...{head}", "--", "src"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    added_lines: Dict[str, List[str]] = {}
    removed_lines: Dict[str, List[str]] = {}
    current: Optional[str] = None
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            target = line[4:].strip()
            current = target[2:] if target.startswith("b/") else None
            continue
        if current is None:
            continue
        if line.startswith("+") and not line.startswith("+++"):
            added_lines.setdefault(current, []).append(line[1:])
        elif line.startswith("-") and not line.startswith("---"):
            removed_lines.setdefault(current, []).append(line[1:])

    introduced_set = set(introduced)
    for path in sorted(set(touched)):
        content = contents.get(path, "")
        if ".deprecated." in path or path in _DEFINITION_HOME_FILES:
            continue
        # Definition conformance (#8716): every defineDoor/
        # defineOperation declaration in a touched file is complete
        # with no retired spelling — one conforming call beside an
        # incomplete one, or a comment naming defineDoor, passes
        # nothing.
        for problem in _define_call_problems(content):
            failures.append(
                f"(u) capability definition: {problem} in {path} — "
                "declare schema/permission/service (defineDoor) or "
                "identity/method/path/description/source "
                "(defineOperation) once in the one definition "
                "(#8578/#8695/#8716); incomplete definitions and "
                "retired scope/inputSchema/outputSchema/handler "
                "spellings are rejected"
            )
        proven_generated = (
            _is_generated_claim(path) and _has_generated_header(content)
        )
        if proven_generated:
            continue
        if path in introduced_set:
            scan_added = content.splitlines()
            scan_removed: List[str] = []
        else:
            scan_added = added_lines.get(path, [])
            scan_removed = removed_lines.get(path, [])
        added_text = _strip_comments_and_strings("\n".join(scan_added))
        removed_text = _strip_comments_and_strings("\n".join(scan_removed))

        def _net(pattern: "re.Pattern[str]") -> int:
            return len(pattern.findall(added_text)) - len(
                pattern.findall(removed_text)
            )

        patterns = []
        conforming = _has_conforming_define(content)
        if _net(_HAND_OPERATIONS_RE) > 0 and not conforming:
            patterns.append("*_DOOR_OPERATIONS/*_OPERATIONS hand array")
        if _net(_PUSH_EXPANSION_RE) > 0:
            patterns.append("*_OPERATIONS.push hand-registry expansion")
        if _net(_FAKE_PROJECTION_RE) > 0:
            patterns.append("fake *_GENERATED_DEFINITIONS .map projection")
        elif _net(_FAKE_GENERATED_DEFINITIONS_RE) > 0 and not conforming:
            patterns.append("fake *_GENERATED_DEFINITIONS projection")
        # Retired entry shape fails even beside a conforming
        # declaration (#8716): net-new scope/inputSchema/
        # outputSchema entries carrying a handler.
        retired_net = _net(_RETIRED_ENTRY_RE)
        handler_net = _net(_HANDLER_FIELD_RE)
        if retired_net > 0 and handler_net > 0:
            patterns.append(
                "retired scope/inputSchema/outputSchema/handler "
                "operation entry"
            )
        elif (
            _net(_SCOPE_MCP_ENTRY_RE) > 0
            and _OPERATION_ENTRY_FIELD_RE.search(added_text)
        ):
            patterns.append("scope: 'mcp:' operation entry with inputSchema/handler")
        for pattern in patterns:
            failures.append(
                f"(u) capability definition: hand operation registry in "
                f"{path} ({pattern}) — declare operations once via "
                "defineDoor/defineOperation in the capability definition "
                "and generate API/MCP/catalogue/tests via the one CTO "
                "pipeline (#8116/#8695/#8743); expanding or renaming a "
                "manual registry is not a bypass, removing it passes. "
                "registerTool registrar gating is check (v) #8333"
            )

    # (3) Derived census, never up. Same proven-exemption rules at
    # base and head, no stored baseline/pin; no second hand-door
    # count (non-duplicative with the content scan above).
    def _census(ref: str) -> int:
        listing = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", ref],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        ).stdout
        candidates = [
            path for path in listing.splitlines()
            if _src_code(path) and _is_manual_surface_path(path)
        ]
        candidate_contents = _contents_at(ref, candidates)
        return sum(
            1 for path in candidates
            if not _manual_surface_exempt(path, candidate_contents.get(path, ""))
        )

    base_count, head_count = _census(merge_base), _census(head)
    if head_count > base_count:
        failures.append(
            "(u) capability definition: manual-surface census increased "
            f"{base_count}->{head_count} — existing manual surfaces only "
            "shrink by deprecation proof (#8695/#8743)"
        )
    return failures

_REGISTER_TOOL_RE = re.compile(
    r"\.registerTool\s*\("
    r"|\[\s*registerTool\s*\]\s*\("
    r"|(?:const|let|var)\s+[A-Za-z_]\w*\s*=\s*[\w.]*\.registerTool\b"
)
_APPROVED_REGISTRAR = "src/supra/supravia/gateway/registerMcpOperations.ts"
_APPROVED_REGISTRARS = {_APPROVED_REGISTRAR, "src/supra/supravia/doors/registerDoors.ts"}


def _register_tool_census(ref: str) -> Dict[str, int]:
    """Derived hand registerTool census at a ref (#8333)."""
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "src"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    candidates = [
        path for path in listing.splitlines()
        if path.endswith((".ts", ".tsx"))
        and ".test." not in path and ".spec." not in path
        and ".deprecated." not in path
        and path not in _APPROVED_REGISTRARS
    ]
    contents = _contents_at(ref, candidates)
    census: Dict[str, int] = {}
    for path in candidates:
        content = contents.get(path, "")
        if _has_generated_header(content):
            continue
        count = len(_REGISTER_TOOL_RE.findall(
            _strip_comments_and_strings(content)))
        count += len(re.findall(
            r"\[\s*[\"']registerTool[\"']\s*\]\s*\(", content
        ))
        if count:
            census[path] = count
    return census


def _register_tool_failures(merge_base: str, head: str) -> List[str]:
    """Check (v): hand registerTool census only shrinks (#8333)."""
    failures: List[str] = []
    base_census = _register_tool_census(merge_base)
    head_census = _register_tool_census(head)
    # Renames carry their base count to the new path (migration
    # rename is not new hand registration; expansion still fails).
    status_text = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    carried: Dict[str, int] = {}
    for line in status_text.splitlines():
        parts = line.split("\t")
        if len(parts) >= 3 and parts[0].startswith("R"):
            carried[parts[2]] = base_census.get(parts[1], 0)
    for path in sorted(head_census):
        allowed = max(base_census.get(path, 0), carried.get(path, 0))
        if head_census[path] > allowed:
            failures.append(
                "(v) registerTool ratchet: hand registerTool in "
                f"{path} {allowed}->{head_census[path]} — declare the "
                "operation once with defineOperation and "
                "register through registerMcpOperations/the generated gateway "
                "(#8333, supravia-SW-11); hand registerTool outside "
                f"{_APPROVED_REGISTRAR} only shrinks, no allowlist"
            )
    base_total, head_total = sum(base_census.values()), sum(head_census.values())
    if head_total > base_total:
        failures.append(
            "(v) registerTool ratchet: hand registerTool census "
            f"increased {base_total}->{head_total} — existing hand "
            "sites migrate to the one registrar, never expand (#8333)"
        )
    return failures


def _residency_allowlist(merge_base: str, head: str) -> set:
    """Externalized residency allowlist, trusted base first (#8716)."""
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/residency.json"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace",
        )
        if proc.returncode == 0:
            try:
                data = json.loads(proc.stdout)
                return {
                    entry.get("family")
                    for entry in data.get("allowedOutsideFamilies") or []
                    if entry.get("family") and entry.get("reason")
                }
            except Exception:
                return set()
    return set()


def _residency_census(ref: str, allowed: set) -> Dict[str, int]:
    """Derived outside-capability-home census at a ref (#8716)."""
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "src"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace",
    ).stdout
    census: Dict[str, int] = {}
    for path in listing.splitlines():
        seg = path.split("/")
        if len(seg) < 2 or seg[1] == "supra":
            continue
        if ".test." in path or ".spec." in path or path.endswith(".md"):
            continue
        if ".deprecated." in path:
            continue
        family = seg[1] if len(seg) > 2 else "(root)"
        if family in allowed:
            continue
        census[family] = census.get(family, 0) + 1
    return census


def _residency_failures(
    merge_base: str, head: str, touched: List[str]
) -> List[str]:
    """Check (w): residency census only shrinks (#8716/#8117)."""
    failures: List[str] = []
    allowed = _residency_allowlist(merge_base, head)
    base_census = _residency_census(merge_base, allowed)
    head_census = _residency_census(head, allowed)
    for family in sorted(head_census):
        if head_census[family] > base_census.get(family, 0):
            failures.append(
                f"(w) residency census: src/{family}/ outside "
                f"capability homes grew "
                f"{base_census.get(family, 0)}->{head_census[family]} "
                "— new code lives in src/supra/<capability>/ behind "
                "its barrel, or the externalized allowlist in "
                "config/residency.json names the framework/entry "
                "reason (#8716/#8117); no hand baseline"
            )
    base_total = sum(base_census.values())
    head_total = sum(head_census.values())
    if head_total > base_total:
        failures.append(
            f"(w) residency census: outside-home total increased "
            f"{base_total}->{head_total} — residency only shrinks "
            "toward zero (#8716/#8117)"
        )
    capability_code = [
        path for path in touched
        if path.startswith("src/supra/") and not path.endswith(".md")
        and ".test." not in path
    ]
    if capability_code and base_total > 0 and head_total >= base_total:
        failures.append(
            f"(w) residency census: capability-code PR "
            f"({capability_code[0]}) does not shrink outside-home "
            f"residency {base_total}->{head_total} — move or "
            "archive on successor proof at least one outside-home "
            "file into its capability home in the same PR until "
            "zero (#8716/#8117)"
        )
    return failures

_ARCHIVE_MARKER_RE = re.compile(
    r'superseded-by"?\s*[:=]\s*"?([^\s"\'`)\],;]+)'
)


def _archive_census(ref: str) -> Dict[str, Any]:
    """Derived archive census at a ref (#8290 census, gate-enforced).

    Same definitions as scripts/ci/archive-census.mjs (canonical
    superseded-by marker, successor exists, successor not deprecated),
    plus doubleArchive (archive/archive/** copies). Counts derive from
    the tree at the ref — no stored baseline a PR can raise to pass.
    """
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", ref, "archive"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    entries = [p for p in listing.splitlines() if p.startswith("archive/")]
    all_files = set(
        subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", ref],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        ).stdout.splitlines()
    )
    markers: Dict[str, str] = {}
    grep = subprocess.run(
        ["git", "grep", "-I", "-E",
         r'superseded-by"?[[:space:]]*[:=]', ref, "--", "archive"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    lines = []
    for raw in grep.stdout.splitlines():
        rest = raw[len(ref) + 1:] if raw.startswith(ref + ":") else raw
        path, sep, line = rest.partition(":")
        if sep and path.startswith("archive/"):
            lines.append(f"{path}\t{line}")
    for raw in lines:
        path, _, line = raw.partition("\t")
        if path in markers or path not in entries:
            continue
        match = _ARCHIVE_MARKER_RE.search(line)
        if match:
            markers[path] = match.group(1).rstrip(".:")
    successors = sorted({s for s in markers.values() if s in all_files})
    successor_heads = _contents_at(ref, successors)
    per_entry: Dict[str, Optional[str]] = {}
    unmarked = missing = deprecated_successor = 0
    for path in entries:
        successor = markers.get(path)
        if not successor:
            unmarked += 1
            per_entry[path] = "unmarked"
        elif successor not in all_files:
            missing += 1
            per_entry[path] = f"missing successor {successor}"
        elif (
            successor.startswith("archive/")
            or ".deprecated." in successor
            or re.search(
                r"@deprecated|superseded-by",
                successor_heads.get(successor, "")[:4096],
            )
        ):
            deprecated_successor += 1
            per_entry[path] = f"deprecated successor {successor}"
        else:
            per_entry[path] = None
    return {
        "entries": len(entries),
        "unmarked": unmarked,
        "missingSuccessor": missing,
        "successorLess": unmarked + missing,
        "deprecatedSuccessor": deprecated_successor,
        "doubleArchive": sum(
            1 for p in entries if p.startswith("archive/archive/")
        ),
        "perEntry": per_entry,
    }


def _archive_convergence_failures(merge_base: str, head: str) -> List[str]:
    """Check (z): archive convergence (owner 2026-12-27, SupraOne).

    Archive/deprecate is proof, not a label: every archive entry a PR
    adds, renames to, or modifies must carry the canonical
    superseded-by marker naming a successor that exists on head and
    is itself live (not archived/deprecated), and may never be a
    double-archive copy. The derived census (successorLess,
    deprecatedSuccessor, doubleArchive) never increases base->head,
    so archived-without-successor debt only shrinks toward zero and
    no stored baseline can be raised in the same PR to pass.
    """
    failures: List[str] = []
    base_census = _archive_census(merge_base)
    head_census = _archive_census(head)
    for metric in ("successorLess", "deprecatedSuccessor", "doubleArchive"):
        if head_census[metric] > base_census[metric]:
            failures.append(
                f"(z) archive convergence: {metric} increased "
                f"{base_census[metric]}->{head_census[metric]} — "
                "archived entries name a live successor with the "
                "canonical superseded-by marker, double-archive "
                "copies are deleted not added, and successor-less "
                "debt only shrinks toward zero (SupraOne, #8287)"
            )
    status = subprocess.run(
        ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout.splitlines()
    touched_archive: List[str] = []
    for line in status:
        parts = line.split("\t")
        if parts[0].startswith("R") and len(parts) == 3:
            target = parts[2]
        elif parts[0] in ("A", "M") and len(parts) == 2:
            target = parts[1]
        else:
            continue
        if target.startswith("archive/"):
            touched_archive.append(target)
    for path in sorted(set(touched_archive)):
        if path.startswith("archive/archive/"):
            failures.append(
                f"(z) archive convergence: {path} is a double-archive "
                "copy — already-archived paths stay at their single "
                "archive/ home, marker updated in place, never "
                "path-mirrored under archive/archive/ (SupraOne, #8287)"
            )
            continue
        problem = head_census["perEntry"].get(path, "unmarked")
        if problem:
            failures.append(
                f"(z) archive convergence: {path} is {problem} — "
                "archive only on proof: canonical superseded-by: "
                "<live successor path> naming a successor that exists "
                "and is not itself deprecated/archived (SupraOne, #8287)"
            )
    return failures



def _standards_glob_regex(pattern: str) -> str:
    return (
        "^"
        + re.escape(pattern)
        .replace(r"\*\*", r".*")
        .replace(r"\*", r"[^/]*")
        .replace(r"\?", r"[^/]")
        + "$"
    )


def _standards_failures(
    merge_base: str, head: str, body: str, check_body_fields: bool
) -> List[str]:
    """Check (aa): standards allow/block, trusted-base, diff-scoped.

    Config: config/full-verification.json `standards` from the
    trusted base tree; head is only the bootstrap fallback before
    the block lands on main (like (o)/(w)), so a PR cannot weaken
    its own gate once the block exists on base. No block anywhere
    means the check is not yet adopted and passes.
    """
    standards = None
    for ref in (merge_base, head):
        proc = subprocess.run(
            ["git", "show", f"{ref}:config/full-verification.json"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace",
        )
        if proc.returncode != 0:
            continue
        try:
            data = json.loads(proc.stdout)
        except Exception:
            return [
                "(aa) standards: config/full-verification.json at "
                f"{ref} is not valid JSON — fix the config, the "
                "gate fails closed"
            ]
        if isinstance(data.get("standards"), dict):
            standards = data["standards"]
            break
    if standards is None:
        return []
    failures: List[str] = []
    today = datetime.date.today()

    # Allow validation first: expired/malformed allows fail closed
    # whether or not any added line relies on them, so a waiver can
    # never silently outlive its review date.
    allows: List[Dict[str, Any]] = []
    for entry in standards.get("allow") or []:
        if not isinstance(entry, dict):
            failures.append(
                "(aa) standards allow: entry is not an object with "
                "id/rules/paths/reason/expires — fix "
                "config/full-verification.json standards.allow"
            )
            continue
        allow_id = entry.get("id") or "<unnamed>"
        missing = [
            key for key in ("id", "rules", "paths", "reason", "expires")
            if not entry.get(key)
        ]
        if missing:
            failures.append(
                f"(aa) standards allow '{allow_id}': missing "
                f"{', '.join(missing)} — every allow names the rule "
                "ids and path globs it exempts, a reason, and an "
                "expires date (block wins over a blanket allow)"
            )
            continue
        try:
            expires = datetime.date.fromisoformat(str(entry["expires"]))
        except ValueError:
            failures.append(
                f"(aa) standards allow '{allow_id}': expires "
                f"'{entry['expires']}' is not a YYYY-MM-DD date"
            )
            continue
        if expires < today:
            failures.append(
                f"(aa) standards allow '{allow_id}' expired "
                f"{expires.isoformat()} — renew it in "
                "config/full-verification.json standards.allow "
                "with a fresh reason/date or remove the waiver "
                "and fix the code"
            )
            continue
        allows.append(entry)

    def exempt(rule_id: str, path: str) -> bool:
        # Block wins: only an unexpired allow naming this exact
        # rule id and a matching path glob exempts the line.
        for entry in allows:
            if rule_id not in (entry.get("rules") or []):
                continue
            if any(
                re.match(_standards_glob_regex(str(glob)), path)
                for glob in entry.get("paths") or []
            ):
                return True
        return False

    rules: List[Dict[str, Any]] = []
    for rule in standards.get("block") or []:
        if not isinstance(rule, dict) or not rule.get("id") \
                or not rule.get("pattern") or not rule.get("paths"):
            failures.append(
                "(aa) standards block: every rule names id, "
                "pattern, and paths in config/full-verification.json "
                "standards.block"
            )
            continue
        try:
            re.compile(str(rule["pattern"]))
        except re.error as exc:
            failures.append(
                f"(aa) standards block '{rule['id']}': pattern "
                f"does not compile ({exc})"
            )
            continue
        rules.append(rule)

    diff_text = subprocess.run(
        ["git", "diff", "--unified=0", "-M", f"{merge_base}...{head}"],
        capture_output=True, text=True, encoding="utf-8",
        errors="replace", check=True,
    ).stdout
    current_path = None
    reported: Set[Any] = set()
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            target = line[4:].strip()
            current_path = target[2:] if target.startswith("b/") else target
            continue
        if not line.startswith("+") or line.startswith("+++"):
            continue
        if current_path is None or current_path == "/dev/null":
            continue
        if current_path.startswith("archive/") \
                or ".deprecated." in current_path:
            continue
        added = line[1:]
        for rule in rules:
            if not any(
                re.match(_standards_glob_regex(str(glob)), current_path)
                for glob in rule.get("paths") or []
            ):
                continue
            if not re.search(str(rule["pattern"]), added):
                continue
            if exempt(str(rule["id"]), current_path):
                continue
            key = (rule["id"], current_path)
            if key in reported:
                continue
            reported.add(key)
            failures.append(
                f"(aa) standards [{rule['id']}]: {current_path} "
                f"added line violates the standard — "
                f"{rule.get('message') or rule['id']} "
                "(config/full-verification.json standards; "
                "diff-scoped, block wins over any blanket allow)"
            )

    if check_body_fields:
        for field_entry in standards.get("requiredBodyFields") or []:
            if not isinstance(field_entry, dict) \
                    or not field_entry.get("field"):
                failures.append(
                    "(aa) standards requiredBodyFields: every "
                    "entry names a field in "
                    "config/full-verification.json"
                )
                continue
            field = str(field_entry["field"])
            match = re.search(
                r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
                + re.escape(field) + r"\s*:\s*(\S.*)$",
                body,
            )
            value = match.group(1).strip() if match else ""
            if not value or value.startswith("<"):
                failures.append(
                    f"(aa) standards: PR body has no '{field}:' "
                    f"line with a value — "
                    f"{field_entry.get('message') or field} "
                    "(gitops §9 business fields; presence only)"
                )
    return failures


def evaluate_policy(
    base: str = "origin/main",
    head: str = "HEAD",
    title: str = "",
    body: str = "",
    labels: Optional[List[str]] = None,
    diff_only: bool = False,
    skip_stale_base: bool = False,
) -> List[str]:
    """Run all policy gate evaluations and return any failure reasons."""
    labels = labels or []
    # Evaluate the branch tree, not a merge-commit tree (see
    # resolve_effective_head), except when evaluating the aggregate
    # merge_group tree where HEAD is already the queue-constructed target tree.
    original_head = head
    if os.environ.get("GITHUB_EVENT_NAME") != "merge_group":
        head = resolve_effective_head(head, base=base)
    # Attribution reads the PR body and labels ONLY (owner direction
    # 2026-10-27, issue #1894). Commit messages are NOT fallback context:
    # a bot must not satisfy (a)/(b)/(c) by pasting an issue ref or a
    # hashtag into a commit message while the PR body carries neither.
    text = body
    full_body = body
    failures: List[str] = []

    # Detect pure documentation PRs (#2555): changes strictly confined to docs/
    # or markdown files outside code, tests, scripts, and workflows.
    touched_files: List[str] = []
    try:
        touched_files = [
            f.strip()
            for f in subprocess.run(
                ["git", "diff", "--name-only", f"{base}...{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            if f.strip()
        ]
    except Exception:
        pass

    is_pure_docs = (
        len(touched_files) > 0
        and all(
            (f.startswith("docs/") or f.endswith(".md"))
            and not f.startswith("changelog.d/")
            and not f.startswith("src/")
            and not f.startswith("tests/")
            and not f.startswith("scripts/")
            and not f.startswith(".github/")
            for f in touched_files
        )
    )

    if not diff_only and not is_pure_docs:
        # (a) Linked issue
        if not re.search(r"(?i)\b(fixes|closes|resolves)\s+#\d+", text) and not re.search(
            r"(OpenAIMP|Qunsultant)/cfagent#\d+", text
        ):
            failures.append(
                "(a) linked issue: PR body/title has no "
                "'Fixes #N' / 'Closes #N' / 'Resolves #N' "
                "and no OpenAIMP/cfagent#N or Qunsultant/cfagent#N reference"
            )

        # (b) Lane label
        has_lane_label = any(label.startswith("lane:") for label in labels) or bool(
            re.search(r"lane:[a-zA-Z0-9_-]+", full_body)
        )
        has_agent_hashtag = bool(re.search(r"#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+", full_body))
        if not (has_lane_label or has_agent_hashtag):
            failures.append(
                "(b) lane label: PR carries no 'lane:*' label "
                "and no valid '#<agent>-<id>' hashtag in body (see gitops §21)"
            )

        # (c) Agent hashtag
        if not re.search(r"#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+", full_body):
            failures.append(
                "(c) agent hashtag: PR body has no '#<agent>-<id>' "
                "hashtag (see AGENTS.md hashtag rule)"
            )

        # (x) Product name (owner 2026-12-26): the product is
        # SupraHub; cfagent is the repository name only and must
        # never appear as the Product value in title or body.
        if re.search(r"(?i)\[Product:\s*cf\s*agent\s*\]", title) or re.search(
            r"(?im)^Product:\s*cf\s*agent\s*$", body
        ):
            failures.append(
                "(x) product name: Product is SupraHub; cfagent is "
                "the repository name only — never Product: cfagent"
            )

        # (h) Process documentation line (gitops §23). Presence only:
        # the gate checks that the §9 checklist line exists in the PR
        # body, never whether the decision it points at was correctly
        # recorded. Checked against the PR body alone (not commit
        # messages), because §23 names the PR body as the pointer.
        if not re.search(r"(?i)process documentation impact\s*:", body):
            failures.append(
                "(h) process documentation: PR body has no "
                "'Process documentation impact:' checklist line "
                "(see gitops §9/§23)"
            )

        # (k) Out-of-scope line (gitops §5/§9, issue #4099). Presence only:
        # the gate checks that the §9 "Out of scope:" line exists in the PR
        # body, never whether the [Out-of-Scope] sub-issues it names are the
        # right ones. "None" is a valid value. Checked against the PR body
        # alone (not commit messages), like (h).
        if not re.search(r"(?i)out of scope\s*:", body):
            failures.append(
                "(k) out of scope: PR body has no "
                "'Out of scope:' line "
                "(see gitops §9, issue #4099)"
            )

        # (l) Reuse class + dependencies lines (gitops §5/§9, issue #5124):
        # Presence only: the gate checks that the §9 "Reuse class:" line
        # exists and names one of reuse / enhancement / new, and that the
        # §9 "Dependencies:" line exists. "None" is a valid Dependencies
        # value. The gate never judges whether the class is right or the
        # dependencies are complete — that is the reviewer's job. Checked
        # against the PR body alone (not commit messages), like (h)/(k).
        if not re.search(r"(?i)reuse class\s*:\s*(reuse|enhancement|new)\b", body):
            failures.append(
                "(l) reuse class: PR body has no "
                "'Reuse class:' line naming reuse, enhancement, or new "
                "(see gitops §5/§9, issue #5124)"
            )
        if not re.search(r"(?i)dependencies\s*:", body):
            failures.append(
                "(l) dependencies: PR body has no "
                "'Dependencies:' line "
                "(see gitops §5/§9, issue #5124)"
            )

        # (o) Doc-sync (owner direction 2026-12-20).
        failures.extend(_doc_sync_failures(base, head, body, touched_files))

        # (q) Fleet routines (owner direction 2026-12-25, issue #8610).
        # Generation-first: the "Generation:" line names how tests /
        # catalogue surfaces were produced — generated (derived from
        # the one definition, evidence named), behavior (generation
        # does not cover this surface, reason named), or
        # not-applicable — and declares no new manual pin/census;
        # check (n) mechanically blocks the pin itself. Decision
        # documentation: the line names a document in this same diff
        # (decision documented the same day, docs in the same PR), or
        # "none — <reason>" when no decision was made; a named doc
        # outside the diff is the unpromoted-decision failure made
        # mechanical. Presence + same-diff proof only, like (h)/(k)/(l).
        gen = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$",
            body,
        )
        if not gen:
            failures.append(
                "(q) generation: PR body has no 'Generation:' line naming "
                "generated, behavior, or not-applicable "
                "(see gitops §9, documentation-promotion §7, issue #8610)"
            )
        elif "no new manual pin/census" not in gen.group(0).lower():
            failures.append(
                "(q) generation: 'Generation:' line lacks the "
                "'no new manual pin/census' declaration "
                "(see gitops §9, documentation-promotion §7, issue #8610)"
            )
        if gen and gen.group(1).lower() == "generated":
            remainder = gen.group(2) or ""
            if not re.search(
                r"tests/[^\s]*generated[^\s]*|scripts/generate/|"
                r"npm run gen|gen:check|generated[^\n]*\.test\.ts",
                remainder,
            ):
                failures.append(
                    "(q) generation: 'Generation: generated' names no "
                    "evidence — name the generated test path or the "
                    "generator that produced the surface in the same "
                    "line (#8610/#8716); the declaration alone is not "
                    "proof of generation"
                )
        # (q) conformance extension (#8743): behavior/not-applicable
        # on src/supra/** capability code must name a residue issue
        # and why generation does not cover the surface. Presence of
        # a bare declaration is not a blanket bypass.
        if gen and gen.group(1).lower() in ("behavior", "not-applicable"):
            supra_touched = [
                path for path in touched_files
                if path.startswith("src/supra/") and not path.endswith(".md")
            ]
            if supra_touched:
                remainder = gen.group(2) or ""
                residue = re.search(r"#\d+", remainder)
                why = re.search(
                    r"(?i)\b(?:because|why|does not cover|not covered|"
                    r"no generator|generator (?:missing|residue|not))\b(.+)",
                    remainder,
                )
                why_words = (
                    [
                        word for word in re.findall(r"[A-Za-z]+", why.group(1))
                        if word.lower()
                        not in ("no", "new", "manual", "pin", "census")
                    ]
                    if why else []
                )
                if not residue or len(why_words) < 4:
                    failures.append(
                        "(q) generation: src/supra/** capability code "
                        f"touched ({supra_touched[0]}) with 'Generation: "
                        f"{gen.group(1).lower()}' naming no residue issue "
                        "and why generation does not cover it — declare "
                        "'Generation: behavior — residue #N because "
                        "<why generation does not cover this surface>; "
                        "no new manual pin/census', or generate from the "
                        "one definition (#8610/#8743)"
                    )
        dec = re.search(
            r"(?im)^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?"
            r"decision documentation\s*:\s*(.+)$",
            body,
        )
        if not dec:
            failures.append(
                "(q) decision documentation: PR body has no "
                "'Decision documentation:' line naming a document updated "
                "in this PR, or 'none — <reason>' "
                "(see gitops §9, documentation-promotion §7, issue #8610)"
            )
        else:
            value = dec.group(1).strip().strip("`")
            if re.match(r"(?i)none\b", value):
                if not re.match(r"(?i)none\s*[—–-]\s*\S.{9,}", value):
                    failures.append(
                        "(q) decision documentation: 'none' needs a reason "
                        "('none — <reason>'); a decision documented nowhere "
                        "is an unpromoted decision "
                        "(see documentation-promotion §7, issue #8610)"
                    )
            else:
                named = re.findall(r"(docs/[\w./-]+\.md|AGENTS\.md)", value)
                if not named:
                    failures.append(
                        "(q) decision documentation: line names no document "
                        "path (docs/…md or AGENTS.md) and is not "
                        "'none — <reason>' "
                        "(see documentation-promotion §7, issue #8610)"
                    )
                elif not any(p in touched_files for p in named):
                    failures.append(
                        "(q) decision documentation: named document "
                        f"{named[0]} is not in this PR's diff; update it in "
                        "this PR or declare 'none — <reason>' "
                        "(see documentation-promotion §7, issue #8610)"
                    )

    # (d) CHANGELOG entry under ## [Unreleased], or a changelog.d fragment.
    # Fragments (issue #1801) end the prepend race: a PR adds one file
    # under changelog.d/ and never touches CHANGELOG.md, so no two PRs
    # write the same file. A direct CHANGELOG entry still passes.
    # Pure documentation PRs (#2555) do not require a changelog fragment or entry.
    if not is_pure_docs:
        try:
            base_changelog = subprocess.run(
                ["git", "show", f"{base}:CHANGELOG.md"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout
            head_changelog_proc = subprocess.run(
                ["git", "show", f"{head}:CHANGELOG.md"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if head_changelog_proc.returncode == 0:
                head_changelog = head_changelog_proc.stdout
            else:
                with open(REPO_ROOT / "CHANGELOG.md", encoding="utf-8") as handle:
                    head_changelog = handle.read()

            base_lines = {line for line in unreleased_section(base_changelog) if line.strip()}
            head_lines = unreleased_section(head_changelog)
            added_entry = any(
                line.strip() and line not in base_lines for line in head_lines
            )
            added_fragment = False
            if not added_entry:
                added_files = subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=A", f"{base}...{head}"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
                for candidate in added_files:
                    if not candidate.startswith("changelog.d/"):
                        continue
                    try:
                        fragment_text = subprocess.run(
                            ["git", "show", f"{head}:{candidate}"],
                            capture_output=True,
                            text=True,
                            encoding="utf-8",
                            errors="replace",
                            check=True,
                        ).stdout
                    except Exception:
                        continue
                    first = next(
                        (line.strip() for line in fragment_text.splitlines() if line.strip()),
                        "",
                    )
                    non_empty = [line.strip() for line in fragment_text.splitlines() if line.strip()]
                    has_bullet = len(non_empty) > 1
                    if first.startswith("### ") and has_bullet:
                        added_fragment = True
                        break
            if not added_entry and not added_fragment:
                failures.append(
                    "(d) CHANGELOG: PR adds no entry under ## [Unreleased] in CHANGELOG.md "
                    "and no changelog.d fragment (an added fragment whose first "
                    "non-empty line is a '### ' section header followed by at least "
                    "one entry line)"
                )
        except Exception as e:
            failures.append(f"(d) CHANGELOG verification error: {e}")

    # (e) Docs scope guard: docs-only PR cannot touch src/ or tests/
    is_docs_pr = bool(
        re.search(r"^(docs(\([^\)]+\))?:|\[docs\])", title.strip(), re.IGNORECASE)
    )
    try:
        touched_files = subprocess.run(
            ["git", "diff", "--name-only", f"{base}...{head}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.splitlines()

        if is_docs_pr:
            disallowed_code_files = [
                f for f in touched_files if f.startswith("src/") or f.startswith("tests/")
            ]
            if disallowed_code_files:
                sample = ", ".join(disallowed_code_files[:5])
                suffix = "..." if len(disallowed_code_files) > 5 else ""
                failures.append(
                    f"(e) docs scope: PR is scoped as documentation ('{title[:30]}...') "
                    f"but touches {len(disallowed_code_files)} code/test file(s): {sample}{suffix}. "
                    "Code changes must not ride in docs PRs."
                )
    except Exception as e:
        failures.append(f"(e) docs scope verification error: {e}")

    deleted_files: set[str] = set()
    head_missing_files: set[str] = set()
    try:
        merge_base = subprocess.run(
            ["git", "merge-base", base, head],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.strip()
    except Exception:
        merge_base = base

    # (f) Stale base reversion guard: ensure branch does not delete files added to base
    # Pure documentation PRs (#2555) cannot touch code files and bypass check (f).
    # Per-PR checks in merge_group bypass check (f) because the aggregate check evaluates
    # the actual queue-rebased tree against base.
    if not is_pure_docs and not skip_stale_base:
        try:

            # Files added to base (e.g. main) since the merge base
            main_added_files = set(
                subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=A", merge_base, base],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )

            # Files present in base but missing in head
            head_missing_files = set(
                subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=D", base, head],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )

            # Also collect files explicitly deleted in the PR branch relative to merge_base
            deleted_files = set(
                subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=D", f"{merge_base}...{head}"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )

            # Issue #3917: (f) used to fail any branch whose tree lacked a
            # file main added AFTER the fork. That branch deleted nothing; the
            # merge queue builds the merge on the latest base and keeps main's
            # file. Failing it turned normal staleness into a rebase-and-wait
            # cycle on every PR, with no integrity gained.
            #
            # A real reversion is narrower: a path THIS branch deleted (its own
            # diff since the merge base) that the base still holds. That stays
            # fatal. Predating main's additions is reported as an advisory.
            base_files = set(
                subprocess.run(
                    ["git", "ls-tree", "-r", "--name-only", base],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )
            # Issue #3917: (f) is a DIAGNOSTIC, not an enforcement gate.
            #
            # It used to fail any branch whose tree lacked a file main added
            # after the fork. Such a branch deleted nothing — the merge queue
            # builds the merge on the latest base and keeps main's file — so
            # the check turned ordinary staleness into "rebase and wait another
            # full CI run" on every PR, while catching nothing that (i) does not
            # already fail: (i) forbids every deletion, with one narrow
            # test-rename allowance. A branch that genuinely deletes main's file
            # is therefore still red, under (i), which is the rule's owner.
            #
            # What remains here is the evidence an author needs: which of main's
            # additions this branch predates, so the queue merge is expected
            # rather than surprising.
            main_added_files = set(
                subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=A", merge_base, base],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )
            head_missing_files = set(
                subprocess.run(
                    ["git", "diff", "--name-only", "--diff-filter=D", base, head],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.splitlines()
            )
            predating_main_additions = sorted(set(head_missing_files) & main_added_files)
            if predating_main_additions:
                sample = ", ".join(predating_main_additions[:5])
                suffix = "..." if len(predating_main_additions) > 5 else ""
                print(
                    f"(f) advisory: the branch predates {len(predating_main_additions)} file(s) main added "
                    f"({sample}{suffix}). The merge queue merges them onto the latest base, so nothing is lost "
                    "and no rebase is required. Any deletion by this branch is still fatal under (i)."
                )
        except Exception as e:
            failures.append(f"(f) stale base verification error: {e}")

    # (i) No-deletion rule (owner direction 2026-10-27, issue #1894)
    # with the test-rename allowance (owner direction 2026-10-27,
    # issue #1917): NO file may be deleted in a PR — any deletion
    # fails, with no label bypass — EXCEPT a deleted test file whose
    # tests all survive in an added test file (see below). Retire by
    # deprecating in place (see (j)): keep the file, mark it
    # deprecated with its superseding reference, and remove it from
    # exports/indexes instead of deleting it. Pure renames (git R
    # status) are moves, not deletions, and pass. If a listed file is
    # one the branch simply lacks because main moved, update the
    # branch to current main. Genuine exceptions (e.g. removing an
    # accidentally committed secret, legal takedown) are owner
    # emergency exceptions: the gate stays red and only an owner admin
    # bypass with an exception record merges.
    #
    # Rename allowance, and why each condition exists:
    # - Both files must be test files (tests/ dir, or .test./.spec.
    #   in the name). A heavily-edited non-test rename still fails:
    #   source files retire via deprecation in place, not deletion.
    # - Every test name of the deleted file must have a DISTINCT
    #   counterpart in the added file: exact equality, or
    #   SequenceMatcher ratio >= 0.55. Titles may be renamed along
    #   with the file, but none may disappear, and one new title may
    #   not cover two old ones. The 0.55 floor sits below the
    #   observed #1906 minimum (0.615 over 39 names, greedy distinct
    #   assignment) with margin, and above unrelated-title similarity.
    # - The covering file must plausibly be the same file renamed:
    #   git pairs the two at a 20% rename threshold (the #1906 pair
    #   sits at 41%; unrelated files sit near 0%), OR every old title
    #   appears verbatim in the new file (a verbatim move needs no
    #   pairing proof; adding titles does not break exactness).
    # - The deleted file must carry at least one extractable test
    #   name; a file with no literal-named tests cannot use the
    #   allowance. Only literal it/test/describe titles are
    #   extracted — parameterized (it.each/test.each), skipped, and
    #   template-literal titles are not, and such files keep the old
    #   behavior (fail). Matching is by maximum bipartite matching
    #   (Kuhn's algorithm), not greedy order, so assignment cannot
    #   steal a title another old name needs.
    # - Fail-closed: any error inside this block fails (i) outright;
    #   an error never excuses a deletion.
    # - The allowance proves no test TITLE disappeared. It does not
    #   audit assertion strength: a test kept by title but weakened
    #   in body passes this check and is the suite's/review's job.
    try:
        import difflib

        def _is_test_file(path: str) -> bool:
            return path.startswith("tests/") or ".test." in path or ".spec." in path

        def _test_names(content: str) -> List[str]:
            return [
                match.group(1).strip()
                for match in re.finditer(
                    r"\b(?:it|test|describe)\s*\(\s*[\"'`]([^\"'`]+)[\"'`]",
                    content,
                )
            ]

        def _show(ref: str, path: str) -> Optional[str]:
            try:
                return subprocess.run(
                    ["git", "show", f"{ref}:{path}"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout
            except Exception:
                return None

        def _exact_covers(old_names: List[str], new_names: List[str]) -> bool:
            # Every old title appears verbatim (as a multiset subset) in
            # the new file. Adding titles (a new describe wrapper, new
            # tests) does not break exactness — only losing one does.
            remaining = list(new_names)
            for old in old_names:
                if old in remaining:
                    remaining.remove(old)
                else:
                    return False
            return True

        def _covers(old_names: List[str], new_names: List[str]) -> bool:
            # Maximum bipartite matching: edge old->new when titles are
            # equal or fuzzy-similar. Passes only if every old title
            # matches a distinct new title.
            if not old_names:
                return False
            adjacency: List[List[int]] = []
            for old in old_names:
                edges = [
                    j
                    for j, new in enumerate(new_names)
                    if old == new
                    or difflib.SequenceMatcher(None, old, new).ratio() >= 0.55
                ]
                adjacency.append(edges)
            match_to_old: List[int] = [-1] * len(new_names)

            def _augment(i: int, seen: List[bool]) -> bool:
                for j in adjacency[i]:
                    if seen[j]:
                        continue
                    seen[j] = True
                    if match_to_old[j] == -1 or _augment(match_to_old[j], seen):
                        match_to_old[j] = i
                        return True
                return False

            for i in range(len(old_names)):
                if not _augment(i, [False] * len(new_names)):
                    return False
            return True

        status_lines = subprocess.run(
            ["git", "diff", "--name-status", "-M", f"{merge_base}...{head}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout.splitlines()
        deleted_all = [
            line.split("\t", 1)[1] for line in status_lines if line.startswith("D\t")
        ]
        added_all = [
            line.split("\t", 1)[1] for line in status_lines if line.startswith("A\t")
        ]
        # Archive filename lifecycle (owner, 2026-12-21): code archived
        # under archive/ carries .deprecated before the extension. A
        # deprecation marker in file content is no substitute.
        _archive_targets = list(added_all) + [
            line.split("\t")[2]
            for line in status_lines
            if line.startswith("R") and len(line.split("\t")) == 3
        ]
        _bad_archive = [
            p
            for p in _archive_targets
            if p.startswith("archive/")
            and (p.endswith(".ts") or p.endswith(".tsx"))
            and not (p.endswith(".deprecated.ts") or p.endswith(".deprecated.tsx"))
        ]
        if _bad_archive:
            failures.append(
                "(i) archive filename: archived code must carry .deprecated "
                "before the extension (deprecation lifecycle): "
                + ", ".join(sorted(_bad_archive)[:5])
            )
        allowed: List[str] = []
        if deleted_all:
            paired_lines = subprocess.run(
                ["git", "diff", "--name-status", "--find-renames=20%", f"{merge_base}...{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            paired = set()
            for line in paired_lines:
                parts = line.split("\t")
                if len(parts) == 3 and parts[0].startswith("R"):
                    paired.add((parts[1], parts[2]))
            remaining = []
            for deleted in deleted_all:
                excused_with = None
                # Archive lifecycle (gitops section 22): a file emptied by
                # extraction and moved to repo-root archive/, path mirrored
                # with .deprecated before the extension, is a move not a
                # deletion, even when the archived remainder is a proof
                # ledger with no code bodies (rename similarity near zero).
                _stem, _dot, _ext = deleted.rpartition(".")
                _archive_candidates = {
                    f"archive/{deleted}",
                    f"archive/{_stem}.deprecated.{_ext}" if _dot else f"archive/{deleted}.deprecated",
                    f"{_stem}.deprecated.{_ext}" if _dot else f"{deleted}.deprecated",
                }
                # Double-archive allowance: deleting archive/archive/X
                # where the single-archive home archive/X already exists
                # on head removes a duplicate copy, not content.
                if deleted.startswith("archive/archive/"):
                    _archive_candidates.add(deleted[len("archive/"):])
                for added in added_all:
                    if added in _archive_candidates:
                        excused_with = added
                        break
                if excused_with is None and not _is_test_file(deleted):
                    # Live-successor allowance (2026-12-14): a heavily
                    # edited move git pairs at the 20% threshold with an
                    # added successor is a rename, not a deletion.
                    for old_path, new_path in sorted(paired):
                        if old_path == deleted and new_path in added_all:
                            excused_with = new_path
                            break
                if excused_with is None:
                    # Identical-duplicate allowance (2026-12-22, #8051
                    # slice 5): deleting a file whose identical blob
                    # already lives at another path on head removes a
                    # duplicate, not content — e.g. a loose root copy
                    # byte-identical to the copy in its home folder.
                    _blob = subprocess.run(
                        ["git", "rev-parse", f"{merge_base}:{deleted}"],
                        capture_output=True, text=True,
                    )
                    if _blob.returncode == 0:
                        _sha = _blob.stdout.strip()
                        _tree = subprocess.run(
                            ["git", "ls-tree", "-r", head],
                            capture_output=True, text=True, check=True,
                        ).stdout.splitlines()
                        for _entry in _tree:
                            _meta, _, _path = _entry.partition("\t")
                            _parts = _meta.split()
                            if len(_parts) == 3 and _parts[2] == _sha and _path != deleted:
                                excused_with = _path
                                break
                if excused_with is None:
                    # Already-archived allowance (2026-12-22, #8051
                    # slice 5): the path-mirrored archive copy already
                    # exists on head (archived in an earlier PR), so
                    # deleting the remaining live stub completes the
                    # archive move; content lives in archive/.
                    for _candidate in _archive_candidates:
                        if _show(head, _candidate) is not None:
                            excused_with = _candidate
                            break
                if _is_test_file(deleted):
                    old_content = _show(merge_base, deleted)
                    old_names = _test_names(old_content) if old_content is not None else []
                    if old_names:
                        for added in added_all:
                            if not _is_test_file(added):
                                continue
                            new_content = _show(head, added)
                            if new_content is None:
                                continue
                            new_names = _test_names(new_content)
                            if (deleted, added) in paired or _exact_covers(
                                old_names, new_names
                            ):
                                if _covers(old_names, new_names):
                                    excused_with = added
                                    break
                if excused_with is not None:
                    allowed.append(f"{deleted} -> {excused_with}")
                else:
                    remaining.append(deleted)
            for pair in allowed:
                print(f"(i) allowed rename: {pair} (test names preserved)")
            deleted_all = remaining
        # Batched-rename guard (2026-12-14): per-file delete commits on a
        # stale branch fire one workflow run (and failure email) each.
        # Paired archive moves (2026-12-16, owner): a delete-only commit
        # whose path reappears with identical content at the mirrored
        # archive/ path in the same PR is a rename, not a deletion —
        # snapshot publishing cannot batch the rename, so the guard
        # recognizes the pair. A deprecation header prepended to the
        # otherwise-identical copy also pairs (gitops §22 header
        # standard; #7847 proved identical-only pairing steals the
        # rename pairing from the live successor and trips AOP).
        # Body-edited archive copies do not pair.
        def _paired_archive_move(deleted: str) -> bool:
            _stem, _dot, _ext = deleted.rpartition(".")
            _candidates = {
                f"archive/{deleted}",
                f"archive/{_stem}.deprecated.{_ext}" if _dot else f"archive/{deleted}.deprecated",
                f"{_stem}.deprecated.{_ext}" if _dot else f"{deleted}.deprecated",
            }
            if deleted.startswith("archive/archive/"):
                _candidates.add(deleted[len("archive/"):])
            _old = _show(merge_base, deleted)
            if _old is None:
                return False
            # Double-archive duplicate: archive/archive/X is never a
            # canonical home; deleting it while the single-archive
            # home archive/X exists on head removes the duplicate
            # prefix copy, paired by path regardless of version drift
            # between the two archived copies.
            if deleted.startswith("archive/archive/"):
                if _show(head, deleted[len("archive/"):]) is not None:
                    return True
            # Not gated on added_all: git rename detection (-M) pairs
            # identical copies itself, so they never appear as adds.
            def _pairs(content):
                if content is None:
                    return False
                if content == _old:
                    return True
                if not content.endswith(_old):
                    return False
                prefix = content[: -len(_old)] if _old else content
                # Header-only: comment lines/block + whitespace, and it
                # must carry the deprecation marker.
                if "@" + "deprecated" not in prefix:
                    return False
                stripped = re.sub(r"/\*.*?\*/", "", prefix, flags=re.S)
                stripped = re.sub(r"(?m)^\s*(//|#|<!--|-->).*$", "", stripped)
                return stripped.strip() == ""
            return any(_pairs(_show(head, candidate)) for candidate in _candidates)

        _commits = subprocess.run(
            ["git", "rev-list", "--no-merges", f"{merge_base}..{head}"],
            capture_output=True, text=True, check=True,
        ).stdout.split()
        # Paired live-successor moves (2026-12-22, #8051): snapshot
        # publishing cannot batch a rename, so a move lands as one
        # snapshot commit adding the successor plus one delete-only
        # commit per old path. When git pairs old and new paths as a
        # rename in the overall diff (20% threshold, same pairing the
        # live-successor allowance above uses), the delete-only commit
        # is part of that rename, not a per-file deletion. Unpaired
        # deletions still count toward the guard.
        _rename_paired_old = set()
        for _line in subprocess.run(
            ["git", "diff", "--name-status", "--find-renames=20%", f"{merge_base}...{head}"],
            capture_output=True, text=True, check=True,
        ).stdout.splitlines():
            _parts = _line.split("\t")
            if len(_parts) == 3 and _parts[0].startswith("R"):
                # Archive successors pair only via _paired_archive_move
                # (identical or deprecation-header copy); a body-edited
                # archive copy must not pair through rename similarity.
                if not _parts[2].startswith("archive/"):
                    _rename_paired_old.add(_parts[1])
        _delete_only = 0
        for _c in _commits:
            _st = subprocess.run(
                ["git", "diff-tree", "--no-commit-id", "--name-status", "-r", _c],
                capture_output=True, text=True, check=True,
            ).stdout.splitlines()
            if len(_st) == 1 and _st[0].startswith("D\t"):
                _deleted_path = _st[0].split("\t", 1)[1]
                # A file absent at the merge base was not deleted from
                # the base (snapshot/merge-main history); only base
                # deletions count toward the batched-rename guard.
                if _show(merge_base, _deleted_path) is None:
                    continue
                if _deleted_path not in _rename_paired_old and not _paired_archive_move(_deleted_path):
                    _delete_only += 1
        if _delete_only > 5:
            failures.append(
                f"(i) batched-rename guard: PR contains {_delete_only} single-file "
                "delete-only commits not paired with a rename successor or an "
                "identical mirrored archive/ copy. Moves land as one batched rename commit "
                "(deprecate in place, archive path-mirrored with identical "
                "content, or rename to the live successor) — never per-file "
                "deletions."
            )
        if deleted_all:
            sample = ", ".join(sorted(deleted_all)[:5])
            suffix = "..." if len(deleted_all) > 5 else ""
            failures.append(
                f"(i) no deletion: PR deletes {len(deleted_all)} file(s): {sample}{suffix}. "
                "No file may be deleted without an archive or live successor — "
                "and remove it from exports/indexes instead. "
                "The 'allow-test-deletion' label no longer permits deletions. "
                "A deleted test file passes only when an added test file preserves "
                "all of its test names (see (i) rename allowance). "
                "If a listed file is one the branch simply lacks because main moved, "
                "update the branch to current main."
            )
    except Exception as e:
        failures.append(f"(i) no-deletion verification error: {e}")

    # (j) Deprecation completeness (owner direction 2026-10-27, #1894):
    # Deprecated code must not be used, and a deprecation must name what
    # superseded it — e.g. 'superseded by src/new_module.ts'. Applies to
    # ADDED lines in code files only (src/, scripts/); tests, docs, and
    # prose are excluded because their comments routinely mention
    # already-deprecated APIs without declaring a new deprecation.
    # Lines negating deprecation ("not deprecated", "never deprecated")
    # are not markers. File-level: if a file's added lines contain any
    # marker but no superseding reference anywhere in that file's added
    # lines, the deprecation is incomplete.
    try:
        diff_text = subprocess.run(
            # --no-renames (#8142): rename pairing would hide the
            # deleted old path, breaking net counting below.
            ["git", "diff", "--no-renames", base, head],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        # Issue #1894, refined in #3504: match deliberate deprecation markers
        # (JSDoc deprecation tag, uppercase directive, or comment-leading directive tags),
        # distinguishing them from casual conversational prose; superseded by Issue #3504 scoped regex.
        deprecation_re = re.compile(
            r"@[dD]eprecated\b"
            r"|\bDEPRECATED\s*[:—\-]"
            r"|/\*\s*DEPRECATED\s*\*/"
            r"|^\s*(?://|/\*|\*|#)\s*(?:deprecated|Deprecated|DEPRECATED)\b"
        )
        negation_re = re.compile(
            r"\b(not|never|isn'?t)\s+deprecated\b|not-deprecated", re.IGNORECASE
        )
        superseding_re = re.compile(
            r"superseded\s+by|superseded-by|replaced\s+by|in\s+favor\s+of|use\s+.+\s+instead",
            re.IGNORECASE,
        )
        current_path = None
        current_added: List[str] = []
        file_chunks = []

        def flush():
            if current_path is not None:
                file_chunks.append((current_path, list(current_added)))

        for line in diff_text.splitlines():
            if line.startswith("diff --git "):
                flush()
                current_path = None
                current_added = []
                continue
            if line.startswith("+++ "):
                target = line[4:].strip()
                if target.startswith("b/"):
                    target = target[2:]
                current_path = target
                continue
            if current_path is not None and line.startswith("+") and not line.startswith("+++"):
                current_added.append(line[1:])
        flush()
        for path, added in file_chunks:
            if not (path.startswith("src/") or path.startswith("scripts/")):
                continue
            if path.endswith(".md"):
                continue
            markers = [
                line.strip()
                for line in added
                if deprecation_re.search(line) and not negation_re.search(line)
            ]
            if markers and not any(superseding_re.search(line) for line in added):
                marker = markers[0][:100]
                failures.append(
                    f"(j) deprecation incomplete: {path} adds a deprecation marker "
                    f"({marker}) but no superseding reference in the same file's added lines. "
                    "Deprecated code must not be used — name what superseded it, "
                    "e.g. 'superseded by src/new_module.ts'."
                )
    except Exception as e:
        failures.append(f"(j) deprecation verification error: {e}")


    # (m) AOP-by-default growth gate (#2363, suprahub-SW-6). Diff-scoped,
    # fail-closed, new code only; existing backlog is pinned by
    # tests/aop_migration_pins_2363.test.ts and ratchets down.
    # (m1) no new raw throw, (m2) no new console.log, (m3) ADD.md
    # conformance line in PR body (pure-docs exempt), (m4) no new direct
    # env reads outside src/config/ and registered port/adapter homes.
    try:
        if not diff_only and not is_pure_docs:
            if not re.search(r"(?i)ADD\.md conformance\s*:", full_body):
                failures.append(
                    "(m3) ADD.md conformance: PR body has no "
                    "'ADD.md conformance:' line naming the standard(s) "
                    "touched and their enforcement mechanism (#2363)"
                )
        diff_text = subprocess.run(
            # --no-renames (#8142): rename pairing would hide the
            # deleted old path, breaking net counting below.
            ["git", "diff", "--no-renames", base, head],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        env_allow_prefixes = ("src/config/", "src/ports/", "src/messaging/", "src/data/", "src/supra/supratap/adapters/", "src/supra/supratap/ports/", "src/supra/suprasec/core/identity/")  # registered SupraTap adapter/port + SupraSec identity homes (#8042)
        current_path = None
        removed_path = None
        # Net counting (#8142): a pure rename/cutover deletes the old
        # path and adds the canonical path with the same body, so its
        # existing raw throws/console.logs appear as additions. Only
        # NET-new occurrences across src/ fail; a rename that also
        # adds a throw still fails on the excess.
        net_throws = 0
        net_console = 0
        throw_paths = []
        console_paths = []
        for line in diff_text.splitlines():
            if line.startswith("+++ "):
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if line.startswith("--- "):
                target = line[4:].strip()
                removed_path = target[2:] if target.startswith("a/") else target
                continue
            if line.startswith("-") and not line.startswith("---"):
                if removed_path and removed_path.startswith("src/"):
                    if "throw new Error(" in line[1:]:
                        net_throws -= 1
                    if "console.log(" in line[1:]:
                        net_console -= 1
                continue
            if current_path is None or not line.startswith("+") or line.startswith("+++"):
                continue
            if not current_path.startswith("src/"):
                continue
            added = line[1:]
            if "throw new Error(" in added:
                net_throws += 1
                throw_paths.append(current_path)
            if "console.log(" in added:
                net_console += 1
                console_paths.append(current_path)
            if re.search(r"\benv\.[A-Z_][A-Z0-9_]*", added) and not current_path.startswith(env_allow_prefixes):
                failures.append(
                    f"(m4) AOP: {current_path} adds a direct env read outside "
                    "src/config/ and registered ports — resolve through "
                    "SupraSet/config ports (#2363)"
                )
        if net_throws > 0:
            failures.append(
                f"(m1) AOP: net +{net_throws} raw 'throw new Error(' in "
                f"{sorted(set(throw_paths))} — use the cataloged "
                "outcome/BusinessError path (#2363)"
            )
        if net_console > 0:
            failures.append(
                f"(m2) AOP: net +{net_console} 'console.log(' in "
                f"{sorted(set(console_paths))} — use the structured "
                "logger/aspect path (#2363)"
            )
    except Exception as e:
        failures.append(f"(m) AOP verification error: {e}")

    # (n) Pin discipline (suprahub-SW-23): diff-scoped, fail-closed.
    # Scope: added lines in pin/census suites (filename pin|census or
    # registered in config/pin-registry.json at head). Literal counts
    # >=2 and hand-maintained expected lists are change detectors every
    # additive PR must edit (gitops §7 corollary); derive from the one
    # source and assert the invariant instead. 0/1 are invariants
    # (zero outside the home / exactly one home) and pass. A file whose
    # added lines carry a 'pin-source:' marker names its source and is
    # exempt — the marker is reviewable, silence is not. A NEW census
    # suite must show derivation (filesystem/registry/catalogue read);
    # existing suites ratchet on touch via the added-line rules above.
    try:
        registered_pins = set()
        try:
            registry_text = subprocess.run(
                ["git", "show", f"{head}:config/pin-registry.json"],
                capture_output=True, text=True, encoding="utf-8",
                errors="replace", check=True,
            ).stdout
            for entry in json.loads(registry_text).get("entries", []):
                if isinstance(entry, dict) and entry.get("test"):
                    registered_pins.add(entry["test"])
        except Exception:
            pass
        diff_text = subprocess.run(
            ["git", "diff", f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        added_files = set(subprocess.run(
            ["git", "diff", "--name-only", "--diff-filter=A",
             f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout.splitlines())
        literal_count_res = [
            re.compile(r"\.toHaveLength\(\s*(\d+)\s*\)"),
            re.compile(r"\.(?:length|size)\)\s*\.to(?:Be|Equal)\(\s*(\d+)\s*\)"),
            re.compile(r"expect\([^)]*\.(?:length|size)[^)]*\)\s*\.to(?:Be|Equal)\(\s*(\d+)\s*\)"),
        ]
        hand_list_res = [
            re.compile(r"\bconst\s+(?:EXPECTED|ALLOWLIST|KNOWN|REGISTERED)[A-Z0-9_]*\s*(?::[^=]+)?=\s*\["),
            re.compile(r"\.toEqual\(\s*\[(?:\s*[\"'][^\"']*[\"']\s*,){2,}"),
        ]
        derivation_re = re.compile(
            r"readdirSync|readFileSync|glob|pin-registry|catalogue|registry|readdir|walk|scan"
        )
        current_path = None
        current_added: List[str] = []
        pin_chunks = []

        def flush_pin():
            if current_path is not None:
                pin_chunks.append((current_path, list(current_added)))

        for line in diff_text.splitlines():
            if line.startswith("diff --git "):
                flush_pin()
                current_path = None
                current_added = []
                continue
            if line.startswith("+++ "):
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if current_path is not None and line.startswith("+") and not line.startswith("+++"):
                current_added.append(line[1:])
        flush_pin()
        for path, added in pin_chunks:
            is_pin_suite = (
                path.startswith("tests/")
                and path.endswith(".test.ts")
                and (re.search(r"(pin|census)", path) or path in registered_pins)
            )
            if not is_pin_suite:
                continue
            if any("pin-source:" in line for line in added):
                continue
            for line in added:
                for pattern in literal_count_res:
                    match = pattern.search(line)
                    if match and int(match.group(1)) >= 2:
                        failures.append(
                            f"(n) pin discipline: {path} adds a literal-count pin "
                            f"({line.strip()[:100]}) — derive the size from the "
                            "catalogue/registry/home it describes or assert the "
                            "invariant (suprahub-SW-23, gitops §7); name a fixed "
                            "source with a 'pin-source:' marker if one truly applies"
                        )
                        break
                if any(pattern.search(line) for pattern in hand_list_res):
                    failures.append(
                        f"(n) pin discipline: {path} adds a hand-maintained "
                        f"expected list ({line.strip()[:100]}) — generate the "
                        "expected set from the one source at test time "
                        "(suprahub-SW-23); name a fixed source with a "
                        "'pin-source:' marker if one truly applies"
                    )
            if "census" in path and path in added_files:
                if not any(derivation_re.search(line) for line in added):
                    failures.append(
                        f"(n) pin discipline: new census suite {path} shows no "
                        "derivation (filesystem/registry/catalogue read) — a "
                        "census generates its expected set from the one source, "
                        "never enumerates by hand (suprahub-SW-23)"
                    )
    except Exception as e:
        failures.append(f"(n) pin discipline verification error: {e}")

    # (p) Client bundle boundary (#8518) and (y) no code imports
    # from docs/ (#8550): one diff pass, see module docstring.
    try:
        diff_text = subprocess.run(
            ["git", "diff", f"{merge_base}...{head}"],
            capture_output=True, text=True, encoding="utf-8",
            errors="replace", check=True,
        ).stdout
        # Whole-statement match across added lines: a multiline
        # `import type { ... } from ...` (prettier shape) and an
        # inline `import { type X } from ...` are erased by the
        # bundler and must pass; the clause charset excludes `=`,
        # `;` and quotes so a match cannot swallow a neighbouring
        # statement.
        stmt_re = re.compile(
            r"\b(?:import|export)\s+(?P<typekw>type\s+)?"
            r"(?P<clause>[\w\s{},*]+?)\s*from\s*[\"'](?P<spec>[^\"']+)[\"']"
            r"|\bimport\s*[\"'](?P<side>[^\"']+)[\"']"
            r"|\b(?:import|require)\s*\(\s*[\"'](?P<dyn>[^\"']+)[\"']\s*\)"
        )

        def type_only(match: "re.Match[str]") -> bool:
            if match.group("typekw"):
                return True
            clause = (match.group("clause") or "").strip()
            if not (clause.startswith("{") and clause.endswith("}")):
                return False
            inner = clause[1:-1].strip()
            if not inner:
                return False  # `import {} from` still executes the module
            return all(
                re.fullmatch(r"type\s+\w+(\s+as\s+\w+)?", part.strip())
                for part in inner.split(",")
                if part.strip()
            )

        def boundary_breach(path: str, spec: str) -> bool:
            if spec.startswith("@supra/"):
                parts = spec.split("/")
                slug = parts[1]
                subpath = "/".join(parts[2:])
                if slug == "exp":
                    return False
                return not (
                    subpath == "client"
                    or subpath.startswith("client/")
                    or subpath == "config"
                    or subpath.startswith("config/")
                )
            if spec.startswith("./") or spec.startswith("../"):
                resolved = posixpath.normpath(
                    posixpath.join(posixpath.dirname(path), spec)
                )
                segments = resolved.split("/")
                if segments[:2] != ["src", "supra"] or len(segments) < 3:
                    return False
                capability = segments[2]
                if capability == "supraexp":
                    return False
                rest = segments[3:]
                if rest and (
                    rest[0] in ("client", "config")
                    or rest[0].startswith(("client.", "config."))
                ):
                    return False
                return True
            return False

        current_path = None
        added_buffer: List[str] = []

        def docs_breach(path: str, spec: str) -> bool:
            if spec.startswith("./") or spec.startswith("../"):
                resolved = posixpath.normpath(
                    posixpath.join(posixpath.dirname(path), spec)
                )
                return resolved == "docs" or resolved.startswith("docs/")
            return spec == "docs" or spec.startswith("docs/")

        def flush_added() -> None:
            if current_path is None or not added_buffer:
                return
            is_client = current_path.startswith(
                "src/client/"
            ) or current_path.startswith("src/supra/supraexp/")
            is_code = (
                current_path.startswith("src/")
                or current_path.startswith("scripts/")
            ) and current_path.rsplit(".", 1)[-1] in (
                "ts", "tsx", "js", "jsx", "mjs", "cjs",
            )
            if not is_client and not is_code:
                return

            def report_docs(spec: str) -> None:
                failures.append(
                    f"(y) no code imports from docs/: {current_path} "
                    f"value-imports '{spec}' — documentation is not a "
                    "runtime home (#8550); move the data into its "
                    "owning capability (e.g. "
                    "src/supra/<capability>/seeds/) and import it "
                    "from there"
                )

            def report(spec: str) -> None:
                failures.append(
                    f"(p) client bundle boundary: {current_path} "
                    f"value-imports '{spec}' — a server capability "
                    "barrel in the client graph drags node: modules "
                    "into the browser bundle (#8328); consume the "
                    "capability via its @supra/<slug>/client entry "
                    "(doors/API, generated constants/types) or a "
                    "type-only import (#8518)"
                )

            text = "\n".join(added_buffer)
            covered = []
            for match in stmt_re.finditer(text):
                covered.append(match.span())
                spec = (
                    match.group("spec")
                    or match.group("side")
                    or match.group("dyn")
                )
                if spec is None or type_only(match):
                    continue
                if is_client and boundary_breach(current_path, spec):
                    report(spec)
                if is_code and docs_breach(current_path, spec):
                    report_docs(spec)
            # Orphan `} from "spec"` added line (specifier edited in
            # an existing statement whose keyword is context): the
            # clause type-ness is unknown unless every added
            # specifier is inline-type, so fail closed otherwise.
            for match in re.finditer(r"\bfrom\s*[\"']([^\"']+)[\"']", text):
                if any(a <= match.start() < b for a, b in covered):
                    continue
                before = text[: match.start()].rsplit(";", 1)[-1]
                specifiers = [
                    part.strip().strip("{}").strip()
                    for part in before.split(",")
                ]
                specifiers = [part for part in specifiers if part]
                if specifiers and all(
                    re.fullmatch(r"type\s+\w+(\s+as\s+\w+)?", part)
                    for part in specifiers
                ):
                    continue
                spec = match.group(1)
                if is_client and boundary_breach(current_path, spec):
                    report(spec)
                if is_code and docs_breach(current_path, spec):
                    report_docs(spec)

        for line in diff_text.splitlines():
            if line.startswith("+++ "):
                flush_added()
                added_buffer = []
                target = line[4:].strip()
                current_path = target[2:] if target.startswith("b/") else target
                continue
            if line.startswith("+") and not line.startswith("+++"):
                added_buffer.append(line[1:])
                continue
            # Context/removed/hunk line: an added statement cannot
            # span it, so classify what accumulated so far.
            flush_added()
            added_buffer = []
        flush_added()
    except Exception as e:
        failures.append(f"(p)/(y) import boundary verification error: {e}")

    # (r) Generated mirrored tests + manual retirement (#8621).
    if not is_pure_docs:
        try:
            failures.extend(
                _test_structure_failures(merge_base, head, touched_files, body)
            )
        except Exception as e:
            failures.append(f"(r) generated mirrored tests verification error: {e}")

    # (s) Durable Object growth ratchet (#8477).
    if not is_pure_docs:
        try:
            failures.extend(_do_growth_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(s) DO growth ratchet verification error: {e}")

    # (t) Root reorganization ratchet (#8667).
    if not is_pure_docs:
        try:
            failures.extend(_root_ratchet_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(t) root reorganization verification error: {e}")

    # (u) Capability-definition manual-surface gate (#8695).
    if not is_pure_docs:
        try:
            failures.extend(_manual_surface_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(u) capability definition verification error: {e}")

    # (v) registerTool ratchet (#8333).
    if not is_pure_docs:
        try:
            failures.extend(_register_tool_failures(merge_base, head))
        except Exception as e:
            failures.append(f"(v) registerTool ratchet verification error: {e}")

    # (w) Capability residency census (#8716).
    if not is_pure_docs:
        try:
            failures.extend(
                _residency_failures(merge_base, head, touched_files)
            )
        except Exception as e:
            failures.append(f"(w) residency census verification error: {e}")

    # (z) Archive convergence (SupraOne #8287).
    if not is_pure_docs:
        try:
            failures.extend(
                _archive_convergence_failures(merge_base, head)
            )
        except Exception as e:
            failures.append(f"(z) archive convergence verification error: {e}")
    # (aa) Standards allow/block (owner direction 2026-12-27).
    # Code standards are diff-scoped and run even on pure-docs
    # PRs (their path globs only match code); business PR fields
    # follow the other body checks: not in --diff-only, not on
    # pure-docs PRs.
    try:
        failures.extend(
            _standards_failures(
                merge_base, head, body,
                check_body_fields=not diff_only and not is_pure_docs,
            )
        )
    except Exception as e:
        failures.append(f"(aa) standards verification error: {e}")

    return failures


def resolve_merge_group_prs(base: str, head: str) -> List[Dict[str, Any]]:
    """Resolve the individual PRs in a merge_group for per-PR policy evaluation (#2499).

    Supports MERGE_GROUP_PRS_JSON for deterministic offline unit tests in
    tests/policy_gate_guards.test.ts, and queries the GitHub API in CI using
    both the gh-readonly-queue ref name and commits/<sha>/pulls for every
    commit in base..head.
    """
    override_json = os.environ.get("MERGE_GROUP_PRS_JSON")
    if override_json:
        return json.loads(override_json)

    repo = os.environ.get("GITHUB_REPOSITORY") or ""
    ref_name = os.environ.get("GITHUB_REF_NAME") or ""
    pr_numbers: List[int] = []

    ref_match = re.match(r"^gh-readonly-queue/[^/]+/pr-(\d+)-", ref_name)
    if ref_match:
        pr_numbers.append(int(ref_match.group(1)))

    if repo:
        try:
            commits = subprocess.run(
                ["git", "rev-list", f"{base}..{head}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout.splitlines()
            for sha in commits:
                sha = sha.strip()
                if not sha:
                    continue
                res = subprocess.run(
                    [
                        "gh",
                        "api",
                        f"repos/{repo}/commits/{sha}/pulls",
                        "--jq",
                        ".[].number",
                    ],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                )
                if res.returncode == 0:
                    for line in res.stdout.splitlines():
                        line = line.strip()
                        if line.isdigit():
                            num = int(line)
                            if num not in pr_numbers:
                                pr_numbers.append(num)
        except Exception:
            pass

    prs: List[Dict[str, Any]] = []
    for num in pr_numbers:
        if not repo:
            continue
        res = subprocess.run(
            ["gh", "api", f"repos/{repo}/pulls/{num}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if res.returncode != 0:
            continue
        try:
            pr_data = json.loads(res.stdout)
        except Exception:
            continue
        pr_head_sha = (pr_data.get("head") or {}).get("sha") or ""
        if pr_head_sha:
            subprocess.run(
                ["git", "fetch", "--no-tags", "origin", f"pull/{num}/head"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
        labels = [
            lbl.get("name", "")
            for lbl in (pr_data.get("labels") or [])
            if isinstance(lbl, dict) and lbl.get("name")
        ]
        prs.append(
            {
                "number": num,
                "title": pr_data.get("title") or "",
                "body": pr_data.get("body") or "",
                "labels": labels,
                "head": pr_head_sha or head,
            }
        )
    return prs


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate cfagent Policy Gate.")
    parser.add_argument("--base", default="origin/main", help="Base git ref to compare against")
    parser.add_argument("--head", default="HEAD", help="Head git ref to check")
    parser.add_argument(
        "--diff-only",
        action="store_true",
        help="Run only git diff checks (changelog, docs scope, stale base, test deletion)",
    )
    args = parser.parse_args()

    body = os.environ.get("PR_BODY") or ""
    title = os.environ.get("PR_TITLE") or ""
    labels = (os.environ.get("PR_LABELS") or "").split()
    is_merge_group = os.environ.get("GITHUB_EVENT_NAME") == "merge_group"

    failures: List[str] = []
    if is_merge_group and not args.diff_only:
        queued_prs = resolve_merge_group_prs(args.base, args.head)
        if not queued_prs and os.environ.get("GITHUB_REPOSITORY"):
            failures.append(
                "(merge_group) could not resolve queued PR metadata from GitHub API "
                "for per-PR policy evaluation"
            )
        for pr in queued_prs:
            pr_head = pr.get("head") or args.head
            # Compute the merge-base between origin/main and the PR's authored
            # head so that per-PR checks only see the PR's own authored diff,
            # not new commits that landed on main after the PR was cut.
            # Without this, git-diff(origin/main, pr.head) treats every file
            # added to main since branching as "deleted by this PR", producing
            # spurious (f)/(i) failures whenever main advances while a PR waits
            # in the queue (issue #2519 root cause).  The aggregate check below
            # (diff_only=True, head=args.head) validates the combined merged
            # tree for real deletions, so narrowing the per-PR base cannot
            # mask true deletions.
            try:
                pr_base = subprocess.run(
                    ["git", "merge-base", args.base, pr_head],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout.strip() or args.base
            except Exception:
                pr_base = args.base
            pr_failures = evaluate_policy(
                base=pr_base,
                head=pr_head,
                title=pr.get("title") or "",
                body=pr.get("body") or "",
                labels=pr.get("labels") or [],
                diff_only=False,
                skip_stale_base=True,
            )
            for pf in pr_failures:
                failures.append(f"[PR #{pr.get('number')}] {pf}")
        # Also evaluate the aggregate queue tree so combined tree invariants hold
        agg_failures = evaluate_policy(
            base=args.base,
            head=args.head,
            title="",
            body="",
            labels=[],
            diff_only=True,
        )
        for af in agg_failures:
            failures.append(f"[merge_group aggregate] {af}")
    else:
        failures = evaluate_policy(
            base=args.base,
            head=args.head,
            title=title,
            body=body,
            labels=labels,
            diff_only=args.diff_only,
        )

    if failures:
        print("Policy gate FAILED:")
        for failure in failures:
            print("  - " + failure)
        return 1

    print(
        "Policy gate passed: linked issue, lane label, agent hashtag, "
        "CHANGELOG [Unreleased] entry or changelog.d fragment, docs scope, "
        "non-regression guards, no uncovered deletions, deprecation completeness, "
        "pin discipline, and process documentation line verified."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
