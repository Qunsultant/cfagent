/**
 * Async capability vocabulary (leaf): the closed capability
 * domain and its engine job/step identities.
 */

/**
 * The executor's closed capability domain — the same nine the
 * executor dispatched on before this slice. A capability outside
 * this set refuses by name (`async_capability_unknown`) instead
 * of running nowhere.
 */
export const ASYNC_CAPABILITIES = [
  "http.request",
  "mcp.tool",
  "task.draft",
  "followup.report",
  "followup.deliver",
  "followup.notify",
  "shard.execute",
  "feed.snapshot",
  "nlq.execute",
] as const;

export type AsyncCapability = (typeof ASYNC_CAPABILITIES)[number];

export function isAsyncCapability(value: unknown): value is AsyncCapability {
  return (ASYNC_CAPABILITIES as readonly string[]).includes(value as string);
}

/** The engine job id an async unit's run records under. */
export function asyncCapabilityJobId(capability: AsyncCapability): string {
  return `async.${capability}`;
}

/** The registered engine step name a capability executes as. */
export function asyncCapabilityStepName(capability: AsyncCapability): string {
  return `async.capability.${capability}`;
}
