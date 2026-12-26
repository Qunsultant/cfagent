/**
 * Copilot registration ids (leaf): the one registration id list
 * (ids pin against the client registry). Config/mode consumers
 * read the id type here without importing the channel graph.
 */
export const COPILOT_REGISTRATION_IDS = ["general", "options", "stock", "biz"] as const;
export type CopilotRegistrationId = (typeof COPILOT_REGISTRATION_IDS)[number];

export function isCopilotRegistrationId(value: unknown): value is CopilotRegistrationId {
  return (
    typeof value === "string" && (COPILOT_REGISTRATION_IDS as readonly string[]).includes(value)
  );
}
