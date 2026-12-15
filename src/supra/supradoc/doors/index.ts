/** Thin door adapters (#7153): transport only, one core. Agents use MCP; UX/external use V2 API. */
import type { Env } from "../../../types";
import { generateSupraDocReportAsset, getSupraDocReportAsset, listSupraDocReportAssets } from "../core/reportAssets";
import { SUPRADOC_OPERATIONS, type SupraDocOperation } from "./schema";
export { SUPRADOC_OPERATIONS, type SupraDocOperation };
async function dispatch(env: Env, actingLogin: string, op: SupraDocOperation, raw: unknown) {
  const input = SUPRADOC_OPERATIONS[op].input.parse(raw) as never;
  if (op === "generate_report_asset") return generateSupraDocReportAsset(env, { ...(input as object), userLogin: actingLogin } as never);
  if (op === "get_report_asset") {
    const found = await getSupraDocReportAsset(env, actingLogin, (input as {key:string}).key);
    return found ? { fileName: found.fileName, byteLength: found.bytes.byteLength } : null;
  }
  return listSupraDocReportAssets(env, actingLogin, (input as {limit?:number}).limit);
}
export const supraDocV2Door = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
export const supraDocMcpDoor = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
