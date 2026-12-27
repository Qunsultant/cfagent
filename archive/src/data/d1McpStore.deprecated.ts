// superseded-by: src/data/d1McpStore.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #6768 (Epic #6765) — D1-resident MCP runtime settings and async
 * job / scanner receipt store (`agent_mcp_settings`, `agent_mcp_jobs`,
 * migration 0094).
 *
 * Clean-slate cutover with ZERO historical data migration:
 * - Replaces MCP mode flags (`mcp_enabled`, `paper_mode`,
 *   `live_trading_enabled`, `kill_switch_enabled`) previously read from
 *   OrchestratorAgent DO `mas_settings`, falling back to externalized
 *   defaults in `environment.config.json` (`defaults.mcp`).
 * - Replaces queued `mcp.tool` job rows in DO `mas_jobs` and scanner job
 *   state in `OptionsScannerMCP` DO with owner-scoped and receipt-hash-scoped
 *   D1 rows.
 * - Provides Web Crypto HMAC-SHA256 minting and verification for stateless
 *   `/mcp/scanner` receipt tokens so anonymous x402 buyers can poll only
 *   their own paid scan jobs without shared `public_scanner` leakage.
 */
import { and, desc, eq } from "drizzle-orm";
import type { AnyD1Database, DrizzleD1Database } from "drizzle-orm/d1";
import { resolveEnvironmentConfig, type McpSettings } from "../config/environment";
import { agentMcpJobs, agentMcpSettings } from "./drizzleSchema";
import { createDrizzleD1Db } from "./d1QueryLogger";

export const MCP_GLOBAL_SCOPE_ID = "global";

export const MCP_SETTING_KEYS = {
  mcpEnabled: "mcp_enabled",
  paperMode: "paper_mode",
  liveTradingEnabled: "live_trading_enabled",
  killSwitchEnabled: "kill_switch_enabled",
} as const;

export type McpJobStatus = "queued" | "running" | "completed" | "failed";

export interface McpRuntimeFlags {
  mcpEnabled: boolean;
  paperMode: boolean;
  liveTradingEnabled: boolean;
  killSwitchEnabled: boolean;
}

export interface McpJobRecord {
  id: string;
  ownerLogin: string;
  tenantId: string | null;
  receiptHash: string | null;
  capability: string;
  toolName: string;
  status: McpJobStatus;
  payload: unknown;
  result: unknown | null;
  errorText: string | null;
  traceparent: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SubmitMcpJobInput {
  id?: string;
  ownerLogin: string;
  tenantId?: string | null;
  receiptHash?: string | null;
  capability: string;
  toolName: string;
  payload: unknown;
  traceparent?: string | null;
  nowMs?: number;
}

export interface ScannerReceiptPayload {
  v: 1;
  rid: string;
  jid?: string;
  sub?: string;
  iat: number;
  exp: number;
}

export type ScannerReceiptVerification =
  | {
      valid: true;
      receiptId: string;
      receiptHash: string;
      jobId?: string;
      payer?: string;
      issuedAtMs: number;
      expiresAtMs: number;
    }
  | {
      valid: false;
      reason: "missing_secret" | "malformed" | "bad_signature" | "expired";
    };

export type McpStoreDb = DrizzleD1Database<{
  agentMcpSettings: typeof agentMcpSettings;
  agentMcpJobs: typeof agentMcpJobs;
}>;

export function createD1McpStoreDb(d1: D1Database): McpStoreDb {
  return createDrizzleD1Db(d1, {
    schema: { agentMcpSettings, agentMcpJobs },
  });
}

export async function ensureMcpStoreSchema(db: McpStoreDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function parseBooleanSetting(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "on") return true;
  if (normalized === "false" || normalized === "0" || normalized === "off") return false;
  return fallback;
}

function parseJsonColumn(raw: string | null | undefined): unknown {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function mapJobRow(row: typeof agentMcpJobs.$inferSelect): McpJobRecord {
  return {
    id: row.id,
    ownerLogin: row.ownerLogin,
    tenantId: row.tenantId ?? null,
    receiptHash: row.receiptHash ?? null,
    capability: row.capability,
    toolName: row.toolName,
    status: row.status as McpJobStatus,
    payload: parseJsonColumn(row.payloadJson),
    result: parseJsonColumn(row.resultJson),
    errorText: row.errorText ?? null,
    traceparent: row.traceparent ?? null,
    createdAtMs: row.createdAtMs,
    updatedAtMs: row.updatedAtMs,
  };
}

function defaultMcpConfig(): McpSettings {
  return resolveEnvironmentConfig({}).workerSettings.mcp;
}

function clampListLimit(requested: number | undefined, config: McpSettings): number {
  const raw =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.floor(requested)
      : config.jobsListDefaultLimit;
  return Math.max(1, Math.min(raw, config.jobsListMaxLimit));
}

export class D1McpStore {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: McpStoreDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureMcpStoreSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async getSetting(scopeId: string, settingKey: string): Promise<string | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentMcpSettings)
      .where(
        and(
          eq(agentMcpSettings.scopeId, scopeId),
          eq(agentMcpSettings.settingKey, settingKey),
        ),
      )
      .limit(1);
    return rows[0]?.settingValue ?? null;
  }

  async setSetting(
    scopeId: string,
    settingKey: string,
    settingValue: string,
    opts?: { updatedBy?: string | null; nowMs?: number },
  ): Promise<void> {
    await this.ensure();
    const updatedAtMs = opts?.nowMs ?? Date.now();
    const updatedBy = opts?.updatedBy ?? null;
    // #7827 item 5: an operator write marks the row
    // operator-modified in the same table; seed provenance
    // (seedHash/seedVersion) is preserved so smart seeding can
    // tell an operator edit from a seed-owned row.
    await this.db
      .insert(agentMcpSettings)
      .values({
        scopeId,
        settingKey,
        settingValue,
        updatedAtMs,
        updatedBy,
        operatorModified: 1,
      })
      .onConflictDoUpdate({
        target: [agentMcpSettings.scopeId, agentMcpSettings.settingKey],
        set: {
          settingValue,
          updatedAtMs,
          updatedBy,
          operatorModified: 1,
        },
      });
  }

  /** #7827: live seed provenance for one scope, same table. */
  async listSettingSeedRows(scopeId: string): Promise<Array<{
    key: string;
    value: string;
    seedHash: string | null;
    seedVersion: number | null;
    operatorModified: boolean;
  }>> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentMcpSettings)
      .where(eq(agentMcpSettings.scopeId, scopeId));
    return rows.map((row) => ({
      key: row.settingKey,
      value: row.settingValue,
      seedHash: row.seedHash ?? null,
      seedVersion: row.seedVersion ?? null,
      operatorModified: row.operatorModified === 1,
    }));
  }

  /** #7827: write one seed-owned row + provenance, same table. */
  async putSeedSetting(
    scopeId: string,
    settingKey: string,
    settingValue: string,
    seedHash: string,
    seedVersion: number,
    opts?: { nowMs?: number },
  ): Promise<void> {
    await this.ensure();
    const updatedAtMs = opts?.nowMs ?? Date.now();
    await this.db
      .insert(agentMcpSettings)
      .values({
        scopeId, settingKey, settingValue, updatedAtMs,
        updatedBy: null, seedHash, seedVersion, operatorModified: 0,
      })
      .onConflictDoUpdate({
        target: [agentMcpSettings.scopeId, agentMcpSettings.settingKey],
        set: { settingValue, updatedAtMs, seedHash, seedVersion, operatorModified: 0 },
      });
  }

  /** #7827: delete one removed seed row (planner-approved only). */
  async deleteSetting(scopeId: string, settingKey: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(agentMcpSettings)
      .where(
        and(
          eq(agentMcpSettings.scopeId, scopeId),
          eq(agentMcpSettings.settingKey, settingKey),
        ),
      );
  }

  async listSettings(scopeId: string): Promise<Record<string, string>> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentMcpSettings)
      .where(eq(agentMcpSettings.scopeId, scopeId));
    const out: Record<string, string> = {};
    for (const row of rows) {
      out[row.settingKey] = row.settingValue;
    }
    return out;
  }

  async getRuntimeFlags(
    scopeId: string = MCP_GLOBAL_SCOPE_ID,
    defaults?: Partial<McpRuntimeFlags>,
  ): Promise<McpRuntimeFlags> {
    await this.ensure();
    const cfg = defaultMcpConfig();
    const globalMap = await this.listSettings(MCP_GLOBAL_SCOPE_ID);
    const scopedMap =
      scopeId !== MCP_GLOBAL_SCOPE_ID ? await this.listSettings(scopeId) : {};
    const merged = { ...globalMap, ...scopedMap };
    return {
      mcpEnabled: parseBooleanSetting(
        merged[MCP_SETTING_KEYS.mcpEnabled],
        defaults?.mcpEnabled ?? cfg.enabled,
      ),
      paperMode: parseBooleanSetting(
        merged[MCP_SETTING_KEYS.paperMode],
        defaults?.paperMode ?? cfg.paperMode,
      ),
      liveTradingEnabled: parseBooleanSetting(
        merged[MCP_SETTING_KEYS.liveTradingEnabled],
        defaults?.liveTradingEnabled ?? cfg.liveTradingEnabled,
      ),
      killSwitchEnabled: parseBooleanSetting(
        merged[MCP_SETTING_KEYS.killSwitchEnabled],
        defaults?.killSwitchEnabled ?? cfg.killSwitchEnabled,
      ),
    };
  }

  /** @deprecated Superseded by `submitSupraFloMcpJob` in `src/services/supraFloJobs.ts`. */
  async submitJob(input: SubmitMcpJobInput): Promise<McpJobRecord> {
    const ownerLogin = input.ownerLogin.trim();
    if (!ownerLogin) {
      throw new Error("submitJob requires a non-empty ownerLogin");
    }
    await this.ensure();
    const nowMs = input.nowMs ?? Date.now();
    const id = input.id?.trim() || `mcpjob-${crypto.randomUUID()}`;
    const payloadJson = JSON.stringify(input.payload ?? {});
    const row: typeof agentMcpJobs.$inferInsert = {
      id,
      ownerLogin,
      tenantId: input.tenantId ?? null,
      receiptHash: input.receiptHash ?? null,
      capability: input.capability,
      toolName: input.toolName,
      status: "queued",
      payloadJson,
      resultJson: null,
      errorText: null,
      traceparent: input.traceparent ?? null,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    await this.db.insert(agentMcpJobs).values(row);
    return {
      id,
      ownerLogin,
      tenantId: row.tenantId ?? null,
      receiptHash: row.receiptHash ?? null,
      capability: row.capability,
      toolName: row.toolName,
      status: "queued",
      payload: input.payload ?? {},
      result: null,
      errorText: null,
      traceparent: row.traceparent ?? null,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  async markRunning(jobId: string, nowMs: number = Date.now()): Promise<void> {
    await this.ensure();
    await this.db
      .update(agentMcpJobs)
      .set({
        status: "running",
        updatedAtMs: nowMs,
      })
      .where(eq(agentMcpJobs.id, jobId));
  }

  async completeJob(
    jobId: string,
    result: unknown,
    nowMs: number = Date.now(),
  ): Promise<void> {
    await this.ensure();
    await this.db
      .update(agentMcpJobs)
      .set({
        status: "completed",
        resultJson: JSON.stringify(result ?? null),
        errorText: null,
        updatedAtMs: nowMs,
      })
      .where(eq(agentMcpJobs.id, jobId));
  }

  async failJob(
    jobId: string,
    errorText: string,
    nowMs: number = Date.now(),
  ): Promise<void> {
    await this.ensure();
    await this.db
      .update(agentMcpJobs)
      .set({
        status: "failed",
        errorText,
        updatedAtMs: nowMs,
      })
      .where(eq(agentMcpJobs.id, jobId));
  }

  /** @deprecated Superseded by `getSupraFloMcpJob` in `src/services/supraFloJobs.ts`. */
  async getJobForOwner(jobId: string, ownerLogin: string): Promise<McpJobRecord | null> {
    const trimmedOwner = ownerLogin.trim();
    if (!trimmedOwner || !jobId.trim()) return null;
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentMcpJobs)
      .where(
        and(
          eq(agentMcpJobs.id, jobId),
          eq(agentMcpJobs.ownerLogin, trimmedOwner),
        ),
      )
      .limit(1);
    return rows[0] ? mapJobRow(rows[0]) : null;
  }

  async getJobByReceiptHash(
    jobId: string,
    receiptHash: string,
  ): Promise<McpJobRecord | null> {
    const trimmedHash = receiptHash.trim();
    if (!trimmedHash || !jobId.trim()) return null;
    await this.ensure();
    const rows = await this.db
      .select()
      .from(agentMcpJobs)
      .where(
        and(
          eq(agentMcpJobs.id, jobId),
          eq(agentMcpJobs.receiptHash, trimmedHash),
        ),
      )
      .limit(1);
    return rows[0] ? mapJobRow(rows[0]) : null;
  }

  async listJobsForOwner(
    ownerLogin: string,
    opts?: { capability?: string; limit?: number },
  ): Promise<McpJobRecord[]> {
    const trimmedOwner = ownerLogin.trim();
    if (!trimmedOwner) return [];
    await this.ensure();
    const limit = clampListLimit(opts?.limit, defaultMcpConfig());
    const predicate = opts?.capability
      ? and(
          eq(agentMcpJobs.ownerLogin, trimmedOwner),
          eq(agentMcpJobs.capability, opts.capability),
        )
      : eq(agentMcpJobs.ownerLogin, trimmedOwner);
    const rows = await this.db
      .select()
      .from(agentMcpJobs)
      .where(predicate)
      .orderBy(desc(agentMcpJobs.createdAtMs))
      .limit(limit);
    return rows.map(mapJobRow);
  }

  async listJobsByReceiptHash(
    receiptHash: string,
    opts?: { capability?: string; limit?: number },
  ): Promise<McpJobRecord[]> {
    const trimmedHash = receiptHash.trim();
    if (!trimmedHash) return [];
    await this.ensure();
    const limit = clampListLimit(opts?.limit, defaultMcpConfig());
    const predicate = opts?.capability
      ? and(
          eq(agentMcpJobs.receiptHash, trimmedHash),
          eq(agentMcpJobs.capability, opts.capability),
        )
      : eq(agentMcpJobs.receiptHash, trimmedHash);
    const rows = await this.db
      .select()
      .from(agentMcpJobs)
      .where(predicate)
      .orderBy(desc(agentMcpJobs.createdAtMs))
      .limit(limit);
    return rows.map(mapJobRow);
  }
}

export function createD1McpStore(d1: AnyD1Database): D1McpStore {
  return new D1McpStore(createD1McpStoreDb(d1 as D1Database));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const padded = encoded
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(encoded.length / 4) * 4, "=");
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function importReceiptHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function mintScannerReceiptToken(input: {
  secret: string;
  receiptId?: string;
  jobId?: string;
  payer?: string;
  nowMs?: number;
  ttlSeconds?: number;
}): Promise<{
  token: string;
  receiptId: string;
  receiptHash: string;
  expiresAtMs: number;
}> {
  const secret = input.secret.trim();
  if (!secret) {
    throw new Error("mintScannerReceiptToken requires a non-empty signing secret");
  }
  const cfg = defaultMcpConfig();
  const nowMs = input.nowMs ?? Date.now();
  const ttlSeconds = input.ttlSeconds ?? cfg.scannerReceiptTtlSeconds;
  const expiresAtMs = nowMs + ttlSeconds * 1000;
  const receiptId = input.receiptId?.trim() || crypto.randomUUID();
  const payload: ScannerReceiptPayload = {
    v: 1,
    rid: receiptId,
    ...(input.jobId ? { jid: input.jobId } : {}),
    ...(input.payer ? { sub: input.payer } : {}),
    iat: nowMs,
    exp: expiresAtMs,
  };
  const payloadEncoded = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signingInput = `v1.${payloadEncoded}`;
  const key = await importReceiptHmacKey(secret);
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signingInput),
  );
  const sigEncoded = bytesToBase64Url(new Uint8Array(sigBuffer));
  const receiptHash = await sha256Hex(receiptId);
  return {
    token: `${signingInput}.${sigEncoded}`,
    receiptId,
    receiptHash,
    expiresAtMs,
  };
}

export async function verifyScannerReceiptToken(
  token: string,
  secret: string | undefined | null,
  nowMs: number = Date.now(),
): Promise<ScannerReceiptVerification> {
  const trimmedSecret = secret?.trim() ?? "";
  if (!trimmedSecret) {
    return { valid: false, reason: "missing_secret" };
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return { valid: false, reason: "malformed" };
  }
  const [, payloadEncoded, sigEncoded] = parts;
  const payloadBytes = base64UrlToBytes(payloadEncoded);
  const sigBytes = base64UrlToBytes(sigEncoded);
  if (!payloadBytes || !sigBytes) {
    return { valid: false, reason: "malformed" };
  }
  const key = await importReceiptHmacKey(trimmedSecret);
  const signingInput = new TextEncoder().encode(`v1.${payloadEncoded}`);
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes as BufferSource,
    signingInput as BufferSource,
  );
  if (!ok) {
    return { valid: false, reason: "bad_signature" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { valid: false, reason: "malformed" };
  }
  if (typeof parsed !== "object" || parsed === null) {
    return { valid: false, reason: "malformed" };
  }
  const p = parsed as Partial<ScannerReceiptPayload>;
  if (
    p.v !== 1 ||
    typeof p.rid !== "string" ||
    !p.rid.trim() ||
    typeof p.iat !== "number" ||
    !Number.isFinite(p.iat) ||
    typeof p.exp !== "number" ||
    !Number.isFinite(p.exp)
  ) {
    return { valid: false, reason: "malformed" };
  }
  if (p.exp <= nowMs) {
    return { valid: false, reason: "expired" };
  }
  const receiptHash = await sha256Hex(p.rid);
  return {
    valid: true,
    receiptId: p.rid,
    receiptHash,
    ...(typeof p.jid === "string" && p.jid ? { jobId: p.jid } : {}),
    ...(typeof p.sub === "string" && p.sub ? { payer: p.sub } : {}),
    issuedAtMs: p.iat,
    expiresAtMs: p.exp,
  };
}
