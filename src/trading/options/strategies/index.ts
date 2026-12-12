/**
 * Options strategies barrel (#7543; barrel-only imports, owner
 * 2026-12-11). The canonical catalog runtime is consumed through
 * here, never by reaching into catalogRuntime directly.
 */
export * from "./catalogRuntime";
export * from "./registry";
export * from "./template";
export type * from "./types";
