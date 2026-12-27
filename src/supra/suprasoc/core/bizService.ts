/**
 * SupraSoc business operations core (#7793 BIZ/TENANT slice).
 *
 * Moved, never copied, from the deprecated command registry layer:
 * ManageCategories / ManageReferrals / ManageExternalAds /
 * GetRevenueSummary lived in src/mcps/openaimp/commands.ts (+ the
 * get_revenue_summary bootstrap in platformDomainCommands.ts) and
 * ManageTenants in src/mcps/openaimp/bizCopilotTenantCommands.ts
 * (archived path-mirrored). The deterministic logic now lives once
 * in its owning BizHub capability home; doors/operations.ts derives
 * the api_soc_* REST routes and mcp_soc_* MCP tools from one
 * operations array over these functions.
 *
 * Home justification: SupraSoc (BizHub) owns referrals and growth
 * surfaces (docs/supra/suprasoc.md) — referral-category taxonomy,
 * referral links, external-ad monetization placements, the revenue
 * summary those surfaces earn, and BizCopilot tenant administration
 * (per-tenant ads/settings). SupraSub is FinHub billing servicing
 * (subscriptions/invoices/refunds), not growth surfaces; there is
 * no "biz" capability home. Slug: soc.
 */
import { z } from "zod";
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { getMarketplacePortsForMcp } from "../../../services/workerMcpResources";
import { computeMarketplaceRevenueSummary } from "../../../data/marketplacePorts";
import {
  ADS_REVENUE_SWITCHES,
  adsRevenueConfigErrorEvent,
  categoryCreateId,
  categoryCreateSlug,
  categoryCreateValues,
  categoryListOptions,
  categoryUpdatePatch,
  externalAdClickEarnings,
  externalAdCreateId,
  externalAdCreateValues,
  externalAdImpressionEarnings,
  externalAdListOptions,
  externalAdUpdatePatch,
  levelsForDomain,
  referralCreateValues,
  referralListOptions,
  resolveAdsRevenueMode,
  type AdsRevenueDomain,
  type AdsRevenueMode,
  type AdsRevenueScopedModes,
} from "../../../config/adsRevenueModes";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  executeBizCopilotTenantIntent,
  type BizCopilotTenantIntent,
  type BizCopilotTenantSettingsPatch,
} from "../../../services/bizCopilotTenants";
import type { CommercialStore } from "../../../data/commercialPorts";
import type { TenantDirectory } from "../../../data/tenantDirectoryPorts";
import type { StoreOperators } from "@supra/sec";
import { axisIds, resolveValue } from "../../supraflo/seeds/vocabulary";
import { BusinessError } from "../../../outcomes/outcomeAspects";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprasoc/core/bizService",
});

/** Door context: identity/audit/mode carriers resolved at the door. */
export interface SocDoorDeps {
  env: Env;
  orm?: DatabaseORM;
  sessionId: string;
  actingLogin?: () => string | undefined;
  scopedModes?: AdsRevenueScopedModes;
  audit: (type: string, agent: string, payload: Record<string, unknown>) => void;
}

/**
 * #1721: resolves one ads/revenue switch in run > session > user >
 * env > builtin order (moved verbatim from commands.ts).
 */
function resolveCommandMode(
  context: SocDoorDeps,
  domain: AdsRevenueDomain,
  run: unknown,
): AdsRevenueMode {
  const switchName = ADS_REVENUE_SWITCHES[domain];
  const resolved = resolveAdsRevenueMode(
    levelsForDomain(
      context.scopedModes,
      domain,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[switchName],
    ),
  );
  if (resolved.invalid) {
    structuredLog.error(adsRevenueConfigErrorEvent(domain), {
      message: `[ads-revenue] invalid ${switchName} value ${JSON.stringify(resolved.raw)} — failing closed to "rest"`,
      switch: switchName,
      raw: resolved.raw ?? null,
      resolved: "rest",
    });
    context.audit(adsRevenueConfigErrorEvent(domain), "orchestrator", {
      setting: switchName,
      value: resolved.raw ?? "",
      resolved: "rest",
    });
  }
  return resolved.mode;
}

export const ManageCategoriesInputSchema = z.object({
  action: z.enum(["list", "create", "update", "delete"]).describe("Category operation"),
  id: z.string().optional().describe("Category ID"),
  name: z.string().optional().describe("Category name"),
  slug: z.string().optional().describe("Category slug"),
  icon: z.string().optional().describe("Category icon"),
  description: z.string().optional().describe("Category description"),
  sortOrder: z.number().optional().describe("Sort priority order"),
  isActive: z.boolean().optional().describe("Whether the category is active"),
  mode: z.string().optional().describe("Per-call contract variant"),
});

export const ManageReferralsInputSchema = z.object({
  action: z.enum(["list", "create", "track_click", "delete"]).describe("Referrals operation"),
  id: z.string().optional().describe("Referral ID"),
  title: z.string().optional().describe("Service or tool title"),
  url: z.string().optional().describe("Destination referral URL"),
  category: z.string().optional().describe("Associated category name"),
  rewardText: z.string().optional().describe("Reward bonus offer text"),
  mode: z.string().optional().describe("Per-call contract variant"),
});

export const ManageExternalAdsInputSchema = z.object({
  action: z.enum(["list", "create", "update", "impression", "click"]).describe("Ad operation"),
  id: z.string().optional().describe("Ad placement ID"),
  title: z.string().optional().describe("Campaign title"),
  name: z.string().optional().describe("Placement name"),
  network: z
    .enum(["ethicalads", "carbon", "adsense", "direct", "google", "amazon"])
    .optional()
    .describe("Ad network partner"),
  placement: z
    .enum(["header_leaderboard", "in_stream", "footer_deck", "sidebar"])
    .optional()
    .describe("Placement slot"),
  tagline: z.string().optional().describe("Promotional copy"),
  targetUrl: z.string().optional().describe("Destination URL"),
  ctaText: z.string().optional().describe("Button text"),
  cpmRate: z.number().optional().describe("CPM rate"),
  cpcRate: z.number().optional().describe("CPC rate"),
  isActive: z.boolean().optional().describe("Whether the ad is active"),
  mode: z.string().optional().describe("Per-call contract variant"),
});

export const GetRevenueSummaryInputSchema = z.object({});

export async function manageCategories(input: any, context: SocDoorDeps): Promise<any> {
  const action = input.action;
  const mode = resolveCommandMode(context, "categories", input.mode);
  // #2345: categories live behind the marketplace ports
  // (D1 when AGENT_DB is bound, the instance's own table
  // when not) — the facade's sync repository is no longer
  // the serving path for this table.
  const categoriesRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).categories;

  if (action === "list") {
    const categories = await categoriesRepo.findMany(categoryListOptions());
    return { count: categories.length, categories };
  }

  if (action === "create") {
    const name = String(input.name || "").trim();
    if (!name) throw new BusinessError("Category name is required for create");
    const slug = categoryCreateSlug(name, input.slug, mode);
    const id = categoryCreateId(slug, name, input.id, mode);
    const values = categoryCreateValues(name, input, mode, await categoriesRepo.count());
    const now = new Date().toISOString();
    const category = await categoriesRepo.create({
      id,
      name,
      slug,
      ...values,
      createdAt: now,
      updatedAt: now,
    });
    context.audit("category.created", "orchestrator", { id, name });
    return { success: true, created: true, category };
  }

  if (action === "update") {
    if (!input.id) throw new BusinessError("Category id is required for update");
    const existing = await categoriesRepo.findById(input.id);
    if (mode === "rest" && !existing) throw new BusinessError(`Category ${input.id} not found`);
    const patch = existing
      ? categoryUpdatePatch(existing, input, mode)
      : categoryUpdatePatch(
          { name: "", slug: "", description: "", icon: "", isActive: true, sortOrder: 0 },
          input,
          mode,
        );
    const updated = await categoriesRepo.update(input.id, {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    if (updated) {
      context.audit("category.updated", "orchestrator", { id: input.id, name: updated.name });
    }
    return { success: true, updated: true, category: updated };
  }

  if (action === "delete") {
    // #1721: route mode is silent-success without an id (the route's
    // {success: true}); mcp mode keeps the legacy throw.
    if (!input.id) {
      if (mode === "rest") return { success: true };
      throw new BusinessError("Category id is required for delete");
    }
    const deleted = await categoriesRepo.delete(input.id);
    context.audit("category.deleted", "orchestrator", { id: input.id });
    return { success: true, deleted, id: input.id };
  }

  throw new BusinessError(`Unsupported action: ${action}`);
}

export async function manageReferrals(input: any, context: SocDoorDeps): Promise<any> {
  const action = input.action;
  const mode = resolveCommandMode(context, "referrals", input.mode);
  // #2345: referrals live behind the marketplace ports.
  const referralsRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).referrals;

  if (action === "list") {
    const options = referralListOptions(mode);
    const referrals = await referralsRepo.findMany(options);
    return { count: referrals.length, referrals };
  }

  if (action === "create") {
    const title = String(input.title || "").trim();
    const url = String(input.url || "").trim();
    if (!title || !url) throw new BusinessError("title and url are required for referral creation");

    const defaults = referralCreateValues(input, mode);
    const referral = await referralsRepo.create({
      id: `ref_${crypto.randomUUID().slice(0, 8)}`,
      userLogin: context.sessionId,
      title,
      url,
      ...defaults,
      clicks: 0,
      signups: 0,
      createdAt: new Date().toISOString(),
    });
    context.audit("referral.created", "orchestrator", { id: referral.id, title, targetUrl: url });
    return { success: true, created: true, referral };
  }

  if (action === "track_click") {
    // #1721: route mode is silent-success (the route's {success:
    // true} even with no id or a nonexistent id); mcp mode keeps
    // the legacy throw + new-count return.
    if (!input.id) {
      if (mode === "rest") return { success: true };
      throw new BusinessError("Referral id is required for track_click");
    }
    const current = await referralsRepo.findById(input.id);
    if (!current) {
      if (mode === "rest") return { success: true };
      throw new BusinessError(`Referral ${input.id} not found`);
    }
    const updated = await referralsRepo.update(input.id, { clicks: (current.clicks || 0) + 1 });
    if (mode === "rest") return { success: true };
    return { success: true, clicks: updated?.clicks || 1 };
  }

  if (action === "delete") {
    if (!input.id) {
      if (mode === "rest") return { success: true };
      throw new BusinessError("Referral id is required for delete");
    }
    const deleted = await referralsRepo.delete(input.id);
    context.audit("referral.deleted", "orchestrator", { id: input.id });
    return { success: true, deleted, id: input.id };
  }

  throw new BusinessError(`Unsupported action: ${action}`);
}

export async function manageExternalAds(input: any, context: SocDoorDeps): Promise<any> {
  const action = input.action;
  const mode = resolveCommandMode(context, "externalAds", input.mode);
  // #2345: external ads live behind the marketplace ports.
  const externalAdsRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).externalAds;

  if (action === "list") {
    const ads = await externalAdsRepo.findMany(externalAdListOptions(mode));
    return { count: ads.length, ads };
  }

  if (action === "create") {
    const title = String(input.title || "").trim();
    const targetUrl = String(input.targetUrl || "").trim();
    if (!title || !targetUrl)
      throw new BusinessError("title and targetUrl are required for external ad creation");

    const values = externalAdCreateValues(title, input, mode);
    const ad = await externalAdsRepo.create({
      id: externalAdCreateId(input.network, mode),
      title,
      targetUrl,
      ...values,
      createdAt: new Date().toISOString(),
    });
    context.audit("external_ad.created", "orchestrator", { id: ad.id, title });
    return { success: true, created: true, ad };
  }

  if (action === "update") {
    // #1721: legacy MCP had no update action — mcp mode keeps the
    // verbatim throw; route mode applies the route field set.
    if (mode === "mcp") throw new BusinessError("Unsupported action: update");
    if (!input.id) throw new BusinessError("Ad id is required for update");
    const existing = await externalAdsRepo.findById(input.id);
    if (!existing) throw new BusinessError(`Ad ${input.id} not found`);
    const updated = await externalAdsRepo.update(input.id, externalAdUpdatePatch(existing, input));
    if (updated) {
      context.audit("external_ad.updated", "orchestrator", {
        id: updated.id,
        title: updated.title,
      });
    }
    return { success: true, updated: true, ad: updated };
  }

  if (action === "impression") {
    // #1721: route mode returns {success: false} for a missing id
    // or a missing ad (the route's silent shape); mcp mode throws.
    if (!input.id) {
      if (mode === "rest") return { success: false };
      throw new BusinessError("Ad id is required for impression recording");
    }
    const ad = await externalAdsRepo.findById(input.id);
    if (!ad) {
      if (mode === "rest") return { success: false };
      throw new BusinessError(`Ad ${input.id} not found`);
    }
    const newImp = (ad.impressions || 0) + 1;
    const updated = await externalAdsRepo.update(input.id, {
      impressions: newImp,
      earnings: externalAdImpressionEarnings(ad.earnings || 0, ad.cpmRate, mode),
    });
    return { success: true, impressions: updated?.impressions, earnings: updated?.earnings };
  }

  if (action === "click") {
    if (!input.id) {
      if (mode === "rest") return { success: false };
      throw new BusinessError("Ad id is required for click recording");
    }
    const ad = await externalAdsRepo.findById(input.id);
    if (!ad) {
      if (mode === "rest") return { success: false };
      throw new BusinessError(`Ad ${input.id} not found`);
    }
    const newClicks = (ad.clicks || 0) + 1;
    const updated = await externalAdsRepo.update(input.id, {
      clicks: newClicks,
      earnings: externalAdClickEarnings(ad.earnings || 0, ad.cpcRate, mode),
    });
    if (updated) {
      context.audit("external_ad.clicked", "orchestrator", {
        id: input.id,
        clicks: updated.clicks,
        earnings: updated.earnings,
      });
    }
    return { success: true, clicks: updated?.clicks, earnings: updated?.earnings };
  }

  throw new BusinessError(`Unsupported action: ${action}`);
}

const EMPTY_LEDGER_PORT = {
  findMany: () => [],
} as any;

/** Moved from platformDomainCommands.executeGetRevenueSummary. */
export async function getRevenueSummary(context: SocDoorDeps): Promise<any> {
  const mp = await getMarketplacePortsForMcp(context.env ?? ({} as Env), context.orm);
  return computeMarketplaceRevenueSummary(
    mp,
    context.orm ? context.orm.transactions : EMPTY_LEDGER_PORT,
    (await context.orm?.usageEvents?.listAllWithDetail()) ?? [],
  );
}

/** The known values, rendered once for the schema descriptions. */
const PROVIDER_IDS = axisIds("provider").join(", ");
const BROKER_IDS = axisIds("broker").join(", ");

export const BIZCOPILOT_TENANT_TOOL_ACTIONS = [
  "list",
  "create",
  "detail",
  "settings-read",
  "settings-update",
  "membership-write-refused",
] as const;

export type BizCopilotTenantToolAction = (typeof BIZCOPILOT_TENANT_TOOL_ACTIONS)[number];

export const ManageTenantsInputSchema = z.object({
  action: z
    .enum(BIZCOPILOT_TENANT_TOOL_ACTIONS)
    .describe("Tenant administration operation (the six BizCopilot tenant activities)"),
  tenantId: z
    .string()
    .optional()
    .describe(
      "Tenant id — required for every action except list. When it is missing, ask the user for it instead of calling without it.",
    ),
  userId: z
    .string()
    .optional()
    .describe("User id for membership-write-refused (the member the write names)."),
  adsEnabled: z.boolean().optional().describe("Settings-update: turn ads on/off for the tenant."),
  autoRefreshEnabled: z
    .boolean()
    .optional()
    .describe("Settings-update: turn auto-refresh on/off for the tenant."),
  autoRefreshIntervalS: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Settings-update: auto-refresh interval in seconds."),
  dataProviderId: z
    .string()
    .optional()
    .describe(
      `Settings-update: data provider id. Known: ${PROVIDER_IDS}. An unknown id refuses by name.`,
    ),
  brokerId: z
    .string()
    .optional()
    .describe(`Settings-update: broker id. Known: ${BROKER_IDS}. An unknown id refuses by name.`),
});

export type ManageTenantsInput = z.infer<typeof ManageTenantsInputSchema>;

export interface ManageTenantsSeams {
  commercial?: CommercialStore | null;
  directory?: TenantDirectory | null;
  operators?: Pick<StoreOperators, "listOperators"> | null;
}

function requireTenantId(input: ManageTenantsInput): string {
  const tenantId = input.tenantId?.trim() ?? "";
  if (!tenantId) {
    throw new BusinessError(`tenantId is required for action '${input.action}'`);
  }
  return tenantId;
}

/**
 * Issue #5500 — a settings axis resolves through the whole-set vocabulary
 * (#5515) before it reaches the route: an alias resolves to its canonical id,
 * and an unknown value refuses by name with the vocabulary's own code. A chat
 * turn therefore cannot write a provider (or broker) the engine would refuse,
 * and the refusal text is the one the UX and the API show.
 */
function resolveAxisValue(axis: "provider" | "broker", raw: string): string {
  const one = resolveValue(axis, raw);
  if (one.ok) return one.value;
  throw new BusinessError(`${one.code}: ${one.message}`);
}

/** Exported for the #5500 pin — a pure function; no production caller changes. */
export function buildIntent(input: ManageTenantsInput): BizCopilotTenantIntent {
  switch (input.action) {
    case "list":
      return { action: "list" };
    case "create":
      return { action: "create", tenantId: requireTenantId(input) };
    case "detail":
      return { action: "detail", tenantId: requireTenantId(input) };
    case "settings-read":
      return { action: "settings-read", tenantId: requireTenantId(input) };
    case "settings-update": {
      const tenantId = requireTenantId(input);
      const patch: BizCopilotTenantSettingsPatch = {};
      if (input.adsEnabled !== undefined) patch.adsEnabled = input.adsEnabled;
      if (input.autoRefreshEnabled !== undefined)
        patch.autoRefreshEnabled = input.autoRefreshEnabled;
      if (input.autoRefreshIntervalS !== undefined)
        patch.autoRefreshIntervalS = input.autoRefreshIntervalS;
      if (input.dataProviderId !== undefined) {
        patch.dataProviderId = resolveAxisValue("provider", input.dataProviderId);
      }
      if (input.brokerId !== undefined) {
        patch.brokerId = resolveAxisValue("broker", input.brokerId);
      }
      if (Object.keys(patch).length === 0) {
        throw new BusinessError(
          "at least one settings field is required for action 'settings-update'",
        );
      }
      return { action: "settings-update", tenantId, patch };
    }
    case "membership-write-refused": {
      const tenantId = requireTenantId(input);
      const userId = input.userId?.trim() ?? "";
      if (!userId) {
        throw new BusinessError("userId is required for action 'membership-write-refused'");
      }
      return { action: "membership-write-refused", tenantId, userId };
    }
  }
}

export async function manageTenants(
  input: unknown,
  context: SocDoorDeps,
  seams: ManageTenantsSeams = {},
): Promise<string> {
  const parsed = ManageTenantsInputSchema.parse(input ?? {});
  const intent = buildIntent(parsed);
  const userLogin = context.actingLogin?.()?.trim() ?? "";
  const tenantId = "tenantId" in intent ? intent.tenantId : null;
  try {
    const outcome = await executeBizCopilotTenantIntent(intent, {
      env: context.env,
      userLogin,
      commercial: seams.commercial ?? null,
      directory: seams.directory ?? null,
      operators: seams.operators ?? null,
    });
    context.audit("bizcopilot.tenant_action_executed", "orchestrator", {
      action: intent.action,
      tenantId,
      via: "mcp_tool",
    });
    return outcome;
  } catch (error) {
    context.audit("bizcopilot.tenant_action_failed", "orchestrator", {
      action: intent.action,
      tenantId,
      via: "mcp_tool",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
