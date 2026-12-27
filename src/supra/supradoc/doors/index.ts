/** Thin door adapters: transport only, one core, one input path. Agents MCP; UX/external V2.
 * Issue #7800: direct in-process execution, no SupraFlo in MCP invocation;
 * substrate/shared wiring via capabilities.ts with call trace. */
import type { Env } from "../../../types";
import {
  generateSupraDocReportAsset,
  getSupraDocReportAsset,
  isAssetFailure,
  listSupraDocReportAssets,
} from "../core/reportAssets";
import { SUPRADOC_OPERATIONS, type SupraDocOperation } from "./schema";
import { wireSupraDocCapabilities } from "./capabilities";
export { SUPRADOC_OPERATIONS, type SupraDocOperation };
export * from "./schema";
export * from "./capabilities";
async function dispatch(env: Env, actingLogin: string, op: SupraDocOperation, raw: unknown) {
  let input: Record<string, unknown>;
  try {
    input = SUPRADOC_OPERATIONS[op].input.parse(raw) as Record<string, unknown>;
  } catch (e) {
    return {
      ok: false,
      code: "SUPRADOC_INPUT_INVALID",
      error: e instanceof Error ? e.message : String(e),
    };
  }
  const wired = wireSupraDocCapabilities(actingLogin, input);
  if ("ok" in wired) {
    if (wired.code === "SUPRADOC_IDENTITY_REQUIRED" && op !== "mcp_doc_generate_report_asset") {
      const e = new Error(wired.error) as Error & { code: string };
      e.code = "identity_required";
      e.name = "MeshDoorError";
      throw e;
    }
    return wired;
  }
  const trace = { capabilitiesInvoked: wired.invoked, execution: "direct-in-process" as const };
  if (op === "mcp_doc_generate_report_asset") {
    const result = await generateSupraDocReportAsset(env, {
      type: input.type,
      data: input.data,
      formats: input.formats,
      config: input.config,
      userLogin: actingLogin,
    } as never);
    if (!result)
      return {
        ok: false,
        code: "SUPRADOC_GENERATION_FAILED",
        error: "generation returned no asset",
        ...trace,
      };
    if (isAssetFailure(result)) return { ...result, ...trace };
    return { ok: true, ...result, ...trace };
  }
  if (op === "mcp_doc_get_report_asset") {
    const found = await getSupraDocReportAsset(env, actingLogin, input.key as string);
    if (!found)
      return {
        ok: false,
        code: "SUPRADOC_ASSET_NOT_FOUND",
        error: "asset not found for acting user",
        ...trace,
      };
    let binary = "";
    found.bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return {
      ok: true,
      fileName: found.fileName,
      byteLength: found.bytes.byteLength,
      base64: btoa(binary),
      ...trace,
    };
  }
  return {
    ok: true,
    assets: await listSupraDocReportAssets(env, actingLogin, input.limit as number | undefined),
    ...trace,
  };
}
export const supraDocV2Door = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
export const supraDocMcpDoor = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
// mcpTools exports ride the capability barrel directly: exporting
// them here cycles doors/index <-> doors/mcpTools and can leave
// registerSupraDocMcpTools undefined under some import orders.
export * from "./v2Routes";
export * from "./a2aDispatch";
