/**
 * Issue #8018 — Equity Screener delivery defaults, externalized.
 *
 * The one default selection the v2 run form starts from lives in
 * `config/stock-screener-delivery.json`; no surface hardcodes a
 * delivery literal (the Fluent page previously sent
 * pushToSlack:false / generatePdf:false, silently opting every
 * run out of delivery and report artifacts). Values align with
 * the server manual-delivery policy defaults (SupraSet
 * pipelinePolicy delivery slack/email on, #6761): the UX
 * selection rides the request envelope, and the server still
 * resolves envelope > settings > env > policy default, recording
 * a coded skip reason when no channel is deliverable.
 */
import raw from "../../../../config/stock-screener-delivery.json";

export interface EquityScreenerDeliveryDefaults {
  /** Slack push selected by default on the v2 run form. */
  pushToSlack: boolean;
  /** PDF report generation selected by default on the v2 run form. */
  generatePdf: boolean;
}

export const EQUITY_SCREENER_DELIVERY_DEFAULTS: EquityScreenerDeliveryDefaults =
  raw as EquityScreenerDeliveryDefaults;
