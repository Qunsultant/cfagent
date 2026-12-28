// Always-select gate selectors — extracted verbatim from affected-tests.mjs (#8758 slice 3).
export const DOCUMENT_INDEX_PIN =
  "tests/supra/supraops/component/suprahub-development-process.generated.contract.small.i2.test.ts";
export const selectsDocumentIndexPin = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("docs/") ||
      p === "scripts/generate/generate-document-index.mjs" ||
      p === "config/document-index.json" ||
      p === DOCUMENT_INDEX_PIN,
  );

// Client-graph gate (#8328): the browser bundle must contain no
// server-only module. The gate test imports no src module (it walks
// the value-import graph from src/client/main.tsx), so import-based
// selection never picks it, and vite build only warns when it
// externalizes node:async_hooks — the crash is runtime-only (blank
// page after sign-in, regressed #8382). Selected on any src/ change
// (any module can become client-reachable) or alias-map change,
// mirroring the document-index pin exception above. ~2s walk.
export const CLIENT_GRAPH_GATE = "tests/client_graph_no_node_8328.test.ts";
export const selectsClientGraphGate = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("src/") ||
      p === "tsconfig.json" ||
      p === "vite.config.ts" ||
      p === CLIENT_GRAPH_GATE,
  );

// Migration registry gate (#8399): journal = files exactly once, no
// empty/comment-only breakpoint chunk (drizzle-kit/libsql batch
// rejects it, whole migrate rolls back, Docker fatal). The gate
// test reads the migrations folder via fs and imports no src
// module, so import-based selection never picks it — #8489 merged
// an S6 migration whose header comment was its own chunk and
// Docker migrate died on every volume. Selected on any migration,
// drizzle config, or entrypoint change.
export const MIGRATION_REGISTRY_GATE =
  "tests/supra/suprarec/component/migration-registry.generated.functional.small.i2.test.ts";
export const selectsMigrationRegistryGate = (changed) =>
  changed.some(
    (p) =>
      p.startsWith("src/data/migrations/") ||
      p === "drizzle.config.ts" ||
      p === "scripts/docker/docker-entrypoint.mjs" ||
      p === MIGRATION_REGISTRY_GATE,
  );
