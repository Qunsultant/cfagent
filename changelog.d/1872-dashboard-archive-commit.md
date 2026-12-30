### Changed

- Governance scorecard workflow now commits the `docs/operations/artifacts/workflow-output-archive/` folder to `main` after each daily/monthly/dispatch run on `main`, documenting the exact daily trend sources (live GitHub API collection plus prior committed `org-dashboard-YYYY-MM-DD.html`/`.json` snapshots) so trend history persists across runs. (#1872)
