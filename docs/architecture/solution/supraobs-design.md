# SupraObs design

**Hub:** TekHub · **Owner:** CTO · **Kind:** technical

Technical observability and monitoring: logs, metrics, traces, exporters, alerting, SLO/error signals. COBIT MEA01 performance/conformance monitoring. Distinct from SupraLin business lineage over SupraRec records; SupraSig rejected (trading signals).

Structure: `src/supra/supraobs/` with `core/` (domain logic),
`ports/` (contracts), `adapters/` (provider/transport adapters),
one barrel `index.ts`, identity and definition in `core/`.
Cross-capability access only through generated API/MCP definitions
behind the one SupraVia gateway. Patterns: Facade (barrel),
Adapter (provider seams), Strategy/State where the domain requires.
