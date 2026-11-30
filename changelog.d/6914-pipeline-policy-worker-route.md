### Fixed

- **Pipeline Policy panel loads again (#6914):** GET/POST `/api/trading/settings/pipeline-policy` now executes statelessly in the Worker + D1 (`src/server/routes/pipelinePolicyWorkerApi.ts`). The #4782 S3 handler lived in the Orchestrator DO, unreachable under zero-API-in-DO routing (#6858), so the panel 404'd in production. Validation/defaults are reused unchanged from `src/services/pipelinePolicy.ts`; persistence uses the existing D1 settings store (`agent_mcp_settings`, per-user scope). The unreachable DO handler and its settings module are removed. #CAIO-quns
