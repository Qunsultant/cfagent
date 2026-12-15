/**
 * SupraSec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/sec alias; no deep imports (SW-45).
 *
 * SupraSec is the deterministic security capability (#7666): identity,
 * sessions, membership, authz/PDP, audit, throttle, crypto — consumed
 * only through this barrel (doors/ports as families land). No agent
 * classes, no Durable Objects, no SessionStore, no chat/turn logic
 * (owner directive 2026-12-13); the family registry names every
 * family's folder and move slice, and the census pin
 * (tests/suprasec_home_7666.test.ts) proves the home against it.
 */

// Family registry: the one list of families, folders, and slices.
export {
  SUPRASEC_FAMILIES,
  suprasecFamily,
  type SupraSecFamily,
  type SupraSecFamilyStatus,
} from "./registry";

// Seeding dispatch identity gate (#7523).
export { requireSeedingDispatchIdentity } from "./core/seedingDispatch";

// Config (#7666 slice 1): session/auth-window limits, the single
// source of truth typed over config/session-limits.json.
export {
  SESSION_LIMITS,
  resolveIdleTimeoutMs,
  type SessionLimits,
} from "./config/sessionLimits";

// Core identity (#7666 slice 1, first occupants): email principal
// resolution and post-login return-target validation.
export {
  isTier,
  parseEmailPrincipals,
  type ChannelTier,
  type EmailPrincipalEntry,
} from "./core/identity/emailPrincipals";
export {
  buildPostLoginRedirect,
  validateReturnTarget,
} from "./core/identity/returnTarget";
