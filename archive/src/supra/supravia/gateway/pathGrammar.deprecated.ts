/**
 * @deprecated Superseded by the one Hono middleware gateway
 * (src/supra/supravia/gateway/, #8769): defineOperation +
 * registerApiOperations/registerMcpOperations. Archived
 * path-mirrored with content preserved (gitops §22).
 * superseded-by: src/supra/supravia/gateway/defineOperation.ts
 */
/**
 * Re-export shim: the resource-path grammar lives in core
 * (supravia/core/pathGrammar.ts) so non-gateway consumers and the
 * gateway barrel consume it without a gateway-module edge.
 */
export * from "../core/pathGrammar";
