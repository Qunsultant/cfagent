/**
 * #7577 (Thin Orchestrator slice 3, #7456) — the settings-change
 * subscriber. One responsibility: react to a settings-change
 * notification by re-resolving the effective copilot selection.
 *
 * Moved off the OrchestratorAgent's onWebhook handler (#3471). The
 * event is a NOTIFICATION, not data: its payload carries only the
 * fact of a change (kind, login, changedAt). On a settings event
 * this subscriber:
 *
 * 1. Acts only for the OWN login — the caller passes the login it
 *    serves; an event naming another login is ignored with a log.
 *    (The old handler read the login from the screener execution
 *    context; the subscriber takes it as an argument — no Agent
 *    context is consulted.)
 * 2. RE-RESOLVES the effective selection through the #3451 resolver
 *    over the D1 login-scoped settings reader — the stores stay
 *    authoritative, so even a verified-but-wrong event can only
 *    cause a re-read. An unresolved resolution holds nothing and
 *    records nothing (the status route and the cycle name that
 *    state themselves).
 * 3. Compares with the selection HELD in D1 (login-prefixed
 *    `stock_copilot:held_selection`). No held baseline ⇒ this
 *    notification establishes it with NO activity record — nothing
 *    demonstrably changed against a held truth. A real change ⇒ a
 *    "selection changed" entry in the D1 activity feed (old → new,
 *    source: notified), an audit event, and the held write.
 *    No change ⇒ silence.
 *
 * Known trade-off (recorded on #7577): the Agent-state websocket
 * broadcast leg is lost — no DO state write pushes the new
 * selection to connected clients. The status route and the cycle
 * remain the source of truth for the current selection.
 *
 * Never throws for payload/identity/resolution problems — those
 * are logged and ignored (a retry could not fix any of them, and
 * the observe floor owns convergence).
 */
import type { CommercialStore } from "../../../../data/commercialPorts";
import type { Env } from "../../../../types";
import {
  appendStockCopilotActivityD1,
  type StockCopilotActivityD1Db,
} from "../../../../data/d1StockCopilotActivityAdapter";
import { createStructuredLogger } from "../../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../../observability/createObservabilityPorts";
import {
  HELD_COPILOT_SELECTION_KEY,
  HeldCopilotSelectionSchema,
  SettingsChangeNotificationSchema,
  type HeldCopilotSelection,
  type SettingsChangeNotification,
} from "../../config/notificationSchemas";
import {
  loginSettingsPort,
  type AsyncSettingsPort,
} from "../settings/settingsPort";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/settingsWebhook",
});

export interface SettingsChangeSubscriberDeps {
  /** The bound environment (AGENT_DB for the D1 reads; the resolver
   *  composes the commercial store from it when `commercial` is omitted). */
  env: Env;
  /** The login this subscriber serves — the event must name it. */
  login: string;
  /** The global D1 settings port (login-scoped inside). */
  settings: AsyncSettingsPort;
  /** The D1 activity database (the selection_changed record lands here). */
  activityDb: StockCopilotActivityD1Db;
  /** Composition seam: when omitted, the resolver composes the
   *  commercial store from env; tests inject the store directly. */
  commercial?: CommercialStore | null;
  /** Audit funnel (optional: read-only hosts omit it). */
  audit?: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * The feed label for a selection: `<broker> · <environment>` — the same
 * label shape the old onWebhook handler wrote (#3471), so the activity
 * feed's display contract is unchanged by the move.
 */
function selectionLabel(selection: {
  brokerId: string;
  mode: string;
}): string {
  return `${selection.brokerId} · ${selection.mode}`;
}

function sameSelection(
  a: { brokerId: string; environment: string; mode: string },
  b: { brokerId: string; environment: string; mode: string },
): boolean {
  return (
    a.brokerId === b.brokerId &&
    a.environment === b.environment &&
    a.mode === b.mode
  );
}

/** Read the held selection out of D1, or null when none (or an
 *  unrecognisable shape) is held. */
export async function readHeldCopilotSelectionD1(
  settings: AsyncSettingsPort,
  login: string,
): Promise<HeldCopilotSelection | null> {
  const raw = await loginSettingsPort(settings, login)
    .get(HELD_COPILOT_SELECTION_KEY)
    .catch(() => null);
  if (raw === null) return null;
  try {
    const parsed = HeldCopilotSelectionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Write the held selection to D1 (login-prefixed key). */
export async function writeHeldCopilotSelectionD1(
  settings: AsyncSettingsPort,
  login: string,
  held: HeldCopilotSelection,
): Promise<void> {
  await loginSettingsPort(settings, login).set(
    HELD_COPILOT_SELECTION_KEY,
    JSON.stringify(held),
  );
}

export async function handleSettingsChangeNotification(
  deps: SettingsChangeSubscriberDeps,
  notification: SettingsChangeNotification,
): Promise<void> {
  const parsed = SettingsChangeNotificationSchema.safeParse(notification);
  if (!parsed.success) {
    structuredLog.warn("settingsWebhook.malformed_payload_ignored", {
      message:
        "[SettingsWebhook] ignoring a settings delivery with a malformed payload " +
        "(expected { kind, login, changedAt })",
    });
    return;
  }
  const { kind, login, changedAt } = parsed.data;
  if (login !== deps.login) {
    structuredLog.warn("settingsWebhook.foreign_login_ignored", {
      message:
        `[SettingsWebhook] ignoring a settings delivery for login "${login}" ` +
        `on the subscriber for "${deps.login}" — a subscriber acts only on its own selection`,
      login,
      ownLogin: deps.login,
    });
    return;
  }

  // The resolver's reader is the D1 login-scoped reader (async —
  // the (e) conversion; the resolver awaits it).
  const readSettingRaw = async (key: string): Promise<string | null> =>
    loginSettingsPort(deps.settings, deps.login)
      .get(key)
      .catch(() => null);
  // Dynamic import: the copilot trading-mode graph reaches the job
  // pipeline config, which imports this capability through the
  // @supra/set barrel — a static import would cycle at load time.
  const { resolveCopilotTradingSelection } = await import(
    "../../../../agents/copilotTradingMode"
  );
  const resolution = await resolveCopilotTradingSelection({
    env: deps.env,
    readSettingRaw,
    commercial: deps.commercial,
  });
  if (!resolution.resolved) {
    structuredLog.warn("settingsWebhook.selection_reresolve_failed", {
      message:
        `[SettingsWebhook] settings change for "${deps.login}" could not be re-resolved ` +
        "(the broker store is unreadable) — nothing held, nothing recorded; " +
        "the status route and the next cycle name the unresolved state",
      login: deps.login,
    });
    return;
  }
  const selection = resolution.selection;
  const held = await readHeldCopilotSelectionD1(deps.settings, deps.login);
  if (held && sameSelection(held, selection)) return;

  if (held) {
    // A real change against the held truth: feed entry first
    // (display-grade — a failed append is logged, never allowed
    // to cost the held update), then the audit annotation.
    try {
      await appendStockCopilotActivityD1(deps.activityDb, {
        id: crypto.randomUUID(),
        userLogin: deps.login,
        cycleAt: changedAt,
        outcome: "selection_changed",
        entries: [],
        exits: [],
        detail:
          `${selectionLabel(held)} → ${selectionLabel(selection)} ` +
          "(source: notified)",
      });
    } catch (err) {
      structuredLog.warn(
        "settingsWebhook.selection_changed_activity_write_failed",
        {
          message:
            "[SettingsWebhook] the selection-changed activity entry could not be written",
          error: err instanceof Error ? err.message : String(err),
        },
      );
    }
    try {
      deps.audit?.("stock_copilot.selection_changed", "orchestrator", {
        userLogin: deps.login,
        kind,
        from: {
          brokerId: held.brokerId,
          environment: held.environment,
          mode: held.mode,
        },
        to: {
          brokerId: selection.brokerId,
          environment: selection.environment,
          mode: selection.mode,
        },
      });
    } catch {
      // Audit is an annotation here, never a control.
    }
  }

  const nextHeld: HeldCopilotSelection = {
    brokerId: selection.brokerId,
    environment: selection.environment,
    mode: selection.mode,
    source: "notified",
    updatedAt: changedAt,
  };
  await writeHeldCopilotSelectionD1(deps.settings, deps.login, nextHeld);
}
