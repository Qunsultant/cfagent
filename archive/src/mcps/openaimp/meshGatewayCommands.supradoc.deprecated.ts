/** Deprecated 2026-12-16 (#7800): SupraDoc command classes superseded by direct tool registration from src/supra/supradoc/gateway/mcpTools.ts. Archived path-mirrored, content preserved. */
/* ------------------------------------------------------------------ */
/* list_report_assets (#2349)                                          */
/* ------------------------------------------------------------------ */

export class ListReportAssetsCommand implements IMcpToolCommand<{ limit?: number }> {
  readonly name = "list_report_assets";
  readonly description =
    "List the acting user's report assets from the SupraDoc report store (D1 projection, owner-scoped): storage key, file name, and stored-at for each generated report asset, newest first. Metadata only — no asset bytes. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    limit: z.number().int().positive().max(200).optional().describe("Assets to list (default 20)"),
  });

  async execute(
    input: { limit?: number },
    context: McpToolContext,
  ): Promise<ReportAssetsGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "SupraDoc");
    const result = await listReportAssetsViaGateway(context.env, actingLogin, input.limit);
    context.audit("list_report_assets", "mcp", {
      actingLogin: actingLogin ?? null,
      count: result.assets.length,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_report_asset (#2349)                                            */
/* ------------------------------------------------------------------ */

export class GetReportAssetCommand implements IMcpToolCommand<{ key: string }> {
  readonly name = "get_report_asset";
  readonly description =
    "Fetch one of the acting user's report assets by its storage key from the SupraDoc report store (D1 projection + R2, owner-scoped). Returns the file name, byte length, and the asset bytes base64-encoded (the shape the report-asset A2A gateway uses). An unknown key is an error, not an empty result. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    key: z.string().min(1).describe("The asset's storage key"),
  });

  async execute(
    input: { key: string },
    context: McpToolContext,
  ): Promise<ReportAssetGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "SupraDoc");
    const result = await getReportAssetViaGateway(context.env, actingLogin, input.key);
    context.audit("get_report_asset", "mcp", {
      actingLogin: actingLogin ?? null,
      key: input.key,
      fileName: result.fileName,
      byteLength: result.byteLength,
    });
    return result;
  }
}

export class GenerateReportAssetCommand implements IMcpToolCommand<Record<string, unknown>> {
  readonly name = "generate_report_asset";
  readonly description = "Generate a report asset through SupraDoc: canonical payload in (per-type data schema), selectable formats (pdf/xlsx/csv/json/markdown/ux/chat), owner-scoped store. Optional schedule (SupraTik), publish channels (SupraPub), payment mode (SupraPay). Requires acting identity.";
  readonly zodSchema = z.object({ type: z.enum(["screener","options","research","opportunity-hunt","goal-screen","discovery"]), data: z.record(z.string(), z.unknown()), formats: z.array(z.enum(["pdf","xlsx","csv","json","markdown","ux","chat"])).optional(), config: z.object({title:z.string().optional(),summary:z.string().optional()}).optional(), schedule: z.object({cron:z.string(),timezone:z.string().optional()}).optional(), publish: z.object({channels:z.array(z.enum(["slack","email","webhook","chat"])),destination:z.string().optional()}).optional(), payment: z.object({mode:z.enum(["entitled","pay-to-publish","pay-to-send"]),receiptId:z.string().optional()}).optional(), queue: z.object({priority:z.enum(["low","normal","high"]).optional(),idempotencyKey:z.string().optional()}).optional() });
  async execute(input: Record<string, unknown>, context: McpToolContext) {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "SupraDoc");
    const result = await generateReportAssetViaGateway(context.env, actingLogin, input);
    context.audit("generate_report_asset", "mcp", { actingLogin: actingLogin ?? null });
    return result as never;
  }
}

