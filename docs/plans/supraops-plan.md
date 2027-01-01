# SupraOps — Implementation Plan

## 0. Document control

| Field                 | Value                                                             |
| --------------------- | ----------------------------------------------------------------- |
| Capability            | SupraOps                                                          |
| Document type         | Implementation plan (sequencing; issue references live here only) |
| Capability definition | `docs/supra/supraops.md`                                          |
| Solution design       | `docs/architecture/solution/supraops-solution.md`                 |
| Index                 | `docs/supra/supraops/index.md`                                    |

### 0.1 Table of contents

1. Sequencing principles
2. Sequence
3. Retirement sequence
4. Changelog

## 1. Sequencing principles

### 1.1 Ready first

No sequencing wait: PASS exact head plus required green merges first.
Mechanism priority is work priority only, never a merge blocker.

### 1.2 Census shrink

Every change retires manual work and shrinks census, baseline in diff.

### 1.3 Documentation first

Documentation is updated first and directs implementation; every
PR updates relevant owning-capability documentation (definition,
design, plan tracker) reflecting enablement, capability improvement,
new features, and API/MCP integration with other capabilities/hubs.
This plan is the tracker: it records what has been done over time
and how the capability evolved. Issue references live here only.

### 1.4 Daily duty rotation

Review process home: `docs/agents/roles-and-review.md`; duty
roster home: `docs/supra/supraone.md` section 5. This plan is the
tracker for rotation handover acknowledgement, count, next, and
blocker.

## 2. Sequence

| Order | Item                                                                                                                                       | Issue / PR                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| 1     | Native Merge when ready queued merges                                                                                                      | #9167, #9183              |
| 2     | Remove duplicate Policy Gate triggers                                                                                                      | #9192                     |
| 3     | Enrollment review retrigger (merged)                                                                                                       | #9181                     |
| 4     | Criteria registry, native queue, GitOps audit, documentation-first capability standard and shared duty-review checklist (criteria 163-183) | #9197 merged, issue #8116 |
| 5     | Proof-close superseded gate PR after retrigger lands                                                                                       | #9163                     |
| 6     | Workflow cleanup and probe restoration                                                                                                     | #9113, issue #9109        |
| 7     | Closure replay residue                                                                                                                     | #8964, #8843              |
| 8     | Daily generated SupraOne proof                                                                                                             | #8719, #8290              |
| 9     | Generation pipeline completion                                                                                                             | #8163, #8109, #7665       |

## 3. Retirement sequence

| Order | Retirement                      | Successor                                      |
| ----- | ------------------------------- | ---------------------------------------------- |
| 1     | Duplicate Policy Gate triggers  | Single trigger set, merge-group proof          |
| 2     | Custom enqueue                  | GitHub native Merge when ready and merge queue |
| 3     | Verify-before-merge queue mode  | Merge queue                                    |
| 4     | Duplicate snapshot landing path | Scorecard landing                              |
| 5     | Hand CodeQL/Gitleaks workflows  | Native default setup candidates                |

## 4. Changelog

| Date       | Change                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-31 | Professional plan: document control, table of contents, numbered headings, issue sequencing moved here from definition/design. |
| 2026-12-31 | Documentation-first sequencing principle and tracker duty; criteria 168-175.                                                   |
| 2026-12-31 | Daily duty-rotation tracker duty; shared checklist standard, criteria 176-183.                                                 |

| 2026-12-31 | Successor verification rerun with acceptance proof paths named. |
| 2026-12-31 | Generated document indexes declared in scope; verification rerun. |
| 2026-12-31 | Merged main after #9181/#9197 landed; duplicate Policy Gate trigger removal (#9192) rebased onto current plan, conflict resolved to this tracker. |

SupraOne proof plan note (#8719): daily proof stays honest FAIL until failures/gaps reach zero; predecessor proof-close happens only after the successor merges, the automated verifier passes, and predecessors stay closed.
