### Changed

- `src/services/privacyReconcileService.ts`: new Worker-side chain/schedule reconcile service over the D1 synthesized-source home (`agent_synthesized_source`, #7167) — the POST /api/chains/reconcile route no longer calls the scheduling agent.
- `src/server/routes/privacy.ts`: D7 reconcile runs through the new service; D6/D8/D9 stubs untouched.
- `src/agents/scheduled-agent.ts`: `reconcileChainScheduleProjection` is now a delegating wrapper over the service (same records, same audit shape).
- `docs/agentic-org/platforms-cbo.md`: CBO platform doc filed (owns SupraSoc, SupraMkt).
