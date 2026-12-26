# Single-registry module resolution: the folder/file organization design (decision 12)

**Date:** 2026-12-06
**Status:** Proposed — decision 12 of the December 3, 2026 discussion brief. Not adopted, not implemented. This document records the design; it changes no code paths, no imports, no aliases.
**Owning statements:** [`docs/supra/suprahub.md`](../supra/suprahub.md) §4 Principle 6 (module resolution); [`docs/supra/supraway.md`](../supra/supraway.md) — the Consume way (module-level mechanism); [`docs/supra/suprareg.md`](../supra/suprareg.md) (the one-registry capability). This paper is the decision record for decision 12. The mechanism statement lives in those docs; this paper adds the problem, the options analysis, and the recommendation — it does not restate the mechanism as a second definition.

## 1. The problem, in business terms

Renaming or reorganizing folders or files requires changes across the codebase. Every move ripples through imports: a rename is a codebase-wide edit, reviewed file by file, and a missed import breaks the build — or worse, resolves to the wrong module. As the platform grows toward the end-state — each capability independently deployable on its own Worker — there is no stable way to address a capability at all: its address today is its path, and its path is whatever the last reorganization left behind.

## 2. The problem, in technical terms

- Imports spell out relative paths (`../../../...`). The directory tree is duplicated into every consumer, so the tree is load-bearing in hundreds of files.
- A capability's internals are importable from anywhere. Nothing marks the public surface, so nothing stops a consumer from depending on an internal file.
- Paths are hardcoded in routes and config, so a move breaks more than imports.
- The end-state needs a stable address for a capability that survives a move. Path-addressing cannot provide one.

## 3. The design

One rule: **code never addresses a file by its path.** Code addresses a stable logical name, and one registry maps names to files. A rename or a reorganization changes exactly one registry entry; zero consumer changes.

Three layers make that true:

1. **One public surface per capability.** A single barrel (`index.ts`) is the only importable entry for a capability. Everything inside can be reorganized behind it; nothing outside ever imports an internal file.
2. **One alias map.** `tsconfig` paths (`@supra/flo`, `@supra/tik`, …). All cross-boundary imports use aliases, never relative paths.
3. **One registry.** SupraReg holds the name → module binding, wired in a single composition root. The port (the interface) is defined once; which file implements it is a registry entry.

Forbidden, enforced by lint, not discipline: deep relative imports (`../../../`), importing another capability's internals, hardcoding paths in routes or config.

Enforcement is a follow-up, not part of this design: the lint rules (Qunsultant/cfagent#7188, already filed, unbuilt) and the SupraReg module-binding line (Qunsultant/cfagent#7187, filed, unbuilt). Naming follows `suprahub.md` §1 (no dashes; lowercase directory tokens, e.g. `src/supra/suprasec/`).

## 4. Options analysis

- **(a) Adopt as stated — recommended.** One barrel, one alias map, one registry in SupraReg, lint-enforced. It is already the platform's stated principle (`suprahub.md` §4 Principle 6) and the Consume way's module-level mechanism; this decision adopts it as the folder/file organization rule.
- **(b) Adopt with the registry somewhere else.** Rejected. A second registry beside SupraReg is drift by the one-of-everything rule: SupraReg already owns registry discipline, and a second list beside it can drift.
- **(c) Leave path-addressing as-is.** Rejected. Every rename stays a codebase-wide edit, and the independently-deployable end-state cannot address a capability stably.
- **(d) Move the directories first, design later.** Rejected. The directory move is deferred per the owner's 2026-12-02 ruling — build the capabilities once, remove redundancies and duplications, make it work; platforming decisions later. The design must exist before the move, so the move lands on the new addressing instead of re-creating the old problem in a new tree.

## 5. Recommendation

Adopt (a): the single-registry design as stated in §3, recorded here. Implementation follows in the filed follow-ups (§8). No code changes in this PR — this is the decision record only.

## 6. Specialization and generalization

- **Specialization** — how it solves this problem: renames and reorganizations stop churning consumers. A capability keeps one stable address through any move, because consumers address the name and only the registry entry changes.
- **Generalization** — how it improves SupraHub per `docs/supra/`: it makes `suprahub.md` §4 Principle 6 and the Consume way's module-level mechanism explicit as the folder/file organization rule, and it supplies the addressing the end-state needs (each capability independently deployable, consumed through ports). It removes a whole class of duplication — the directory tree copied into every import.

## 7. Capability, runtime, dependencies

- **SupraHub capability:** SupraReg (the registry) + SupraWay (the composition way — Consume). Configuration lives in SupraSet (the alias map is configuration).
- **Runtime:** build-time and lint-time. There is no runtime residency: module resolution happens at build and lint. No SupraFlo execution, no SupraTik schedule, no SupraRec record.
- **Dependencies:** `suprahub.md` §4 Principle 6; `supraway.md` Consume; `suprareg.md`; TypeScript `tsconfig` paths; the lint toolchain (Qunsultant/cfagent#7188).
- **Common capabilities used:** SupraReg (one registry), SupraSet (one configuration — the alias map), SupraWay (composition).
- **Common capabilities NOT used, with why:** SupraRec — module resolution is not a run record, so the ledger is not involved. SupraSec — a rename crosses no security boundary. SupraPub — delivery is unaffected by how modules are addressed.

## 8. What this changes now

Nothing in code. This PR is docs-only: this design record.

The directory move stays deferred (owner ruling 2026-12-02; `suprahub.md` §4 + Open question 2; Qunsultant/cfagent#7110 recorded the deferral). The follow-ups are filed as issues:

- The directory move — Qunsultant/cfagent#7259.
- Migrating existing imports to barrels/aliases — Qunsultant/cfagent#7260.
- Lint-rule implementation — Qunsultant/cfagent#7188 (already filed, unbuilt).
- SupraReg module-binding line — Qunsultant/cfagent#7187 (already filed, unbuilt).

## 9. Out of scope

- The `src/supra/` + `src/platforms/` directory move — Qunsultant/cfagent#7259.
- The lint-rule implementation (forbid deep relative imports, cross-capability internal imports, hardcoded paths) — Qunsultant/cfagent#7188 (already filed).
- Migrating existing imports to barrels/aliases — Qunsultant/cfagent#7260.
- Filed alongside this design at the owner's direction, as §15 follow-ups of Qunsultant/cfagent#7033 (not part of this design): claim the unclaimed equity-hub views as SupraRes surfaces — Qunsultant/cfagent#7261; inventory the D1-only products — Qunsultant/cfagent#7263.

Deliberately not filed: the SupraHub → SupraLab rename (owner: nothing for now, per PR #7054).
