/** One schema for both doors: V2 API and MCP derive from these field-level Zod contracts.
 * One input path: canonical payload -> SupraDoc core. Doors are transport only. */
import { z } from "zod";
export const SUPRADOC_TYPES = [
  "screener",
  "options",
  "research",
  "opportunity-hunt",
  "goal-screen",
  "discovery",
] as const;
export const SUPRADOC_FORMAT_LIST = [
  "pdf",
  "xlsx",
  "csv",
  "json",
  "markdown",
  "ux",
  "chat",
] as const;
const rec = z.record(z.string(), z.unknown());
const base = {
  title: z.string().min(1).optional(),
  summary: z.string().optional(),
  runId: z.string().min(1).optional(),
  reportId: z.string().min(1).optional(),
};
export const SupraDocDataByType = {
  screener: z
    .object({ ...base, opportunities: z.array(rec).optional() })
    .passthrough()
    .refine((d) => d.opportunities || d.runId || d.reportId, {
      message:
        "screener data requires opportunities, or runId/reportId referencing existing platform data",
    }),
  options: z
    .object({
      ...base,
      scannedAt: z.string().optional(),
      generatedAt: z.string().optional(),
      contracts: z.array(rec).optional(),
      opportunities: z.array(rec).optional(),
    })
    .passthrough()
    .refine((d) => d.scannedAt || d.generatedAt || d.contracts || d.opportunities, {
      message: "options data requires scannedAt, generatedAt, contracts, or opportunities",
    }),
  research: z.object({ ...base, runId: z.string().min(1), ideas: z.array(rec) }).passthrough(),
  "opportunity-hunt": z
    .object({ ...base, setups: z.array(rec), asOf: z.string().min(1) })
    .passthrough(),
  "goal-screen": z
    .object({ ...base, goalKind: z.string().min(1), hits: z.array(rec), counts: rec })
    .passthrough(),
  discovery: z
    .object({ ...base, symbols: z.array(z.string()), outcomes: z.array(rec) })
    .passthrough(),
} as const;
const common = {
  formats: z.array(z.enum(SUPRADOC_FORMAT_LIST)).min(1).max(7).optional(),
  config: z.object({ title: z.string().optional(), summary: z.string().optional() }).optional(),
  schedule: z.object({ cron: z.string().min(1), timezone: z.string().optional() }).optional(),
  publish: z
    .object({
      channels: z.array(z.enum(["slack", "email", "webhook", "chat"])).min(1),
      destination: z.string().optional(),
    })
    .optional(),
  payment: z
    .object({
      mode: z.enum(["entitled", "pay-to-publish", "pay-to-send"]),
      receiptId: z.string().optional(),
    })
    .optional(),
  queue: z
    .object({
      priority: z.enum(["low", "normal", "high"]).optional(),
      idempotencyKey: z.string().min(1).optional(),
    })
    .optional(),
  key: z.string().optional(),
  fileName: z.string().optional(),
};
export const SupraDocGenerateInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("screener"), data: SupraDocDataByType.screener, ...common }),
  z.object({ type: z.literal("options"), data: SupraDocDataByType.options, ...common }),
  z.object({ type: z.literal("research"), data: SupraDocDataByType.research, ...common }),
  z.object({
    type: z.literal("opportunity-hunt"),
    data: SupraDocDataByType["opportunity-hunt"],
    ...common,
  }),
  z.object({ type: z.literal("goal-screen"), data: SupraDocDataByType["goal-screen"], ...common }),
  z.object({ type: z.literal("discovery"), data: SupraDocDataByType.discovery, ...common }),
]);
export type SupraDocGenerateInputT = z.infer<typeof SupraDocGenerateInput>;
/** MCP inputSchema must be an object schema (#7055); per-type data
 * validation stays in the door via SupraDocGenerateInput. */
export const SupraDocGenerateMcpInput = z.object({
  type: z.enum(SUPRADOC_TYPES),
  data: rec,
  ...common,
});
export const SupraDocGetInput = z.object({ key: z.string().min(1) });
export const SupraDocListInput = z.object({ limit: z.number().int().min(1).max(200).optional() });
/** Response contracts: same one schema home as inputs; V2 route and MCP share these shapes. */
export const SupraDocFailure = z
  .object({
    ok: z.literal(false),
    code: z.string(),
    error: z.string(),
    outcomes: z
      .array(
        z.object({
          format: z.string(),
          status: z.string(),
          key: z.string().optional(),
          fileName: z.string().optional(),
          error: z.string().optional(),
        }),
      )
      .optional(),
  })
  .passthrough();
export const SupraDocOutcome = z.object({
  format: z.string(),
  status: z.string(),
  key: z.string().optional(),
  fileName: z.string().optional(),
  error: z.string().optional(),
});
export const SupraDocGenerateResponse = z.union([
  z
    .object({
      ok: z.literal(true),
      key: z.string(),
      fileName: z.string(),
      outcomes: z.array(SupraDocOutcome).optional(),
    })
    .passthrough(),
  SupraDocFailure,
]);
export const SupraDocAssetMeta = z
  .object({ key: z.string(), fileName: z.string(), storedAt: z.string() })
  .passthrough();
export const SupraDocListResponse = z.union([
  z.object({ ok: z.literal(true), assets: z.array(SupraDocAssetMeta) }),
  SupraDocFailure,
]);
export const SupraDocGetResponse = z.union([
  z.object({
    ok: z.literal(true),
    fileName: z.string(),
    byteLength: z.number(),
    base64: z.string(),
  }),
  SupraDocFailure,
]);

/**
 * #7793: the ONE definition per operation — uniform fields +
 * input/output schemas declared once here.
 * scripts/generate-operations.mjs reads SUPRADOC_OPERATIONS
 * directly and generates API/MCP/OpenAPI/client/SupraReg seed;
 * no catalogue file, no declaration aggregation, no adapter.
 * Paths are the V2 door routes (src/supra/supradoc/doors/v2Routes.ts).
 */
export const SUPRADOC_OPERATIONS = {
  mcp_doc_generate_report_asset: {
    capability: "supradoc",
    slug: "doc",
    operation: "generate_report_asset",
    source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
    input: SupraDocGenerateInput,
    output: SupraDocGenerateResponse,
    inputSchema: SupraDocGenerateInput,
    outputSchema: SupraDocGenerateResponse,
    method: "post",
    path: "/api/v2/supradoc/generate",
    scope: "write",
    description:
      "Generate report asset from canonical payload (formats selectable; optional schedule/publish/payment)",
  },
  mcp_doc_get_report_asset: {
    capability: "supradoc",
    slug: "doc",
    operation: "get_report_asset",
    source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
    input: SupraDocGetInput,
    output: SupraDocGetResponse,
    inputSchema: SupraDocGetInput,
    outputSchema: SupraDocGetResponse,
    method: "get",
    path: "/api/v2/supradoc/assets/{key}",
    scope: "read",
    description: "Get one report asset by key",
  },
  mcp_doc_list_report_assets: {
    capability: "supradoc",
    slug: "doc",
    operation: "list_report_assets",
    source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
    input: SupraDocListInput,
    output: SupraDocListResponse,
    inputSchema: SupraDocListInput,
    outputSchema: SupraDocListResponse,
    method: "get",
    path: "/api/v2/supradoc/assets",
    scope: "read",
    description: "List acting user report assets",
  },
} as const;
export type SupraDocOperation = keyof typeof SUPRADOC_OPERATIONS;
/** Queue-ready request envelope; SupraFlo registration later consumes this shape unchanged. */
export interface SupraDocQueuedRequest {
  operation: SupraDocOperation;
  actingLogin: string;
  input: unknown;
  queuedAt: string;
  stages: readonly ["generate", "store", "serve-register", "publish"];
}

/** Coded outcome -> HTTP status, defined once in the door schema home.
 * A coded failure is never HTTP 200; unknown codes fail closed as 500. */
export type SupraDocHttpStatus = 200 | 400 | 401 | 402 | 404 | 500 | 501;
export const SUPRADOC_ERROR_HTTP: Readonly<Record<string, SupraDocHttpStatus>> = {
  SUPRADOC_UNAUTHENTICATED: 401,
  SUPRADOC_IDENTITY_REQUIRED: 401,
  SUPRADOC_PAYMENT_REQUIRED: 402,
  SUPRADOC_ASSET_NOT_FOUND: 404,
  SUPRADOC_INVALID_JSON: 400,
  SUPRADOC_INPUT_INVALID: 400,
  SUPRADOC_FORMAT_NOT_IN_CATALOGUE: 400,
  SUPRADOC_GENERATION_FAILED: 500,
  SUPRADOC_RUN_DATA_UNAVAILABLE: 404,
  SUPRADOC_SCHEDULE_NOT_LANDED: 501,
  SUPRADOC_PUBLISH_NOT_LANDED: 501,
  SUPRADOC_QUEUE_NOT_LANDED: 501,
  SUPRADOC_PAYMENT_NOT_LANDED: 501,
};
export function supraDocHttpStatus(result: { ok: boolean; code?: string }): SupraDocHttpStatus {
  if (result.ok) return 200;
  return (result.code && SUPRADOC_ERROR_HTTP[result.code]) || 500;
}
