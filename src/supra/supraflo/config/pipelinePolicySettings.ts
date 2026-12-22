/**
 * Deprecated — superseded by src/server/routes/pipelinePolicyWorkerApi.ts (#6914).
 *
 * The #4782 S3 pipeline-policy settings functions lived here for
 * the Orchestrator DO route, which zero-API-in-DO Worker routing
 * (#6858) made unreachable. The settings route now executes in
 * the Worker + D1; nothing imports this module. Retained in
 * place per the no-deletion rule (Policy Gate (i)/(j)).
 */
export {};
