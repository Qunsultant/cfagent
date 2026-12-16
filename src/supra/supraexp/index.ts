/**
 * SupraExp public surface (#7534) — the barrel, only importable entry.
 * Consumers import via the @supra/exp alias; no deep imports (SW-45).
 *
 * First occupant: the navigation registry (config/nav-config.json) —
 * configuration as data (SupraSet discipline). The registry is the one
 * home for every surface's URL; routes.ts and navConfig.ts read it
 * through this barrel, never by path.
 */
export { default as navConfigData } from "./config/nav-config.json";

/**
 * The Fluent seam (#7788): Microsoft Fluent wrapped once behind
 * this barrel. Pages consume these SupraExp components; only
 * ./fluent.tsx imports @fluentui.
 */
export * from "./fluent";
