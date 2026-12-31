/**
 * superseded-by: src/supra/supratik/adapters/workerHost.ts (createWorkerScheduledRuntime)
 *
 * DEPRECATED — ScheduledAgent DO retired under #8494 (2026-12-25, #COO-spr9).
 * Successor is the Worker SupraTik runtime over D1/D1 alarms (#8473,
 * PR #8566); zero binding reads in src. Wrangler binding removed;
 * migration v24 deleted_classes. No data migration — DO rows abandoned.
 * Frozen archive copy — never imported, never built.
 *
 * @deprecated Superseded by the Worker successor named above.
 */
/**
 * SupraTik ScheduledAgent gateway (#7506, slice 2c rebuild on fresh main).
 *
 * Single responsibility: the lazy proxy to the ScheduledAgent
 * "default" instance. SupraTik is the ONLY scheduling capability,
 * as a service — the gateway construction lives here, never in an
 * agent/DO (no deterministic code in agents) and never in SupraFlo
 * (SupraFlo executes jobs; it does not own alarms or schedules).
 * Moved verbatim from OrchestratorAgent.lazyScheduledAgentStub
 * (SRP: the Orchestrator class holds no gateway-construction logic).
 *
 * Issue #3121 (SupraTik phase 1, item 7) — resolved lazily.
 * actorGateway.stub throws when the binding is not configured, and
 * callers build their schedule capability eagerly for operations
 * that never touch scheduling — an eager resolve would break
 * unrelated dispatches on an env without the binding. Resolving on
 * first use keeps a missing binding from breaking those; a schedule
 * operation still fails closed at first use, with the same named
 * ActorGateway error. The proxy is transparent (own-keys and
 * descriptors forward too), so method calls, property reads, and
 * the alarms-port / run-callback wrappers see the real stub.
 */
import { actorGateway } from "../../../services/cloudflareActorGateway";
import type { ActorNamespaceLike } from "../../../services/actorGatewayPorts";

export function createLazyScheduledAgentStub<T>(
  namespace: ActorNamespaceLike,
): T {
  let resolved: T | undefined;
  const resolve = (): T =>
    (resolved ??= actorGateway.stub<T>(namespace, "default"));
  return new Proxy({} as Record<string | symbol, unknown>, {
    get(_target, prop) {
      const stub = resolve();
      const value = (stub as Record<string | symbol, unknown>)[prop];
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(stub)
        : value;
    },
    has(_target, prop) {
      return prop in (resolve() as Record<string | symbol, unknown>);
    },
    ownKeys() {
      return Reflect.ownKeys(resolve() as object);
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(resolve() as object, prop);
    },
  }) as unknown as T;
}
