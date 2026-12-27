/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Shared platform domain command implementations used by both REST routes
 * (`restToolBridge.ts`, `payments.ts`, `schema.ts`, `audit.ts`,
 * `memoryReset.ts`, `adsRevenueReferrals.ts`) and MCP command wrappers in
 * `src/mcps/openaimp/commands.ts` — one execution path per capability with
 * zero DO -> `src/mcps/` dependency.
 */
import { z } from "zod";
import type { IMcpToolCommand, McpToolContext } from "../patterns/interfaces";
import { auditEventPort } from "@supra/aud";
import { computeMarketplaceRevenueSummary } from "../data/marketplacePorts";
import { requireOrm } from "../data/ormFacade";
import {
  clearD1SessionMemory,
  deleteD1SessionMemoryKey,
  listD1SessionMemory,
  queryD1TableData,
  upsertD1SessionMemory,
} from "../data/d1WorkerApiQueryAdapter";
import { AGENT_DIDS, createDidAttestation, getUserDid } from "../agents/did";
import { registerDraftOwner } from "../payments/draftOwners";
import { isSupportedGateway, SUPPORTED_GATEWAYS, type SupportedGateway } from "./payments";
import {
  AGENTIC_WALLET_MODE_SWITCH,
  paymentsConfigErrorEvent,
  PAYMENTS_CONFIRM_MODE_SWITCH,
  PAYMENTS_CREATE_MODE_SWITCH,
  PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  PREMIUM_RESEARCH_MODE_SWITCH,
  PREMIUM_SCREENER_MODE_SWITCH,
  resolvePaymentsSwitchByKey,
  type PaymentsModeValues,
  type PaymentsSurfaceMode,
} from "../config/agenticPaymentsModes";
import {
  applyMemoryReadCap,
  levelsForMemory,
  MEMORY_READ_MODE_SWITCH,
  memoryConfigErrorEvent,
  resolveMemoryReadMode,
  type MemoryReadMode,
} from "../config/knowledgeMemoryModes";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { executeMcpTool, type McpToolExecutionInput } from "./mcpToolDispatch";
import { getMarketplacePortsForMcp, listD1CatalogueTableMetadata } from "./workerMcpResources";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/platformDomainCommands",
});

export function computeMemoryReadCapMode(
  context: McpToolContext,
  run: unknown,
  legacy: MemoryReadMode,
): MemoryReadMode {
  const resolved = resolveMemoryReadMode(
    levelsForMemory(
      context.scopedMemoryModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[MEMORY_READ_MODE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(memoryConfigErrorEvent(), {
      message: `[memory] invalid ${MEMORY_READ_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: MEMORY_READ_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(memoryConfigErrorEvent(), "orchestrator", {
      setting: MEMORY_READ_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

export const ALLOWED_QUERY_TABLES = new Set<string>([
  "mas_categories",
  "mas_referrals",
  "mas_ads",
  "mas_external_ads",
  "mas_reports",
  "mas_watchlists",
  "mas_learnings",
  "mas_jobs",
  "mas_async_jobs",
  "mas_job_outcomes",
]);

export async function executeListDatabaseTables(_input: any, context: McpToolContext) {
  if (context.orm) {
    const tables = await context.orm.listTables();
    return { count: tables.length, tables };
  }
  if ((context.env as { AGENT_DB?: unknown } | undefined)?.AGENT_DB) {
    const tables = listD1CatalogueTableMetadata();
    return { count: tables.length, tables };
  }
  throw requireOrm(context.orm, "list_database_tables");
}

export async function executeQueryTableData(
  input: { tableName: string; search?: string; limit?: number; offset?: number },
  context: McpToolContext,
) {
  const allowUnlisted = (context as { allowUnlistedTables?: boolean }).allowUnlistedTables === true;
  if (!allowUnlisted && !ALLOWED_QUERY_TABLES.has(input.tableName)) {
    throw new Error(
      `Table '${input.tableName}' is not in ALLOWED_QUERY_TABLES; sensitive audit/financial/settings tables cannot be queried via query_table_data.`,
    );
  }
  if (!context.orm && (context.env as { AGENT_DB?: unknown } | undefined)?.AGENT_DB) {
    const d1 = (context.env as { AGENT_DB: D1Database }).AGENT_DB;
    const knownTables = new Set<string>([
      ...ALLOWED_QUERY_TABLES,
      ...listD1CatalogueTableMetadata().map((t: { name: string }) => t.name),
    ]);
    return queryD1TableData(d1, input.tableName, knownTables, {
      limit: input.limit,
      offset: input.offset,
    });
  }
  const orm = requireOrm(context.orm, "query_table_data");
  return await orm.getTableData(input.tableName, {
    search: input.search,
    limit: input.limit,
    offset: input.offset,
  });
}

const EMPTY_LEDGER_PORT = {
  findMany: async () => [],
} as any;

export async function executeGetRevenueSummary(_input: any, context: McpToolContext) {
  const mp = await getMarketplacePortsForMcp(context.env, context.orm);
  return computeMarketplaceRevenueSummary(
    mp,
    context.orm ? context.orm.transactions : EMPTY_LEDGER_PORT,
    (await context.orm?.usageEvents?.listAllWithDetail()) ?? [],
  );
}

export async function executeManageSessionMemory(input: any, context: McpToolContext) {
  if (!context.orm && (context.env as { AGENT_DB?: unknown } | undefined)?.AGENT_DB) {
    const d1 = (context.env as { AGENT_DB: D1Database }).AGENT_DB;
    const action = input.action;
    if (action === "list") {
      const mode = computeMemoryReadCapMode(context, input.mode, "uncapped");
      const memories = applyMemoryReadCap(await listD1SessionMemory(d1), mode);
      return { count: memories.length, memories };
    }
    if (action === "remember") {
      const key = String(input.key || "").trim();
      const value = String(input.value || "").trim();
      if (!key || !value) throw new Error("key and value are required to remember fact");
      const now = new Date().toISOString();
      await upsertD1SessionMemory(d1, key, value, now);
      context.audit("memory.remembered", "memory", { key, value });
      return { success: true, stored: true, key, value, memory: { key, value, updatedAt: now } };
    }
    if (action === "delete") {
      if (!input.key) throw new Error("key is required to delete memory fact");
      const key = String(input.key).trim();
      const deleted = await deleteD1SessionMemoryKey(d1, key);
      return { success: true, deleted, key };
    }
    if (action === "clear") {
      await clearD1SessionMemory(d1);
      return { success: true, cleared: true };
    }
    throw new Error(`Unsupported action: ${action}`);
  }
  const orm = requireOrm(context.orm, "manage_session_memory");
  const action = input.action;

  if (action === "list") {
    const mode = computeMemoryReadCapMode(context, input.mode, "uncapped");
    const memories = applyMemoryReadCap(
      await orm.memory.findMany({ orderBy: "updated_at DESC" }),
      mode,
    );
    return { count: memories.length, memories };
  }

  if (action === "remember") {
    const key = String(input.key || "").trim();
    const value = String(input.value || "").trim();
    if (!key || !value) throw new Error("key and value are required to remember fact");
    const now = new Date().toISOString();
    const existing = await orm.memory.findById(key);
    const record = existing
      ? await orm.memory.update(key, { value, updatedAt: now })
      : await orm.memory.create({ key, value, updatedAt: now });
    context.audit("memory.remembered", "memory", { key, value });
    return { success: true, stored: true, key, value, memory: record };
  }

  if (action === "delete") {
    if (!input.key) throw new Error("key is required to delete memory fact");
    const key = input.key.trim();
    const deleted = await orm.memory.delete(key);
    return { success: true, deleted, key };
  }

  if (action === "clear") {
    await orm.memory.clear();
    return { success: true, cleared: true };
  }

  throw new Error(`Unsupported action: ${action}`);
}

export async function executeGetAuditEvents(
  input: { limit?: number; type?: string; agent?: string; before?: string; after?: string },
  context: McpToolContext,
) {
  const limit = Number(input.limit) || 50;
  const where: Record<string, unknown> = {};
  if (context.sessionId) where.sessionId = context.sessionId;
  if (input.type) where.type = input.type;
  if (input.agent) where.agent = input.agent;
  const hasTimeFilter = Boolean(input.before || input.after);
  const scanLimit = hasTimeFilter ? 1000 : limit;
  const port = await auditEventPort(context.env as unknown as { AGENT_DB?: unknown });
  if (!port) {
    throw new Error("get_audit_events: no audit event port (AGENT_DB unbound)");
  }
  let events = await port.findMany({
    where: where as { sessionId?: string; type?: string; agent?: string },
    orderBy: "created_at DESC",
    limit: scanLimit,
  });
  if (hasTimeFilter) {
    const beforeMs = input.before ? Date.parse(input.before) : NaN;
    const afterMs = input.after ? Date.parse(input.after) : NaN;
    events = events.filter((e) => {
      const ms = Date.parse(e.createdAt);
      if (Number.isNaN(ms)) return true;
      if (!Number.isNaN(beforeMs) && ms >= beforeMs) return false;
      if (!Number.isNaN(afterMs) && ms <= afterMs) return false;
      return true;
    });
  }
  const sliced = events.slice(0, limit);
  return { count: sliced.length, events: sliced };
}

/**
 * #7827 item 6 / #7829 — the domain tool estate as an explicit
 * array (formerly bootstrap-registered into PlatformCommandRegistry,
 * archived zero-caller). REST routes and payments dispatch these
 * handlers directly; the MCP estate in commands.ts carries its own
 * richer-schema command classes for the same names. No registration
 * side effect: importing this module registers nothing.
 */
function domainTool(
  name: string,
  description: string,
  execute: (input: any, context: McpToolContext) => Promise<any>,
): IMcpToolCommand {
  return { name, description, zodSchema: z.record(z.string(), z.unknown()), execute };
}

export const DOMAIN_MCP_TOOLS: readonly IMcpToolCommand[] = [
  domainTool("list_database_tables", "Introspect database schema.", executeListDatabaseTables),
  domainTool("query_table_data", "Query rows from allow-listed tables.", executeQueryTableData),
  domainTool("get_revenue_summary", "Compute platform revenue summary.", executeGetRevenueSummary),
  domainTool("manage_session_memory", "Manage session memory facts.", executeManageSessionMemory),
  domainTool("get_audit_events", "Query observability audit events.", executeGetAuditEvents),
];

/** Direct gated dispatch of a domain tool by name (payments route). */
export async function executeDomainMcpTool(
  toolName: string,
  args: Record<string, any>,
  input: McpToolExecutionInput,
): Promise<any> {
  return executeMcpTool(DOMAIN_MCP_TOOLS, toolName, args, input);
}
