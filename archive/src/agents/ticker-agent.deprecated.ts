/**
 * superseded-by: src/services/unifiedScheduleManagement.ts
 *
 * DEPRECATED — TickerAgent DO retired under #8143 (2026-12-23, #CAIO-quns).
 * Successor: ticker-push record control is D1-direct through the shared
 * helpers in src/services/unifiedScheduleManagement.ts (readTickerPushRecord /
 * pauseTickerPush / resumeTickerPush / setTickerPushInterval) consumed by
 * src/supra/supratik/gateway/schedulesHandler.ts; the quotes WebSocket is the
 * Worker accept in src/services/marketStream.ts. Wrangler binding
 * TICKER_AGENT removed; migration v20 deleted_classes: ["TickerAgent"].
 * Frozen archive copy — never imported, never built.
 *
 * @deprecated Superseded by D1-direct record helpers + Worker WS accept.
 */
/**
 * Issue #2230 — market quotes ticker as a PortThink agent.
 *
 * Issue #6935 slice 2 — this agent no longer owns the socket. The
 * quotes WebSocket (`/api/market/quotes/ws`, plus the
 * `/api/market-data/` and `/api/foss/` aliases) is served once, in the
 * Worker, by `handleMarketQuotesWebSocket` (`src/services/marketStream.ts`)
 * behind `acceptMarketQuotesWebSocket`; `server.ts` routes the upgrade
 * there directly. The WS loop that lived here (the connection
 * lifecycle, the message handling, the tick push, and the SDK arming)
 * is REMOVED — a second implementation is drift (docs/supra/ §1).
 * The three agent-era behaviors folded into the shared
 * implementation: the #6503 G3 pause gate (a cycle reads the D1 record
 * and pushes nothing while paused), the #4237 record stamp (a
 * completed push stamps `{armed: true, lastPushAt}`), and the #2443
 * idle discipline (the timer follows listener presence; a cycle with
 * zero subscriptions is a no-op before any D1 read).
 *
 * What this agent still owns: the ticker-push RECORD — the one D1 row
 * (`ticker-push`, #4237) behind the Schedules home. Its record-only
 * RPCs (`getTickerPushRecord`, `pauseTickerPush`, `resumeTickerPush`,
 * `setTickerPushInterval`) delegate to the shared helpers in
 * `unifiedScheduleManagement.ts`; the agent holds no record logic and
 * no socket. The `TICKER_AGENT` wrangler binding stays (D14/D15): the
 * Schedules routes reach these RPCs through it, and the record's
 * callback label stays the same value (`TICKER_PUSH_CALLBACK`).
 *
 * `onStart` is an explicit no-op: the base Think `onStart` (chat
 * session bootstrap) must NOT run — the ticker runs no turns — and
 * there is no schedule left to reconcile on start.
 *
 * Auth surface preserved: the ticker endpoint has no auth and no
 * audit (M10). It is therefore NOT routed through `routeAgentRequest`
 * `onBeforeConnect` (which 401s unauthenticated callers — that would
 * break the public landing page tape). The Worker accepts the upgrade
 * directly; no agent instance is addressed for the socket at all.
 */
import type { Env } from "../types";
import { PortThink } from "../actors/thinkAdapter";
import type { UnifiedScheduleRecord } from "@supra/tik";
import {
  readTickerPushRecord,
  saveTickerPushRecord,
  tickerPushRecordStore,
} from "../services/unifiedScheduleManagement";
import { resolveTickerPushIntervalSeconds } from "./tickerAgentName";

/**
 * Issue #4352 — the floor for an operator-set cadence. A tick faster than
 * this would push quotes faster than the deployment's own default poll and
 * multiply the broker calls a connected UI makes; the refusal names the floor.
 */
export const TICKER_PUSH_MIN_INTERVAL_SECONDS = 5;

export {
  TICKER_INSTANCE_NAME,
  TICKER_PUSH_STALE_AFTER_INTERVALS,
  resolveTickerPushStaleAfterIntervals,
  TICKER_PUSH_CALLBACK,
} from "./tickerAgentName";

export class TickerAgent extends PortThink {
  /**
   * Issue #6935 slice 2 — the base Think `onStart` (chat session
   * bootstrap) must NOT run: the ticker runs no turns. And there is
   * no schedule left to reconcile on start — the WS loop lives in the
   * Worker (`handleMarketQuotesWebSocket`), which arms its timer on
   * connect and clears it on close. Deliberately a no-op.
   */
  override async onStart(): Promise<void> {
    // No-op by design (see the header): no turns, no schedule.
  }

  /** The one ticker-push record's D1 store, or null when AGENT_DB is unbound. Never throws. */
  private tickerPushStore() {
    return tickerPushRecordStore((this as unknown as { env?: Env }).env);
  }

  /**
   * Issue #4352 — the feed is schedulable like any other job: the operator
   * pauses it (the pause survives every start and every connection), resumes
   * it, and sets its cadence. The three RPC methods below are the only write
   * surface; each records the fact on the one ticker-push record, through
   * the shared helpers — one write each, best-effort, never throwing.
   * There is no schedule to cancel or re-arm anymore: the Worker's timer
   * chain reads the record every cycle, so a pause / resume / cadence
   * write applies within ≤2 cycles.
   */
  async pauseTickerPush(): Promise<{ ok: true }> {
    await saveTickerPushRecord(
      this.tickerPushStore(),
      { armed: false, paused: true },
      new Date().toISOString(),
      resolveTickerPushIntervalSeconds((this as unknown as { env?: Env }).env),
    );
    return { ok: true };
  }

  async resumeTickerPush(): Promise<{ ok: true }> {
    // Issue #6935 slice 2 (E8): one write, `{armed: true, paused: false}`.
    // With no listeners and no alarm, nothing later clears `armed: true`
    // — the settled state is armed:true with a stale lastPushAt (reads
    // "stale", not "idle") until a connection closes and its disarm stamp
    // lands. Self-heals on the next close; invisible while a client is
    // connected (cycles re-stamp `armed: true` with a fresh lastPushAt).
    await saveTickerPushRecord(
      this.tickerPushStore(),
      { armed: true, paused: false },
      new Date().toISOString(),
      resolveTickerPushIntervalSeconds((this as unknown as { env?: Env }).env),
    );
    return { ok: true };
  }

  async setTickerPushInterval(
    intervalSeconds: number,
  ): Promise<{ ok: true; intervalSeconds: number }> {
    const value = Number(intervalSeconds);
    if (!Number.isFinite(value) || value < TICKER_PUSH_MIN_INTERVAL_SECONDS) {
      throw new Error(
        `The ticker push interval must be at least ${TICKER_PUSH_MIN_INTERVAL_SECONDS} seconds.`,
      );
    }
    const rounded = Math.round(value);
    // One write: the Worker's timeout chain picks the new cadence up
    // within ≤2 cycles; no re-arm exists anymore.
    await saveTickerPushRecord(
      this.tickerPushStore(),
      { armed: true, intervalSeconds: rounded },
      new Date().toISOString(),
      resolveTickerPushIntervalSeconds((this as unknown as { env?: Env }).env),
    );
    return { ok: true, intervalSeconds: rounded };
  }

  /**
   * The ticker-push record for the Schedules home list route's RPC
   * read (issue #4237). Null when the feed was never armed or this
   * host has no store — never throws, so the list degrades to
   * omitting the row.
   */
  async getTickerPushRecord(): Promise<UnifiedScheduleRecord | null> {
    return readTickerPushRecord(this.tickerPushStore());
  }
}
