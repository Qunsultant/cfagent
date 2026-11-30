### Changed
- Removed all Durable Object (`actorGateway`) stub calls from `src/workflows/researchWorkflowStageDeps.ts` and `src/workflows/screenDispatch.ts`; screen interpretation audits now persist directly to D1 via `createWorkerAuditFn` (#6929, Epic #6928).

### Added
- Added `tests/workflows_zero_do_6929.test.ts` enforcing zero `actorGateway` / DO imports or calls anywhere in `src/workflows/` (#6929, Epic #6928).
