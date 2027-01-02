### Changed

- **Scorecard render split (Qunsultant/cfagent#9200):** `scripts/metrics/scorecard/render.mjs` (2,466 lines) is split along its existing seams into modules of at most 300 lines — scorecard markdown, dashboard baseline data, dashboard snapshot, dashboard reading panels, dashboard HTML/index, and the OrgHub dashboard template as verbatim section parts assembled by `render-template.mjs`. `render.mjs` remains a thin entrypoint at the same path with the same export surface; rendering output is byte-identical.
- Retired scanner-persist-audit-reroute manual test into generated equivalent; census manualTest 2554->2552.
Reconformed vs main da012b51 after #9208; census manualTest 2551->2549.
