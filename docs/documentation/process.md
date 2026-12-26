---
type: process
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, ITIL-4, COBIT-2019, ISO-27001]
links:
  master-entry: ../index.md
  document-index: ../agents/document-index.md
  documentation: index.md
  standards: standards.md
  templates: templates/
issue: "#8003"
---

# Documentation Process

The lifecycle every lane and hub follows to bring its documents into the
fleet pattern, and to keep them true afterwards. The rules this process
implements are in [../agents/document-index.md](../agents/document-index.md);
the standards documents conform to are in [standards.md](standards.md).

## Mandatory consolidation

**Every lane and every hub must consolidate its existing documents into its
plans / architecture / design documents and archive the sources.** This is
not optional, not per-lane discretion, and not satisfied by adding new
documents alongside the old ones. Until a lane/hub has completed the
lifecycle below, it carries a named governance failure:
"unconsolidated documents."

Capability documents are the one exclusion: they are **not absorbed** into
hub documents. They keep their homes and owners; hub architecture/solution
documents carry a chapter per capability that summarizes and links.

## Lifecycle

### 1. Census

- List every document the lane/hub owns: path, type, owner, last change,
  what references it.
- Classify each: consolidates into plans / architecture / design;
  capability document (link, do not absorb); `todo/` remainder
  (`records` / `measurements` / `other-lane`); RCA or evidence (belongs on
  the issue/PR); decision (belongs in `docs/architecture/adr/<domain>/`).
- The census is recorded in the hub plans document (step 2) — it is the
  checklist the rest of the lifecycle is measured against. Counts are not
  behavior: read the documents before classifying them.

### 2. Plans first

- Create `docs/plans/<hub>-plans.md` from
  [templates/plans.md](templates/plans.md) **before** creating the
  architecture and design documents.
- The plans document lists: documents to create (with homes), sources each
  consolidates, `todo/` remainder with owners and successor documents,
  ADRs to extract, and the sequence/PRs that will do it.
- Add the hub row to the hubs table in [../index.md](../index.md) in the
  same PR.

### 3. Consolidate

- Write `<hub>-architecture.md` (in `docs/architecture/<domain>/`, from
  [templates/architecture.md](templates/architecture.md)) and
  `<hub>-design.md` (in `docs/architecture/solution/`, from
  [templates/design.md](templates/design.md)) — architecture and design as
  **separate documents**.
- Fold each classified source into its successor; preserve decisions as
  ADRs per domain, never flat
  ([../architecture/adr/index.md](../architecture/adr/index.md)).
- Capability chapters summarize and link; capability documents are not
  copied in.
- Material that cannot yet consolidate moves to
  `docs/architecture/<domain>/todo/{records,measurements,other-lane}/`,
  each item naming owner, intended successor, and tracking issue.
- RCAs move to / stay on their issue/PR; verification evidence stays on
  the issue. Documents link to both.

### 4. Archive

- Each consolidated source moves to repo-root `archive/`, **path-mirrored**
  (the archived path mirrors its original path), in the same PR that
  completes its consolidation.
- Nothing is archived before it is consolidated. Nothing is simply
  deleted. The successor document names what it consolidated; the archived
  source is never edited again.

### 5. Reference sweep

- Update every reference to an archived/moved source to point at its
  successor — in documents, code comments, issues' standing pointers, and
  indexes.
- Prove **zero stale pointers**: grep for the old path/name across the
  repo and attach the result to the PR. A move without the sweep proof is
  not done.

### 6. PR update matrix — keeping it true

After consolidation, documents stay true through the
[PR update matrix](../agents/document-index.md#pr-update-matrix--which-documents-change-with-each-pr):
every PR updates the documents its change touches **in the same PR**, or
states explicit **no-change** for each applicable row. Minimum per PR,
update-or-no-change: capability, SupraWay + catalogue, design/ADR,
architecture, hub, changelog, process.

Documents ride in the code PR as committed files — never as a separate PR,
never only as an issue comment, never local-only. Any documentation created
is promoted to the repository the same day; a local-only document older than a day
is the governance failure class "unpromoted document": named, root-caused,
promoted same day.

## Solution documents

A solution document is one professional baseline for its hub or
capability: lossless in substance from every source it consolidates,
overlaps combined and refined rather than copied, sections never
contradicting, current state separated from target state with named
gaps and owners, and no discussion references. Decisions are recorded
as ADRs and linked from the solution reference section. Naming
standards remain separate linked standards. Duplicate normative homes
archive proof-based with references swept to zero stale pointers. The
solution template (`templates/design.md`) carries the required
sections, including delivery automation and mechanical enforcement.

## Definition of done

A lane/hub's consolidation is done when **all** of the following hold:

- [ ] Census complete and recorded in `<hub>-plans.md`; every owned
      document classified.
- [ ] `<hub>-plans.md`, `<hub>-architecture.md`, and `<hub>-design.md`
      exist in their homes, from templates, with metadata headers, and
      conform to [standards.md](standards.md) (including mandatory
      diagrams per domain).
- [ ] Every classified source is consolidated into its successor;
      capability documents linked from hub chapters, not absorbed.
- [ ] Every consolidated source is archived path-mirrored under repo-root
      `archive/`; nothing deleted, nothing archived unconsolidated.
- [ ] Reference sweep complete with zero-stale-pointer proof in the PR.
- [ ] `todo/{records,measurements,other-lane}/` holds only the named
      remainder, each with owner, successor, and tracking issue.
- [ ] Decisions extracted to `docs/architecture/adr/<domain>/` (never
      flat) and indexed; RCAs on issues/PRs; evidence on issues.
- [ ] Hub row and capability list in [../index.md](../index.md) link the
      consolidated set; **no document is unindexed**.
- [ ] The PR update matrix is being applied: subsequent PRs update
      documents in the same PR or state no-change.

A single document change is done when it is indexed, carries the metadata
header, conforms to [standards.md](standards.md), and its PR satisfies the
matrix row for its change type.

## Failure classes

Named, root-caused, and mechanism-fixed the same day they are found:

| Failure | Meaning |
|---|---|
| Unindexed document | Exists but unreachable from [../index.md](../index.md) |
| Unconsolidated documents | Lane/hub has not completed mandatory consolidation |
| Unpromoted document | Local-only document older than a day |
| Stale pointer | Reference to an archived/moved source not swept to its successor |
| Absorbed capability document | Capability content copied into a hub document instead of linked |
| Flat ADR | ADR filed directly in `docs/architecture/adr/` instead of a domain folder |

---

#CISO-bhdm — Issue #8003

## Vendor-independent, technology-neutral (binding)

Documentation is written vendor-independent and technology-neutral.
Vendor, technology, and product information is recorded only under
`docs/architecture/technical/` or in documentation explicitly marked
technical. Every PR that touches documentation sweeps the touched
documents for vendor, product, and technology names outside the
technical home and rewrites or moves them in that same PR. The
architecture taxonomy folders — strategy, blueprints, guidelines,
frameworks, patterns, approaches, principles — each carry substantive
content behind a `README.md` entry, never an empty folder, and are
listed once in the master index `docs/index.md`.

#CISO-bhdm — Issue #8121
