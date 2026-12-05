/**
 * Issue #1024 P2 — the contract route table: one entry per route
 * mounted on the one Hono adapter (`src/api/honoAdapter.ts`).
 *
 * A family lane adds a route by adding one definition here and one
 * framework-free handler in `src/api/handlers/` — no adapter change,
 * no router-branch change. The definition's `responseSchema` MUST be
 * the registry's schema object for `responseSchemaName`
 * (`src/api/routeSchemas.ts` — pinned in
 * tests/api_adapter_contract_1024.test.ts), so the merged spec's
 * `$ref` always resolves to the registry's component.
 */
import type { ContractRouteDef } from "./honoAdapter";
import { MeResponseSchema } from "./routeSchemas";
import { handleMe } from "./handlers/me";

/**
 * The mounted routes, in definition order. P2 mounts one real route —
 * GET /api/me, the proof route. Family lanes append theirs here.
 */
export const CONTRACT_ROUTES: ContractRouteDef[] = [
  {
    method: "GET",
    path: "/api/me",
    tags: ["Privacy, user & personal"],
    summary: "Caller session status",
    description:
      "Returns the caller's session status: login, name, avatar, and (for wired sessions) the stable internal user id and login provider. Unauthenticated callers get { authenticated: false } with HTTP 200.",
    responseSchema: MeResponseSchema,
    responseSchemaName: "MeResponse",
    responseDescription:
      "Caller session status. Unauthenticated callers get { authenticated: false } with HTTP 200 (this handler does not 401). login/name/avatar are present only when authenticated; internalUserId only for wired sessions.",
    auth: "optional",
    handler: handleMe,
  },
];
