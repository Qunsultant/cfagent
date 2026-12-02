/**
 * D1-backed persistence seam for `{ broker, mode, accountType, accountId }`
 * bindings (issues #5094, #5110; moved from the SessionStore DO to D1
 * by #6874).
 *
 * All reads/writes go through the data layer — the D1 account-binding
 * store (`src/data/d1AccountBindingAdapter.ts`, reached only via the
 * composition root `src/data/createAccountBindingPorts.ts`) — so tenant
 * UX, chat, copilots, autopilot, and schedules share one source of
 * truth. The service never touches the D1 binding or raw SQL.
 *
 * Clean-slate cutover (#6874, Ceos 2026-11-29): the D1 tables start
 * from defaults — the default registry and empty bindings — and the
 * SessionStore DO `account_bindings` namespace is never read again.
 * No data migration exists; bound accounts are unbound until re-bound
 * once in Settings.
 */
import type { Env } from "../types";
import type { TradingMode } from "../config/modeSwitch";
import type { DatabaseORM } from "../orm";
import { ACCOUNT_BINDING_CONFIG, defaultAccountTypeForCallback } from "../config/accountBindings";
import { getAccountBindingStore } from "../data/createAccountBindingPorts";
import { codedMessage, getOutcome } from "../outcomes/outcomeAspects";
import {
  applyBrokerRegistryPatch,
  brokerSupports,
  buildDefaultBrokerAssetAccountRegistry,
  defaultTradingMode,
  isAccountBindingBroker,
  isBrokerId,
  isTradingType,
  normalizeAccountBindingScope,
  normalizeAccountType,
  resolveEffectiveAccountBinding,
  toAccountBindingTuple,
  TradingPlatformRegistry,
  validateAccountAgainstBroker,
  validateAccountBindingInput,
  type AccountBinding,
  type AccountBindingBroker,
  type AccountBindingKey,
  type AccountBindingResolution,
  type AccountBindingScope,
  type AccountBindingTuple,
  type AccountType,
  type BrokerAccountRecordLike,
  type BrokerAssetAccountRegistry,
  type BrokerAssetAccountRegistryPatch,
  type TradingType,
  type ValidateAccountAgainstBrokerInput,
  type ValidateAccountAgainstBrokerResult,
} from "../trading";

/**
 * The D1 account-binding store for this env, or null when AGENT_DB is
 * unbound. The composition root builds it (and ensures the schema,
 * memoized per binding); reads degrade, writes fail closed.
 */
async function getBindingStore(env: Env) {
  return getAccountBindingStore(env);
}

export async function getBrokerAssetAccountRegistry(
  env: Env,
  userLogin: string,
): Promise<BrokerAssetAccountRegistry> {
  const defaults = buildDefaultBrokerAssetAccountRegistry();
  if (!userLogin.trim()) return defaults;
  const store = await getBindingStore(env);
  if (!store) return defaults;
  const raw = await store.getRegistryJson(userLogin);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<BrokerAssetAccountRegistry> | null;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.brokers)) {
      return defaults;
    }
    return {
      brokers: parsed.brokers,
      assetTypes: Array.isArray(parsed.assetTypes) ? parsed.assetTypes : defaults.assetTypes,
      accountTypes: Array.isArray(parsed.accountTypes) ? parsed.accountTypes : defaults.accountTypes,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : defaults.updatedAt,
      updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : defaults.updatedBy,
    };
  } catch {
    return defaults;
  }
}

export async function updateBrokerAssetAccountRegistry(
  env: Env,
  userLogin: string,
  patch: BrokerAssetAccountRegistryPatch,
): Promise<{ readonly ok: true; readonly registry: BrokerAssetAccountRegistry } | { readonly ok: false; readonly error: string }> {
  const store = await getBindingStore(env);
  if (!store) {
    return {
      ok: false,
      error: "D1 database is not bound (AGENT_DB); cannot persist broker registry.",
    };
  }
  const current = await getBrokerAssetAccountRegistry(env, userLogin);
  const patched = applyBrokerRegistryPatch(current, patch, userLogin);
  if (!patched.ok) return patched;
  await store.putRegistryJson(userLogin, JSON.stringify(patched.registry), userLogin);
  return patched;
}

export async function listAccountBindings(env: Env, userLogin: string): Promise<AccountBinding[]> {
  if (!userLogin.trim()) return [];
  const store = await getBindingStore(env);
  if (!store) return [];
  return store.listBindings(userLogin);
}

export async function resolveUserAccountBinding(
  env: Env,
  userLogin: string,
  query: AccountBindingKey,
): Promise<AccountBindingResolution> {
  const bindings = await listAccountBindings(env, userLogin);
  return resolveEffectiveAccountBinding(bindings, query);
}

export async function upsertAccountBinding(
  env: Env,
  userLogin: string,
  input: {
    broker: unknown;
    mode: unknown;
    accountType?: unknown;
    scope?: unknown;
    accountId: unknown;
    accountName?: unknown;
  },
): Promise<{ readonly ok: true; readonly binding: AccountBinding } | { readonly ok: false; readonly error: string }> {
  const registry = await getBrokerAssetAccountRegistry(env, userLogin);
  const validated = validateAccountBindingInput({
    ...input,
    updatedBy: userLogin,
    registry,
  });
  if (!validated.ok) return validated;

  const store = await getBindingStore(env);
  if (!store) {
    return {
      ok: false,
      error: "D1 database is not bound (AGENT_DB); cannot persist account binding.",
    };
  }

  await store.upsertBinding(validated.binding, userLogin);
  return { ok: true, binding: validated.binding };
}

/**
 * Validates a proposed binding against actual accounts (if provided) and persists
 * the `{ broker, mode, accountType, accountId }` tuple in D1.
 */
export async function validateAndUpsertAccountBinding(
  env: Env,
  userLogin: string,
  input: {
    broker: unknown;
    mode: unknown;
    accountType?: unknown;
    scope?: unknown;
    accountId: unknown;
    accountName?: unknown;
    availableAccounts?: readonly BrokerAccountRecordLike[];
  },
): Promise<
  | { readonly ok: true; readonly binding: AccountBinding; readonly tuple: AccountBindingTuple }
  | { readonly ok: false; readonly code: string; readonly error: string }
> {
  const registry = await getBrokerAssetAccountRegistry(env, userLogin);
  if (Array.isArray(input.availableAccounts)) {
    const valRes = validateAccountAgainstBroker({
      broker: input.broker,
      mode: input.mode,
      accountType: input.accountType,
      scope: input.scope,
      accountId: input.accountId,
      accountName: input.accountName,
      availableAccounts: input.availableAccounts,
      registry,
      updatedBy: userLogin,
    });
    if (!valRes.ok) return valRes;

    const store = await getBindingStore(env);
    if (!store) {
      return {
        ok: false,
        code: "FAILURE_D1_UNBOUND",
        error: "D1 database is not bound (AGENT_DB); cannot persist account binding.",
      };
    }
    await store.upsertBinding(valRes.binding, userLogin);
    return { ok: true, binding: valRes.binding, tuple: valRes.tuple };
  }

  const upsertRes = await upsertAccountBinding(env, userLogin, input);
  if (!upsertRes.ok) {
    return {
      ok: false,
      code: ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing,
      error: upsertRes.error,
    };
  }
  return {
    ok: true,
    binding: upsertRes.binding,
    tuple: toAccountBindingTuple(upsertRes.binding),
  };
}

export interface ListBrokerAccountsDeps {
  /**
   * Issue #5101: injectable enumeration — production reads the broker's
   * platform; tests pass a stub so no live broker credentials are needed.
   * The default (absent) path is the only one production uses.
   */
  enumerate?: (input: {
    env: Env;
    userLogin: string;
    broker: string;
    mode: "paper" | "live";
    orm?: DatabaseORM;
  }) => Promise<readonly BrokerAccountRecordLike[]>;
}

export type ListBrokerAccountsForModeResult =
  | { readonly ok: true; readonly accounts: readonly BrokerAccountRecordLike[] }
  | { readonly ok: false; readonly code: string; readonly error: string };

/**
 * Issue #5101 (F4 of #5094; shared with B1 — do not duplicate): enumerate
 * the broker's accounts for the TARGET mode (paper or live),
 * through the broker's own platform (`TradingPlatformRegistry`), so a
 * `set` can be validated against real accounts instead of trusting a
 * model-supplied id. A broker the catalog does not know, a broker without
 * the `accounts` capability, an invalid mode, or any platform/read failure
 * refuses loud with `FAILURE_ACCOUNT_BINDING_MISSING` (the F3 fail-closed
 * code) — never an empty list, never a silent fallback. The returned
 * accounts carry FULL ids: callers that surface them (tool results,
 * prompts, NLQ answers) must mask them first.
 */
export async function listBrokerAccountsForMode(
  env: Env,
  userLogin: string,
  broker: unknown,
  mode: unknown,
  orm?: DatabaseORM,
  deps?: ListBrokerAccountsDeps,
): Promise<ListBrokerAccountsForModeResult> {
  const fail = (message: string): ListBrokerAccountsForModeResult => {
    const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
    return { ok: false, code, error: codedMessage(code, message) };
  };
  const rawBroker = typeof broker === "string" ? broker.trim().toLowerCase() : "";
  if (!rawBroker || !isBrokerId(rawBroker)) {
    return fail(`Unsupported broker "${String(broker ?? "")}": no account list can be enumerated for it.`);
  }
  if (!brokerSupports(rawBroker, "accounts")) {
    return fail(
      `Broker "${rawBroker}" does not expose an account list; a binding for it cannot be validated.`,
    );
  }
  const rawMode = typeof mode === "string" ? mode.trim().toLowerCase() : "";
  if (!isTradingType(rawMode)) {
    return fail(`Invalid trading mode "${String(mode ?? "")}"; expected "paper" or "live".`);
  }
  const environment: TradingMode = rawMode === "live" ? "live" : "paper";
  try {
    const accounts = deps?.enumerate
      ? await deps.enumerate({ env, userLogin, broker: rawBroker, mode: rawMode, orm })
      : await TradingPlatformRegistry.getPlatform(
          rawBroker,
          env,
          orm,
          userLogin,
          environment,
        ).getAccounts();
    return { ok: true, accounts };
  } catch (err) {
    return fail(
      `The broker's accounts for ${rawBroker} (${rawMode}) could not be read: ${
        err instanceof Error ? err.message : "unknown error"
      }.`,
    );
  }
}

/**
 * Resolves the tenant-level default account tuple { broker, mode, accountType, accountId }.
 */
export async function getTenantAccountBinding(
  env: Env,
  userLogin: string,
  query: {
    broker: AccountBindingBroker;
    mode: TradingType;
    accountType?: AccountType;
  },
): Promise<AccountBindingTuple | null> {
  const accountType = query.accountType ?? ACCOUNT_BINDING_CONFIG.defaultAccountType;
  const res = await resolveUserAccountBinding(env, userLogin, {
    broker: query.broker,
    mode: query.mode,
    accountType,
    scope: "tenant",
  });
  return res.found && res.binding ? toAccountBindingTuple(res.binding) : null;
}

/**
 * Resolves the effective account binding tuple across tenant and per-surface scopes.
 * Fails loud with `FAILURE_ACCOUNT_BINDING_MISSING` if unbound.
 */
export async function resolveExecutionAccountTuple(
  env: Env,
  userLogin: string,
  query: {
    broker: AccountBindingBroker;
    mode: TradingType;
    accountType?: AccountType;
    scope?: AccountBindingScope;
  },
): Promise<
  | {
      readonly found: true;
      readonly tuple: AccountBindingTuple;
      readonly binding: AccountBinding;
      readonly resolvedFromScope: AccountBindingScope;
    }
  | {
      readonly found: false;
      readonly tuple: null;
      readonly code: string;
      readonly error: string;
    }
> {
  const accountType = query.accountType ?? ACCOUNT_BINDING_CONFIG.defaultAccountType;
  const scope = normalizeAccountBindingScope(query.scope, "tenant");

  const res = await resolveUserAccountBinding(env, userLogin, {
    broker: query.broker,
    mode: query.mode,
    accountType,
    scope,
  });

  if (res.found && res.binding) {
    return {
      found: true,
      tuple: toAccountBindingTuple(res.binding),
      binding: res.binding,
      resolvedFromScope: res.resolvedFromScope ?? res.binding.scope,
    };
  }

  const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
  return {
    found: false,
    tuple: null,
    code,
    error: codedMessage(
      code,
      `No binding found for ${query.broker}:${query.mode}:${accountType}:${scope}. Silent fallback is disallowed.`,
    ),
  };
}

export async function removeAccountBinding(
  env: Env,
  userLogin: string,
  key: AccountBindingKey,
): Promise<boolean> {
  if (!userLogin.trim()) return false;
  const store = await getBindingStore(env);
  if (!store) return false;
  return store.removeBinding(userLogin, key);
}

export interface ExecutionAccountContext {
  readonly broker: AccountBindingBroker;
  readonly mode: TradingType;
  readonly accountType: AccountType;
  readonly accountId?: string;
  readonly accountName?: string;
  readonly scope: AccountBindingScope;
  readonly resolvedFromScope: AccountBindingScope | null;
  readonly source: "explicit" | "binding" | "unset";
  readonly tuple?: AccountBindingTuple;
}

export async function resolveExecutionAccountContext(
  env: Env,
  userLogin: string,
  input: {
    broker: string;
    mode: TradingType;
    accountType?: unknown;
    scope?: unknown;
    explicitAccountId?: unknown;
  },
): Promise<ExecutionAccountContext | null> {
  const registry = await getBrokerAssetAccountRegistry(env, userLogin);
  const normBroker = input.broker.trim().toLowerCase();
  if (!isAccountBindingBroker(normBroker, registry)) return null;

  const accountType =
    normalizeAccountType(input.accountType, registry) ?? ACCOUNT_BINDING_CONFIG.defaultAccountType;
  const scope = normalizeAccountBindingScope(input.scope, "copilot");

  const explicit =
    typeof input.explicitAccountId === "string" && input.explicitAccountId.trim()
      ? input.explicitAccountId.trim()
      : undefined;
  if (explicit) {
    return {
      broker: normBroker,
      mode: input.mode,
      accountType,
      accountId: explicit,
      scope,
      resolvedFromScope: null,
      source: "explicit",
      tuple: {
        broker: normBroker,
        mode: input.mode,
        accountType,
        accountId: explicit,
      },
    };
  }

  const resolved = await resolveUserAccountBinding(env, userLogin, {
    broker: normBroker,
    mode: input.mode,
    accountType,
    scope,
  });
  if (resolved.found && resolved.binding) {
    return {
      broker: normBroker,
      mode: input.mode,
      accountType,
      accountId: resolved.binding.accountId,
      accountName: resolved.binding.accountName,
      scope,
      resolvedFromScope: resolved.resolvedFromScope,
      source: "binding",
      tuple: toAccountBindingTuple(resolved.binding),
    };
  }

  return {
    broker: normBroker,
    mode: input.mode,
    accountType,
    scope,
    resolvedFromScope: null,
    source: "unset",
  };
}

export type ValidatedExecutionAccountContext =
  | { readonly ok: true; readonly context: ExecutionAccountContext }
  | {
      readonly ok: false;
      readonly code: string;
      readonly error: string;
      /** The outcome-catalog httpStatus for the code — never invented. */
      readonly status: number;
    };

/**
 * Issue #5100 (F3 of #5094) — the validated-resolution wrapper over
 * `resolveExecutionAccountContext`. Closes the two holes the B1 plan
 * flagged in the F1 primitive:
 *
 * - `source: "explicit"` — a body-supplied accountId is validated
 *   against the broker's enumerated accounts via
 *   `validateAccountAgainstBroker` (never accepted verbatim). Without
 *   an enumeration the resolution fails closed: an explicit id that
 *   cannot be validated is a refusal, not a pass-through.
 * - `source: "unset"` — an unbound resolution is a coded
 *   `FAILURE_ACCOUNT_BINDING_MISSING` refusal. No caller may receive
 *   an unset context and proceed.
 *
 * `resolveExecutionAccountContext` itself is unchanged (the F1 pin
 * `tests/account_binding_execution_5112.test.ts` asserts its shape);
 * every F3 call site uses this wrapper.
 */
export async function resolveValidatedExecutionAccountContext(
  env: Env,
  userLogin: string,
  input: {
    broker: string;
    mode: TradingType;
    accountType?: unknown;
    scope?: unknown;
    explicitAccountId?: unknown;
    /** The broker's enumerated accounts — required to validate an explicit accountId. */
    availableAccounts?: readonly BrokerAccountRecordLike[];
  },
): Promise<ValidatedExecutionAccountContext> {
  const fail = (code: string, error: string): ValidatedExecutionAccountContext => ({
    ok: false,
    code,
    error,
    status: getOutcome(code)?.httpStatus ?? 500,
  });
  const ctx = await resolveExecutionAccountContext(env, userLogin, input);
  if (!ctx) {
    const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
    return fail(
      code,
      codedMessage(
        code,
        `Unsupported broker "${input.broker}": no account binding can resolve for it.`,
      ),
    );
  }
  if (ctx.source === "unset") {
    const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
    return fail(
      code,
      codedMessage(
        code,
        `No binding found for ${ctx.broker}:${ctx.mode}:${ctx.accountType}:${ctx.scope}. Silent fallback is disallowed.`,
      ),
    );
  }
  if (ctx.source === "explicit") {
    if (!Array.isArray(input.availableAccounts)) {
      const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
      return fail(
        code,
        codedMessage(
          code,
          `Cannot validate explicit account "${ctx.accountId}" for ${ctx.broker}: the broker's enumerated accounts were not supplied.`,
        ),
      );
    }
    const registry = await getBrokerAssetAccountRegistry(env, userLogin);
    const valRes = validateAccountAgainstBroker({
      broker: ctx.broker,
      mode: ctx.mode,
      accountType: ctx.accountType,
      scope: ctx.scope,
      accountId: ctx.accountId,
      availableAccounts: input.availableAccounts,
      registry,
      updatedBy: userLogin,
    });
    if (!valRes.ok) return fail(valRes.code, valRes.error);
    return {
      ok: true,
      context: {
        ...ctx,
        accountName: valRes.account.accountName ?? ctx.accountName,
        tuple: valRes.tuple,
      },
    };
  }
  return { ok: true, context: ctx };
}

/**
 * Issue #6301 — resolve a schedule payload's missing binding pieces
 * from the ONE defaults home. The fire-time guard and the
 * blank-broker repair share this function so a blank payload resolves
 * the same way in both places instead of each carrying its own
 * fallback.
 *
 * - broker: a stamped, registered broker wins (an explicit selection
 *   is never overridden); a blank broker resolves through the one
 *   home (`resolveTenantBroker`: stored selection → vocabulary
 *   default). A present-but-unknown broker is returned as-is,
 *   never defaulted — it is a corrupt record, and the caller refuses
 *   it by name via `isBrokerId`.
 * - mode: a stamped mode wins; a blank mode resolves via
 *   `resolveScheduledEffectiveMode` (its `modeSource` rides along);
 *   when that cannot resolve (a broker without the inference leg
 *   and no TEST/PROD environment — mode is never guessed from a
 *   missing environment), the vocabulary default mode
 *   (`defaultTradingMode()`, paper) is the last leg and `modeSource`
 *   is left unset.
 * - accountType: a stamped value wins; a blank one resolves to the
 *   callback's class default (`defaultAccountTypeForCallback`).
 *
 * The resolvers are imported LAZILY, never statically: tenantProviders
 * and scheduledEffectiveMode sit on the trading-barrel load cycle, and
 * a static import here would bind them before a test's vi.mock of the
 * barrel (see scheduledBrokerGuard.ts). Dynamic import resolves
 * through the installed module registry — the mock in tests, the real
 * reader in production. The accountId is deliberately NOT resolved
 * here: it needs the validated-account resolution
 * (`resolveValidatedExecutionAccountContext`, which fails closed when
 * no binding exists), and the callers invoke that themselves.
 */
export interface ScheduleBindingDefaults {
  /** The effective broker: stamped-valid, or the one-home default. A present-but-unknown broker is returned as-is (never defaulted); the caller refuses it by name via `isBrokerId`. */
  brokerId: string;
  /** The effective mode: stamped, resolver-produced, or the vocabulary default. */
  mode: "live" | "paper";
  /** Which resolver leg produced the mode; unset when the vocabulary default did. */
  modeSource?: "pin" | "selection" | "inference";
  /** The effective account type: stamped, or the callback's class default. */
  accountType: string;
}

export async function resolveScheduleBindingDefaults(args: {
  env: Env;
  brokerId?: unknown;
  mode?: unknown;
  accountType?: unknown;
  environment?: unknown;
  /** The firing callback — selects the callback's asset-class default. */
  callback?: string;
}): Promise<ScheduleBindingDefaults> {
  const rawBroker = typeof args.brokerId === "string" ? args.brokerId : "";
  const rawMode = args.mode === "live" || args.mode === "paper" ? args.mode : undefined;
  const rawAccountType = typeof args.accountType === "string" ? args.accountType : "";
  const environment: TradingMode | undefined =
    args.environment === "paper" || args.environment === "live" ? args.environment : undefined;
  let brokerId: string;
  if (rawBroker) {
    // A stamped broker is returned as-is — valid or not. The caller
    // refuses an unknown one by name (isBrokerId); defaulting it
    // would launder a corrupt record into a run on another broker.
    brokerId = rawBroker;
  } else {
    const { resolveTenantBroker } = await import("./tenantProviders");
    brokerId = await resolveTenantBroker(args.env);
  }
  let mode: "live" | "paper";
  let modeSource: "pin" | "selection" | "inference" | undefined;
  if (rawMode) {
    mode = rawMode;
  } else {
    const { resolveScheduledEffectiveMode } = await import("./scheduledEffectiveMode");
    const effective = await resolveScheduledEffectiveMode({
      env: args.env,
      brokerId,
      environment,
    });
    if (effective) {
      mode = effective.mode;
      modeSource = effective.modeSource;
    } else {
      mode = defaultTradingMode();
    }
  }
  return {
    brokerId,
    mode,
    ...(modeSource ? { modeSource } : {}),
    accountType: rawAccountType || defaultAccountTypeForCallback(args.callback ?? ""),
  };
}

export function accountBindingAuditFields(ctx: ExecutionAccountContext | null): Record<string, unknown> {
  if (!ctx) return {};
  return {
    broker: ctx.broker,
    mode: ctx.mode,
    accountType: ctx.accountType,
    ...(ctx.accountId ? { accountId: ctx.accountId } : {}),
    bindingScope: ctx.scope,
    bindingSource: ctx.source,
  };
}
