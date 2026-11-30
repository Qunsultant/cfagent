### Changed

- Screens (manual, scheduled, goal) now dispatch through JobPipelineWorkflow: the dispatch seam defines the per-run job in D1, persists the command as a D1 artifact, and starts the generic host with an ids-only payload; the generic flow tail announces, collates, and records the parent row. ND admission and the ND head run at dispatch. The bespoke screener workflow host and its binding are retired (#6836).
