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
 *
 * The same definition file is the content catalogue for the v2
 * surface's coded failure text and its OpenAPI schema timeout
 * (#9096 successor): surfaces render these templates verbatim
 * with the exact status/detail substituted — no timeout literal
 * or error string lives in component code.
 */
import raw from "../../../../config/stock-screener-delivery.json";

export interface EquityScreenerDeliveryDefaults {
  /** Slack push selected by default on the v2 run form. */
  pushToSlack: boolean;
  /** PDF report generation selected by default on the v2 run form. */
  generatePdf: boolean;
}

/** Presets card content: every label/format/message externalized. */
export interface EquityScreenerPresetContent {
  emptyText: string;
  descriptions: Record<string, string>;
  assetClassLabels: Record<string, string>;
  scopeLabels: Record<string, string>;
  actions: {
    run: string;
    edit: string;
    clone: string;
    save: string;
    cancel: string;
  };
  runUnavailable: string;
  cloneNameSuffix: string;
  nameLabel: string;
  criteria: ReadonlyArray<{ key: string; label: string; format: string }>;
  messages: {
    cloneHttp: string;
    cloneNetwork: string;
    editHttp: string;
    editNetwork: string;
    cloned: string;
    edited: string;
    editedSystem: string;
  };
}

export interface EquityScreenerSurfaceContent {
  /** Bound on the generated-form schema (OpenAPI) request. */
  openApiTimeoutMs: number;
  /** Coded failure templates; {status}/{detail}/{seconds} substitute. */
  presets: EquityScreenerPresetContent;
  messages: {
    openApiTimeout: string;
    openApiHttp: string;
    openApiNetwork: string;
    presetsHttp: string;
    presetsNetwork: string;
  };
}

export const EQUITY_SCREENER_DELIVERY_DEFAULTS: EquityScreenerDeliveryDefaults =
  raw as EquityScreenerDeliveryDefaults;

export const EQUITY_SCREENER_SURFACE_CONTENT: EquityScreenerSurfaceContent =
  raw as EquityScreenerSurfaceContent;

/** Render one catalogue template with its exact values substituted. */
export function screenerSurfaceMessage(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}
