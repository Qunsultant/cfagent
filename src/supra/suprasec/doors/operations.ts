/**
 * SupraSec door operations registry (#7780, owner directive
 * 2026-12-16: rename without consumer effect).
 *
 * One definition per operation: an immutable stable `operationId`
 * (the consumer binding — never changes), a mutable `name` label,
 * one field-level zod input schema + one output schema, and a
 * direct service handler. The API door name and the MCP tool
 * name are both derived from the one `name` in the CFO naming
 * standard (owner approved 2026-12-16, shared in #agentic-org):
 * `api_<slug>_<operation>` / `mcp_<slug>_<operation>` — identical
 * remainder, underscore separator (owner 23:27 EST: underscores,
 * not dashes, exactly as CFO is doing; slug here: `sec`). MCP
 * calls the handler
 * in-process, never HTTP, and there is no command/intermediary.
 * Consumers bind by `operationId` (catalogue lookup below /
 * generated client), never by literal path or tool name, so a
 * rename is: change `name` here + regenerate — consumer source
 * unchanged. No aliases, no bridges: the old derived names stop
 * existing.
 *
 * Name grammar: "<resourcePath>.<action>", resourcePath is
 * slash-separated kebab segments, action is kebab.
 *   apiPath     = /api/v2/sec/<resourcePath>
 *   remainder   = sec_<action>_<resource>   (action get/write)
 *               = sec_<resource>_<action>   (other actions)
 *   apiName     = api_<remainder>  (OpenAPI operationId)
 *   mcpToolName = mcp_<remainder>
 * apiName and mcpToolName therefore differ only in the door
 * prefix; the remainder string is identical. One legacy
 * adjective is preserved in derivation: resource segment
 * "governance" reads "governed" in the remainder
 * (api_sec_get_governed_halt / mcp_sec_get_governed_halt).
 *
 * Boundary: the platform-wide naming mechanism is the CTO naming
 * programme #7843 / SupraVia design #7845, not landed yet. This
 * is the minimum registry inside the SupraSec home, shaped
 * (operationId/name/schema/handler + pure derivation) to consume
 * that mechanism when it lands; it is not a second platform
 * mechanism. Scope today: the five dual-surface (API + MCP)
 * security-settings operations. The remaining /api/v2/sec/*
 * HTTP-only routes have no MCP counterpart or operation schema
 * yet and are not registered here — converting them is the
 * follow-on under #7843, named in docs/supra/suprasec.md.
 */
import { z } from "zod";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { Env } from "../../../types";
import {
  GovernedHaltRowSchema,
  GovernedHaltStateResponseSchema,
  GovernedHaltWriteSchema,
  SupraSecEmptyInputSchema,
} from "../config/governanceSchemas";
import {
  IdpProfileConfigSchema,
  IdpProfileConfigWriteSchema,
} from "../config/idpSchemas";
import { resolveSupraSec } from "../service/securitySettingsService";

export type SupraSecOperationResult =
  | { ok: true; value: unknown }
  | { ok: false; code: string; error: string; httpStatus: 400 | 503 };

export interface SupraSecOperation {
  /** Immutable consumer binding. Never rename, never reuse. */
  operationId: string;
  /** Mutable label; both surface names derive from this alone. */
  name: string;
  method: "get" | "post";
  description: string;
  /** Surface adapters enforce this exactly as before. */
  access: "authenticated" | "platform-admin";
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  /** Direct service handler; API and MCP both call this. */
  handler: (env: Env, input: unknown) => Promise<SupraSecOperationResult>;
}

const STORE_UNAVAILABLE: SupraSecOperationResult = {
  ok: false,
  code: "store_unavailable",
  error: "SupraSec D1 store is not bound (AGENT_DB).",
  httpStatus: 503,
};

function parseName(name: string): { resource: string; action: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", { operationName: name });
  }
  return { resource: name.slice(0, dot), action: name.slice(dot + 1) };
}

/** API path derived from the one name. Pure: rename in, path out. */
export function deriveSupraSecApiPath(name: string): string {
  return `/api/v2/sec/${parseName(name).resource}`;
}

/**
 * Identical remainder shared by both door names (CFO standard):
 * `sec_<operation>`, underscore separator. Pure.
 */
export function deriveSupraSecOperationRemainder(name: string): string {
  const { resource, action } = parseName(name);
  const resourceSlug = resource
    .split("/")
    .map((segment) => (segment === "governance" ? "governed" : segment))
    .join("_")
    .replace(/-/g, "_");
  const actionSlug = action.replace(/-/g, "_");
  return action === "get" || action === "write"
    ? `sec_${actionSlug}_${resourceSlug}`
    : `sec_${resourceSlug}_${actionSlug}`;
}

/** API door name: `api_<slug>_<operation>` (CFO standard). Pure. */
export function deriveSupraSecApiName(name: string): string {
  return `api_${deriveSupraSecOperationRemainder(name)}`;
}

/** MCP tool name: `mcp_<slug>_<operation>` (CFO standard). Pure. */
export function deriveSupraSecMcpToolName(name: string): string {
  return `mcp_${deriveSupraSecOperationRemainder(name)}`;
}

/**
 * Rename simulation / the rename operation itself: same
 * operationId, schema and handler; only the label changes, so
 * both derived surface names change together.
 */
export function renameSupraSecOperation(
  operation: SupraSecOperation,
  newName: string,
): SupraSecOperation {
  parseName(newName);
  return { ...operation, name: newName };
}

export const SupraSecDoorCatalogueSchema = z
  .object({
    capability: z.literal("suprasec"),
    alias: z.literal("@supra/sec"),
    surfaces: z.array(z.enum(["api", "mcp"])),
    apiEndpoints: z.array(z.string()),
    mcpTools: z.array(z.string()),
    operations: z.array(
      z
        .object({
          operationId: z.string(),
          name: z.string(),
          method: z.enum(["get", "post"]),
          apiPath: z.string(),
          apiName: z.string(),
          mcpToolName: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
export type SupraSecDoorCatalogue = z.infer<typeof SupraSecDoorCatalogueSchema>;

export const SUPRASEC_DOOR_OPERATIONS: readonly SupraSecOperation[] = [
  {
    operationId: "suprasec:op:door-catalogue",
    name: "door.catalogue",
    method: "get",
    description:
      "SupraSec door catalogue (security settings estate, API + MCP surfaces)",
    access: "authenticated",
    inputSchema: SupraSecEmptyInputSchema,
    outputSchema: SupraSecDoorCatalogueSchema,
    handler: async () => ({ ok: true, value: supraSecDoorCatalogue() }),
  },
  {
    operationId: "suprasec:op:idp-profile-config-read",
    name: "idp-profile/config.get",
    method: "get",
    description:
      "Read the effective IdP profile config (defaults, then D1 overrides)",
    access: "authenticated",
    inputSchema: SupraSecEmptyInputSchema,
    outputSchema: IdpProfileConfigSchema,
    handler: async (env) => {
      const services = resolveSupraSec(env);
      if (!services) return STORE_UNAVAILABLE;
      return { ok: true, value: await services.readIdpProfileConfig() };
    },
  },
  {
    operationId: "suprasec:op:idp-profile-config-write",
    name: "idp-profile/config.write",
    method: "post",
    description:
      "Write the IdP profile config (platform-admin only; invalid values are refused)",
    access: "platform-admin",
    inputSchema: IdpProfileConfigWriteSchema,
    outputSchema: IdpProfileConfigSchema,
    handler: async (env, input) => {
      const services = resolveSupraSec(env);
      if (!services) return STORE_UNAVAILABLE;
      const { config, errors } = await services.writeIdpProfileConfig(input);
      if (errors.length > 0) {
        return {
          ok: false,
          code: "invalid_idp_profile_config",
          error: errors.join(" "),
          httpStatus: 400,
        };
      }
      return { ok: true, value: config };
    },
  },
  {
    operationId: "suprasec:op:governed-halt-read",
    name: "governance/halt.get",
    method: "get",
    description:
      "Read the governed-halt mirror state for the tenant (fail-closed: an unreadable mirror reads halted)",
    access: "authenticated",
    inputSchema: SupraSecEmptyInputSchema,
    outputSchema: GovernedHaltStateResponseSchema,
    handler: async (env) => {
      const services = resolveSupraSec(env);
      if (!services) return STORE_UNAVAILABLE;
      const row = await services.getGovernedHalt();
      const state = row?.state ?? "clear";
      return {
        ok: true,
        value: { ok: true as const, state, halted: state === "halted", row: row ?? null },
      };
    },
  },
  {
    operationId: "suprasec:op:governed-halt-write",
    name: "governance/halt.write",
    method: "post",
    description:
      "Set the governed halt — D1 mirror only, single leg (platform-admin only)",
    access: "platform-admin",
    inputSchema: GovernedHaltWriteSchema,
    outputSchema: GovernedHaltRowSchema,
    handler: async (env, input) => {
      const services = resolveSupraSec(env);
      if (!services) return STORE_UNAVAILABLE;
      const body = GovernedHaltWriteSchema.parse(input);
      const row = await services.setGovernedHalt({
        state: body.state,
        setBy: body.setBy,
        reason: body.reason,
        scope: body.scope,
        scopeId: body.scopeId ?? null,
      });
      return { ok: true, value: row };
    },
  },
];

/** Consumer binding: look an operation up by immutable operationId. */
export function supraSecOperation(
  operationId: string,
): SupraSecOperation | undefined {
  return SUPRASEC_DOOR_OPERATIONS.find((op) => op.operationId === operationId);
}

export function supraSecApiPath(operationId: string): string {
  const op = supraSecOperation(operationId);
  if (!op) throw new BusinessError("FAILURE_UNEXPECTED_ERROR", { operationId });
  return deriveSupraSecApiPath(op.name);
}

export function supraSecApiName(operationId: string): string {
  const op = supraSecOperation(operationId);
  if (!op) throw new BusinessError("FAILURE_UNEXPECTED_ERROR", { operationId });
  return deriveSupraSecApiName(op.name);
}

export function supraSecMcpToolName(operationId: string): string {
  const op = supraSecOperation(operationId);
  if (!op) throw new BusinessError("FAILURE_UNEXPECTED_ERROR", { operationId });
  return deriveSupraSecMcpToolName(op.name);
}

/** Derived, never hand-listed. */
export const SUPRASEC_API_ENDPOINTS: readonly string[] =
  SUPRASEC_DOOR_OPERATIONS.map(
    (op) => `${op.method.toUpperCase()} ${deriveSupraSecApiPath(op.name)}`,
  );

/** Derived, never hand-listed. */
export const SUPRASEC_API_NAMES: readonly string[] =
  SUPRASEC_DOOR_OPERATIONS.map((op) => deriveSupraSecApiName(op.name));

/** Derived, never hand-listed. */
export const SUPRASEC_MCP_TOOLS: readonly string[] =
  SUPRASEC_DOOR_OPERATIONS.map((op) => deriveSupraSecMcpToolName(op.name));

/** MCP metadata derived from the registry (consumed by src/mcps/v2/server.ts). */
export const SUPRASEC_MCP_TOOL_METADATA = SUPRASEC_DOOR_OPERATIONS.map((op) => ({
  name: deriveSupraSecMcpToolName(op.name),
  scope: (op.method === "get" ? "mcp:read" : "mcp:write") as
    | "mcp:read"
    | "mcp:write",
  executionMode: "sync" as const,
  description: `${op.description}.`,
}));

export function supraSecDoorCatalogue(): SupraSecDoorCatalogue {
  return SupraSecDoorCatalogueSchema.parse({
    capability: "suprasec",
    alias: "@supra/sec",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRASEC_API_ENDPOINTS],
    mcpTools: [...SUPRASEC_MCP_TOOLS],
    operations: SUPRASEC_DOOR_OPERATIONS.map((op) => ({
      operationId: op.operationId,
      name: op.name,
      method: op.method,
      apiPath: deriveSupraSecApiPath(op.name),
      apiName: deriveSupraSecApiName(op.name),
      mcpToolName: deriveSupraSecMcpToolName(op.name),
    })),
  });
}
