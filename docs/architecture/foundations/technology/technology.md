# Technology Register

> **One home for technology decisions.** This register consolidates the former `tech-stack.md` (the 14-tier technology inventory, what we run) and `tech-standards.md` (how we run it). Those files are retained only as archived pointers to this document; do not add new technology decisions there. The full pre-consolidation inventory and standards text remain available in Git history, and the detailed tier evidence it cited (package manifests, ADRs, capability documents) remains the evidence of record for individual rows.
>
> **Status vocabulary:** `adopted` (approved and in use or approved for use), `pending` (proposed, awaiting a decision or evidence), `futuristic` (watch-list; no commitment), `rejected` (considered and declined, with reason), `deprecated` (formerly used; being removed or no longer approved for new work).
>
> **Evidence rule:** `not recorded` means the version, licence, or source has not been verified in this register yet; it must be pinned from the owning manifest, lockfile, image digest, or vendor record before the row is relied on for procurement, security, or upgrade decisions. Unknown is not assumed compliant. A merged change is not evidence a technology is live.

## How to use this register

1. Every technology that runs in production, is embedded in a deliverable, or constrains an interface gets exactly one row, in exactly one status section.
2. Each row carries: technology, version, licence, source, where used, and the ADR or decision record that governs it.
3. Moving a row between sections is a decision: link the ADR (or create one under `docs/architecture/adr/<domain>/`) in the same pull request.
4. Versions are pinned in manifests/lockfiles/image digests, not only here; this register states the approved line and where the pin lives.
5. A technology with no row is not approved for new use. Add it as `pending` first unless an existing ADR already adopts it.
6. The former 14-tier inventory is preserved by reference: tiers were UX, agentic, application, business, data, infrastructure, integration, network, observability, performance, platform, privacy, scheduling, and security. Former statuses map as: Used/Decided to adopted, Proposed to pending, Rejected to rejected; futuristic and deprecated are new register sections. New rows should name their tier in the where-used column.

## Adopted

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| TypeScript | ^5.7 / ^5.9 per workspace manifest | Apache-2.0 | npm | Experience, compute, tooling | Existing inventory (formerly `tech-stack.md`) |
| Node.js | 22 (engines); 26 (CI, decision recorded 2026-09-03) | MIT | nodejs.org | Developer experience, CI | Existing inventory |
| React | ^19 | MIT | npm | Experience (web UI) | Existing inventory |
| Vite | ^6 | MIT | npm | Experience build tooling | Existing inventory |
| Fluent UI React | @fluentui/react-components ^9.75 | MIT | npm | Experience design system | Existing inventory |
| Hono | ^4.13 | MIT | npm | Edge and API (Worker APIs) | Existing inventory |
| Zod | ^4.1 | MIT | npm | Edge/API and data validation | Existing inventory |
| Cloudflare Workers | hosted; pin compatibility date in Wrangler config | Proprietary (service terms) | Cloudflare | Edge/API, compute | Existing inventory; ADR-0036 family |
| Cloudflare D1 | hosted | Proprietary (service terms) | Cloudflare | Data (SQLite-compatible store) | Existing inventory |
| Cloudflare R2 | hosted | Proprietary (service terms) | Cloudflare | Data (object storage) | Existing inventory |
| Cloudflare Queues | hosted | Proprietary (service terms) | Cloudflare | Messaging | Existing inventory |
| Cloudflare Workflows | hosted | Proprietary (service terms) | Cloudflare | Compute (durable workflows) | Existing inventory |
| Cloudflare Durable Objects | hosted | Proprietary (service terms) | Cloudflare | Compute (stateful coordination) | Existing inventory |
| Drizzle ORM / Kit | not recorded - pin in manifest | Apache-2.0 (verify) | npm | Data access and migrations | Existing inventory |
| Grafana Cloud (LGTM: Loki, Grafana, Tempo, Mimir) | hosted | Proprietary (service terms); components vary | Grafana Labs | Observability | Existing inventory |
| OpenTelemetry | not recorded - pin in manifest | Apache-2.0 | npm / opentelemetry.io | Observability instrumentation | Existing inventory |
| lightweight-charts | 5.3 | Apache-2.0 (verify) | npm | Finance and trading charts (trading surfaces) | Existing inventory; bounded by ADR-0049 for the scorecard dashboard |
| Apache ECharts | not recorded - pin in dashboard manifest | Apache-2.0 | echarts.apache.org / npm | COBIT balanced-scorecard dashboard visualisation (lightweight trading exception) | ADR-0049 |
| Zensical | 0.1.8 | not recorded - verify before redistribution | Zensical distribution / Docker image | Documentation and knowledge: docs site, linking to the dashboard | ADR-0049 |
| Docker | not recorded - pin image digests | Apache-2.0 (engine; verify product terms) | docker.com / registries | Documentation/dashboard runtime, local development, CI packaging | ADR-0049; decision recorded 2026-08-10 |
| GitHub | hosted service | Proprietary (service terms) | github.com | Control and governance, developer experience, merge queue, Actions | Repository governance; `AGENTS.md` |
| Markdown | GitHub-flavoured as rendered | n/a (format) | Repository | Documentation source of truth | Existing standards baseline |

### Adopted standards baseline (formerly `tech-standards.md`)

- **One home:** every decision, definition, and operational truth has exactly one home document; other pages link to it instead of restating it.
- **Reproducibility:** dependencies and tool versions are pinned in manifests/lockfiles; builds and documentation are reproducible from the repository plus declared external services.
- **Typing and validation:** typed interfaces (TypeScript, Zod) at service boundaries; unvalidated input does not cross a trust boundary.
- **Security:** secrets never enter Git, issues, pull-request bodies, or documentation; least-privilege credentials; dependency and image scanning in CI where configured.
- **Observability:** services emit logs, metrics, and traces (OpenTelemetry to Grafana Cloud) sufficient to prove what ran; merged is not live.
- **Change control:** changes land through pull requests with the full Policy Gate, required checks, auto-merge labels where authorised, and the merge queue; no temporary workflows bypass a gate.
- **Documentation:** decisions are ADRs under `docs/architecture/adr/<domain>/`; indexes are updated when documents are added, moved, or archived.

## Pending

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| PostgreSQL (proposed, not decided) | not recorded | PostgreSQL Licence | postgresql.org | Data - proposed only; D1 remains adopted | Existing inventory (proposed) |
| ECharts dashboard production pin | to be pinned on first dashboard release | Apache-2.0 | npm / vendored asset | Dashboard build | ADR-0049 - pending pin evidence |
| Zensical licence verification | 0.1.8 | to be verified | Vendor/distribution record | Docs build in Docker | ADR-0049 - pending verification |

## Futuristic

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| Watch-list entries are added here only with a named owner, tier, and review date; listing is not approval. No futuristic entry is approved for use. | - | - | - | Not in use | None |

## Rejected

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| Redis | n/a | verify if ever revisited | redis.io | Not used; rejected in the former inventory | Existing inventory (rejected) |
| MkDocs | n/a | verify if ever revisited | mkdocs.org | Not adopted for the docs site; end-of-life risk in the dashboard completion spec | ADR-0049 (rejected for Zensical 0.1.8) |
| Heavyweight trading/dashboard frameworks for the scorecard | n/a | varies | varies | Not used; the scorecard dashboard is a lightweight exception, not a trading terminal | ADR-0049 |

## Deprecated

| Technology | Version | Licence | Source | Where used | ADR / decision |
| --- | --- | --- | --- | --- | --- |
| `tech-stack.md` as a decision home | archived pointer | n/a | This repository | Superseded by this register; full text in Git history | This consolidation (issue #1872) |
| `tech-standards.md` as a decision home | archived pointer | n/a | This repository | Superseded by this register; full text in Git history | This consolidation (issue #1872) |
| Manual, unprovenanced scorecard reporting | n/a | n/a | Operations | Being replaced by computed, provenance-carrying measures | `docs/operations/cobit-balanced-scorecard.md` |

## Related documents

- Dashboard and scorecard specification (one home): `docs/operations/cobit-balanced-scorecard.md`
- Decision record: `docs/architecture/adr/platform/0049-echarts-dashboard-zensical-docs.md`
- Archived pointers: `tech-stack.md`, `tech-standards.md` (same folder)
- Repository operating rules: `AGENTS.md`
