/**
 * #7877 — resolves a route operation's handlerRef to the direct
 * in-process door handler. One binding table, consumed by the
 * API registrars (iaaaRoutes, authPublicRoutes) and the MCP
 * door; the handler function is called directly on both
 * surfaces — MCP never wraps HTTP, no command/intermediary.
 * Kept out of doors/operations.ts so the registry module stays
 * light (this graph reaches the trading/provider barrels).
 */
import type { DomainHandlerFn } from "../../../api/v2/routes/domainBridge";
import { handlePlatformAdminWorkerRoutes } from "../../../server/routes/platformAdminApi";
import {
  handleAuthIaaaRoutes,
  handleAuthLoginRoutes,
  handleAuthMeRoutes,
} from "./authHandlers";
import type { SupraSecHandlerRef } from "./operations";

const HANDLERS: Record<SupraSecHandlerRef, DomainHandlerFn> = {
  "auth-me": (req, env, url, path) => handleAuthMeRoutes(req, env, url, path),
  "auth-iaaa": (req, env, url, path) =>
    handleAuthIaaaRoutes(req, env, url, path),
  "platform-admin": (req, env, url, path, waiter) =>
    handlePlatformAdminWorkerRoutes(req, env, url, path, waiter),
  "auth-login": (req, env, url, path) =>
    handleAuthLoginRoutes(req, env, url, path),
};

export function supraSecDoorHandlerFor(
  ref: SupraSecHandlerRef,
): DomainHandlerFn {
  return HANDLERS[ref];
}
