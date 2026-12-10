### Changed

- **Thin Orchestrator slice 2a (#7504, #7503, #7456):** async-jobs estate (submit/recover/sweep/retry/execute) moved out of the Orchestrator agent folder into `src/supra/supraflo/` behind barrel + `@supra/flo` alias + SupraReg entries (flo/que/rec, SW-43/SW-45); old file deleted, no fallback. Both surfaces from one zod schema: `GET /api/v2/flo/async-jobs` and MCP tool `flo_async_jobs_catalogue`. No behaviour change; D1 ledger cutover (#7505) and alarm-host shim deletion (#7506) are separate named slices.
