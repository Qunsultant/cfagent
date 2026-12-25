/**
 * Issue #8328 — the browser-safe public surface of SupraPub.
 * The @supra/pub barrel is the server surface (doors, adapters,
 * webhooks); client-reachable code imports the social posting
 * panel and pure formatting/vocabulary from @supra/pub/client
 * only, so the server graph (node:async_hooks) stays out of the
 * browser bundle. One client entry — no @supra/pub/panel alias
 * (Policy Gate check (p) rejects non-client subpaths from
 * client code). Pinned by
 * tests/client_graph_no_node_8328.test.ts.
 */
export { formatDraftText } from "../core/socialDraft";
export { SocialPostingPanel } from "./SocialPostingPanel";
