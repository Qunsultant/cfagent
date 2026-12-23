/**
 * Issue #7530 DO-exit — composition root for the Stock
 * Copilot store family (positions, activity, control,
 * learning memory) over D1 (AGENT_DB). A missing binding
 * fails closed; there is no Durable Object fallback. The
 * stores are async; construction executes nothing and D1
 * DDL runs pre-deploy.
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from
 * stockCopilotStorePorts.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import { D1StockCopilotPositionStore } from "@supra/kno";
import {
  D1StockCopilotActivityStore,
  D1StockCopilotControlStore,
  D1StockCopilotMemoryStore,
} from "@supra/kno";
import { InMemoryStockCopilotPositionStore } from "./inMemoryStockCopilotStoreAdapter";
import {
  InMemoryStockCopilotActivityStore,
  InMemoryStockCopilotControlStore,
  InMemoryStockCopilotMemoryStore,
} from "./inMemoryStockCopilotSurfaceAdapter";
import type {
  StockCopilotActivityPort,
  StockCopilotControlPort,
  StockCopilotMemoryPort,
  StockCopilotPositionPort,
} from "./stockCopilotStorePorts";

function requireDb(
  d1: D1Database | undefined | null,
  family: string,
): D1Database {
  if (!d1) {
    throw new BusinessError(
      `Stock Copilot ${family} storage requires the D1 AGENT_DB binding ` +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  return d1;
}

/** Compose the position store over the bound AGENT_DB. */
export function createStockCopilotPositionPort(
  d1: D1Database | undefined | null,
): D1StockCopilotPositionStore {
  return new D1StockCopilotPositionStore(requireDb(d1, "position"));
}

/** Compose the family's port over the in-memory adapter (tests). */
export function createInMemoryStockCopilotPositionPort(): StockCopilotPositionPort {
  return new InMemoryStockCopilotPositionStore();
}

/** Compose the cycle-activity store over the bound AGENT_DB. */
export function createStockCopilotActivityPort(
  d1: D1Database | undefined | null,
): D1StockCopilotActivityStore {
  return new D1StockCopilotActivityStore(requireDb(d1, "activity"));
}

/** Compose the activity port over the in-memory adapter (tests). */
export function createInMemoryStockCopilotActivityPort(): StockCopilotActivityPort {
  return new InMemoryStockCopilotActivityStore();
}

/** Compose the pause-control store over the bound AGENT_DB. */
export function createStockCopilotControlPort(
  d1: D1Database | undefined | null,
): D1StockCopilotControlStore {
  return new D1StockCopilotControlStore(requireDb(d1, "control"));
}

/** Compose the control port over the in-memory adapter (tests). */
export function createInMemoryStockCopilotControlPort(): StockCopilotControlPort {
  return new InMemoryStockCopilotControlStore();
}

/** Compose the learning-memory store over the bound AGENT_DB. */
export function createStockCopilotMemoryPort(
  d1: D1Database | undefined | null,
): D1StockCopilotMemoryStore {
  return new D1StockCopilotMemoryStore(requireDb(d1, "memory"));
}

/** Compose the learning-memory port over the in-memory adapter (tests). */
export function createInMemoryStockCopilotMemoryPort(): StockCopilotMemoryPort {
  return new InMemoryStockCopilotMemoryStore();
}
