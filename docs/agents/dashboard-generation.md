# Dashboard information generation

One process home. CEO owns the dashboard, CFO built it, every lane
feeds it automatically; the dashboard only consumes generated fields,
never hand-collected numbers. Mechanism: SupraOps scorecard
(`scripts/metrics/scorecard/`) + Policy Gate checks (ad)/(ae) +
SupraOps QA census. No second dashboard, script, or registry.

## What every PR generates

Each PR body carries one generated line, values measured not asserted:

`Dashboard: scope=<in>/<total> conformance=<%> nonResident=<before>-><after> manualTest=<before>-><after> defects=<named|none> checks=<required green by name|red named>`

- Scope census: Policy Gate check (ad) changed-file census, 100% in-scope.
- Census deltas: `config/archive-census-baseline.json` regenerated in-PR,
  ratchet down only (nonResident, manualTest, successorLess, handGateway).
- Conformance/convergence/optimization: capability-folder %, duplicates
  removed, census deltas — each lane and platform total.
- Defects: named failing tests/checks, never exit-code-only; advisory
  separated from required.
- Generation: generated outputs regenerated, drift check green;
  hand-renamed generated files fail.

Policy Gate check (ae) fails a PR body without the `Dashboard:` line.
SupraOps QA executes census + generation drift; the scorecard collects
merged readings daily for the OrgHub dashboard archive.
