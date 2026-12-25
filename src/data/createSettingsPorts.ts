/**
 * Issue #7530 DO-exit — composition root for the settings
 * family (mas_settings) over D1 (AGENT_DB). A missing binding
 * fails closed; there is no Durable Object fallback. The
 * port is async (AsyncSettingsPort) plus the family's
 * ensureSchema, which is a no-op over D1 (DDL runs
 * pre-deploy). Construction executes nothing.
 *
 * Note: the D1 settings adapter stamps updated_at itself;
 * an explicit updatedAt argument is accepted for signature
 * compatibility with the former sync port and is not stored
 * verbatim (no reader reads it through this port).
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES only, never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createSettingsD1,
  createSettingsD1Db,
  type AsyncSettingsPort,
} from "./d1RetentionAdapters";
import { InMemorySettingsAdapter } from "./inMemoryOrmAdapters";
import type { SettingsPort } from "./settingsReadPorts";

/** The async settings port: AsyncSettingsPort + ensureSchema. */
export interface AsyncSettingsFamilyPort extends AsyncSettingsPort {
  set(key: string, value: string, updatedAt?: string): Promise<void>;
  ensureSchema(): Promise<void>;
}

/** Compose the settings port over the bound AGENT_DB. */
export function createSettingsPort(
  d1: D1Database | undefined | null,
): AsyncSettingsFamilyPort {
  if (!d1) {
    throw new BusinessError(
      "Settings storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  const port = createSettingsD1(createSettingsD1Db(d1));
  return {
    get: (key) => port.get(key),
    has: (key) => port.has(key),
    set: (key, value) => port.set(key, value),
    delete: (key) => port.delete(key),
    async ensureSchema(): Promise<void> {
      /* D1 DDL runs pre-deploy (#7530) */
    },
  };
}

/** Compose the in-memory settings port (test doubles). */
export function createInMemorySettingsPort(): SettingsPort {
  return new InMemorySettingsAdapter();
}
