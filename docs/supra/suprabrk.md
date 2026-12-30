# SupraBrk

**Hub:** TekHub · **Owner:** CTO · **Kind:** technical capability · **Home:** `src/supra/suprabrk/`

Circuit-breaker capability controlling traffic through SupraVia: breaker policy, state, trip/half-open/fallback decision. SupraVia executes middleware transport; SupraObs emits metrics/alerts; SupraPre remains business risk limits/kill switches. Consumers: API/MCP/A2A/dispatch, broker, payments, data ingestion, workflows, schedules, messaging/publishing, AI/search/retrieval, client, webhooks, flags, observability exporters. Rate limiting stays SupraVia/SupraSet.

## Residency

Moved into this home from src/breakers (8 files) (capability residency census,
`docs/architecture/survey/platform/capability-residency-census.md`).
Originals archived path-mirrored `.deprecated.ts` with superseded-by
markers, zero callers. Meaningful module names only; no numbered files.

## Definition and generation

One definition authored in the home (`core/definition.ts`): identity,
owner, hub, operations, schema, permission, service, data, UI, tests.
Generation (API/MCP/catalogue/tests/docs through the one SupraVia
gateway) follows homes; no hand-built doors.
