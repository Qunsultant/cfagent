### Changed

- **Thin Orchestrator slice 1 (#7469, #7456):** HTTP route dispatch + HTTP-entry helpers moved out of the Orchestrator agent folder into `src/supra/supravia/` behind barrel + `@supra/via` alias + SupraReg entry (SW-43/SW-45); old files deleted, no fallback. Both surfaces from one zod schema: `GET /api/v2/via/door` and MCP tool `via_door_catalogue`. No behaviour change.
