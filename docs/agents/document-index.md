---
type: rules
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001, ITIL-4, COBIT-2019]
links:
  master-entry: ../index.md
  documentation: ../documentation/index.md
  process: ../documentation/process.md
  standards: ../documentation/standards.md
  templates: ../documentation/templates/
  adr: ../architecture/adr/index.md
issue: "#8187"
---

# Document Index — Rules for the Whole Fleet

This document is the rulebook for documentation in this repository. It
applies to **every lane and every hub**, without exception. The master entry
is [../index.md](../index.md); the lifecycle is
[../documentation/process.md](../documentation/process.md); the standards are
[../documentation/standards.md](../documentation/standards.md).

**An unindexed document is a governance failure.** Every document must be
reachable from [../index.md](../index.md), directly or through an index it
links to. A document that exists but is not indexed is named, root-caused,
and indexed (or consolidated and archived) the same day it is found.

## Hierarchy

```text
docs/
  index.md                          Master entry — indexes, hubs, capabilities, archive
  agents/
    document-index.md               This file — the rules
  documentation/
    index.md                        Documentation home
    process.md                      Lifecycle and definition of done
    standards.md                    Documentation standards (extends architecture standards)
    impact-and-synchronization.md   Documentation impact, synchronization, completion
    index.md                        Generated per-folder index (do not hand-edit between markers)
    templates/                      architecture / design / capability / hub / supraway / plans / test-plan
  operations/
    supraone.md (docs/supra/)       SupraOne — the operating model (single document)
  plans/
    <hub>-plans.md                  One per hub — created first
  architecture/
    <domain>/
      <hub>-architecture.md         One per hub, in its domain home
      todo/                         Non-consolidated remainder (see below)
    design/
      <hub>-design.md               One per hub — design is separate from architecture
    adr/
      index.md                      ADR index
      <domain>/                     ADRs per domain — NEVER flat
    standards/
      standards.md                  Aspect catalogue — one row per system aspect
      <aspect>-standard.md          13 normative aspect documents (see catalogue)
    strategy/                       Direction and choices per domain
    blueprints/                     Complete reusable target shapes (README.md entry)
    guidelines/                     Directed advice for recurring decisions (README.md entry)
    frameworks/                     Adopted frameworks and mappings (README.md entry)
    patterns/                       Proven reusable solutions (README.md entry)
    approaches/                     Chosen ways of tackling classes of work (README.md entry)
    principles/                     Unconditional platform rules (README.md entry)
    technical/                      ONLY home for vendor/technology/product information
  supra/                            Supra model, SupraWays, capability catalogue
archive/                            Repo root, path-mirrored consolidated sources
```

Architecture and design are **separate documents**. Architecture states what
exists, its boundaries, ownership, and principles; design states how it is
realized — components, interfaces, data, flows, and decisions in detail.
Neither is a section of the other. By type: architecture is structure
(components, planes, relationships, flow — overall
`docs/architecture/enterprise/ADD.md` §16, agentic
`docs/architecture/domains/agentic/agentic-architecture.md` §11); a standard is
enforceable rules (one per aspect,
`docs/architecture/standards/standards.md`); design documents live in
`docs/architecture/solution/` (agentic product design, UX design), never
inside an architecture document; agentic sections belong in the agentic
architecture, not the agentic standard.

## Hub document naming and homes

Every hub has exactly three hub-level documents, named and homed as follows
(SecHub is the first instance; all other hubs follow):

| Document | Name | Home | SecHub instance |
|---|---|---|---|
| Plans | `<hub>-plans.md` | `docs/plans/` | `docs/plans/sechub-plans.md` |
| Architecture | `<hub>-architecture.md` | `docs/architecture/<domain>/` | `docs/architecture/domains/security/sechub-architecture.md` |
| Design | `<hub>-design.md` | `docs/architecture/solution/` | `docs/architecture/solution/sechub-solution.md` |

Rules:

- `<hub>` is the hub name in lowercase (`sechub`, `tekhub`, `finhub`, …).
  No other name form, no dates, no version suffixes in file names — version
  lives in the metadata header.
- The plans document is created **first** and lists the documents to be
  created (architecture, design, capability chapters, ADRs) before they
  exist.
- The hub architecture and design documents carry a **chapter per
  capability** (summary, boundary, link). Capability documents themselves
  are **not absorbed** — see below.
- Each hub's three documents are linked from the hubs table in
  [../index.md](../index.md) in the same PR that creates the plans document.

## Vendor-independent, technology-neutral

All documentation is vendor-independent and technology-neutral. No
document names a vendor, product, or specific technology except under
`docs/architecture/technical/` or in documentation explicitly marked
technical. Neutral documents state properties, boundaries, and decisions;
the technical realization is recorded in the technical home and linked,
never copied into neutral text. A vendor, product, or technology name
found outside the technical home is a governance failure: rewrite the
passage neutrally and move the technical content to
`docs/architecture/technical/` in the same PR that finds it. Each
architecture taxonomy folder (strategy, blueprints, guidelines,
frameworks, patterns, approaches, principles, technical) carries a
`README.md` entry — purpose, what belongs, what does not — and is listed
once, in [../index.md](../index.md), the one listing place. Other
documents link to the master index instead of duplicating listings.
The capability-residency guideline
([../architecture/guidelines/capability-residency.md](../architecture/foundations/guidelines/capability-residency.md))
applies to everyone: code created or modified moves into its Supra
capability folder in the same PR, consumers through gateway, old path
archived with proof; Policy Gate enforcement is filed as #8117.

## Capability documents are not absorbed

Capability documents stay in their capability homes, owned by their
capability owner. Hub documents summarize and link; they never copy,
merge-in, or replace capability documents. Consolidation (below) applies to
hub-level and lane-level documents; it does not swallow capability
documents.

## Mandatory consolidation — every lane, every hub

**MANDATORY:** every lane and every hub **consolidates its existing
documents into its plans / architecture / design documents** and **archives
the sources**, as follows:

1. **Census** every existing document the lane/hub owns.
2. **Plans first:** create/update `<hub>-plans.md` listing the documents to
   create and the sources each will consolidate.
3. **Consolidate** the sources into `<hub>-plans.md`,
   `<hub>-architecture.md`, and `<hub>-design.md` (capability documents
   excluded — linked, not absorbed).
4. **Archive** each consolidated source to repo-root `archive/`,
   **path-mirrored** (archived path mirrors the original path), in the same
   PR once consolidation is complete.
5. **Reference sweep:** update every reference to an archived source to
   point at its successor; prove **zero stale pointers** (grep evidence in
   the PR).
6. **Index:** the consolidated documents are linked from
   [../index.md](../index.md); nothing consolidated remains unindexed.

Nothing is archived before it is consolidated. Nothing is simply deleted.
A lane/hub that has not consolidated is carrying a named governance
failure until it has.

## Non-consolidated remainder: `todo/`

No document sits loose at the `docs/` root (only `docs/index.md`) or at
the `docs/architecture/` root; each document is placed in its home
folder, combined into its home document, or archived path-mirrored.

Documents that cannot yet be consolidated do not sit loose in the tree.
They move under the owning domain's `todo/` folder, categorized:

```text
docs/architecture/<domain>/todo/
  records/        Records, minutes, historical notes not yet consolidated
  measurements/   Measurements, censuses, benchmarks, probe results
  other-lane/     Documents owned by another lane, held here pending handoff
```

Example: `docs/architecture/domains/security/todo/{records,measurements,other-lane}/`.

Every `todo/` document names its owner, its intended successor document,
and the issue tracking its consolidation. `todo/` is a queue, not a home:
an item leaves `todo/` only by consolidation + archive + sweep.

## Where other material lives

- **Root-cause analyses (RCA):** on the **issue/PR** that tracks the
  failure — linked from the relevant document, not filed as a loose
  document. If an RCA must persist as a document, it is consolidated into
  the owning architecture/solution document and the issue link retained.
- **Verification evidence:** on the **issue** (commands, outputs, live
  checks). Documents state the claim and link the issue carrying the
  evidence; evidence dumps do not live in `docs/`.
- **Decisions:** Architecture Decision Records, **per domain** under
  `docs/architecture/adr/<domain>/` — **never flat** in
  `docs/architecture/adr/`. See [../architecture/adr/index.md](../architecture/adr/index.md).
  Security decisions live in `docs/architecture/adr/security/`.

## Templates

Every new document starts from a template in
[../documentation/templates/](../documentation/templates/):

| Template | For |
|---|---|
| [architecture.md](../documentation/templates/architecture.md) | `<hub>-architecture.md` |
| [design.md](../documentation/templates/design.md) | `<hub>-design.md` |
| [capability.md](../documentation/templates/capability.md) | Capability documents |
| [hub.md](../documentation/templates/hub.md) | Hub overview / chapter set |
| [supraway.md](../documentation/templates/supraway.md) | SupraWay documents |
| [plans.md](../documentation/templates/plans.md) | `<hub>-plans.md` |
| [test-plan.md](../documentation/templates/test-plan.md) | Classified test plan per capability/operation (quality assurance standard) |

## Generated index and reachability pin

Reachability is generated and pinned, not hand-maintained — and
generation is not one-time. `scripts/generate/generate-document-index.mjs`
(config: `config/document-index.json`) scans the `docs/` folder tree
and each document's frontmatter (title, type, owner, status) and
emits a generated section in **every folder's** `index.md` (creating
the index where none exists, preserving hand-written content outside
the markers), plus a generated folder-tree section in the master
entry [../index.md](../index.md) linking every folder index, so every
document is listed exactly once in its folder index and reachable
from the master entry. Whenever documents are added, moved, renamed,
or removed, regenerate in the same PR — source-folder,
destination-folder, and master indexes all update:

```text
npm run docs:index
```

`tests/supra/supraops/component/suprahub-development-process.generated.contract.small.i2.test.ts` enforces this in existing CI
(selected by the affected-test mechanism for any `docs/` change,
registered in `config/pin-registry.json`, and in `test:pins`): it
fails **by name** (`DOCUMENT_INDEX_STALE`, naming the stale index
files and the regenerate command) on any index not regenerated after
a document move, a document missing from its folder index or listed
twice, a loose document at the
`docs/` root (only `index.md` belongs there) or the
`docs/architecture/` root (documents live in their domain folder), a
template missing from either templates table, or the master entry no
longer linking every folder index. No new workflow carries this; the
existing affected/pin mechanism does.

## PR update matrix — which documents change with each PR

**Every PR** either updates the documents its change touches, **in the same
PR**, or states an explicit **no-change** for each row that applies.
"Documents later" is not an option; a document created must be promoted to
the repository the same day, riding the code PR as a committed file.

| Change type | Document(s) updated in the same PR — or explicit no-change |
|---|---|
| New hub | `<hub>-plans.md` (first), hubs table in [../index.md](../index.md); architecture/solution as listed in plans |
| New capability | Capability document, chapter in hub architecture + design, capabilities list in [../index.md](../index.md), SupraWay/catalogue |
| Capability behavior / boundary change | Capability document, hub architecture chapter, hub design chapter |
| API / MCP operation added, renamed, removed | Design document (interfaces), capability document, catalogue; old → new listing |
| Data model / table ownership change | Architecture document (data domain, ERD), design document (logical/physical ERD), ADR if ownership moves |
| Security control / auth / policy change | Architecture document (security domain, STRIDE), design document, ADR in `adr/security/` if a decision |
| Architecture decision (any domain) | New ADR in `docs/architecture/adr/<domain>/` + [ADR index](../architecture/adr/index.md); architecture document updated to match |
| New / changed SupraWay | SupraWay document, catalogue, referencing capability/hub chapters |
| Process / governance change | This file and/or [../documentation/process.md](../documentation/process.md), [../index.md](../index.md) if the tree changes |
| Standards change | Aspect normative document + catalogue row in `docs/architecture/standards/standards.md`, master index listing, fleet announcement with owner acknowledgement |
| Test / QA change | Quality assurance standard conformance, capability QA section, classified test catalogue — or explicit no-change |
| Document consolidation | Successor plans/architecture/solution, sources archived path-mirrored, reference sweep proof, [../index.md](../index.md) |
| Document move / rename | Every referencing document (sweep), [../index.md](../index.md), zero-stale-pointer proof |
| Bug fix with RCA | RCA on the issue/PR; architecture/solution only if behavior or boundary changed — otherwise no-change stated |
| Refactor, no behavior change | Explicit no-change statement for capability, architecture, design, catalogue |
| Changelog-worthy change | `CHANGELOG.md` `[Unreleased]` entry in the same PR |

Minimum per PR, update-or-no-change: capability, SupraWay + catalogue,
design/ADR, architecture, hub, changelog, process.

## Metadata header — required on every document

Every document begins with this header; a document without it is
unindexed-equivalent and a governance failure:

```yaml
---
type: architecture | design | capability | hub | supraway | plans | index | rules | process | standards | adr
hub: <hub or platform>
owner: <lane>
status: draft | active | superseded | archived
version: <semver>
standards: [<standards this document conforms to>]
links:
  plans: <relative link>
  architecture: <relative link>
  design: <relative link>
issue: "#<tracking issue>"
---
```

- `type`, `hub`, `owner`, `status`, and `version` are mandatory.
- `standards` names the standards from
  [../documentation/standards.md](../documentation/standards.md) the
  document conforms to.
- `links` are relative links to the sibling plans/architecture/solution
  documents (and capability/ADR links where relevant).
- Bump `version` when the document's substance changes; `status:
  superseded` names its successor in the body before archiving.
- Every document ends with its lane footer (e.g. `#CISO-bhdm`) and its
  tracking issue.

---

#CISO-bhdm — Issue #8003
