/**
 * Issue #3451 — the Stock Copilot's trading-mode selection: the ONE
 * broker and ONE mode in effect for a copilot cycle, resolved from
 * the platform's existing selection model (AOP — the selection lives
 * in the panel menu's stores, never in copilot-private state):
 *
 * - ACTIVE BROKER: the tenant's provider selection in the commercial
 *   store (data layer, #3233) — one `brokerId` per tenant, the same
 *   row the tenant settings surface reads and writes. Read through
 *   the composition root (createCommercialAdapter) via the port's
 *   presence-aware read (getTenantBrokerSelection): a stored value
 *   is the selection, exactly as stored. NO stored selection ⇒ the
 *   COPILOT's default broker, alpaca (owner rule on #3451: "by
 *   default — no selection made — it must be Alpaca in Paper mode";
 *   the paper half comes from the mode default below). That default
 *   is restated HERE, in the copilot's resolver: the shared store
 *   default is alpaca too since #3937 (applied by
 *   getTenantProviders), so the copilot's default agrees with the
 *   platform default and the manual broker routes read the same one.
 *   An unbound store
 *   (no AGENT_DB) or a FAILED read makes the selection UNRESOLVED —
 *   a failure is never mistaken for an absent selection, so the
 *   default never covers a store outage on a money path.
 * - ACTIVE MODE: the per-login stored trade environment (#2482's
 *   `etrade:environment` setting in the instance's own settings),
 *   read with trade semantics (#3382, resolveTradeEnvironmentFromSettings):
 *   the stored value wins; unset means TEST — live is an explicit
 *   act, never a deployment default. Mapped to paper/live through
 *   the broker catalog (#3232, tradingTypeFor).
 *
 * Both halves are server-side reads over stores that already exist;
 * this module adds no store of its own. Consumers: the copilot's
 * scheduled-task host (which mode the cycle runs) and the #3422
 * status route (which broker + mode the panel reports). Exactly one
 * broker and one mode are ever in effect: the resolution is a single
 * value, and the cycle fails closed on `resolved: false` rather than
 * guessing a mode for a money path.
 */

import { createCommercialAdapter } from "../data/createCommercialPorts";
import type { SettingsReader } from "../data/settingsReadPorts";
import type { CommercialStore } from "../data/commercialPorts";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { PROVIDER_DEFINITIONS } from "../supra/supratap/seeds/providers";
import type { TradingMode as TradingType } from "../config/modeSwitch";

function isBrokerId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    PROVIDER_DEFINITIONS.some((d) => d.id === value && d.executionAdapter && d.execution)
  );
}

function tradingTypeFor(broker: string, environment: TradingType): TradingType {
  const def = PROVIDER_DEFINITIONS.find((d) => d.id === broker);
  return def?.execution?.tradingTypeForEnvironment[environment] ?? environment;
}
import type { Env } from "../types";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  resolveTradeEnvironmentFromSettings,
  type BrokerEnvironment,
} from "../server/routes/handlers/brokerEnvironment";

/** The copilot's broker id: the platform the cycle would trade on. */
export const COPILOT_BROKER_ID = "alpaca";

/** One resolved selection: exactly one broker, exactly one mode. */
export interface CopilotTradingSelection {
  /** The tenant's active broker: the raw stored id (e.g. "alpaca"),
   *  or the copilot default (alpaca) when no selection is stored. */
  brokerId: string;
  /** The selected environment the mode was derived from. The host
   *  constructs the trading platform with this selection, so the
   *  platform's own credential/base resolution follows the mode. */
  environment: BrokerEnvironment;
  /** paper | live, per the broker catalog's mapping (#3232). */
  mode: TradingType;
}

export type CopilotSelectionResolution =
  | { resolved: true; selection: CopilotTradingSelection }
  | { resolved: false };

export interface CopilotSelectionReaders {
  env: Partial<Env>;
  /** The instance's settings reader (the #2482 store). Absent ⇒ the
   *  #3382 trade default (TEST) applies, exactly as on the manual
   *  trade routes. */
  readSettingRaw?: SettingsReader;
  /** Composition seam: when omitted, the commercial store is
   *  composed from env (null when AGENT_DB is unbound); tests and
   *  alternate hosts inject the store directly. */
  commercial?: CommercialStore | null;
}

/**
 * Resolve the active broker + mode. Fail-closed by construction:
 * any inability to read the broker selection returns
 * `{ resolved: false }` — the caller must refuse, never default a
 * money path to a guessed broker or mode. The one default that DOES
 * apply is the owner's stated rule for a successfully-read ABSENT
 * selection: no broker selection stored ⇒ the copilot's broker is
 * alpaca (COPILOT_BROKER_ID), with the mode default (TEST/paper)
 * coming from the trade-environment semantics below — together,
 * "Alpaca in Paper mode" for a tenant who has selected nothing.
 */
export async function resolveCopilotTradingSelection(
  readers: CopilotSelectionReaders,
): Promise<CopilotSelectionResolution> {
  const commercial =
    readers.commercial !== undefined
      ? readers.commercial
      : createCommercialAdapter(readers.env);
  if (!commercial) return { resolved: false };
  let brokerId: string;
  try {
    const storedBrokerId = await commercial.getTenantBrokerSelection(
      resolveIaaaTenant(readers.env),
    );
    brokerId = storedBrokerId ?? COPILOT_BROKER_ID;
  } catch {
    return { resolved: false };
  }
  let environment: BrokerEnvironment;
  const storedEnv =
    typeof readers.readSettingRaw === "function"
      ? await readers.readSettingRaw(BROKER_ENVIRONMENT_SETTING_KEY)
      : null;
  if (storedEnv === "paper" || storedEnv === "live") {
    environment = storedEnv;
  } else {
    // #3541/#3557: When no tenant environment is stored, align with externalized
    // copilot mode or deployment pin. An explicit STOCK_COPILOT_MODE ("paper" | "live")
    // takes precedence.
    const explicitCopilotMode = String(readers.env?.STOCK_COPILOT_MODE ?? "").trim().toLowerCase();
    if (explicitCopilotMode === "paper" || explicitCopilotMode === "live") {
      environment = explicitCopilotMode;
    } else {
      const explicitMode = String(readers.env?.ALPACA_TRADING_TYPE ?? "").trim().toLowerCase();
      if (explicitMode === "paper" || explicitMode === "live") {
        environment = explicitMode;
      } else {
        // #7577: resolveTradeEnvironmentFromSettings is sync, so it
        // receives a reader over the value already read (async) above
        // — passing the async reader itself would read as a Promise
        // and silently default every trade to paper.
        environment = resolveTradeEnvironmentFromSettings(
          () => storedEnv,
          readers.env,
        );
      }
    }
  }
  const mode = isBrokerId(brokerId) ? tradingTypeFor(brokerId, environment) : environment;
  return { resolved: true, selection: { brokerId, environment, mode } };
}
