/**
 * SupraObs config port (#2363 check (m4)): the composition root
 * resolves Worker bindings / SupraSet configuration once and
 * passes the resolved values in; capability code never reads
 * env directly. Field names mirror the binding names so the
 * host can pass its resolved config object unchanged.
 */
export interface SupraObsConfigPort {
  OBSERVABILITY?: unknown;
  AGENT_DB?: D1Database | null;
  OTEL_DESTINATION_ANALYTICS_ENGINE_ENABLED?: unknown;
  OTEL_DESTINATION_CONSOLE_ENABLED?: unknown;
}
