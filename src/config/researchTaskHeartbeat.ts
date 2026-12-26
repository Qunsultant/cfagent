/**
 * Research-task heartbeat interval (ms) — leaf home so SupraTik
 * research doors and the SupraVia orchestrator host share the one
 * value without importing each other's composition graph
 * (orchestratorWorkerHost reaches the MCP command estate; a
 * SupraTik door importing it cycles back through commands.ts and
 * leaves command classes uninitialized at load).
 */
export const RESEARCH_TASK_HEARTBEAT_MS = 120_000;
