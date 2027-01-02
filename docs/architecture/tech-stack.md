---
type: register
hub: platform
owner: CTO-mbshr
status: active
version: 1.0.0
standards: [TOGAF-10, ArchiMate-3.2]
links:
  master-entry: ../index.md
  technology-standards: standards/technology-standards.md
issue: "#1872"
---

# Technology Register

## 1. Purpose and use

This document is the technology inventory only. Selection, applicability,
configuration, verification, and retirement requirements are governed by
[Technology Standards](standards/technology-standards.md). An inventory row
is not evidence of production deployment, compliance, or complete adoption.
`Not recorded` identifies evidence that has not been established in this
register.

## 2. Inventory

| Technology | Status | Version / licence | Source and use | Decision / evidence | Standard |
|---|---|---|---|---|---|
| TypeScript | Adopted | `5.9.3`; Apache-2.0 | npm; experience, compute, tooling | `package.json` and lockfile | [Technology Standards](standards/technology-standards.md) |
| Node.js | Adopted | `>=26.0.0`; MIT | nodejs.org; developer tooling and CI | `package.json` engine requirement | [Technology Standards](standards/technology-standards.md) |
| React | Adopted | `^19`; MIT | npm; web experience | Package manifest and lockfile | [Technology Standards](standards/technology-standards.md) |
| Vite | Adopted | `^6`; MIT | npm; experience build tooling | Package manifest and lockfile | [Technology Standards](standards/technology-standards.md) |
| Fluent UI React | Adopted | `@fluentui/react-components ^9.75`; MIT | npm; experience design system | Package manifest and lockfile | [Technology Standards](standards/technology-standards.md) |
| Hono | Adopted | `4.13.27`; MIT | npm; Worker APIs | Package manifest and lockfile | [Technology Standards](standards/technology-standards.md) |
| Zod | Adopted | `^4.6.7`; MIT | npm; API and data validation | `package.json` and lockfile | [Technology Standards](standards/technology-standards.md) |
| Cloudflare Workers | Adopted | Hosted; compatibility date in Wrangler configuration | Cloudflare; edge and API runtime | `wrangler.jsonc`; ADR-0036 family | [Technology Standards](standards/technology-standards.md) |
| Cloudflare D1 | Adopted | Hosted; service licence | Cloudflare; SQLite-compatible data store | Wrangler configuration and schema | [Technology Standards](standards/technology-standards.md) |
| Cloudflare R2 | Adopted | Hosted; service licence | Cloudflare; object storage | Wrangler configuration and capability records | [Technology Standards](standards/technology-standards.md) |
| Cloudflare Queues | Adopted | Hosted; service licence | Cloudflare; messaging | Wrangler configuration and capability records | [Technology Standards](standards/technology-standards.md) |
| Cloudflare Workflows | Adopted | Hosted; service licence | Cloudflare; durable workflow execution | Wrangler configuration and capability records | [Technology Standards](standards/technology-standards.md) |
| Cloudflare Durable Objects | Deprecated for new deterministic work | Hosted; service licence | Cloudflare; historical stateful coordination | The platform solution disallows Durable Objects for deterministic work; residual deployed usage is not recorded | [Technology Standards](standards/technology-standards.md) |
| Drizzle ORM / Kit | Adopted | `^0.45.4` / Apache-2.0 (verify) | npm; data access and migrations | `package.json` and lockfile; licence evidence should be rechecked before procurement | [Technology Standards](standards/technology-standards.md) |
| Grafana Cloud (LGTM) | Adopted | Hosted; component licences vary | Grafana Labs; observability | Existing observability records; component-level pins are not recorded here | [Technology Standards](standards/technology-standards.md) |
| OpenTelemetry | Adopted | Version not recorded here; Apache-2.0 | npm / opentelemetry.io; observability instrumentation | Existing observability records; exact dependency pin is not recorded here | [Technology Standards](standards/technology-standards.md) |
| lightweight-charts | Adopted | `5.3`; Apache-2.0 (verify) | npm; finance and trading charts | Existing inventory; trading surfaces are bounded by ADR-0049 | [Technology Standards](standards/technology-standards.md) |
| Apache ECharts | Adopted | `6.1.0`; Apache-2.0 | npm; scorecard executive visualisation and archived dashboard runtime | `package.json`, lockfile, and local `echarts.min.js` archive asset; ADR-0049 | [Technology Standards](standards/technology-standards.md) |
| Zensical | Adopted | `0.1.8`; licence verification not recorded | Zensical distribution / Docker image; documentation site | ADR-0049; distribution licence evidence remains pending | [Technology Standards](standards/technology-standards.md) |
| Docker | Adopted | Image digests not recorded; engine licence varies by product | docker.com / registries; local development and CI packaging | ADR-0049 and existing platform decision | [Technology Standards](standards/technology-standards.md) |
| GitHub | Adopted | Hosted service; service terms | github.com; source control, Actions, and review | Repository governance | [Technology Standards](standards/technology-standards.md) |
| Markdown | Adopted | GitHub-flavoured rendering; format | Repository; documentation source | Documentation standards | [Technology Standards](standards/technology-standards.md) |
| Pulumi | Adopted | `3.280.0`; licence not recorded | npm; TypeScript infrastructure-as-code; no cloud resources yet | `config/infra/pulumi/package.json`; issue #7785 | [Technology Standards](standards/technology-standards.md) |
| Backstage | Adopted | Version and licence not recorded | Backstage catalogue and capability scaffolder | `config/catalog-info.yaml`, `config/backstage/templates/capability/template.yaml`; issue #7785 | [Technology Standards](standards/technology-standards.md) |
| Open Policy Agent (OPA) | Adopted | `1.23.2`; Apache-2.0 (verify) | `openpolicyagent/opa`; default-deny policy tooling, opt-in tools profile; not runtime authorization | `docker-compose.yml`, `config/policy/opa/suprahub/authz.rego`; issue #7785 | [Technology Standards](standards/technology-standards.md) |
| PostgreSQL | Pending | Version not recorded; PostgreSQL Licence | postgresql.org; proposed data-store option only; D1 remains the recorded choice | Proposal only; no adoption decision recorded | [Technology Standards](standards/technology-standards.md) |
| Redis | Rejected | Not applicable; licence not re-evaluated | redis.io; not approved for use | Rejected in the former inventory | [Technology Standards](standards/technology-standards.md) |
| MkDocs | Rejected | Not applicable; licence not re-evaluated | mkdocs.org; not adopted for the documentation site | ADR-0049 selects Zensical | [Technology Standards](standards/technology-standards.md) |
| Heavyweight trading/dashboard frameworks for the scorecard | Rejected | Not applicable; licences vary | Not used for the scorecard | ADR-0049 records the lightweight-dashboard boundary | [Technology Standards](standards/technology-standards.md) |
| Manual, unprovenanced scorecard reporting | Deprecated | Not applicable | Operations; superseded by registry-backed measures and evidence collection | `docs/operations/cobit-balanced-scorecard.md` | [Technology Standards](standards/technology-standards.md) |

## 3. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 2026-12-31 | Established this listing-only inventory and linked the normative technology standard. |
