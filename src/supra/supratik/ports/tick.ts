/**
 * SupraTik ports — tick dispatch (#7215).
 *
 * The scheduling engine never calls a Durable Object directly. The
 * tick's rider dispatches (and the dispatch observer's outcome
 * record) go through this port: a fetch-like door the host adapter
 * wires. The ScheduledAgent DO host wires it to the deprecated
 * orchestrator stub fetch for now (see ../adapters/do.ts); a Worker
 * Cron trigger / Queues consumer / croner wires the Worker transport
 * instead, with zero engine changes.
 *
 * The port deliberately carries no host identity: the riders POST to
 * `https://agent.internal/...` paths, and the transport decides
 * where those land. The engine names the path, never the agent.
 */
export type TickDispatchPort = (
  request: Request,
) => Promise<unknown>;

/** The tick-rider dependency shape, re-exported from its one home. */
export type { TickRiderDeps } from "../../../services/tickRiders";
export { dispatchTickRiders } from "../../../services/tickRiders";
