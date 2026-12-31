# SupraObs

**Hub:** TekHub · **Owner:** CTO · **Kind:** technical capability · **Home:** `src/supra/supraobs/`

Technical observability and monitoring: logs, metrics, traces, exporters, alerting, SLO/error signals. COBIT MEA01 performance/conformance monitoring. Distinct from SupraLin business lineage over SupraRec records; SupraSig rejected (trading signals).

## Residency

Moved into this home from src/observability (30) + src/telemetry (17) (capability residency census,
`docs/architecture/survey/platform/capability-residency-census.md`).
Originals archived path-mirrored `.deprecated.ts` with superseded-by
markers, zero callers. Meaningful module names only; no numbered files.

## Definition and generation

One definition authored in the home (`core/definition.ts`): identity,
owner, hub, operations, schema, permission, service, data, UI, tests.
Generation (API/MCP/catalogue/tests/docs through the one SupraVia
gateway) follows homes; no hand-built doors.

Configuration resolves through the SupraSet/config port
(`ports/configPort.ts`): hosts pass resolved bindings in,
capability code reads no env directly. Browser code consumes
only the client entry (`src/supra/supraobs/client.ts` — console
sink + structured logger); the server barrel stays out of the
client bundle.
