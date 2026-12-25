### Changed

- **DO-exit consumer move (#7530):** enrichment runs/killswitch, cancel previews, ladder state, learnings, screen-run lock, options report replay captures, usage-events doors/reconcile, canonical report store, report blobs (R2-only), actor workspace, and the SupraTik budget check now run on D1/R2 only, fail-closed without `AGENT_DB`/`REPORTS_BUCKET`, with async propagation and no DO fallback, shim, or parallel store. The legacy `cf_ai_chat_agent_messages` lift is retired (transcript lives in D1). #CDO-mha7
