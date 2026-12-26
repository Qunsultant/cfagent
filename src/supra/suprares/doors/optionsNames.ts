/**
 * Issue #8031 — the one options-screener operation registry.
 * Naming (owner-approved, #7843): api_<slug>_<operation> /
 * mcp_<slug>_<operation>, identical remainder, slug `options`.
 * Paths generated from typed resource declarations per the
 * resource-path grammar (#7925) — never hand-spelled.
 * Source extracted from: legacy route conditions in the
 * existing options handler under src/server/routes/handlers/
 * ("/trading/options/screen" POST/GET) and hand-listed entries
 * in src/api/v2/routes/tradingRoutes.ts. Those remain serving
 * existing consumers until cutover; this registry is the one
 * definition every generated surface derives from.
 */
import {
  resourcePath,
  type ResourceDecl,
} from "../../supravia/gateway/pathGrammar";

export type { ResourceDecl };

export const OPTIONS_OPERATION_NAMES = [
  "options_screen_run",
  "options_screen_read",
] as const;

export type OptionsOperationName = (typeof OPTIONS_OPERATION_NAMES)[number];

export const OPTIONS_OPERATION_RESOURCES: Record<
  OptionsOperationName,
  ResourceDecl
> = {
  options_screen_run: { collection: "screens" },
  options_screen_read: { collection: "screens" },
};

export const OPTIONS_OPERATION_SCOPES: Record<
  OptionsOperationName,
  "read" | "write"
> = {
  options_screen_run: "write",
  options_screen_read: "read",
};

export function optionsApiOperationId(
  name: OptionsOperationName,
): `api_${OptionsOperationName}` {
  return `api_${name}`;
}

export function optionsMcpToolName(
  name: OptionsOperationName,
): `mcp_${OptionsOperationName}` {
  return `mcp_${name}`;
}

export function optionsRoutePath(name: OptionsOperationName): string {
  return resourcePath("/api/v2/options", OPTIONS_OPERATION_RESOURCES[name]);
}
