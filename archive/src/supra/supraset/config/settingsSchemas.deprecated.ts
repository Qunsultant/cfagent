/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet generic managed-setting
 * schemas. One responsibility: the generic key/value contract.
 *
 * One schema per surface feeds BOTH the v2 Hono API (@hono/zod-openapi) and
 * the MCP tools (@hono/mcp), so the surfaces cannot drift (extraction rule 4).
 * Plain `zod` (the gateway/operations precedent).
 */
import { z } from "zod";

/** D1 mas_settings key shape: lowercase segments joined by : . _ - */
export const ManagedSettingKeySchema = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[a-z0-9][a-z0-9:._-]*$/);

export const ManagedSettingScopeSchema = z.enum(["global", "tenant", "login"]);

export const ManagedSettingSchema = z
  .object({
    key: ManagedSettingKeySchema,
    value: z.string(),
    updatedAt: z.string().datetime(),
    scope: ManagedSettingScopeSchema.optional(),
    scopeId: z.string().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.scope === "login"
        ? typeof v.scopeId === "string" && v.scopeId.length > 0
        : true,
    { message: "login-scoped settings require scopeId" },
  );
export type ManagedSetting = z.infer<typeof ManagedSettingSchema>;

/** Write shape for the generic managed-setting endpoint (global scope). */
export const ManagedSettingWriteSchema = z.object({
  key: ManagedSettingKeySchema,
  value: z.string(),
  scope: ManagedSettingScopeSchema.optional().default("global"),
  scopeId: z.string().optional(),
}).strict();
export type ManagedSettingWrite = z.infer<typeof ManagedSettingWriteSchema>;

/** Per-login key prefix (option b, #7577 — no new table; the D1
 *  mas_settings table has no login column, so the login is part of
 *  the key. The port enforces the prefix; a bare per-login key is
 *  never written). */
export const LOGIN_SCOPE_PREFIX = "login:";

/** A login that may appear in a scoped key (GitHub-login or email shape). */
export const LoginIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9@._+-]*$/);

export function scopedSettingsKey(login: string, key: string): string {
  return `${LOGIN_SCOPE_PREFIX}${login}:${key}`;
}

export function isLoginScopedKey(key: string): boolean {
  return key.startsWith(LOGIN_SCOPE_PREFIX);
}

/** supravia-SW-2 shared operation schemas (REST + MCP, one definition). */
export const SupraSetEmptyInputSchema = z.object({}).strict();
export const ManagedSettingKeyParamsSchema = z
  .object({ key: ManagedSettingKeySchema })
  .strict();
export const LoginParamsSchema = z.object({ login: LoginIdSchema }).strict();
export const SettingReadSchema = z
  .object({
    ok: z.literal(true),
    key: ManagedSettingKeySchema,
    value: z.string().nullable(),
  })
  .strict();
export const SettingWriteResponseSchema = z
  .object({
    ok: z.literal(true),
    key: ManagedSettingKeySchema,
    value: z.string(),
  })
  .strict();
