/**
 * Stock Screener v2 capability definition (issue #9162) — the
 * SupraKit reference capability (solution section 16.1 D3),
 * authored once in its capability home through defineCapability.
 *
 * Operations/schemas/permissions/service are named here as
 * operation references reusing the defineOperation contract types;
 * the live doors remain authored in screenerOperations.ts
 * (SCREENER_DOOR_DEFINITIONS) and a generated drift pin proves
 * this subsection matches them field-for-field. No runtime
 * behavior changes in this slice and no client/form is hand-built:
 * the catalogue projection is generated and drift-checked since
 * the generator-extraction slice (#9170, solution 16.12 step 3);
 * other generated surfaces remain classification residue.
 * Deterministic capability, no agents in the reference path.
 */
import {
  defaultClassification,
  defineCapability,
  none,
  type CapabilityOperationReference,
} from "@supra/kit";

const AUDIENCE = ["session", "service-token", "api-key", "bearer-jwt", "system"] as const;
const SOURCE = "suprares/core/screenerOperations.ts:SCREENER_DOOR_DEFINITIONS";

type OperationSeed = readonly [
  operation: string,
  method: CapabilityOperationReference["method"],
  path: string,
  description: string,
  scope: "mcp:read" | "mcp:write",
  persona: string,
  service: string,
  input: CapabilityOperationReference["schema"]["input"],
  output: string,
  payment: CapabilityOperationReference["payment"],
];

const operation = (seed: OperationSeed): CapabilityOperationReference => {
  const [name, method, path, description, scope, persona, service, input, output, payment] = seed;
  return {
    operationId: `api_screener_${name}`,
    capability: "suprares",
    slug: "screener",
    operation: name,
    method,
    path,
    description,
    permission: {
      scope,
      mode: "session",
      hitl: "none",
      persona,
      audience: AUDIENCE,
    },
    service: { name: service },
    schema: { input, output },
    execution: "sync",
    executionKind: "deterministic",
    audit: { event: `api_screener_${name}` },
    source: SOURCE,
    payment,
  };
};

export const STOCK_SCREENER_DEFINITION = defineCapability({
  definitionKind: "suprakit-capability",
  identity: {
    slug: "stock-screener-v2",
    name: "Stock Screener v2",
    hub: "InvHub",
    capability: "suprares",
    supraOneId: none(
      "SupraOne ID assignment rides the SupraOne programme registry; issue linkage declared in ownership",
    ),
    issue: 9162,
    definitionVersion: "1.0.0",
    capabilityVersion: "1.0.0",
    executionKind: "deterministic",
  },
  ownership: {
    product: {
      id: "suprahub",
      name: "SupraHub",
      ownerLane: "CEO-aimp",
      lifecycle: "active",
    },
    feature: {
      id: "stock-screener-v2",
      name: "Stock Screener v2",
      ownerLane: "CIO-prot",
    },
    capability: {
      id: "suprares",
      ownerLane: "CIO-prot",
      collaboratorLanes: ["CTO-mbshr", "CPO-dhmp"],
      hub: "InvHub",
    },
    reviewDomain: "investment",
    generationOwnerLane: "CTO-mbshr",
    dataOwnerLane: "CIO-prot",
    securityOwnerLane: "CISO-bhdm",
    operationsOwnerLane: "CIO-prot",
    issue: 9162,
    supraOneId: none("SupraOne ID assignment rides the SupraOne programme registry"),
  },
  operations: [
    operation([
      "screen_run",
      "post",
      "/api/v2/screener/screens",
      "Run a stock screener scan",
      "mcp:write",
      "consumer",
      "screenerService.screenRun",
      {
        body: "StockScreenRequestSchema",
        tool: "ScreenerScreenRunInputSchema",
      },
      "StockScreenResponseSchema",
      "credits-or-subscription",
    ]),
    operation([
      "screen_read",
      "get",
      "/api/v2/screener/screens",
      "Run or read latest stock screener scan",
      "mcp:read",
      "consumer",
      "screenerService.screenRead",
      { query: "MarketScreenQuerySchema" },
      "StockScreenResponseSchema",
      "free",
    ]),
    operation([
      "presets_list",
      "get",
      "/api/v2/screener/presets",
      "List saved screener presets",
      "mcp:read",
      "consumer",
      "screenerService.presetsList",
      {},
      "PresetsListResponseSchema",
      "free",
    ]),
    operation([
      "presets_create",
      "post",
      "/api/v2/screener/presets",
      "Create a screener preset",
      "mcp:write",
      "consumer",
      "screenerService.presetsCreate",
      { body: "PresetCreateRequestPartialSchema" },
      "PresetCreateResponseSchema",
      "free",
    ]),
    operation([
      "presets_delete",
      "delete",
      "/api/v2/screener/presets/{id}",
      "Delete a screener preset",
      "mcp:write",
      "consumer",
      "screenerService.presetsDelete",
      { params: "PresetIdParamsSchema" },
      "PresetDeleteResponseSchema",
      "free",
    ]),
    operation([
      "report_regenerate_run",
      "post",
      "/api/v2/screener/reports:regenerate",
      "Regenerate screener PDF/XLSX report",
      "mcp:write",
      "consumer",
      "screenerService.reportRegenerate",
      {},
      "RegenerateReportResponseSchema",
      "free",
    ]),
    operation([
      "report_pdf_download",
      "get",
      "/api/v2/screener/reports.pdf",
      "Download screener PDF report",
      "mcp:read",
      "consumer",
      "screenerService.reportPdf",
      { query: "ScreenerReportDownloadQuerySchema" },
      "ScreenerReportDownloadResponseSchema",
      "free",
    ]),
    operation([
      "report_xlsx_download",
      "get",
      "/api/v2/screener/reports.xlsx",
      "Download screener XLSX report",
      "mcp:read",
      "consumer",
      "screenerService.reportXlsx",
      { query: "ScreenerReportDownloadQuerySchema" },
      "ScreenerReportDownloadResponseSchema",
      "free",
    ]),
    operation([
      "report_csv_download",
      "get",
      "/api/v2/screener/reports.csv",
      "Download screener CSV report",
      "mcp:read",
      "consumer",
      "screenerService.reportCsv",
      { query: "ScreenerReportDownloadQuerySchema" },
      "ScreenerReportDownloadResponseSchema",
      "free",
    ]),
    operation([
      "latest_read",
      "get",
      "/api/v2/screener/runs",
      "Read latest screener run (?view=latest on the runs collection)",
      "mcp:read",
      "consumer",
      "screenerService.latest",
      { query: "ScreenerRunsQuerySchema" },
      "ScreenerLatestResponseSchema",
      "free",
    ]),
    operation([
      "run_read",
      "get",
      "/api/v2/screener/runs/{runId}",
      "Read one screener run by id: status, stages, error, results (ledger)",
      "mcp:read",
      "consumer",
      "screenerService.runRead",
      { params: "ScreenerRunIdParamsSchema" },
      "ScreenerRunLookupResponseSchema",
      "free",
    ]),
    operation([
      "history_list",
      "get",
      "/api/v2/screener/runs",
      "List screener runs (SupraRes door, D1 run records)",
      "mcp:read",
      "consumer",
      "screenerService.history",
      { query: "ScreenerRunsQuerySchema" },
      "ScreenerHistoryResponseSchema",
      "free",
    ]),
    operation([
      "tasks_list",
      "get",
      "/api/v2/screener/tasks",
      "List screener tasks (SupraRes door, D1 task ledger)",
      "mcp:read",
      "tenant",
      "screenerService.tasks",
      { query: "ScreenerLimitQuerySchema" },
      "ScreenerTasksResponseSchema",
      "free",
    ]),
    operation([
      "patterns_list",
      "get",
      "/api/v2/screener/patterns",
      "List screener pattern definitions",
      "mcp:read",
      "consumer",
      "screenerService.patternsList",
      {},
      "PatternsListResponseSchema",
      "free",
    ]),
  ],
  businessRules: [
    {
      id: "screener.monetization",
      kind: "invariant",
      summary:
        "No bypass for anyone: Run consumes payment credits/subscription; fallback data is labelled, never presented as live.",
      ownerLane: "CIO-prot",
      configKeys: [],
    },
    {
      id: "screener.deterministic-evaluation",
      kind: "custom-service",
      summary:
        "Deterministic screening evaluation behind the screenerService port; no model call inside evaluation, no agents in the reference path.",
      ownerLane: "CIO-prot",
      configKeys: [],
    },
  ],
  workflows: {
    summary:
      "Scheduled screens execute through the platform workflow/schedule machinery; this definition declares no private workflow engine.",
    refs: ["src/supra/suprares/core/scheduledMarketScreen.ts"],
  },
  data: {
    summary:
      "Owned run/preset/task records in D1 behind SupraRes ports; raw rows are never the wire shape (drizzle-zod projections in screenerSchemas).",
    refs: ["mas_screener_presets", "src/supra/suprares/core/screenerSchemas.ts"],
  },
  surfaces: {
    summary:
      "Stock Screener v2 surface at ?tab=stock-screener-v2 (separate from the EquityHub surface); generated form/client is residue until the generator slice, no hand-built seam added here.",
    refs: ["?tab=stock-screener-v2"],
  },
  configuration: {
    summary:
      "Provider/universe selection is externalized configuration consumed through SupraReg pickers; no hardcoded provider in the definition.",
    refs: ["src/supra/suprares/core/screenerSchemas.ts"],
  },
  schedules: {
    summary:
      "Scheduled stock screens ride the one platform scheduler; Fallback-provider data only for scheduled screens when broker auth is dead, clearly labelled, never presented as live.",
    refs: ["src/supra/suprares/core/scheduledMarketScreen.ts"],
  },
  events: {
    summary:
      "Run delivery (email/PDF, Slack text/PDF, UI report) is declared delivery behaviour of a completed run; no private event bus.",
    refs: ["src/supra/suprares/core/screenerScreenService.ts"],
  },
  security: {
    summary:
      "Session permission per operation (mcp:read/mcp:write, persona consumer, tasks tenant), default-deny, audit event per operation; credentials stay SupraSec, definition names scopes only.",
    refs: ["src/supra/suprares/core/screenerNames.ts:SCREENER_OPERATION_ACCESS"],
  },
  tests: {
    summary:
      "Authored invariants: definition validates in CI, operation references drift-pinned against live defineOperation doors, classification census generated from entries.",
    refs: [
      "tests/supra/suprakit/component/definition-validator.generated.contract.small.i2.test.ts",
    ],
  },
  documentation: {
    summary:
      "Capability, solution and plan documents point at this definition; reference material generates from it in the generator slice.",
    refs: ["docs/supra/suprares.md", "docs/supra/suprakit.md"],
  },
  operationsRunbook: {
    summary:
      "Owner CIO-prot, generation CTO-mbshr; live proof owed on the owner page (deploys paused, merged is not live).",
    refs: ["docs/supra/suprares.md"],
  },
  classification: defaultClassification({
    ownerLane: "CIO-prot",
    manualHome: "src/supra/suprares",
    generatorId: "suprakit-generator-extraction",
    generatorVersion: "0.0.0-residue",
    residueSuccessor: "generator-extraction slice (solution 16.12 step 3, programme #8116)",
    overrides: {
      "governance.catalogue-codeowners-census": {
        generatorId: "capability-catalogue",
        generatorVersion: "1.0.0",
        proofStatus: "proven",
        driftProof:
          "capability-catalogue generator emits src/generated/capability-catalogue.generated.json from this definition; gen:check in SupraOps QA fails planted drift (issue #9170 generated suite)",
        migrationTarget:
          "terminal: catalogue projection generated and drift-checked; codeowners census aspects remain their own generators",
      },
      "ui.bespoke-visualization": {
        classification: "none",
        noneReason:
          "No bespoke visualization declared for the reference definition; generated schema components cover the surface",
        proofStatus: "proven",
        migrationTarget: "terminal: revisit when a bespoke visualization is declared",
      },
      "identity.approval-judgment": {
        classification: "none",
        noneReason:
          "No human-approval operation in the screener reference definition (hitl none on every operation)",
        proofStatus: "proven",
        migrationTarget: "terminal: revisit if a HITL operation is declared",
      },
    },
  }),
});
