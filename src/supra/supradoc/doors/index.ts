/** Thin door adapters: transport only, one core, one input path. Agents MCP; UX/external V2. */
import type { Env } from "../../../types";
import { generateSupraDocReportAsset, getSupraDocReportAsset, listSupraDocReportAssets } from "../core/reportAssets";
import { SUPRADOC_OPERATIONS, type SupraDocOperation } from "./schema";
export { SUPRADOC_OPERATIONS, type SupraDocOperation };
export * from "./schema";
async function dispatch(env: Env, actingLogin: string, op: SupraDocOperation, raw: unknown) {
  if (!actingLogin?.trim()) return { ok: false, code: "SUPRADOC_IDENTITY_REQUIRED", error: "acting identity is required (SupraWho)" };
  const input = SUPRADOC_OPERATIONS[op].input.parse(raw) as Record<string, unknown>;
  if (op === "generate_report_asset") {
    const payment = input.payment as { mode?: string; receiptId?: string } | undefined;
    if (payment && payment.mode !== "entitled" && !payment.receiptId)
      return { ok: false, code: "SUPRADOC_PAYMENT_REQUIRED", error: "pay-to-publish/send requires a SupraPay receiptId; entitled path needs none" };
    const result = await generateSupraDocReportAsset(env, { type: input.type, data: input.data, formats: input.formats, config: input.config, userLogin: actingLogin } as never);
    if (!result) return { ok: false, code: "SUPRADOC_GENERATION_FAILED", error: "generation failed or canonical row could not be stored" };
    return { ok: true, ...result,
      schedule: input.schedule ? { status: "accepted", owner: "SupraTik", cron: (input.schedule as {cron:string}).cron } : undefined,
      publish: input.publish ? { status: "accepted", owner: "SupraPub", channels: (input.publish as {channels:string[]}).channels } : undefined,
      queue: { status: "executed-in-process", owner: "SupraQue", note: "queue-ready envelope; SupraFlo registration later" } };
  }
  if (op === "get_report_asset") {
    const found = await getSupraDocReportAsset(env, actingLogin, input.key as string);
    if (!found) return { ok: false, code: "SUPRADOC_ASSET_NOT_FOUND", error: "asset not found for acting user" };
    let binary = ""; found.bytes.forEach((b) => { binary += String.fromCharCode(b); });
    return { ok: true, fileName: found.fileName, byteLength: found.bytes.byteLength, base64: btoa(binary) };
  }
  return { ok: true, assets: await listSupraDocReportAssets(env, actingLogin, input.limit as number | undefined) };
}
export const supraDocV2Door = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
export const supraDocMcpDoor = { operations: Object.keys(SUPRADOC_OPERATIONS), dispatch };
export const SUPRADOC_DOORS = [] as const;
