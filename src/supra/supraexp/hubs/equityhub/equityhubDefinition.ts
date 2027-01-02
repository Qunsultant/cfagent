/**
 * EquityHub capability definition (#8823 slice A) — the one authored
 * blueprint. Identity, operations (field-level Zod), audience, routes,
 * Ctrl+K and the 114-section generated-vs-custom map live here once;
 * API+MCP+client+form+nav+tests generate from it (CTO #8578 shape).
 * Sections/tabs compose the existing composition registry and invhub
 * generated sections — no copies. Surface identity preserved:
 * ?tab=stock-hub original untouched, ?tab=stock-screener-v2 separate.
 */
import { z } from "zod";
import {
  EQUITYHUB_TABS_COMPOSITION,
  EQUITY_SCREENER_INVENTORY,
} from "../../composition/equityHubComposition";
import { EQUITY_GENERATED_SECTIONS } from "../../invhub/equity/generated/sections";
import {
  OpportunityHuntRunRequestBodySchema,
  OpportunityHuntRunResponseSchema,
} from "../../../../api/opportunityHuntSchemas";

export const equityHubRunInput = z.object({
  universe: z.string().min(1).describe("SupraReg universe picker, canonical list only"),
  providerId: z.string().min(1).describe("SupraReg provider picker; Yahoo-only proof mode"),
  dataMode: z.string().min(1),
  pushToSlack: z.boolean().default(false),
  generatePdf: z.boolean().default(false),
  delivery: z
    .object({
      slack: z.boolean().default(false),
      email: z.boolean().default(false),
      webhook: z.boolean().default(false),
      pdf: z.boolean().default(false),
    })
    .optional(),
});
export type EquityHubRunInput = z.infer<typeof equityHubRunInput>;

export const equityHubRunOutput = z.object({
  runId: z.string(),
  scanned: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  codedError: z.string().optional().describe("exact coded error verbatim, never generic"),
});

export const EQUITYHUB_DEFINITION = {
  identity: {
    slug: "equity-hub",
    name: "Equity Hub",
    shortName: "Equities",
    hub: "ExpHub",
    capability: "SupraExp",
    ownerLane: "CPO-dhmp",
    generationOwnerLane: "CTO-mbshr",
    issue: 8823,
  },
  audience: "consumer" as const,
  personas: ["consumer", "tenant", "platform", "admin"] as const,
  routes: {
    original: "?tab=stock-hub",
    generatedV2: "?tab=stock-screener-v2",
    viewParam: "view",
    defaultView: "stocks",
  },
  monetization: {
    bypass: "none — payment credits/subscription for that user, Run consumes",
  },
  operations: [
    {
      id: "equityhub.screener.run",
      method: "post",
      path: "/api/v2/screener/screens",
      input: equityHubRunInput,
      output: equityHubRunOutput,
      permission: "consumer",
      payment: "credits-or-subscription",
      journey: { assert: "scanned>0 or exact coded error; silent zero fails" },
    },
    {
      id: "equityhub.screener.runs.latest",
      method: "get",
      path: "/api/v2/screener/runs?view=latest",
      permission: "consumer",
      payment: "free",
    },
    {
      id: "equityhub.presets.list",
      method: "get",
      path: "/api/v2/screener/presets",
      permission: "consumer",
      payment: "free",
    },
    {
      id: "equityhub.patterns.apply",
      method: "post",
      path: null,
      published: false,
      permission: "consumer",
      payment: "free",
    },
    {
      id: "equityhub.opportunity-hunt.run",
      method: "post",
      path: "/api/opportunity-hunt/run",
      published: true,
      input: OpportunityHuntRunRequestBodySchema,
      output: OpportunityHuntRunResponseSchema,
      permission: "consumer",
      payment: "credits-or-subscription",
    },
  ],
  /** 114 sections derived from composition registry — never copied. */
  sections: EQUITY_SCREENER_INVENTORY.map((s) => ({
    row: s.row,
    capability: s.capability,
    surface: s.surface,
    tab: s.tab,
    kind: s.kind,
    audience: s.audience,
  })),
  /** Ctrl+K entries derived from tabs — generator consumes this. */
  ctrlK: EQUITYHUB_TABS_COMPOSITION.map((t) => ({
    id: `stock-hub:${t.id}`,
    label: t.label,
    route: `?tab=stock-hub&view=${t.id}`,
    rendered: t.rendered,
    audience: t.audience,
  })),
  generatedSections: EQUITY_GENERATED_SECTIONS,
} as const;

/**
 * Adapter seam until CTO #8578 defineOperation is
 * consumable: maps this definition to today's generated-section
 * descriptors. Shrink-only; delete when pipeline consumes the
 * definition directly. No new callers.
 */
export const equityHubDefinitionAdapterDeprecated = () => ({
  sections: EQUITYHUB_DEFINITION.generatedSections,
  ctrlK: EQUITYHUB_DEFINITION.ctrlK,
});
