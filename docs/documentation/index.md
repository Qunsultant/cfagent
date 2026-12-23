---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001]
links:
  master-entry: ../index.md
  document-index: ../agents/document-index.md
  process: process.md
  impact-and-synchronization: impact-and-synchronization.md
  standards: standards.md
  templates: templates/
issue: "#8003"
---

# Documentation

How documentation is written, consolidated, and kept true in this
repository — for every lane and every hub. SecHub is the first instance;
the pattern is fleet-wide.

The binding rules (hierarchy, naming, homes, PR update matrix, mandatory
consolidation) are in [../agents/document-index.md](../agents/document-index.md).
This folder holds the process, the standards, and the templates that
implement those rules. The master entry for all documentation is
[../index.md](../index.md).

## Contents

| Document | What it governs |
|---|---|
| [process.md](process.md) | Lifecycle: census → plans first → consolidate → archive → sweep → PR matrix; definition of done; mandatory consolidation |
| [impact-and-synchronization.md](impact-and-synchronization.md) | Documentation impact, synchronization, and completion: assess every task, update in the same PR or justify no-change, current-vs-target rule, diagram-detail limit, executive ownership matrix |
| [standards.md](standards.md) | Standards every document conforms to; mandatory diagrams per TOGAF domain; ERD levels; STRIDE; diagram-as-code |
| [templates/](templates/) | Starting point for every new document — never a blank file |

## Templates

| Template | Creates |
|---|---|
| [templates/plans.md](templates/plans.md) | `docs/plans/<hub>-plans.md` — always first |
| [templates/architecture.md](templates/architecture.md) | `docs/architecture/<domain>/<hub>-architecture.md` |
| [templates/design.md](templates/design.md) | `docs/architecture/design/<hub>-design.md` |
| [templates/capability.md](templates/capability.md) | Capability document (never absorbed into hub documents) |
| [templates/hub.md](templates/hub.md) | Hub overview and capability chapter set |
| [templates/supraway.md](templates/supraway.md) | SupraWay document |

## The short version

1. **Plans first.** A hub's plans document lists the documents to create
   before they exist.
2. **Architecture ≠ design.** Separate documents, separate homes.
3. **Consolidation is mandatory** for every lane/hub: existing documents
   consolidate into plans/architecture/design; sources archive
   path-mirrored; references are swept to zero stale pointers.
4. **Capability documents are not absorbed** — summarized and linked from
   hub chapters.
5. **Same PR or no-change.** Every PR updates the documents its change
   touches, in the same PR, or states explicit no-change per the
   [PR update matrix](../agents/document-index.md#pr-update-matrix--which-documents-change-with-each-pr).
6. **Unindexed = governance failure.** Everything is reachable from
   [../index.md](../index.md).
7. **ADRs per domain**, `docs/architecture/adr/<domain>/`, never flat —
   see [../architecture/adr/index.md](../architecture/adr/index.md).
8. **RCA on the issue/PR; evidence on the issue.** Documents link to them.
9. **Impact assessed every task.** [impact-and-synchronization.md](impact-and-synchronization.md) governs documentation impact, synchronization, and completion — same PR, or explicit no-change with a reason.

---

#CISO-bhdm — Issue #8003
