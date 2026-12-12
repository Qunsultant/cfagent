/**
 * Server catalog barrel (#7543; barrel-only imports, owner
 * 2026-12-11). Route mounts consume the Worker-native catalog
 * handler through here, never the handler internals.
 */
export * from "./routes/handlers/catalog";
