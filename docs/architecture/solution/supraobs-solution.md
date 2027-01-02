# SupraObs — solution

SupraObs is the technical observability capability (TekHub/CTO):
structured logs, metrics, traces, OTel exporters, alerting and
resource-usage measurement, homed at `src/supra/supraobs/`
(core/ports/adapters, one barrel, browser-safe `client.ts`).

## Design decisions in this slice

- Residency: observability and telemetry modules moved into the
  home; originals archived `.deprecated.ts` path-mirrored with
  superseded-by markers and zero callers.
- One definition (`core/definition.ts`) declares identity,
  operations, data, UI surfaces and test invariants; API/MCP/
  catalogue/tests/docs generate through the one SupraVia
  gateway. No hand-built doors.
- Configuration: hosts resolve Worker bindings and SupraSet
  settings once and pass them through `ports/configPort.ts`;
  capability code performs no direct env reads (Policy Gate
  check (m4)).
- Client boundary: browser code imports the client entry only
  (console sink + structured logger); server adapters and D1
  stay out of the client bundle (check (p)).

## Proof

Generated mirrored contract tests under
`tests/supra/supraobs/component/`; Policy Gate, Fast gates and
Docker checks on the PR; merged is not live — Docker proof is
owed after merge.
