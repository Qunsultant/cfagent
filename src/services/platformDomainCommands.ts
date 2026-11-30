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
import { auditEventPort } from "../data/createAuditEventPorts";
import { computeMarketplaceRevenueSummary } from "../data/marketplacePorts";
import { requireOrm } from "../data/ormFacade";
import { AGENT_DIDS, createDidAttestation, getUserDid } from "../agents/did";
import { registerDraftOwner } from "../payments/draftOwners";
import {
  isSupportedGateway,
  SUPPORTED_GATEWAYS,
  type SupportedGateway,
} from "./payments";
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
import { PlatformCommandRegistry } from "./platformCommandRegistry";
import {
  getMarketplacePortsForMcp,
  listD1CatalogueTableMetadata,
} from "./workerMcpResources";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/platformDomainCommands",
});

export const PAYMENTS_SWITCH_NAMES: Record<keyof PaymentsModeValues, string> = {
  create: PAYMENTS_CREATE_MODE_SWITCH,
  confirm: PAYMENTS_CONFIRM_MODE_SWITCH,
  transactions: PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  wallet: AGENTIC_WALLET_MODE_SWITCH,
  screener: PREMIUM_SCREENER_MODE_SWITCH,
  research: PREMIUM_RESEARCH_MODE_SWITCH,
};

export function computePaymentsModeForCommand(
  context: McpToolContext,
  key: keyof PaymentsModeValues,
  run: unknown,
  legacy: PaymentsSurfaceMode,
): PaymentsSurfaceMode {
  const { resolved, switchName } = resolvePaymentsSwitchByKey(
    context.scopedPaymentsModes,
    key,
    run,
    (context.env as unknown as Record<string, unknown> | undefined)?.[
      PAYMENTS_SWITCH_NAMES[key]
    ],
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(paymentsConfigErrorEvent(), {
      message: `[payments] invalid ${switchName} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: switchName,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(paymentsConfigErrorEvent(), "orchestrator", {
      setting: switchName,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

export function computeMemoryReadCapMode(
  context: McpToolContext,
  run: unknown,
  legacy: MemoryReadMode,
): MemoryReadMode {
  const resolved = resolveMemoryReadMode(
    levelsForMemory(
      context.scopedMemoryModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[
        MEMORY_READ_MODE_SWITCH
      ],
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

export async function executeDraftPayment(input: any, context: McpToolContext) {
  const orm = requireOrm(context.orm, "draft_payment");
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("amount is required and must be a positive number");
  }
  const currency = (input.currency || "USD").toUpperCase();
  const customer = (input.customer || "").trim();
  const action = (input.action || "charge") as "charge" | "refund" | "invoice";
  const createMode = computePaymentsModeForCommand(context, "create", input.mode, "mcp");
  const gatewayInput =
    input.gateway == null ||
    (typeof input.gateway === "string" && input.gateway.trim() === "")
      ? "stripe"
      : String(input.gateway);
  if (createMode === "rest" && !isSupportedGateway(gatewayInput)) {
    throw new Error(
      `Unsupported payment gateway: "${gatewayInput}". Supported gateways: ${SUPPORTED_GATEWAYS.join(", ")}.`,
    );
  }
  const gateway = (input.gateway || "stripe") as SupportedGateway;
  const description = (
    input.description == null
      ? createMode === "rest"
        ? ""
        : `Payment intent for ${customer}`
      : String(input.description)
  ).trim();

  const draftId = `pay_${crypto.randomUUID().slice(0, 8)}`;
  const userDid = getUserDid(context.sessionId);

  const didProof = await createDidAttestation(
    {
      draftId,
      action,
      amount,
      currency,
      customer,
      gateway,
      proposerDid: AGENT_DIDS.PAYMENTS,
      authorizerDid: userDid,
    },
    context.env?.DID_ATTESTATION_KEY,
  );

  const now = new Date().toISOString();
  const tx = orm.transactions.create({
    id: draftId,
    sessionId: context.sessionId,
    action,
    amount,
    currency,
    customer,
    gateway,
    gatewayRef: "",
    status: "awaiting_confirmation",
    checkoutUrl: "",
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
    proofSignature: didProof.signature,
    note: description,
    createdAt: now,
    updatedAt: now,
    tenantId: null,
  });

  await registerDraftOwner(context.env, draftId, context.sessionId);

  context.audit("payment.awaiting_confirmation", "payments", {
    draftId,
    action,
    amount,
    customer,
    gateway,
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
  });

  return {
    draftId,
    status: "awaiting_confirmation",
    requiresConfirmation: true,
    amount,
    currency,
    customer,
    gateway,
    action,
    proposerDid: didProof.proposerDid,
    authorizerDid: userDid,
    proofSignature: didProof.signature,
    securityNotice:
      "NO FUNDS HAVE BEEN MOVED. Stamped with Agent DID. Requires explicit human approval via confirm_payment_draft.",
    transaction: tx,
  };
}

export async function executeConfirmPaymentDraft(
  input: { draftId: string; decision: "approved" | "rejected"; note?: string; mode?: string },
  context: McpToolContext,
) {
  const orm = requireOrm(context.orm, "confirm_payment_draft");
  const { draftId, decision, note } = input;
  const tx = orm.transactions.findById(draftId);
  if (!tx) {
    throw new Error(`Draft ${draftId} not found in transactions repository`);
  }
  const confirmMode = computePaymentsModeForCommand(context, "confirm", input.mode, "mcp");

  const now = new Date().toISOString();
  const userDid = getUserDid(context.sessionId);

  if (decision === "approved") {
    let checkoutUrl = tx.checkoutUrl || "";
    let gatewayRef = tx.gatewayRef || "";

    if (context.facade) {
      if (tx.action === "charge" || tx.action === "invoice") {
        const res = await context.facade.createCheckout({
          draftId,
          amount: tx.amount,
          currency: tx.currency,
          customer: tx.customer,
          gateway: tx.gateway as SupportedGateway,
          userLogin: context.sessionId,
          description: note || tx.note || `Payment for ${tx.customer}`,
        });
        checkoutUrl = res.checkoutUrl;
        gatewayRef = res.gatewayRef;
      } else if (tx.action === "refund") {
        const res = await context.facade.executeRefund({
          transactionId: draftId,
          amount: tx.amount,
          gateway: tx.gateway as SupportedGateway,
          gatewayRef: tx.gatewayRef,
          userLogin: context.sessionId,
          reason: note,
        });
        gatewayRef = res.refundId;
      }
    }

    const updated = orm.transactions.update(draftId, {
      status: "completed",
      authorizerDid: userDid,
      gatewayRef,
      checkoutUrl,
      note: note || "Approved by human authorizer",
      updatedAt: now,
    });

    context.audit("payment.confirmed", "payments", {
      draftId,
      status: "completed",
      decision: "approved",
      gatewayRef,
      checkoutUrl,
      authorizerDid: userDid,
    });

    if (confirmMode === "rest") {
      return {
        success: true,
        status: "completed",
        draftId,
        checkoutUrl,
        gatewayRef,
        authorizerDid: userDid,
      };
    }
    return {
      draftId,
      status: "completed",
      decision: "approved",
      checkoutUrl,
      gatewayRef,
      authorizerDid: userDid,
      executorDid: AGENT_DIDS.ORCHESTRATOR,
      executedAt: now,
      transaction: updated,
    };
  } else {
    const updated = orm.transactions.update(draftId, {
      status: "rejected",
      authorizerDid: userDid,
      note: note || "Rejected by human reviewer",
      updatedAt: now,
    });

    context.audit("payment.rejected", "payments", {
      draftId,
      decision: "rejected",
      authorizerDid: userDid,
    });

    if (confirmMode === "rest") {
      return { success: true, status: "rejected", draftId };
    }
    return {
      draftId,
      status: "rejected",
      decision: "rejected",
      authorizerDid: userDid,
      executedAt: now,
      transaction: updated,
    };
  }
}

export async function executeGetPaymentGateways(_input: any, context: McpToolContext) {
  const statuses = context.facade ? context.facade.getGatewayStatuses() : [];
  return {
    gateways: statuses,
    agentDids: AGENT_DIDS,
    userDid: getUserDid(context.sessionId),
    count: statuses.length,
  };
}

export async function executeGetTransactions(
  input: { limit?: number; status?: string; mode?: string },
  context: McpToolContext,
) {
  const orm = requireOrm(context.orm, "get_transactions");
  const transactionsMode = computePaymentsModeForCommand(
    context,
    "transactions",
    input.mode,
    "mcp",
  );
  if (transactionsMode === "rest") {
    const rows = orm.transactions.findMany({
      orderBy: "created_at DESC",
      limit: 50,
    });
    const transactions = rows.map((t: any) => ({
      id: String(t.id),
      sessionId: String(t.sessionId),
      action: String(t.action),
      amount: Number(t.amount || 0),
      currency: String(t.currency || "USD"),
      customer: String(t.customer),
      gateway: String(t.gateway || "stripe"),
      gatewayRef: String(t.gatewayRef || ""),
      status: String(t.status),
      checkoutUrl: String(t.checkoutUrl || ""),
      proposerDid: String(t.proposerDid || AGENT_DIDS.PAYMENTS),
      authorizerDid: t.authorizerDid ? String(t.authorizerDid) : undefined,
      proofSignature: String(t.proofSignature || ""),
      note: String(t.note || ""),
      createdAt: String(t.createdAt),
      updatedAt: String(t.updatedAt),
    }));
    const totalVolume = transactions
      .filter((t) => t.status === "completed" || t.status === "authorized")
      .reduce((sum, t) => sum + (t.action === "charge" ? t.amount : -t.amount), 0);
    const pendingCount = transactions.filter((t) => t.status === "awaiting_confirmation").length;
    const completedCount = transactions.filter(
      (t) => t.status === "completed" || t.status === "authorized",
    ).length;
    return {
      count: transactions.length,
      transactions,
      summary: {
        totalVolume: Math.max(0, totalVolume),
        completedCount,
        pendingCount,
        verifiedDidCount: transactions.length,
      },
    };
  }
  const limit = Number(input.limit) || 50;
  const filter = input.status ? { status: input.status } : undefined;
  const transactions = orm.transactions.findMany({
    where: filter,
    orderBy: "created_at DESC",
    limit,
  });
  return { count: transactions.length, transactions };
}

export async function executeListDatabaseTables(_input: any, context: McpToolContext) {
  if (context.orm) {
    const tables = context.orm.listTables();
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
    const knownTables = new Set(listD1CatalogueTableMetadata().map((t) => t.name));
    if (!knownTables.has(input.tableName) && !ALLOWED_QUERY_TABLES.has(input.tableName)) {
      throw new Error(`Table '${input.tableName}' is not available in D1 catalogue.`);
    }
    const limit = Math.max(1, Math.min(200, Number(input.limit ?? 50) || 50));
    const offset = Math.max(0, Number(input.offset ?? 0) || 0);
    try {
      const countRow = await d1.prepare(`SELECT COUNT(*) AS n FROM ${input.tableName}`).first<{ n: number }>();
      const rowsRes = await d1
        .prepare(`SELECT * FROM ${input.tableName} LIMIT ? OFFSET ?`)
        .bind(limit, offset)
        .all<Record<string, unknown>>();
      return {
        table: input.tableName,
        total: Number(countRow?.n ?? 0),
        limit,
        offset,
        rows: rowsRes.results ?? [],
      };
    } catch {
      return { table: input.tableName, total: 0, limit, offset, rows: [] };
    }
  }
  const orm = requireOrm(context.orm, "query_table_data");
  return orm.getTableData(input.tableName, {
    search: input.search,
    limit: input.limit,
    offset: input.offset,
  });
}

const EMPTY_LEDGER_PORT = {
  findMany: () => [],
} as any;

export async function executeGetRevenueSummary(_input: any, context: McpToolContext) {
  const mp = await getMarketplacePortsForMcp(context.env, context.orm);
  return computeMarketplaceRevenueSummary(
    mp,
    context.orm ? context.orm.transactions : EMPTY_LEDGER_PORT,
    context.orm?.usageEvents?.listAllWithDetail() ?? [],
  );
}

export async function executeManageSessionMemory(input: any, context: McpToolContext) {
  if (!context.orm && (context.env as { AGENT_DB?: unknown } | undefined)?.AGENT_DB) {
    const d1 = (context.env as { AGENT_DB: D1Database }).AGENT_DB;
    await d1.prepare(
      "CREATE TABLE IF NOT EXISTS mas_memory (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
    ).run();
    const action = input.action;
    if (action === "list") {
      const mode = computeMemoryReadCapMode(context, input.mode, "uncapped");
      const res = await d1
        .prepare("SELECT key, value, updated_at AS updatedAt FROM mas_memory ORDER BY updated_at DESC")
        .all<{ key: string; value: string; updatedAt: string }>();
      const memories = applyMemoryReadCap(res.results ?? [], mode);
      return { count: memories.length, memories };
    }
    if (action === "remember") {
      const key = String(input.key || "").trim();
      const value = String(input.value || "").trim();
      if (!key || !value) throw new Error("key and value are required to remember fact");
      const now = new Date().toISOString();
      await d1
        .prepare(
          "INSERT INTO mas_memory (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        )
        .bind(key, value, now)
        .run();
      context.audit("memory.remembered", "memory", { key, value });
      return { success: true, stored: true, key, value, memory: { key, value, updatedAt: now } };
    }
    if (action === "delete") {
      if (!input.key) throw new Error("key is required to delete memory fact");
      const key = String(input.key).trim();
      const res = await d1.prepare("DELETE FROM mas_memory WHERE key = ?").bind(key).run();
      return { success: true, deleted: (res.meta?.changes ?? 0) > 0, key };
    }
    if (action === "clear") {
      await d1.prepare("DELETE FROM mas_memory").run();
      return { success: true, cleared: true };
    }
    throw new Error(`Unsupported action: ${action}`);
  }
  const orm = requireOrm(context.orm, "manage_session_memory");
  const action = input.action;

  if (action === "list") {
    const mode = computeMemoryReadCapMode(context, input.mode, "uncapped");
    const memories = applyMemoryReadCap(
      orm.memory.findMany({ orderBy: "updated_at DESC" }),
      mode,
    );
    return { count: memories.length, memories };
  }

  if (action === "remember") {
    const key = String(input.key || "").trim();
    const value = String(input.value || "").trim();
    if (!key || !value) throw new Error("key and value are required to remember fact");
    const now = new Date().toISOString();
    const existing = orm.memory.findById(key);
    const record = existing
      ? orm.memory.update(key, { value, updatedAt: now })
      : orm.memory.create({ key, value, updatedAt: now });
    context.audit("memory.remembered", "memory", { key, value });
    return { success: true, stored: true, key, value, memory: record };
  }

  if (action === "delete") {
    if (!input.key) throw new Error("key is required to delete memory fact");
    const key = input.key.trim();
    const deleted = orm.memory.delete(key);
    return { success: true, deleted, key };
  }

  if (action === "clear") {
    orm.memory.clear();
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

function registerBootstrapDomainCommand(
  commandName: string,
  description: string,
  executeFn: (input: any, context: McpToolContext) => Promise<any>,
): void {
  if (PlatformCommandRegistry.getTool(commandName)) return;
  const descriptor: IMcpToolCommand = {
    name: commandName,
    description,
    jsonSchema: { type: "object", properties: {} },
    zodSchema: z.record(z.string(), z.unknown()),
    execute: executeFn,
  };
  PlatformCommandRegistry.registerTool(descriptor);
}

registerBootstrapDomainCommand("draft_payment", "Prepare payment intent draft.", executeDraftPayment);
registerBootstrapDomainCommand(
  "confirm_payment_draft",
  "Authorize or reject payment draft.",
  executeConfirmPaymentDraft,
);
registerBootstrapDomainCommand(
  "get_payment_gateways",
  "Query payment gateway statuses.",
  executeGetPaymentGateways,
);
registerBootstrapDomainCommand(
  "get_transactions",
  "Query payment transactions.",
  executeGetTransactions,
);
registerBootstrapDomainCommand(
  "list_database_tables",
  "Introspect database schema.",
  executeListDatabaseTables,
);
registerBootstrapDomainCommand(
  "query_table_data",
  "Query rows from allow-listed tables.",
  executeQueryTableData,
);
registerBootstrapDomainCommand(
  "get_revenue_summary",
  "Compute platform revenue summary.",
  executeGetRevenueSummary,
);
registerBootstrapDomainCommand(
  "manage_session_memory",
  "Manage session memory facts.",
  executeManageSessionMemory,
);
registerBootstrapDomainCommand(
  "get_audit_events",
  "Query observability audit events.",
  executeGetAuditEvents,
);
