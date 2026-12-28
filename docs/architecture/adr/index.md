---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, COBIT-2019, ISO-27001]
links:
  master-entry: ../../index.md
  document-index: ../../agents/document-index.md
  documentation: ../../documentation/index.md
issue: "#8003"
---

# Architecture Decision Records — Index

Decisions live here, **per domain**, and nowhere else. An ADR records one
decision: context, options considered, decision, consequences, and status.
It is immutable once accepted — a changed decision is a new ADR that
supersedes the old one, never an edit that rewrites history.

## The rule: per domain, never flat

```text
docs/architecture/adr/
  index.md            This file
  <domain>/           One folder per domain — ADRs live ONLY inside these
    0001-<slug>.md
```

- **Never flat:** no ADR file sits directly in `docs/architecture/adr/`.
  A flat ADR is a named governance failure and is moved into its domain
  folder with a reference sweep.
- **One domain per ADR.** A decision spanning domains is filed in the
  domain that owns the consequence and cross-linked from the others.
- **Numbering is per domain:** `docs/architecture/adr/<domain>/NNNN-<slug>.md`,
  sequential within the domain, never reused — a superseded ADR keeps its
  number and gains a `superseded-by` link.
- Security decisions live in `docs/architecture/adr/security/`
  (e.g. `docs/architecture/adr/security/0001-<slug>.md`).

## Domains

Domain folders map to the `docs/architecture/` subfolders of the same
name: an ADR is filed in the domain whose architecture it governs. The
full listing, organized by domain with status and the old-path mapping,
is generated in [README.md](README.md).

| Domain folder    | Architecture folder                        | Covers                                              |
| ---------------- | ------------------------------------------ | --------------------------------------------------- |
| `UX/`            | `docs/architecture/domains/UX/`            | User experience decisions                           |
| `agentic/`       | `docs/architecture/domains/agentic/`       | Agent and agentic architecture decisions            |
| `application/`   | `docs/architecture/domains/application/`   | Application and workflow decisions                  |
| `business/`      | `docs/architecture/domains/business/`      | Business, payment, and metering decisions           |
| `cicd/`          | `docs/architecture/domains/cicd/`          | Delivery, promotion, and pipeline decisions         |
| `data/`          | `docs/architecture/domains/data/`          | Data ownership, modeling, and storage decisions     |
| `integration/`   | `docs/architecture/domains/integration/`   | Provider, messaging, and external seam decisions    |
| `observability/` | `docs/architecture/domains/observability/` | Telemetry, analytics, and instrumentation decisions |
| `platform/`      | `docs/architecture/domains/platform/`      | Platform, portability, and feature-flag decisions   |
| `quality/`       | `docs/architecture/domains/quality/`       | Test and quality decisions                          |
| `scheduling/`    | `docs/architecture/solution/`              | Scheduling and one-clock decisions                  |
| `security/`      | `docs/architecture/domains/security/`      | Identity, access, and permission decisions          |
| `deprecations/`  | `docs/architecture/planning/transition/`   | Decisions retiring something built unnecessary      |

A new domain folder is added here, mapped to its architecture subfolder,
in the same PR that files its first ADR. No empty domain folders.

## ADR metadata header

Every ADR carries the fleet metadata header plus decision fields:

```yaml
---
type: adr
hub: <hub or platform>
owner: <lane>
status: proposed | accepted | superseded | deprecated
version: 1.0.0
standards: [<standards the decision conforms to>]
links:
  architecture: <relative link to the architecture document it affects>
  design: <relative link to the design document it affects>
  supersedes: <relative link, if any>
  superseded-by: <relative link, if any>
issue: "#<tracking issue>"
---
```

## ADR sections

1. **Context** — the problem, forces, and constraints (problem first).
2. **Options considered** — each option with its trade-offs; permanent
   solutions only, no bridges/fallbacks presented as end states.
3. **Decision** — the chosen option, stated in one paragraph.
4. **Consequences** — what this enables, what it costs, what it forecloses,
   specialization (the specific problem) and generalization (platform-wide
   effect).
5. **Conformance** — how the decision aligns with `docs/supra/` and the
   standards named in the header.
6. **Status history** — proposed / accepted / superseded, with dates and
   links. The body above this section is not rewritten after acceptance.

## Filing an ADR

Per the [PR update matrix](../../agents/document-index.md#pr-update-matrix--which-documents-change-with-each-pr),
an architecture decision lands in the same PR as the change it governs:
new ADR in its domain folder, this index updated, and the affected
architecture/solution documents updated to match — or explicit no-change
stated for each.

---

#CISO-bhdm — Issue #8003

<!-- BEGIN GENERATED DOCUMENT INDEX (#8051) -->

## Generated index

Generated by `scripts/generate/generate-document-index.mjs` from the folder tree and frontmatter; do not hand-edit between the markers. Regenerate with `npm run docs:index` whenever documents are added, moved, renamed, or removed.

### Subfolders

| Folder         | Index                                            |
| -------------- | ------------------------------------------------ |
| UX/            | [UX/index.md](UX/index.md)                       |
| agentic/       | [agentic/index.md](agentic/index.md)             |
| application/   | [application/index.md](application/index.md)     |
| business/      | [business/index.md](business/index.md)           |
| cicd/          | [cicd/index.md](cicd/index.md)                   |
| data/          | [data/index.md](data/index.md)                   |
| deprecations/  | [deprecations/index.md](deprecations/index.md)   |
| integration/   | [integration/index.md](integration/index.md)     |
| observability/ | [observability/index.md](observability/index.md) |
| platform/      | [platform/index.md](platform/index.md)           |
| quality/       | [quality/index.md](quality/index.md)             |
| scheduling/    | [scheduling/index.md](scheduling/index.md)       |
| security/      | [security/index.md](security/index.md)           |

### Documents

| Document                                   | Type | Owner | Status |
| ------------------------------------------ | ---- | ----- | ------ |
| [Architecture Decision Records](README.md) | —    | —     | —      |

<!-- END GENERATED DOCUMENT INDEX (#8051) -->
