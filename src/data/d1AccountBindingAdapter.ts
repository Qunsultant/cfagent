/**
 * Issue #6874 — D1-resident account bindings + broker registry
 * (`account_bindings`, `account_binding_registries`, migration 0097).
 *
 * Clean-slate cutover with zero historical data migration (Ceos,
 * 2026-11-29): the D1 tables start from defaults — the default
 * registry and empty bindings — and the SessionQuota DO
 * `account_bindings` namespace is never read again.
 *
 * All D1 access for bindings/registry goes through this adapter
 * (Drizzle query builder over the data-layer schema). The service
 * and the route never touch the D1 binding or raw SQL; the
 * composition root (`createAccountBindingPorts.ts`) is the only
 * module that maps a Worker binding to this store.
 */
import { and, asc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { accountBindingRegistries, accountBindings } from "./drizzleSchema";
import type {
  AccountBinding,
  AccountBindingKey,
} from "../trading";

/** Drizzle D1 database object carrying the account-binding schema. */
export type AccountBindingDb = DrizzleD1Database<{
  accountBindings: typeof accountBindings;
  accountBindingRegistries: typeof accountBindingRegistries;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1AccountBindingDb(d1: D1Database): AccountBindingDb {
  return createDrizzleD1Db(d1, {
    schema: {
      accountBindings,
      accountBindingRegistries,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0097 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureAccountBindingSchema(
  db: AccountBindingDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toBinding(row: typeof accountBindings.$inferSelect): AccountBinding {
  return {
    broker: row.broker,
    mode: row.mode as AccountBinding["mode"],
    accountType: row.accountType,
    scope: row.scope as AccountBinding["scope"],
    accountId: row.accountId,
    ...(row.accountName ? { accountName: row.accountName } : {}),
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

function bindingSlotWhere(
  userLogin: string,
  key: AccountBindingKey,
): ReturnType<typeof and> {
  return and(
    eq(accountBindings.userLogin, userLogin),
    eq(accountBindings.broker, key.broker),
    eq(accountBindings.mode, key.mode),
    eq(accountBindings.accountType, key.accountType),
    eq(accountBindings.scope, key.scope),
  );
}

export class D1AccountBindingStore {
  constructor(private readonly db: AccountBindingDb) {}

  async listBindings(userLogin: string): Promise<AccountBinding[]> {
    const login = userLogin.trim().toLowerCase();
    if (!login) return [];
    const rows = await this.db
      .select()
      .from(accountBindings)
      .where(eq(accountBindings.userLogin, login))
      .orderBy(
        asc(accountBindings.broker),
        asc(accountBindings.mode),
        asc(accountBindings.accountType),
        asc(accountBindings.scope),
      );
    return rows.map(toBinding);
  }

  async upsertBinding(
    binding: AccountBinding,
    userLogin: string,
  ): Promise<void> {
    const login = userLogin.trim().toLowerCase();
    await this.db
      .insert(accountBindings)
      .values({
        userLogin: login,
        broker: binding.broker,
        mode: binding.mode,
        accountType: binding.accountType,
        scope: binding.scope,
        accountId: binding.accountId,
        accountName: binding.accountName ?? null,
        updatedAt: binding.updatedAt,
        updatedBy: binding.updatedBy,
      })
      .onConflictDoUpdate({
        target: [
          accountBindings.userLogin,
          accountBindings.broker,
          accountBindings.mode,
          accountBindings.accountType,
          accountBindings.scope,
        ],
        set: {
          accountId: binding.accountId,
          accountName: binding.accountName ?? null,
          updatedAt: binding.updatedAt,
          updatedBy: binding.updatedBy,
        },
      });
  }

  async removeBinding(
    userLogin: string,
    key: AccountBindingKey,
  ): Promise<boolean> {
    const login = userLogin.trim().toLowerCase();
    if (!login) return false;
    const existing = await this.db
      .select()
      .from(accountBindings)
      .where(bindingSlotWhere(login, key))
      .limit(1);
    if (existing.length === 0) return false;
    await this.db
      .delete(accountBindings)
      .where(bindingSlotWhere(login, key));
    return true;
  }

  async getRegistryJson(userLogin: string): Promise<string | null> {
    const login = userLogin.trim().toLowerCase();
    if (!login) return null;
    const rows = await this.db
      .select()
      .from(accountBindingRegistries)
      .where(eq(accountBindingRegistries.userLogin, login))
      .limit(1);
    return rows[0]?.registryJson ?? null;
  }

  async putRegistryJson(
    userLogin: string,
    registryJson: string,
    updatedBy: string,
  ): Promise<void> {
    const login = userLogin.trim().toLowerCase();
    const now = Date.now();
    await this.db
      .insert(accountBindingRegistries)
      .values({
        userLogin: login,
        registryJson,
        updatedAtMs: now,
        updatedBy,
      })
      .onConflictDoUpdate({
        target: accountBindingRegistries.userLogin,
        set: {
          registryJson,
          updatedAtMs: now,
          updatedBy,
        },
      });
  }
}

/** Build the account-binding store from a bound D1 client. */
export function createD1AccountBindingStore(
  d1: D1Database,
): D1AccountBindingStore {
  return new D1AccountBindingStore(createD1AccountBindingDb(d1));
}
