/**
 * SupraTap operation identity (#7683 slice C): the one slug and
 * generated-name rule every SupraTap definition shares. Names are
 * generated api_tap_<operation> / mcp_tap_<operation> (identical
 * remainder, #7843); defineOperation refuses any other spelling.
 */
export const SUPRATAP_SLUG = "tap" as const;
export const tapApiNameFor = (operation: string) => "api_tap_" + operation;
export const tapMcpNameFor = (operation: string) => "mcp_tap_" + operation;
export const tapPathFor = (operation: string) =>
  "/api/v2/tap/" + tapApiNameFor(operation);

/** Registry source every SupraTap definition carries (generator scan). */
export const SUPRATAP_OPERATIONS_SOURCE =
  "supratap/operations.ts:SUPRATAP_OPERATIONS" as const;

/** Minimum persona/audience for the DataHub manual tabs (ExpHub renders). */
export const SUPRATAP_SURFACE_PERMISSION = {
  persona: "tenant",
  audience: ["tenant", "platform", "admin"],
  surface: "data-hub",
} as const;
