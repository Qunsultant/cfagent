# Deprecation Process — how code is retired and how `archive/` holds it

**Status:** defined process, owner directive 2026-12-13. This document is the
single home for the deprecation process. It rides into cfagent at
`docs/agents/deprecation-process.md` in the next code PR after #7385;
`docs/agents/gitops.md` §22 points here. If this document and gitops.md ever
appear to conflict, gitops.md wins and this document is corrected.

**SupraOne:** this process implements the Deprecate and Archive moves of
[`../supra/supraone.md`](../supra/supraone.md) — Deprecate on proof
better-or-equivalent, Archive on evidence (programme #8287). SupraOne
identification is required on every issue and PR from 2026-12-23.

**Principle:** nothing is deleted, and nothing deprecated stays in the source
tree. Code that no longer owns anything is deprecated in place, then moved to
`archive/` as a pure rename. The archive is the record of what was retired,
why, and what replaced it — never a fallback, never a bridge back.

**Decision home:** deprecation decisions live only in
[`docs/architecture/adr/deprecations/`](../architecture/adr/deprecations/README.md)
— one decision record per deprecation, carrying its successor, owner,
callers, status, proof, and archive state (§9/§10). There is no deprecation
ledger, register, or index acting as a second decision home, and no
generated registry between the decision and enforcement: gate code reads
the ADR deprecations folder directly. Transition architecture (current →
intermediate → future state, sequencing, dependencies) lives in
[`docs/architecture/planning/transition/`](../architecture/planning/transition/README.md)
and references those decision records; it makes no deprecation decisions.
Archived documents are not valid input and their content is not brought
back into either home.

## 1. Trigger — when this process applies

Deprecation starts when any of these is true:

- **Superseded:** a successor implementation exists and consumers have moved
  to it.
- **Capability extracted:** deterministic ownership (code, data,
  configuration, schemas) has been moved to its successor home — for example
  into a Supra capability home or to D1.
- **Agent thinned to nothing:** an agent's deterministic responsibilities
  have all been extracted to deterministic APIs/MCPs, leaving only agentic
  residue (chat/turn logic, DO substrate) that owns nothing.
- **Deterministic ownership moved:** logic, data, configuration, or schemas
  that lived in the wrong place now live in their right home.

If none of these is true, the code is not deprecated — it is fixed, moved on
touch, or split on touch instead. Deprecation is never a way to abandon code
that still owns something.

**Planned future use is not deprecation.** Code with a planned future use —
named in a registry or catalogue, tracked by an open issue, or owned by a
named lane with a stated purpose — is **kept**, even with zero current
callers. Zero callers alone never makes code a deprecation candidate. Only
an **orphan** — no registry/catalogue entry, no tracking issue, no named
owner, no stated purpose — is a candidate, and candidacy still requires
all twelve §9 criteria before anything archives. When in doubt, the
evidence record must state the planned-use check result explicitly:
registry entry, issue, and owner searched, with what was found.

## 2. Step 1 — Extract deterministic ownership; prove zero callers both ways

Before anything is renamed:

1. Extract **all** deterministic ownership — code, data, configuration,
   schemas — to its successor home. Deterministic work never remains in an
   agent or Durable Object, and never remains in deprecated code.
2. Prove **zero callers both ways**, with grep evidence recorded in the PR:
   - **No calls to it:** nothing imports, invokes, binds, registers, or
     routes to the code being deprecated.
   - **No calls from it:** the code being deprecated calls nothing, owns no
     data, holds no configuration, and serves no door.
3. Name what was retired with the extraction and why (for example DO
   substrate logic that has no D1 equivalent and no consumer), so the record
   shows a decision, not an omission.

A slice is not done until its dependency is gone, not merely bypassed behind
a flag. If zero-caller proof cannot be completed, the blocker is named on the
issue — deprecation does not proceed around it.

## 3. Step 2 — Deprecate in place

1. Rename each file to `.deprecated.ts` (or `.deprecated.<ext>` for other
   extensions), in place, so the name itself says the code is retired.
2. Add a **marker header** at the top of each deprecated file naming:
   - the successor (the home, module, or mechanism that replaced it),
   - the issue under which it was deprecated,
   - the date of deprecation.
3. Deprecated code is **unused**: no imports, no registration, no binding,
   no route. If anything still references it, Step 1 was not finished.
4. Deprecated in place is a **transition state, not a final state**.
   Deprecated files must not sit inside the source folder (`src/`) as the
   end state — Step 3 follows in the same PR whenever zero-caller proof is
   complete.

## 4. Step 3 — Move to `archive/`, path mirrored, pure rename

1. Move each deprecated file to the **repo-root `archive/` folder**, with its
   original path mirrored:
   `src/security/sessionStore.ts` →
   `archive/src/security/sessionStore.deprecated.ts`.
   Mirroring preserves origin: anyone can trace where the code lived and what
   surrounded it.
2. The move happens **in the same PR** as Steps 1–2 whenever zero-caller
   proof is complete. Splitting deprecation and archiving across PRs leaves
   dead code in `src/` and is not permitted without a named blocker.
3. The move is a **pure rename in git: 0 deletions**. Content is unchanged
   apart from the marker header, so git pairs every archived file with its
   source and history is preserved. A PR that deletes files instead of
   archiving them fails Policy Gate check (i).

## 5. Archive folder rules — how `archive/` contains deprecated code

- **Only deprecated code lives in `archive/`.** Nothing active, nothing
  experimental, nothing "kept just in case" without a deprecation marker and
  a named successor.
- **Never imported, never built.** No source file, test, script, or config
  may import from `archive/`. It is excluded from tests and typecheck
  (`archive/**` in the `vite.config.ts` exclude list), so archived code
  cannot break the build and cannot silently re-enter it.
- **Content is frozen.** Archived files are not edited, fixed, refactored,
  or kept compiling. The only permitted change after archiving is a marker
  correction (successor or issue reference fixed for accuracy).
- **Naming is preserved.** The `.deprecated` suffix and the mirrored path
  stay forever, so origin and retirement are traceable from the filename
  alone.
- **The archive is the record, not a fallback.** Nothing may depend on
  archived code, route to it, or bridge back to it. No fallbacks, no
  temporary solutions: if archived behavior is needed again, it is
  re-implemented in its successor home as new code, under a new issue —
  never resurrected from `archive/`.
- **One responsibility per archived unit**, as in life: files are archived
  individually with their own markers, not bundled into opaque dumps.

## 6. Enforcement — mechanical, not aspirational

- **Policy Gate check (i) — no deletion:** a PR that deletes files fails;
  pure renames pass. Archiving is therefore the only way code leaves `src/`.
- **Policy Gate check (j) — deprecation marker:** the marker must name the
  successor, and deprecated code must be unused. A marker without a
  successor, or deprecated code with a caller, fails the gate.
- **Deletion watchdog on main** is the backstop: it detects deletions that
  reached main by any path the gate cannot see (direct push, bypass) and
  files an issue naming the commit and files. It never reverts or merges
  anything itself.
- **Daily program governance:** under the Composable Platform Program
  (#7665), violations of this process — deprecated files left in `src/`,
  imports from `archive/`, deletions instead of renames, markers without
  successors — are named as failures the day they happen, root-caused, and
  fixed at the mechanism the same day.

## 7. Worked example — SessionStore (#7385, PR #7705)

The SessionStore Durable Object agent was thinned slice by slice as its
deterministic families moved to D1 (sessions, memberships, audit,
credentials, proposals, quotas). The final slice absorbed the remaining
families (broker credentials, Slack links/social, payments) and then:

1. **Extracted:** social, Slack-link, broker-credential, claim, and
   data-lifecycle logic moved to D1 adapters; genesis configuration moved to
   `config/`; registry advertising and the wrangler binding removed;
   `deleted_classes:["SessionStore"]` appended. Zero callers proven both
   ways: `SESSION_STORE` references went from 30 source / 174 test files to
   0 / 0.
2. **Deprecated in place:** 25 files renamed `.deprecated` with marker
   headers naming their D1 successors and #7385.
3. **Archived:** all 25 moved to repo-root `archive/`, paths mirrored, pure
   renames, 0 deletions, in the same PR. `vite.config.ts` excludes
   `archive/**`; Tier 1 and Policy Gate (i)/(j) green.

Result: no agent owns SessionStore, no deterministic code remains in it, and
the retired code is preserved as record — not deleted, not lingering in
`src/`, not reachable from anything.

## 8. Exceptions

- **None without owner approval.** Any deviation — deleting instead of
  archiving, leaving deprecated files in `src/`, importing from `archive/`,
  editing archived content beyond a marker correction — requires explicit
  owner approval recorded on the issue before the PR is opened.
- **Configurable-rule guard:** deprecation never disables enforcement. No
  configuration switch may turn off Policy Gate checks (i)/(j), the deletion
  watchdog, or the zero-caller proof. A configurable rule never lets a
  caller disable its own enforcement; switches are admin/platform-controlled
  and fail closed.

## 9. Proof criteria — deprecate on proof, archive on evidence, never on a label

Owner direction 2026-12-23, after PR #8276 archived files on deprecated
labels and zero-consumer claims without per-file proven successors. A
deprecated header or `.deprecated` in a filename is a **claim requiring
verification**, never a basis to archive. Zero dependency on a substrate
(for example Durable Objects) does not by itself mean archive: live code
moves to its capability home; archive is only for dead legacy whose
replacement is proven. Every deprecation/archival, every lane, must satisfy
all twelve criteria, recorded per file in the structured evidence record
(§10):

1. **Named successor** — exact path or door, not a vague mechanism.
2. **Equivalence proof** — successor is equivalent-or-better: behavior and
   contract, error shapes, auth/audit, edge cases. Old tests pass against
   the successor, or every difference is named and accepted in the record.
3. **Successor consumed in production** — live callers carry load on it;
   merely merged is not consumed.
4. **Zero callers both ways** — imports, routes, schedules, config, and
   tests-as-live for the old code; the old code calls and owns nothing.
5. **Data accounted for** — migrated, retained with a named owner, or
   discarded with recorded approval. No orphaned data, seeds, or state.
6. **Duplicate survivor decision** — where duplicate or equivalent
   functionality exists, the record names which implementation survives
   and why (protocol over in-process, framework over custom, capability
   home over agent folder, maintained over stale). The loser archives only
   after the winner carries the load. Archiving the better implementation
   while keeping the inferior duplicate is a process failure, however
   clean the rename.
7. **No behavior loss in the move** — archive copy is identical content
   apart from the marker header; any edit in the move is reviewed as a
   code change, not an archive.
8. **Rollback path** — one revert restores the file, and the trigger for
   using it is recorded.
9. **Who and why** — the lane/person who deprecated it and the reason,
   named at deprecation time. Anonymous labels carry no weight.
10. **Observation window** — for user-visible, money, or security code,
    the successor is live for a recorded window before the old code
    archives. Deprecating and archiving in the same move gives a zero
    window and must be justified in the record.
11. **Documentation follows in the same PR** — capability, design, and
    SupraWays documents updated; no document describes archived behavior
    as live.
12. **Mechanical gate** — Policy Gate fails any archive rename missing
    the structured evidence record (§10). Prose claims in a PR body are
    not evidence.

**Planned-future-use rule (applies to criteria 4 and 9):** zero current
callers does not prove dead code. If the code has a planned future use —
a registry/catalogue entry, an open tracking issue, or a named owner with
a stated purpose — it is kept, not deprecated. Only an orphan (no
registry entry, no issue, no owner, no stated purpose) is a candidate,
and the evidence record must show the planned-use search and its result
before any archive rename.

## 10. Structured evidence record and mechanical enforcement

Every PR that renames into `archive/` carries one record per archived
file in the PR body, in this shape:

```text
Archival record: <archived path>
- Successor: <exact path/door>
- Equivalence: <proof — tests run against successor, differences named>
- Consumed: <live caller evidence>
- Zero callers: <search evidence both ways>
- Data: <migrated / retained-with-owner / discarded-with-approval>
- Survivor decision: <duplicate considered, winner, reason — or none>
- Identical copy: <yes; edits in move named if any>
- Rollback: <one-revert path + trigger>
- Deprecated by: <lane/person, issue, reason>
- Observation window: <window, or justification for none>
- Docs: <documents updated in this PR>
```

Enforcement is mechanical, not aspirational:

- **Policy Gate** fails an archive rename with no record, a record whose
  successor path does not exist, a non-identical archive copy, or docs
  not touched where the record claims they were. Criteria that cannot be
  checked mechanically (equivalence, consumed-in-production, data
  disposition, survivor rationale, observation window) are
  structured-record-only: the record must state them, and for security
  or money code a named approver different from the proposer signs the
  record.
- **Generated archival census:** the archive tree, successor markers,
  and evidence records generate a census as a derived invariant. An
  archive entry without a named, existing successor, a duplicate
  archived copy, or a successor that is itself deprecated surfaces as a
  failure — never a hand-maintained list.
- **Marker discipline:** the successor marker uses the exact
  machine-checkable form `superseded-by: <path>` so the census and gate
  can verify it; free-text variants are not a record.
- **Audit duty:** each lane audits its own archived code against these
  criteria and reports counts (no successor, no equivalent, wrong
  survivor). Restore or swap-survivor decisions stay with the owning
  lane; other lanes identify and file under the owning capability
  programme.

Worked failure (2026-12-23, PR #8276): files archived on labels included
a client whose claimed successor was an in-process duplicate the owner
had already ruled against, a seed whose successor route never seeded, and
an admin route still calling a method that no longer existed. Every one
would have failed criteria 2, 3, 5, 6, or 12 had the record been required
and checked.
