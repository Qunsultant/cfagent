/**
 * Issue #7056 (G2) — route schemas: the single zod registry for the
 * pilot + stock OpenAPI component schemas.
 *
 * These 29 zod schemas are the ONE source for the pilot set
 * (MeResponse, HealthResponse, RoleBinding, Membership,
 * AdminAuditEventView, IaaaOverviewResponse) and the stock set
 * (StockScreenRequest … RegenerateReportResponse). The served spec's
 * components.schemas for these names are generated from this registry
 * by routeComponentSchemas() — no hand-written JSON Schema literal
 * for them remains anywhere (#7706: bridge generator archived; the platform document is the one spec).
 *
 * Conversion: the shared `zodSchemaToJsonSchema` converter (zod v4
 * native `z.toJSONSchema`, plus drop-$schema and
 * additionalProperties:false→true). In JSON Schema, an absent
 * `additionalProperties` allows additional properties — exactly what
 * the converter's `true` means — so the generated `true` and the old
 * hand-written absent key are the same contract (the pin test
 * normalizes that equivalence). The local normalizations below exist
 * only to keep the generated JSON in OpenAPI 3.0 shape:
 * - `#/$defs/<Name>` → `#/components/schemas/<Name>`, with `$defs`
 *   hoisted into the shared components map (shared sub-schemas are
 *   declared once via `.meta({ id })` and referenced everywhere).
 * - `z.number().int()` safe-integer bounds stripped (the old shapes
 *   claim plain `integer`).
 * - `z.string().datetime()` pattern stripped (the old shapes claim
 *   plain `format: date-time`).
 * - single-element `examples: [v]` → singular `example: v`
 *   (OpenAPI 3.0).
 * - empty `properties: {}` dropped (open shapes carry no properties).
 * - `additionalProperties: {}` (empty schema) → `true` (the
 *   `z.looseObject` form of "any additional property allowed").
 * - `anyOf: [X, { type: "null" }]` → `{ ...X, nullable: true }`
 *   (OpenAPI 3.0 nullable).
 * - `anyOf` over only `$ref`s → `oneOf` (the union of named
 *   envelopes is exactly-one in practice; the old shape said oneOf).
 *
 * The registry is spec-generation only: the handlers keep their own
 * strict parsers for request validation (the stock screen handler
 * rejects unknown/invalid values; these schemas do not enforce that).
 */
import { z } from "zod";
import { zodSchemaToJsonSchema } from "./commercialSchemas";
import { screenerUniverseSpellings } from "../config/vocabulary";

/** The zod safe-integer bounds `z.number().int()` emits (stripped). */
const ZOD_INT_MIN = -9007199254740991;
const ZOD_INT_MAX = 9007199254740991;

// --- Pilot set (shapes read from the handlers) ---

const RoleBindingSchema = z
  .object({
    role: z.enum([
      "platform-admin",
      "tenant-admin",
      "store-operator",
      "workspace-admin",
      "member",
      "approver",
      "auditor",
    ]),
    scope: z.enum(["platform", "tenant", "workspace", "resource"]),
    workspaceId: z.string().optional(),
    resourceId: z.string().optional(),
    grantedBy: z.string(),
    expiresAtMs: z.number().optional(),
  })
  .meta({ id: "RoleBinding" });

const MembershipSchema = z
  .object({
    membershipId: z.string(),
    internalUserId: z.string(),
    // #6164 — login resolved server-side via the alias record, or null
    // when no alias exists. The overview handler adds it to every
    // membership it returns.
    login: z.string().nullable().optional(),
    tenantId: z.string(),
    workspaceId: z.string().optional(),
    roleBindings: z.array(RoleBindingSchema),
    createdBy: z.string(),
    createdAtMs: z.number(),
    revokedAtMs: z.number().optional(),
  })
  .meta({ id: "Membership" });

const AdminAuditEventViewSchema = z
  .object({
    id: z.string(),
    timestamp: z.number().describe("Epoch milliseconds."),
    type: z.string(),
    actorPrincipalId: z.string(),
    // #6164 — actor login resolved server-side, null when no alias exists.
    actorLogin: z.string().nullable().optional(),
    initiatingPrincipalId: z.string(),
    // #6164 — initiating login resolved server-side, null when no alias exists.
    initiatingLogin: z.string().nullable().optional(),
    action: z.string(),
    decision: z.string(),
    outcome: z.string(),
    correlationId: z.string(),
    resourceId: z.string().optional(),
    errorCode: z.string().optional(),
  })
  .meta({ id: "AdminAuditEventView" });

export const MeResponseSchema = z
  .object({
    authenticated: z.boolean(),
    login: z.string().describe("Present only when authenticated.").optional(),
    name: z.string().describe("Present only when authenticated.").optional(),
    avatar: z.string().describe("Present only when authenticated.").optional(),
    internalUserId: z
      .string()
      .describe("Present only for wired (post-Phase-1) sessions; absent for legacy sessions.")
      .optional(),
    provider: z
      .object({
        id: z.string(),
        name: z.string(),
        issuer: z.string(),
      })
      .describe("Present only for wired sessions with a known login provider (#1274).")
      .optional(),
  })
  .meta({ id: "MeResponse" });

const HealthResponseSchema = z
  .object({
    status: z.string().meta({ examples: ["healthy"] }),
    service: z.string().meta({ examples: ["cfagent-multi-agent-studio"] }),
    version: z.string().meta({ examples: ["1.0.0"] }),
    timestamp: z.string().datetime(),
    environment: z.string().describe("Worker environment (e.g. PROD)."),
    runtime: z.string().meta({ examples: ["cloudflare-workers"] }),
    telemetry: z.object({
      durableObjects: z.string().meta({ examples: ["healthy"] }),
      mcp: z.string().meta({ examples: ["available"] }),
      apiFirst: z.boolean(),
      fifteenFactorCompliant: z.boolean(),
    }),
  })
  .meta({ id: "HealthResponse" });

const IaaaOverviewResponseSchema = z
  .object({
    allowed: z.boolean().describe("Always true on the 200 shape."),
    tenantId: z.string(),
    callerInternalUserId: z.string(),
    memberships: z.array(MembershipSchema),
    genesis: z.object({
      platformGenesisOccurred: z.boolean(),
    }),
    recentAuditEvents: z.array(AdminAuditEventViewSchema),
    // #2173 — system-wide admin counts + per-tenant breakdown, added
    // by the overview handler alongside the caller's own data.
    adminCounts: z
      .object({
        platformAdmins: z.number(),
        tenantAdminsTotal: z.number(),
        tenantAdminsByTenant: z.array(
          z.object({
            tenantId: z.string(),
            count: z.number(),
          }),
        ),
      })
      .optional(),
  })
  .meta({ id: "IaaaOverviewResponse" });

// --- Stock set (shapes read from the handlers) ---

const StockScreenRequestSchema = z
  .looseObject({
    sector: z.string().describe("Sector filter (ALL when absent).").optional(),
    search: z.string().describe("Symbol/name search text.").optional(),
    universe: z
      // Issue #6683: the enum is derived from the whole-set vocabulary's
      // screener universes (#5515), so the API can never drift from the
      // picker again. TECH is absent — it is a sector
      // (`sector-information-technology`), not a universe.
      .enum(screenerUniverseSpellings() as [string, ...string[]])
      .describe("Universe to screen; ALL shards across universes.")
      .optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional(),
    exchange: z.enum(["ALL", "NASDAQ", "NYSE", "AMEX"]).optional(),
    minMarketCap: z.number().describe("Minimum market cap (billions or absolute).").optional(),
    maxPeRatio: z.number().optional(),
    minRsi: z.number().optional(),
    maxRsi: z.number().optional(),
    gainersOnly: z.boolean().optional(),
    losersOnly: z.boolean().optional(),
    async: z
      .boolean()
      .describe("True enqueues the screen as a workflow run (202); stripped before spec building.")
      .optional(),
    checkoutEmail: z
      .string()
      .describe("Checkout contact for the paid path only (monetization ON); stripped like async.")
      .optional(),
    screenMode: z
      .enum(["deterministic", "non-deterministic"])
      .describe("Per-run mode (#2530 dual-mode admission).")
      .optional(),
    screenIntent: z
      .string()
      .describe("Non-deterministic intent; requires SCREENER_ND_MODE open and a non-blank intent, else 400.")
      .optional(),
  })
  .describe(
    "The market-data screen request body. The body IS the filter object (plus the stripped envelope fields). The full filter vocabulary is StockScreenerFilter (src/types.ts); the fields below are the ones this route reads directly — the shared spec builder validates the rest and rejects unknown/invalid values (400), never silently dropping them.",
  )
  .meta({ id: "StockScreenRequest" });

const StockRowSchema = z
  .looseObject({})
  .describe(
    "One screened row as stored (ScreenerRunResult.allStocks) — quotes, enrichment, indicators/scores as persisted. The row vocabulary is the persisted run shape, not a fixed column list, so no required fields are claimed here.",
  )
  .meta({ id: "StockRow" });

const StockStandoutSchema = z
  .looseObject({})
  .describe("One standout opportunity as stored (ScreenerRunResult.opportunities).")
  .meta({ id: "StockStandout" });

const StockScreenResponseSchema = z
  .object({
    universe: z.string(),
    provider: z.string().meta({ examples: ["yahoo"] }),
    totalScanned: z.number().int(),
    matchedCount: z.number().int(),
    opportunities: z.array(StockStandoutSchema),
    stocks: z.array(StockRowSchema).describe("The full scanned set."),
    results: z.array(StockRowSchema).describe("Alias of stocks.").optional(),
    filterApplied: StockScreenRequestSchema.describe("The filters this run applied.").optional(),
    filterSummary: z.string().optional(),
    discoveryMessage: z.string().optional(),
    scannedAt: z.string().datetime().optional(),
    pdfKey: z.string().optional(),
    pdfStatus: z.string().optional(),
    pdfError: z.string().optional(),
    reportUrl: z.string().describe("/api/screener/report.pdf?key=… when a PDF exists.").optional(),
    xlsxKey: z.string().optional(),
    xlsxStatus: z.string().optional(),
    xlsxUrl: z.string().describe("/api/screener/report.xlsx?key=… when an XLSX exists.").optional(),
  })
  .meta({ id: "StockScreenResponse" });

const StockScreenUniverseResultSchema = z
  .object({
    universe: z.string(),
    provider: z.string().meta({ examples: ["yahoo"] }).optional(),
    totalScanned: z.number().int(),
    matchedCount: z.number().int(),
    opportunities: z.array(StockStandoutSchema).optional(),
    stocks: z.array(StockRowSchema).optional(),
    results: z.array(StockRowSchema).describe("Alias of stocks.").optional(),
    discoveryMessage: z.string().optional(),
    scannedAt: z.string().datetime().optional(),
    reportUrl: z.string().optional(),
    success: z.boolean(),
    error: z.string().optional(),
  })
  .meta({ id: "StockScreenUniverseResult" });

const ShardedScreenResponseSchema = z
  .object({
    sharded: z.boolean().meta({ examples: [true] }),
    provider: z.string().meta({ examples: ["yahoo"] }),
    universes: z.array(StockScreenUniverseResultSchema),
  })
  .meta({ id: "ShardedScreenResponse" });

const WorkflowAcceptedResponseSchema = z
  .object({
    jobId: z.string(),
    workflowId: z.string(),
    status: z.enum(["queued"]),
    existing: z
      .boolean()
      .describe("True when the run adopted an existing workflow instance (idempotent retry).")
      .optional(),
    statusUrl: z.string(),
  })
  .meta({ id: "WorkflowAcceptedResponse" });

const AlreadyRunningResponseSchema = z
  .object({
    error: z.string(),
    message: z.string().optional(),
    retryable: z.boolean().meta({ examples: [true] }),
    runId: z.string().describe("The in-flight run's id (already-running only).").optional(),
    status: z.string().describe("The in-flight run's status (already-running only).").optional(),
    limit: z.number().describe("Quota limit (quota-exceeded only).").optional(),
    usage: z.number().describe("Quota usage (quota-exceeded only).").optional(),
    window: z.string().describe("Quota window (quota-exceeded only).").optional(),
    resetAt: z.string().datetime().optional(),
    resetAtMs: z.number().optional(),
  })
  .meta({ id: "AlreadyRunningResponse" });

const ReportListItemSchema = z
  .object({
    id: z.string().describe("Canonical mas_reports row id."),
    runId: z.string().describe("Stored run_id (screener: `screener:<timestamp>` generation)."),
    title: z.string(),
    source: z.string().describe("screener, research_report, options_scanner, iv_collection."),
    summary: z.string(),
    createdAt: z.string().datetime(),
    reportUrl: z
      .string()
      .describe("Generated PDF download URL when the stored body carries one.")
      .optional(),
  })
  .meta({ id: "ReportListItem" });

const ReportsListResponseSchema = z
  .object({
    count: z.number().int(),
    reports: z.array(ReportListItemSchema),
    timestamp: z.string().datetime(),
  })
  .meta({ id: "ReportsListResponse" });

const ReportDetailResponseSchema = z
  .object({
    id: z.string(),
    runId: z.string(),
    title: z.string(),
    source: z.string(),
    summary: z.string(),
    createdAt: z.string().datetime(),
    reportUrl: z.string().optional(),
    hasAttachment: z.boolean().optional(),
    body: z
      .looseObject({})
      .describe("The stored canonical body (attachmentBase64 blanked when present).")
      .optional(),
  })
  .meta({ id: "ReportDetailResponse" });

const ReplayRequestSchema = z
  .object({
    reportId: z.string().describe("Exact canonical row id (owner-scoped).").optional(),
    runId: z.string().describe("Stored run_id (owner-scoped).").optional(),
    generationId: z.string().describe("Alias of runId.").optional(),
    symbol: z.string().describe("Newest stored research report for this symbol.").optional(),
  })
  .describe("At least one lookup key is required; reportId wins over runId, runId over symbol.")
  .meta({ id: "ReplayRequest" });

const ReplayArtifactsSchema = z
  .object({
    pdfKey: z.string().optional(),
    xlsxKey: z.string().optional(),
    csvKey: z.string().optional(),
    reportUrl: z.string().optional(),
  })
  .meta({ id: "ReplayArtifacts" });

const ReplayProvenanceSchema = z
  .object({
    originalRunId: z.string(),
    generationId: z.string(),
    source: z.enum(["persisted canonical report"]),
  })
  .meta({ id: "ReplayProvenance" });

const StockReplayEnvelopeSchema = z
  .object({
    kind: z.enum(["replay"]),
    reportKind: z.enum(["stock-screen"]),
    charged: z.boolean().meta({ examples: [false] }),
    liveFetch: z.boolean().meta({ examples: [false] }),
    originalRunId: z.string(),
    generationId: z.string(),
    replayedAt: z.string().datetime(),
    timestamp: z.string().datetime().describe("The original run's timestamp.").optional(),
    universe: z.string().optional(),
    sector: z.string().optional(),
    provider: z.string().optional(),
    trigger: z.string().optional(),
    success: z.boolean().optional(),
    criteria: z
      .looseObject({})
      .describe("The run's criteria when recorded; null when not recorded (partial gap).")
      .nullable()
      .optional(),
    patternRef: z
      .looseObject({})
      .describe("Pinned pattern reference (string legacy form or { patternId, version }).")
      .optional(),
    presetRef: z
      .looseObject({})
      .describe("Resolved preset reference (string legacy form or { presetId, resolvedAt }).")
      .optional(),
    patternQualifications: z.array(z.string()).optional(),
    totalScanned: z.number().int(),
    matchedCount: z.number().int(),
    rows: z.array(StockRowSchema).describe("The full persisted scanned set."),
    standouts: z.array(StockStandoutSchema),
    artifacts: ReplayArtifactsSchema,
    partial: z.boolean(),
    partialReasons: z.array(z.string()),
    provenance: ReplayProvenanceSchema,
  })
  .meta({ id: "StockReplayEnvelope" });

const ResearchReplayEnvelopeSchema = z
  .object({
    kind: z.enum(["replay"]),
    reportKind: z.enum(["research"]),
    charged: z.boolean().meta({ examples: [false] }),
    liveFetch: z.boolean().meta({ examples: [false] }),
    originalRunId: z.string(),
    generationId: z.string(),
    replayedAt: z.string().datetime(),
    body: z
      .looseObject({})
      .describe("The stored research report body, verbatim — never regenerated."),
    partial: z.boolean().meta({ examples: [false] }),
    partialReasons: z.array(z.string()).meta({ examples: [[]] }),
    provenance: ReplayProvenanceSchema,
  })
  .meta({ id: "ResearchReplayEnvelope" });

const ReplayResponseSchema = z
  .object({
    replay: z.union([StockReplayEnvelopeSchema, ResearchReplayEnvelopeSchema]),
  })
  .meta({ id: "ReplayResponse" });

const ScreenerPresetSchema = z
  .object({
    id: z.string(),
    name: z.string().max(100),
    assetClass: z.enum(["stocks", "options"]),
    criteria: z
      .looseObject({})
      .describe("Parser-normalized criteria (StockScreenerFilter for stocks)."),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .meta({ id: "ScreenerPreset" });

const PresetsListResponseSchema = z
  .object({
    presets: z.array(ScreenerPresetSchema),
  })
  .meta({ id: "PresetsListResponse" });

const PresetCreateRequestSchema = z
  .object({
    name: z.string().max(100),
    assetClass: z.enum(["stocks", "options"]),
    criteria: z
      .looseObject({})
      .describe("Criteria validated by the run path's strict parsers."),
  })
  .meta({ id: "PresetCreateRequest" });

const PresetCreateResponseSchema = z
  .object({
    preset: ScreenerPresetSchema,
  })
  .meta({ id: "PresetCreateResponse" });

const PresetDeleteResponseSchema = z
  .object({
    deleted: z.boolean().meta({ examples: [true] }),
  })
  .meta({ id: "PresetDeleteResponse" });

const RegenerateReportResponseSchema = z
  .object({
    pdfStatus: z.string().describe('"generated" on success.'),
    pdfKey: z.string().optional(),
    pdfError: z.string().optional(),
    timestamp: z.string().datetime().describe("The regenerated run's timestamp."),
    reportUrl: z.string().describe("/api/screener/report.pdf?key=… when a PDF exists.").optional(),
  })
  .meta({ id: "RegenerateReportResponse" });

/** The single zod registry: component name → zod schema. */
export const ROUTE_SCHEMAS: Record<string, z.ZodType> = {
  MeResponse: MeResponseSchema,
  HealthResponse: HealthResponseSchema,
  RoleBinding: RoleBindingSchema,
  Membership: MembershipSchema,
  AdminAuditEventView: AdminAuditEventViewSchema,
  IaaaOverviewResponse: IaaaOverviewResponseSchema,
  StockScreenRequest: StockScreenRequestSchema,
  StockRow: StockRowSchema,
  StockStandout: StockStandoutSchema,
  StockScreenResponse: StockScreenResponseSchema,
  StockScreenUniverseResult: StockScreenUniverseResultSchema,
  ShardedScreenResponse: ShardedScreenResponseSchema,
  WorkflowAcceptedResponse: WorkflowAcceptedResponseSchema,
  AlreadyRunningResponse: AlreadyRunningResponseSchema,
  ReportListItem: ReportListItemSchema,
  ReportsListResponse: ReportsListResponseSchema,
  ReportDetailResponse: ReportDetailResponseSchema,
  ReplayRequest: ReplayRequestSchema,
  ReplayArtifacts: ReplayArtifactsSchema,
  ReplayProvenance: ReplayProvenanceSchema,
  StockReplayEnvelope: StockReplayEnvelopeSchema,
  ResearchReplayEnvelope: ResearchReplayEnvelopeSchema,
  ReplayResponse: ReplayResponseSchema,
  ScreenerPreset: ScreenerPresetSchema,
  PresetsListResponse: PresetsListResponseSchema,
  PresetCreateRequest: PresetCreateRequestSchema,
  PresetCreateResponse: PresetCreateResponseSchema,
  PresetDeleteResponse: PresetDeleteResponseSchema,
  RegenerateReportResponse: RegenerateReportResponseSchema,
};

export const ROUTE_SCHEMA_NAMES: string[] = Object.keys(ROUTE_SCHEMAS);

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * OpenAPI 3.0 normalizations for one converted schema node (applied
 * bottom-up: children first, then the node itself).
 */
function normalizeSchemaNode(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalizeSchemaNode);
  if (!isRecord(node)) return node;
  const out: JsonRecord = {};
  for (const [key, value] of Object.entries(node)) {
    // Rewrite the zod `$defs` reference to the OpenAPI components path.
    if (key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")) {
      out[key] = `#/components/schemas/${value.slice("#/$defs/".length)}`;
    } else {
      out[key] = normalizeSchemaNode(value);
    }
  }
  // `anyOf: [X, { type: "null" }]` → `{ ...X, nullable: true }`
  // (OpenAPI 3.0 nullable; the wrapper's description survives).
  if (Array.isArray(out.anyOf) && out.anyOf.length === 2) {
    const [first, second] = out.anyOf as unknown[];
    const nullBranch = isRecord(first) && first.type === "null" ? first : isRecord(second) && second.type === "null" ? second : null;
    const otherBranch = nullBranch === first ? second : nullBranch === second ? first : null;
    if (nullBranch && isRecord(otherBranch)) {
      const { anyOf: _anyOf, ...rest } = out;
      void _anyOf;
      return { ...otherBranch, ...rest, nullable: true };
    }
    // `anyOf` over only `$ref`s → `oneOf` (the union of named
    // envelopes is exactly-one in practice).
    if ((out.anyOf as unknown[]).every((branch) => isRecord(branch) && typeof branch.$ref === "string")) {
      const { anyOf, ...rest } = out;
      return { ...rest, oneOf: anyOf };
    }
  }
  // Single-element `examples: [v]` → singular `example: v`.
  if (Array.isArray(out.examples) && out.examples.length === 1) {
    const { examples, ...rest } = out;
    return { ...rest, example: (examples as unknown[])[0] };
  }
  // `z.looseObject({})` emits `additionalProperties: {}` (an empty
  // schema = any additional property allowed) — spell it `true`,
  // the form the shared converter emits for open objects.
  if (isRecord(out.additionalProperties) && Object.keys(out.additionalProperties).length === 0) {
    out.additionalProperties = true;
  }
  // `z.string().datetime()` pattern stripped; `z.number().int()`
  // safe-integer bounds stripped.
  if (out.format === "date-time") delete out.pattern;
  if (out.type === "integer") {
    if (out.minimum === ZOD_INT_MIN) delete out.minimum;
    if (out.maximum === ZOD_INT_MAX) delete out.maximum;
  }
  // Empty `properties: {}` dropped (open shapes carry no properties).
  if (isRecord(out.properties) && Object.keys(out.properties).length === 0) {
    delete out.properties;
  }
  return out;
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Generate the OpenAPI components.schemas map for the 29 registry
 * names. Each registry schema carries `.meta({ id })`, so the
 * converter emits the schema as a `$ref` into its own `$defs` block;
 * the root is unwrapped and every `$defs` entry is hoisted into the
 * shared map (a name converted twice must be identical — fail loud
 * otherwise, never silently pick one).
 */
export function routeComponentSchemas(): Record<string, unknown> {
  const components: Record<string, unknown> = {};
  for (const [name, schema] of Object.entries(ROUTE_SCHEMAS)) {
    const converted = zodSchemaToJsonSchema(schema) as JsonRecord;
    const defs = (converted.$defs ?? {}) as Record<string, unknown>;
    delete converted.$defs;
    let root: unknown = converted;
    if (typeof converted.$ref === "string") {
      const target = (converted.$ref as string).replace("#/$defs/", "");
      root = defs[target];
      if (root === undefined) {
        throw new Error(`route schema ${name}: root $ref ${converted.$ref} has no $defs entry`);
      }
    }
    for (const [defName, defSchema] of Object.entries(defs)) {
      const normalized = normalizeSchemaNode(defSchema);
      if (defName in components) {
        if (!deepEqualJson(components[defName], normalized)) {
          throw new Error(`route schema ${name}: $defs entry ${defName} differs between conversions`);
        }
      } else {
        components[defName] = normalized;
      }
    }
    const normalizedRoot = normalizeSchemaNode(root);
    if (name in components) {
      if (!deepEqualJson(components[name], normalizedRoot)) {
        throw new Error(`route schema ${name}: root differs from its hoisted $defs entry`);
      }
    } else {
      components[name] = normalizedRoot;
    }
  }
  return components;
}
