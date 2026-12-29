/** Market-screen callback payload (#7614 split, owner SupraRes). */
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { ETradeEnvironment } from "../../supraexe/core/scheduledTokenRenewal";
export interface MarketScreenPayload {
    sector?: string;
    universe?: string;
    maxItems?: number;
    broadcast?: boolean;
    trigger?: JobRunTrigger;
    userLogin?: string;
    environment?: ETradeEnvironment;
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
    pushToSlack?: boolean;
    filters?: import("../../../types").StockScreenerFilter;
    /** Issue #1499 (#940-E): id of a stored preset, resolved at RUN time
     *  by the service (preset edits apply to future runs; the preset's
     *  criteria replace filters). Carried through the {...payload} spread
     *  below — including Trigger-Now dispatches of the same schedule. */
    presetId?: string;
    /** Issue #2908 (G1): the arming schedule's id, when the caller knows it — rides the canonical body (see run below). */
    scheduleId?: string;
    /** Issue #1007: data provider for the scheduled run (#5516: absent → the externalized default). */
    provider?: import("../../../trading").StockScreenProvider;
    /** Issue #3655: broker + data provider + mode recorded on the schedule
     *  at creation (server-stamped). Read for the run record only — the
     *  service re-resolves the live selections at run time. */
    brokerId?: string;
    dataProviderId?: string;
    mode?: "live" | "paper";
    /** Issue #3655 (effective mode): which resolver leg produced the mode — pin | selection | inference. */
    modeSource?: "pin" | "selection" | "inference";
    /** Consolidation C3 (#1277): stage-chain config from the schedule
     *  payload, forwarded to the service so the run's stage jobs are
     *  stamped at the follow-up bridge. */
    stageChain?: import("../../../types").StageChainConfig;
    /** Issue #1355: run this scheduled screen as sharded jobs
     *  (validated by marketScreenScheduleCriteriaSchema). */
    sharded?: boolean;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, carried through the {...payload} spread to
     *  ScheduledTasksService.autonomousMarketScreen. Absent fails
     *  closed to recurring at the tick. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
  }
