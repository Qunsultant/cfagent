/**
 * Issue #1024 P2 — GET /api/v2/me as a contract handler (the proof route).
 *
 * Ported verbatim from the old router branch
 * (`src/supra/suprasec/gateway/authHandlers.ts`, `handleAuthMeRoutes` — deleted in this
 * slice, clean cutover, no fallback): same session read, same provider
 * block, same `{ authenticated: false }` for anonymous callers. The
 * only change is the seam: the session comes from the adapter-resolved
 * auth context (`req.auth.caller.session`) instead of a second
 * `requireAuth` call, and the response is the contract's
 * `{ status, body, headers }` instead of a `Response`.
 * No framework import lives here — the handler is framework-free.
 */
import { getProviderByIssuer } from "@supra/sec/identity/providers";
import type { ApiHandler, ApiResponse } from "../handlerContract";

export const handleMe: ApiHandler = async (req): Promise<ApiResponse> => {
  const session = req.auth.caller?.session ?? null;
  if (!session) {
    return { status: 200, body: { authenticated: false } };
  }
  // Issue #7387: no csrf_token cookie is minted here anymore —
  // Hono's built-in `csrf` middleware (origin-based) is the one
  // CSRF mechanism and needs no token.
  // #1274: login-provider display. Derived from the session's own
  // providerIssuer (set at wired login from the binding, never
  // from user input) via the provider registry — so a future
  // provider displays with only a registry entry. Legacy sessions
  // carry no internalUserId/providerIssuer, and unknown issuers
  // resolve to null, so the key is absent in both cases.
  const provider = session.internalUserId
    ? getProviderByIssuer(session.providerIssuer)
    : null;
  return {
    status: 200,
    body: {
      authenticated: true,
      login: session.githubLogin,
      name: session.githubName,
      avatar: session.githubAvatar,
      // #945 activation enabler (user-authorized): the caller's OWN
      // stable internal id, present only on wired sessions (legacy
      // sessions carry no internalUserId, so the key is absent for
      // them). requireAuth guarantees this is the caller's own
      // session; the id is an identifier, not a credential, and
      // knowing it grants nothing without a login as that user
      // plus the owner-controlled bootstrap env list. It lets the
      // owner read the exact bootstrap value after a wired login
      // instead of looking up their GitHub numeric subject.
      ...(session.internalUserId
        ? { internalUserId: session.internalUserId }
        : {}),
      ...(provider
        ? {
            provider: {
              id: provider.providerId,
              name: provider.displayName,
              issuer: provider.issuer,
            },
          }
        : {}),
    },
  };
};
