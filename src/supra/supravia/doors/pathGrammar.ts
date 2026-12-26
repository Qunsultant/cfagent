/**
 * Re-export shim: the resource-path grammar lives in core
 * (supravia/core/pathGrammar.ts) so non-door consumers and the
 * doors barrel consume it without a door-module edge.
 */
export * from "../core/pathGrammar";
