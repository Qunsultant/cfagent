### Changed

- `src/services/usageEventProjectionPosting.ts`: `postUsageEventBestEffort` is the D1-primary usage-event write — the D1 row is the record, callers gate on `posted`, and the helper never throws (unbound AGENT_DB or a store error reports `posted:false`).
- `src/server/routes/handlers/meter.ts`: the meter route posts D1-primary and fails closed (500) when the post is refused; the DO insert is best-effort cache maintenance only.
- `src/services/agenticPayments.ts`: the x402, covered, and MPP gate sites post D1-primary and refuse (503, exact prior messages) on a failed post; the DO insert is best-effort cache maintenance only.
- `src/services/scheduledReports.ts`: `recordUsageEvent` is async and D1-primary when `env` is supplied (a failed D1 post loud-logs and falls through to the DO write); without `env` it keeps the DO-only write.
- `src/agents/orchestrator/usageEventsReconcile.ts`: the sweep takes a source reader (D1 or DO-SQLite) and an optional transaction lookup; the Worker leg supplies neither a DO source nor a transaction lookup.
- `src/data/d1UsageEventMirrorAdapter.ts`: new `listAllOldestFirst()` (createdAt ASC, id ASC) for the D1-source sweep's drain order.
- `src/services/privacyReconcileService.ts`: new `reconcileUsageEventsFromD1Source` — the POST /api/ops/usage-events-reconcile route no longer stubs the OrchestratorAgent; the sweep runs Worker-side over the D1 primary store.
- `src/server/routes/privacy.ts`: the D9 usage-events reconcile route calls the new service; the optional `instance` in the body is still validated but no longer selects a source.
