/**
 * Issue #8482 (OrchestratorAgent DO exit, payments leg) — in-process
 * Worker/D1 dispatch for the payments ledger clients
 * (src/supra/suprapay/core/ledger.ts, src/supra/suprapay/core/cfpayLedger.ts).
 *
 * Those clients used to reach the ledger handler through a Durable
 * Object stub fetch. The handler already executes statelessly in the
 * Worker over D1 when paymentsWorkerApi.ts invokes it, so the clients
 * now invoke the SAME handler in-process — one implementation, the
 * same service-login ledger gate (the handler reads the presented
 * login from the x-user-login header built here), the same dedupe,
 * validation, and audit. No parallel gateway, no new hand door: this
 * is a composition seam, not a route.
 *
 * Fail-closed: an unbound AGENT_DB throws before dispatch. The
 * handler's Worker-safe ORM stub answers empty reads and echoes
 * writes when D1 is unbound, which is fine for a read surface but
 * would record a payment into the void on this path — a ledger
 * write must never do that.
 *
 * The clients import this module dynamically: the handler imports
 * their pure builders, so a static import back would be a cycle.
 */
import type { Env } from "../../types";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { handleAgenticPaymentsRoutes } from "./handlers/agenticPayments";
import { createWorkerAuditFn } from "./workerApiDispatch";

/**
 * Dispatch one ledger request to the agentic-payments handler
 * in-process, presenting the configured service identity exactly as
 * the retired stub forward did (issue #1185). `label` names the
 * calling client in fail-loud errors ("payment ledger" / "cfpay
 * ledger"). Throws when no service identity is configured or
 * AGENT_DB is unbound; a handler refusal is returned as its Response
 * for the client to map, exactly as the stub fetch returned it.
 */
export async function dispatchPaymentsLedgerInProcess(
  env: Env,
  label: string,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const serviceLogin = getServiceUserLogin(env);
  if (!serviceLogin) {
    throw new Error(
      `${label} unavailable: no service identity configured (SERVICE_USER_LOGIN) to forward under`,
    );
  }
  if (!resolveAgentDbBinding(env)) {
    throw new Error(
      `${label} unavailable: AGENT_DB (the mas_transactions ledger store) is not bound`,
    );
  }
  const url = new URL(path, "https://worker.internal");
  const request = new Request(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-user-login": serviceLogin,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  try {
    const response = await handleAgenticPaymentsRoutes(
      undefined,
      undefined,
      { env, audit: createWorkerAuditFn(env, serviceLogin) },
      request,
      url,
      url.pathname,
      serviceLogin,
    );
    if (!response) {
      throw new Error(`no ledger route matched ${url.pathname}`);
    }
    return response;
  } catch (err) {
    throw new Error(
      `${label} unavailable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
