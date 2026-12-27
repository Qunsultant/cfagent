/**
 * superseded-by: src/supra/supravia/gateway/pathGrammar.ts
 *
 * @deprecated DEPRECATED — hand-built door framework retired under #8769 (2026-12-26,
 * #CFO-qunso). Successor is the one Hono middleware gateway in
 * src/supra/supravia/gateway/, consumed by SupraTik/SupraTap REST+MCP and
 * every renamed definition family. Zero callers both ways proven by grep
 * for defineDoor/registerDoors/registerGatewayOperations/@supra/via/doors
 * across src/tests/scripts/config (only a neutrality baseline path string
 * remains, generator-owned). Archived path-mirrored, never deleted.
 */
/**
 * Re-export shim: the resource-path grammar lives in core
 * (supravia/core/pathGrammar.ts) so non-door consumers and the
 * doors barrel consume it without a door-module edge.
 */
export * from "../core/pathGrammar";
