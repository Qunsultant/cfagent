/** Issue #7800 — SupraDoc registers its own MCP tools directly from
 * its home. No commands layer, no SupraFlo in MCP invocation: the
 * MCP server registers these tool objects; an MCP client (agent
 * built-in client, playground, Copilot) invokes them in-process. */
import { z } from "zod";
import { supraDocMcpDoor } from "./index";
import { SupraDocGenerateMcpInput } from "./schema";

interface SupraDocToolCarrier { env: never; actingLogin?: () => string | undefined; audit: (a: string, b: string, c?: unknown) => void }
function tool(name: "generate_report_asset" | "list_report_assets" | "get_report_asset", description: string, zodSchema: z.ZodTypeAny) {
  return {
    name, description, zodSchema,
    async execute(input: Record<string, unknown>, context: SupraDocToolCarrier) {
      const actingLogin = context.actingLogin?.() ?? "";
      const result = await supraDocMcpDoor.dispatch(context.env, actingLogin, name, input);
      context.audit(name, "mcp", { actingLogin: actingLogin || null, execution: "direct-in-process" });
      return result;
    },
  };
}
export const supraDocMcpTools = [
  tool("list_report_assets", "List acting user's SupraDoc report assets, owner-scoped. Direct in-process.", z.object({ limit: z.number().int().positive().max(200).optional() })),
  tool("get_report_asset", "Get one SupraDoc report asset by key, owner-scoped. Direct in-process.", z.object({ key: z.string().min(1) })),
  tool("generate_report_asset", "Generate SupraDoc report asset from canonical payload, formats selectable. Direct in-process, no SupraFlo.", SupraDocGenerateMcpInput),
];
export function registerSupraDocMcpTools(register: (t: never) => void): void {
  for (const t of supraDocMcpTools) register(t as never);
}
