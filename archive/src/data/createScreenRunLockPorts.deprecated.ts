/** @deprecated superseded-by: src/supra/suprares/ports/createScreenRunLockPorts.ts (#7665 residency slice 3; consumers import @supra/res; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7530 DO-exit — composition root for the screener's
 * run-lock family over D1 (AGENT_DB). A missing binding
 * fails closed; there is no Durable Object fallback.
 * Construction executes nothing; D1 DDL runs pre-deploy.
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from
 * screenRunLockPorts.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  resolveSchemaMigrationMode,
  schemaMigrationConfigErrorEvent,
  type SchemaMigrationMode,
} from "../config/schemaMigrationModes";
import { InMemoryScreenRunLock } from "./inMemoryScreenRunLockAdapter";
import { D1ScreenRunLock } from "@supra/rec";
import type { ScreenRunLockPort } from "./screenRunLockPorts";

import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/**
 * #1767 (parent #1717): composition options for the lock port.
 * Either pass a resolved mode directly, or pass the host's env
 * carrier and let the SCHEMA_MIGRATION_MODE resolver decide
 * (unset = legacy). An invalid env value fails closed to
 * legacy and is logged with the schema.config_error event
 * name on the env-constructed sink.
 */
export interface CreateScreenRunLockPortOptions {
  env?: { SCHEMA_MIGRATION_MODE?: unknown; OBSERVABILITY?: unknown };
  schemaMigrationMode?: SchemaMigrationMode;
}

/** Compose the in-memory lock port (test doubles). */
export function createInMemoryScreenRunLockPort(): ScreenRunLockPort {
  return new InMemoryScreenRunLock();
}

/**
 * #7530 DO-exit: async D1 lock root (AGENT_DB). Production
 * screen admission already moved to the D1 slot claim
 * (#5828); lock consumers compose here, never over DO
 * storage. A missing binding fails closed.
 */
export function createD1ScreenRunLockPort(
  db: D1Database | undefined | null,
  options: CreateScreenRunLockPortOptions = {},
): D1ScreenRunLock {
  if (!db) {
    throw new BusinessError(
      "Screen run lock storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  let mode: SchemaMigrationMode = options.schemaMigrationMode ?? "legacy";
  if (options.schemaMigrationMode === undefined && options.env !== undefined) {
    const resolved = resolveSchemaMigrationMode({
      env: options.env?.SCHEMA_MIGRATION_MODE,
    });
    if (resolved.invalid) {
      createStructuredLogger(createObservabilitySink(options.env), {
        component: "data/createScreenRunLockPorts",
      }).warn("createScreenRunLockPorts.schema_config_error", {
        message: `${schemaMigrationConfigErrorEvent()}: unrecognized SCHEMA_MIGRATION_MODE ${JSON.stringify(resolved.raw)} — failing closed to legacy`,
        rawValue: resolved.raw,
      });
    }
    mode = resolved.mode;
  }
  return new D1ScreenRunLock(db, { schemaMigrationMode: mode });
}
