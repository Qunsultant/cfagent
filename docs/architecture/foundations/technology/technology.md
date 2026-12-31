# Technology Register

> **One home for technology decisions.** This document consolidates the former `tech-stack.md` (what we run) and `tech-standards.md` (how we run it) into a single register. Those files are retained only as archived pointers to this document; do not add new technology decisions there. Historical detail remains available in Git history and in the linked ADRs.
>
> **Status vocabulary:** `adopted` (approved and in use or approved for use), `pending` (proposed, awaiting a decision or evidence), `futuristic` (watch-list; no commitment), `rejected` (considered and declined, with reason), `deprecated` (formerly used; being removed or no longer approved for new work).
>
> **Evidence rule:** a row records what is known. `not recorded` means the version, licence, or source has not been verified in this register yet; it must be pinned from the owning manifest, lockfile, image digest, or vendor record before the row is relied on for procurement, security, or upgrade decisions. Unknown is not assumed compliant.

## How to use this register

1. Every technology that runs in production, is embedded in a deliverable, or constrains an interface gets exactly one row, in exactly one status section.
2. Each row carries: technology, version, licence, source, where used, and the ADR or decision record that governs it.
3. Moving a row between sections is a decision: link the ADR (or create one under `docs/architecture/adr/<domain>/`) in the same pull request.
4. Versions are pinned in manifests/lockfiles/image digests, not only here; this register states the approved line and where the pin lives.
5. A technology with no row is not approved for new use. Add it as `pending` first unless an existing ADR already adopts it.

## Adopted

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| Python | not recorded - pin in `pyproject.toml` / lockfile | PSF Licence | python.org / package index | Platform services, agents, automation | Existing stack baseline (formerly `tech-stack.md`) |
| uv | not recorded - pin in tooling config | MIT / Apache-2.0 (verify) | Astral | Python dependency and environment management | Existing stack baseline |
| FastAPI | not recorded - pin in lockfile | MIT | PyPI | HTTP APIs | Existing stack baseline |
| Pydantic | not recorded - pin in lockfile | MIT | PyPI | Typed models, validation, settings | Existing stack baseline |
| PostgreSQL | not recorded - pin in deployment manifest | PostgreSQL Licence | postgresql.org / container registry | Primary relational store | Existing stack baseline |
| Redis | not recorded - pin in deployment manifest | verify current dual licence before upgrade | redis.io / container registry | Cache, queues, ephemeral state where approved | Existing stack baseline |
| RabbitMQ | not recorded - pin in deployment manifest | MPL-2.0 (verify plug-ins) | rabbitmq.com / container registry | Messaging where approved | Existing stack baseline |
| Docker | not recorded - pin engine/image digests | Apache-2.0 (engine; verify product terms) | docker.com / registries | Local development, CI, packaged services, docs/dashboard runtime | ADR-0049 (docs/dashboard runtime) |
| Kubernetes | not recorded - pin cluster version | Apache-2.0 | kubernetes.io / cloud provider | Orchestration where deployed | Existing stack baseline |
| GitHub | hosted service | Proprietary (service terms) | github.com | Source control, issues, pull requests, merge queue, Actions | Repository governance; see `AGENTS.md` |
| Apache ECharts | not recorded - pin in dashboard manifest | Apache-2.0 | echarts.apache.org / package registry | COBIT balanced-scorecard dashboard visualisation (lightweight trading exception) | ADR-0049 |
| Zensical | 0.1.8 | not recorded - verify before redistribution | Zensical distribution / Docker image | Documentation site, with link to the dashboard | ADR-0049 |
| Markdown | CommonMark / GitHub-flavoured as rendered | n/a (format) | Repository | Documentation source of truth | Existing documentation standard |

### Adopted standards baseline (formerly `tech-standards.md`)

- **Reproducibility:** dependencies and tool versions are pinned; builds and documentation must be reproducible from the repository plus declared external services.
- **Typing and validation:** typed interfaces at service boundaries; untyped or unvalidated input does not cross a trust boundary.
- **Security:** secrets never enter Git, issues, pull-request bodies, or documentation; least-privilege credentials; dependency and image scanning in CI where configured.
- **Observability:** services emit structured logs, metrics, and traces sufficient to prove what ran; a merged change is not evidence that it is live (see `docs/operations/cobit-balanced-scorecard.md`).
- **Documentation:** decisions are recorded as ADRs; operational truth has one home document and other pages link to it instead of restating it.
- **Change control:** changes land through pull requests with the Policy Gate, required checks, and the merge queue; no temporary workflows are used to bypass a gate.

## Pending

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| ECharts dashboard production pin | to be pinned on first dashboard release | Apache-2.0 | Package registry / vendored asset | Dashboard build | ADR-0049 - pending pin evidence |
| Zensical licence verification | 0.1.8 | to be verified | Vendor/distribution record | Docs build in Docker | ADR-0049 - pending verification |

## Futuristic

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| Watch-list entries are added here only with a named owner and a review date; none are approved for use by being listed. | - | - | - | Not in use | None |

## Rejected

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| MkDocs | n/a | verify if ever revisited | mkdocs.org | Not adopted for the docs site; end-of-life risk recorded in the dashboard completion spec | ADR-0049 (rejected in favour of Zensical 0.1.8) |
| Heavyweight trading/dashboard frameworks for the scorecard | n/a | varies | varies | Not used; the scorecard dashboard is a lightweight exception, not a trading terminal | ADR-0049 |

## Deprecated

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| `tech-stack.md` as a decision home | archived pointer | n/a | This repository | Superseded by this register | This consolidation (issue #1872) |
| `tech-standards.md` as a decision home | archived pointer | n/a | This repository | Superseded by this register | This consolidation (issue #1872) |
| Manual, unprovenanced scorecard reporting | n/a | n/a | Operations | Being replaced by computed, provenance-carrying measures | `docs/operations/cobit-balanced-scorecard.md` |

## Related documents

- Dashboard and scorecard specification (one home): `docs/operations/cobit-balanced-scorecard.md`
- Decision record: `docs/architecture/adr/platform/0049-echarts-dashboard-zensical-docs.md`
- Archived pointers: `tech-stack.md`, `tech-standards.md` (same folder)
- Repository operating rules: `AGENTS.md`
