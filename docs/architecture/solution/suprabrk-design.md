# SupraBrk design

**Hub:** TekHub · **Owner:** CTO · **Kind:** technical

Circuit-breaker capability controlling traffic through SupraVia: breaker policy, state, trip/half-open/fallback decision. SupraVia executes middleware transport; SupraObs emits metrics/alerts; SupraPre remains business risk limits/kill switches. Consumers: API/MCP/A2A/dispatch, broker, payments, data ingestion, workflows, schedules, messaging/publishing, AI/search/retrieval, client, webhooks, flags, observability exporters. Rate limiting stays SupraVia/SupraSet.

Structure: `src/supra/suprabrk/` with `core/` (domain logic),
`ports/` (contracts), `adapters/` (provider/transport adapters),
one barrel `index.ts`, identity and definition in `core/`.
Cross-capability access only through generated API/MCP definitions
behind the one SupraVia gateway. Patterns: Facade (barrel),
Adapter (provider seams), Strategy/State where the domain requires.
