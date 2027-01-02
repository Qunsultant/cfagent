/**
 * Issue #3539 (Pipeline J6, epic #3533) — deliver jobs: the
 * contract, the registry, the channel dispatch, and the
 * run/read/status service. The final hand-off of the
 * pipeline: a deliver job reads the PERSISTED generated
 * dataset its generate job produced (with its provenance —
 * generatedDatasetPorts), delivers each report over the
 * configured channels, and persists the per-channel outcomes
 * (deliveryDatasetPorts) so a failed channel retries
 * independently and a resumed run re-delivers only what did
 * not complete.
 *
 * Where the channels live (the J6 composition rule, surveyed
 * against the existing machinery — this module composes the
 * platform's transports behind their existing seams and
 * builds NO parallel sender):
 * - Slack: the unified screener Slack sender
 *   (screenerSlackDelivery.deliverScreenerToSlack — cfpay A2A
 *   first, direct Web API / incoming-webhook fallback; a
 *   requested file that cannot be posted fails the delivery,
 *   #1216). Configuration: SLACK_BOT_TOKEN / SLACK_WEBHOOK_URL
 *   / SLACK_CHANNEL_ID / SCREENER_SLACK_CHANNEL in env, plus
 *   this job's optional channel override.
 * - Email: the platform's transports in the screening
 *   delivery's order — cfpay A2A email (cfpayA2A) when
 *   configured, else the one EmailSender port (emailSenderPorts
 *   / cloudflareEmailSender — the only EMAIL.send caller,
 *   #1778), which this stage uses for attachment-carrying
 *   mail. The recipient is configuration (a per-job knob or
 *   step param), validated by validateEmailRecipient exactly
 *   like research dispatch, and NEVER guessed.
 * - Webhook: the outbound webhook service
 *   (tradingWebhooks.ETradeWebhookService.dispatchOutboundWebhook
 *   — HMAC-SHA256 signed, SSRF-guarded; it refuses to send at
 *   all when no signing secret is configured, and that honest
 *   refusal is recorded per channel, never papered over).
 *   The target URL is configuration; the signing secret is
 *   env-only (OUTBOUND_WEBHOOK_SECRET) and never appears in
 *   any record — records carry the target's host only.
 * - UX surfaces: the generated artifact IS the UX data path —
 *   the Data Providers panel renders the generated copy from
 *   its store, and the Reports view renders the canonical
 *   mas_reports copy the generate run's canonical leg stored
 *   (where a host wired it). The ux channel therefore
 *   delivers by VERIFIED READ-BACK: the run re-reads the
 *   persisted generated copy through the same store port the
 *   panel's surface view reads, and records which surfaces
 *   hold the report (panel always; Reports view exactly when
 *   the input's canonical leg stored/deduped a row — named
 *   in the record, never assumed).
 *
 * Senders are injected (the screeningDelivery #1162 pattern):
 * production wiring builds them from env via
 * createDeliverChannelSenders; tests supply spies. A failing
 * channel never blocks the others, and every outcome is
 * recorded per (report, channel) pair.
 *
 * Honesty rules (the platform's, carried from
 * #3530/#3536/#3537/#3538):
 * - A read NEVER fetches and a delivery NEVER regenerates:
 *   the input is resolved from the generated-dataset store by
 *   the producing generate job's id — exact lineage.
 * - A channel that cannot be attempted in this residency
 *   (transport unconfigured, no recipient configured, no
 *   webhook URL or signing secret) is recorded not_configured
 *   with its coded reason — never a fake delivered state, and
 *   excluded from the run's requested tally (the generate
 *   stage's not_wired discipline).
 * - A missing persisted input refuses BY NAME
 *   (DELIVER_INPUT_MISSING, fail-closed): the failed run is
 *   recorded on the delivery store and returned, never a
 *   silent empty success.
 * - Resume never double-delivers: before any send, the run
 *   consults the delivery store for pairs an earlier run over
 *   the SAME generated artifact already delivered; those are
 *   recorded already_delivered (the sender is not called) and
 *   only the rest are attempted — so the engine's retry /
 *   resume re-runs the step safely. Every send ALSO claims
 *   its (runId, destination) pair through the ONE suppressor
 *   module (src/supra/suprapub/core/suppression.ts,
 *   #3943) with an injected store — the screener's key
 *   space — so a re-run/replay with the same run id never
 *   re-sends even when the delivery dataset store cannot
 *   see the first run. A failed send releases its claim; a
 *   not-configured pair never claims; the ux channel is a
 *   read-back and never claims.
 *
 * Run outcomes are RETURNED, not thrown — the run record is
 * the job's state (the #3530 idiom). Only contract violations
 * throw (unknown job id — a caller bug; an unknown channel
 * name in configuration — a configuration bug).
 */
import { deliverScreenerToSlack } from "./screenerSlackDelivery";
import { ETradeWebhookService } from "./tradingWebhooks";
import { createDeliverySuppressor } from "../core/suppression";
import { deliveryDestinationFor } from "../core/destinations";
import { type AsyncDeliverySuppressor, type DeliverySuppressor } from "../ports/claimStorePorts";
import { type IndexId } from "../../../trading";
import { scrubFailureMessage, type DataProviderId } from "@supra/tap";
import type {
  GeneratedDatasetArtifact,
  GeneratedDatasetStore,
  GeneratedReportRecord,
} from "../../../data/generatedDatasetPorts";
import {
  receivedChannelCount,
  type DeliveryChannelRecord,
  type DeliveryDatasetArtifact,
  type DeliveryDatasetStore,
  type DeliveryReportRecord,
} from "../../../data/deliveryDatasetPorts";
import type { JobRunKind, JobRunTrigger } from "../../../data/jobRunRecordPorts";
import { normalizeJobRunKind, normalizeJobRunTrigger } from "../../../data/jobRunRecordPorts";
import { buildGenerateJobRegistry } from "@supra/doc";
import {
  cfpaySendEmail,
  cfpaySendEmailWithAttachments,
  getCfpayConfig,
} from "../../../services/cfpayA2A";
import { createEmailSender } from "./cloudflareEmailSender";
import { validateEmailRecipient } from "@supra/sec/throttle/webhookReplay";
import type { Env } from "../../../types";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  PUB_DELIVER_JOB_DEFAULTS,
  createSupraSetSettingsStore,
  readPubDeliverJobSettings,
  readSupraSetSettings,
} from "@supra/set";
import { MCP_GLOBAL_SCOPE_ID } from "../../../data/d1McpStore";
import { DELIVER_CHANNEL_IDS, type DeliverChannelId } from "../../suprareg/catalogue/index";

/** Module logger on the S2 structured-logging seam (#3515 S3 ratchet). */
export const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/deliverJobs",
});

/** Stable coded errors for deliver-job outcomes (externalized vocabulary). */
export const DELIVER_JOB_CODES = {
  jobNotFound: "DELIVER_JOB_NOT_FOUND",
  inputMissing: "DELIVER_INPUT_MISSING",
  channelUnknown: "DELIVER_CHANNEL_UNKNOWN",
  allChannelsFailed: "DELIVER_ALL_CHANNELS_FAILED",
} as const;
export type DeliverJobCode = (typeof DELIVER_JOB_CODES)[keyof typeof DELIVER_JOB_CODES];

/** Stable log event code for a failed deliver run (codes + counts only). */
export const DELIVER_JOB_RUN_FAILED = "deliver_job_run_failed";

/** Coded reasons on per-channel records (externalized vocabulary). */
export const DELIVER_GAP_CODES = {
  /** No Slack transport is configured in this residency
   *  (no cfpay A2A, no SLACK_BOT_TOKEN, no SLACK_WEBHOOK_URL). */
  slackTransportNotConfigured: "slack_transport_not_configured",
  /** No email transport is configured in this residency
   *  (no cfpay A2A, no EMAIL binding). */
  emailTransportNotConfigured: "email_transport_not_configured",
  /** The deliver job names the email channel but no recipient
   *  is configured — delivery never guesses a recipient. */
  emailRecipientNotConfigured: "email_recipient_not_configured",
  /** No webhook target URL is configured (job config or
   *  OUTBOUND_WEBHOOK_URL). */
  webhookUrlNotConfigured: "webhook_url_not_configured",
  /** No outbound webhook signing secret is configured
   *  (OUTBOUND_WEBHOOK_SECRET): the signed dispatch refuses
   *  to send unsigned, by its own rule (#123). */
  webhookSecretNotConfigured: "webhook_signing_secret_not_configured",
  /** A sender was attempted and returned/threw a failure. */
  channelSendFailed: "DELIVER_CHANNEL_SEND_FAILED",
  /** The UX read-back found no readable generated copy. */
  uxSurfaceUnavailable: "DELIVER_UX_SURFACE_UNAVAILABLE",
} as const;

export class DeliverJobError extends Error {
  readonly code: DeliverJobCode;
  constructor(code: DeliverJobCode, message: string) {
    super(message);
    this.name = "DeliverJobError";
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* The channel vocabulary                                              */
/* ------------------------------------------------------------------ */

/**
 * The delivery channels a deliver job may use — the platform's
 * channels, each behind its existing seam (see the header):
 * slack (the unified screener sender), email (cfpay / the
 * EmailSender port), webhook (the signed outbound dispatch),
 * ux (the platform's own surfaces, by verified read-back).
 */
export const DELIVER_CHANNELS = DELIVER_CHANNEL_IDS;
export type DeliverChannel = DeliverChannelId;

export const DELIVER_ALL_CHANNELS: readonly string[] = [...DELIVER_CHANNELS];

/** The default delivery configuration: every platform channel —
 *  a channel this residency cannot attempt records
 *  not_configured (named, visible), never a silent skip. */
export const DELIVER_DEFAULT_CHANNELS: readonly string[] = [...PUB_DELIVER_JOB_DEFAULTS.channels];

/** Validate a configured channel list; an unknown name is a
 *  configuration error, refused by name (never silently dropped). */
export function validateDeliverChannels(channels: readonly string[]): string[] {
  const out: string[] = [];
  for (const channel of channels) {
    if (!DELIVER_ALL_CHANNELS.includes(channel)) {
      throw new DeliverJobError(
        DELIVER_JOB_CODES.channelUnknown,
        `Unknown deliver channel "${channel}". Known channels: ${DELIVER_ALL_CHANNELS.join(", ")}.`,
      );
    }
    if (!out.includes(channel)) out.push(channel);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The channel senders (injected — the screeningDelivery pattern)      */
/* ------------------------------------------------------------------ */

/** One sender attempt's outcome. `unconfiguredReason` set ⇒ the
 *  channel could not be attempted (a configuration absence the
 *  service records as not_configured, not a send failure). */
export interface DeliverSenderResult {
  ok: boolean;
  error?: string;
  unconfiguredReason?: string;
  /** Non-secret target evidence for the record (the webhook
   *  target's host); other channels' targets are known to the
   *  service from configuration. */
  target?: string;
}

export interface DeliverChannelSenders {
  slack?: (input: {
    text: string;
    channel?: string;
    pdf?: { bytes: Uint8Array; fileName: string; title: string; comment: string };
  }) => Promise<DeliverSenderResult>;
  email?: (input: {
    to: string;
    subject: string;
    text: string;
    html: string;
    attachment?: { fileName: string; contentType: string; contentBase64: string };
  }) => Promise<DeliverSenderResult>;
  webhook?: (input: {
    event: string;
    data: Record<string, unknown>;
    url?: string;
  }) => Promise<DeliverSenderResult>;
}

/**
 * Production senders over the existing transports, built from
 * env (the createScreeningDeliverySenders precedent, transposed
 * to this stage's residencies — no tenant ORM context: a
 * pipeline run is a system run). A channel whose transport
 * cannot be attempted from this environment is ABSENT from
 * `senders` and named in `unconfiguredReasons`; the underlying
 * services still fail honestly per attempt (e.g. the signed
 * webhook refuses without its secret — the factory surfaces
 * that as the webhook sender's own unconfiguredReason so the
 * record is coded, not prose-matched).
 */
export function createDeliverChannelSenders(env: Record<string, unknown>): {
  senders: DeliverChannelSenders;
  unconfiguredReasons: Partial<Record<DeliverChannel, string>>;
} {
  const senders: DeliverChannelSenders = {};
  const unconfiguredReasons: Partial<Record<DeliverChannel, string>> = {};
  const cfpay = getCfpayConfig(env);

  // Slack: the unified screener sender (A2A first, direct
  // fallback) — attemptable when any of its transports exists.
  if (cfpay || env.SLACK_BOT_TOKEN || env.SLACK_WEBHOOK_URL) {
    senders.slack = async ({ text, channel, pdf }) => {
      const r = await deliverScreenerToSlack(env, {
        text,
        ...(channel ? { channel } : {}),
        ...(pdf ? { pdf } : {}),
      });
      return { ok: r.ok, ...(r.error ? { error: r.error } : {}) };
    };
  } else {
    unconfiguredReasons.slack = DELIVER_GAP_CODES.slackTransportNotConfigured;
  }

  // Email: cfpay A2A first (the screening order), the
  // EmailSender port for attachment-carrying mail and as the
  // fallback transport.
  const emailPort = createEmailSender(env as never);
  if (cfpay || emailPort) {
    senders.email = async ({ to, subject, text, html, attachment }) => {
      const check = validateEmailRecipient(
        to,
        env.EMAIL_TO_ALLOWED_DOMAINS as string | undefined,
      );
      if (!check.ok) return { ok: false, error: check.reason ?? "Recipient not allowed." };
      if (attachment && emailPort) {
        const sent = await emailPort.send({
          to,
          subject,
          html,
          text,
          attachments: [
            {
              fileName: attachment.fileName,
              contentType: attachment.contentType,
              contentBase64: attachment.contentBase64,
            },
          ],
        });
        return sent
          ? { ok: true }
          : { ok: false, error: "The EmailSender port reported a send failure." };
      }
      if (cfpay) {
        const r = attachment
          ? await cfpaySendEmailWithAttachments(cfpay, {
              to,
              subject,
              body: text,
              attachments: [
                {
                  filename: attachment.fileName,
                  contentB64: attachment.contentBase64,
                  contentType: attachment.contentType,
                },
              ],
            })
          : await cfpaySendEmail(cfpay, to, subject, text);
        if (r.ok) return { ok: true };
        if (!emailPort) return { ok: false, error: r.error ?? "cfpay email delivery failed." };
      }
      if (emailPort) {
        const sent = await emailPort.send({ to, subject, html, text });
        return sent
          ? { ok: true }
          : { ok: false, error: "The EmailSender port reported a send failure." };
      }
      return {
        ok: false,
        error: "No email transport completed the delivery.",
      };
    };
  } else {
    unconfiguredReasons.email = DELIVER_GAP_CODES.emailTransportNotConfigured;
  }

  // Webhook: the signed outbound dispatch. URL and secret are
  // resolved per attempt (job configuration first, env
  // fallback); their absence is a coded unconfiguredReason —
  // the dispatch itself is never attempted unsigned or
  // target-less.
  senders.webhook = async ({ event, data, url }) => {
    const target = url ?? (env.OUTBOUND_WEBHOOK_URL as string | undefined);
    if (!target) {
      return { ok: false, unconfiguredReason: DELIVER_GAP_CODES.webhookUrlNotConfigured };
    }
    if (!env.OUTBOUND_WEBHOOK_SECRET) {
      return { ok: false, unconfiguredReason: DELIVER_GAP_CODES.webhookSecretNotConfigured };
    }
    let host: string | undefined;
    try {
      host = new URL(target).host;
    } catch {
      host = undefined;
    }
    const service = new ETradeWebhookService(undefined, env as unknown as Env);
    const r = await service.dispatchOutboundWebhook(event, data, target);
    return r.success
      ? { ok: true, ...(host ? { target: host } : {}) }
      : { ok: false, error: r.error ?? `Webhook dispatch failed (status ${r.status ?? "n/a"}).` };
  };

  return { senders, unconfiguredReasons };
}

/* ------------------------------------------------------------------ */
/* The contract + registry                                             */
/* ------------------------------------------------------------------ */

/**
 * The deliver-job contract: the generate job whose persisted
 * dataset it consumes, the channels it delivers over (with
 * their configured targets), and its cadence/freshness knobs
 * (config-resolved, see buildDeliverJobRegistry — never
 * literals at call sites).
 */
export interface DeliverJobDefinition {
  id: string;
  /** The generate job whose persisted dataset is the input. */
  generateJobId: string;
  /** The analyze job upstream of the generate job. */
  analyzeJobId: string;
  /** The enrich job upstream of the analyze job. */
  enrichJobId: string;
  /** The feed job at the head of this job's lineage. */
  feedJobId: string;
  sourceId: DataProviderId;
  /** The dataset id within the source ("quotes"). */
  dataset: string;
  universe: { kind: "index"; index: IndexId; label: string };
  /** The channels this job delivers over by default (the
   *  pipeline definition's step params may override). */
  channels: readonly string[];
  /** Slack channel override; null ⇒ the sender's env default. */
  slackChannel: string | null;
  /** Email recipient; null ⇒ the email channel records
   *  not_configured (a recipient is never guessed). */
  emailTo: string | null;
  /** Webhook target URL; null ⇒ the dispatch's env fallback. */
  webhookUrl: string | null;
  /** Declared cadence — the scheduling slice's input. */
  cadenceMinutes: number;
  /** Age past which the stored delivery copy is labelled stale. */
  staleAfterMinutes: number;
}

/**
 * The deliver-job registry — the GenerateJobRegistry idiom
 * (unique ids, re-registering throws so provenance ids stay
 * unambiguous; explicit resolution failure, no silent fallback).
 */
export class DeliverJobRegistry {
  private jobs = new Map<string, DeliverJobDefinition>();

  register(job: DeliverJobDefinition): void {
    if (this.jobs.has(job.id)) {
      throw new Error(`Deliver job "${job.id}" is already registered.`);
    }
    this.jobs.set(job.id, job);
  }

  get(id: string): DeliverJobDefinition | undefined {
    return this.jobs.get(id);
  }

  list(): DeliverJobDefinition[] {
    return Array.from(this.jobs.values());
  }

  /** The deliver job consuming a generate job's dataset, if one is registered. */
  forGenerateJob(generateJobId: string): DeliverJobDefinition | undefined {
    return this.list().find((j) => j.generateJobId === generateJobId);
  }
}

/* ------------------------------------------------------------------ */
/* Cadence / freshness / channel knobs — config, not literals.         */
/* Resolution (#7885): SupraSet `pub` family > per-job env knob        */
/* (DELIVER_JOB_<JOB_ID>_CADENCE_MINUTES / _STALE_MINUTES /            */
/* _CHANNELS / _SLACK_CHANNEL / _EMAIL_TO / _WEBHOOK_URL) >            */
/* recorded default (PUB_DELIVER_JOB_DEFAULTS, one definition in       */
/* SupraSet). Destination defaults have no recorded default: absent    */
/* stays null (env fallback / not_configured), never invented.         */
/* ------------------------------------------------------------------ */

/** Stored `pub.*` values by canonical key (absent = unset). */
export type DeliverJobSettings = Record<string, string | undefined>;

function knobKey(jobId: string, suffix: string): string {
  return `DELIVER_JOB_${jobId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_${suffix}`;
}

function parseMinutes(raw: string | undefined): number | null {
  if (typeof raw !== "string") return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function resolveMinutesKnob(
  env: Record<string, string | undefined>,
  settings: DeliverJobSettings,
  jobId: string,
  suffix: string,
  settingKey: string,
  fallback: number,
): number {
  return (
    parseMinutes(settings[settingKey]) ?? parseMinutes(env[knobKey(jobId, suffix)]) ?? fallback
  );
}

function resolveStringKnob(
  env: Record<string, string | undefined>,
  settings: DeliverJobSettings,
  jobId: string,
  suffix: string,
  settingKey: string,
): string | null {
  const fromSettings = settings[settingKey];
  if (typeof fromSettings === "string" && fromSettings.trim()) {
    return fromSettings.trim();
  }
  const raw = env[knobKey(jobId, suffix)];
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function resolveChannelsKnob(
  env: Record<string, string | undefined>,
  settings: DeliverJobSettings,
  jobId: string,
): string[] {
  const fromSettings = settings["pub.deliverJob.channels"];
  const raw =
    typeof fromSettings === "string" && fromSettings.trim()
      ? fromSettings
      : env[knobKey(jobId, "CHANNELS")];
  if (typeof raw !== "string" || !raw.trim()) return [...DELIVER_DEFAULT_CHANNELS];
  return validateDeliverChannels(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/** Recorded defaults, derived from the one SupraSet definition. */
export const DELIVER_JOB_DEFAULTS = {
  cadenceMinutes: PUB_DELIVER_JOB_DEFAULTS.cadenceMinutes,
  staleAfterMinutes: PUB_DELIVER_JOB_DEFAULTS.staleAfterMinutes,
} as const;

/**
 * Read the SupraSet `pub` family for deliver-job resolution
 * (#7885). Deliver jobs are platform jobs, so the scope is the
 * global settings scope. No AGENT_DB or a read failure reads
 * as no settings (env/recorded-default resolution still
 * applies); the failure is logged, never silent, and never
 * fails a delivery.
 */
export async function readDeliverJobSettings(env: unknown): Promise<DeliverJobSettings> {
  const db = (env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
  if (!db) return {};
  try {
    const read = await readSupraSetSettings(
      createSupraSetSettingsStore(db as never),
      MCP_GLOBAL_SCOPE_ID,
      "pub",
    );
    return readPubDeliverJobSettings((key) => read.settings[key] ?? null);
  } catch (err) {
    structuredLog.warn("deliver_jobs.settings_read_failed", {
      message: "[deliverJobs] pub settings read failed — resolving env/recorded-default only",
      error: err instanceof Error ? err.message : String(err),
    });
    return {};
  }
}

/**
 * The built-in registry: one deliver job per generate job in
 * the J5 registry (which is one per analyze job, one per
 * enrich job, one per quotes feed job). The job id extends
 * the lineage: <feed job>-enrich-analyze-generate-deliver.
 */
export function buildDeliverJobRegistry(
  env: Record<string, string | undefined>,
  settings: DeliverJobSettings = {},
): DeliverJobRegistry {
  const generateRegistry = buildGenerateJobRegistry(env);
  const registry = new DeliverJobRegistry();
  for (const generate of generateRegistry.list()) {
    const id = `${generate.id}-deliver`;
    registry.register({
      id,
      generateJobId: generate.id,
      analyzeJobId: generate.analyzeJobId,
      enrichJobId: generate.enrichJobId,
      feedJobId: generate.feedJobId,
      sourceId: generate.sourceId,
      dataset: generate.dataset,
      universe: generate.universe,
      channels: resolveChannelsKnob(env, settings, id),
      slackChannel: resolveStringKnob(
        env,
        settings,
        id,
        "SLACK_CHANNEL",
        "pub.deliverJob.slackChannel",
      ),
      emailTo: resolveStringKnob(env, settings, id, "EMAIL_TO", "pub.deliverJob.emailTo"),
      webhookUrl: resolveStringKnob(env, settings, id, "WEBHOOK_URL", "pub.deliverJob.webhookUrl"),
      cadenceMinutes: resolveMinutesKnob(
        env,
        settings,
        id,
        "CADENCE_MINUTES",
        "pub.deliverJob.cadenceMinutes",
        DELIVER_JOB_DEFAULTS.cadenceMinutes,
      ),
      staleAfterMinutes: resolveMinutesKnob(
        env,
        settings,
        id,
        "STALE_MINUTES",
        "pub.deliverJob.staleAfterMinutes",
        DELIVER_JOB_DEFAULTS.staleAfterMinutes,
      ),
    });
  }
  return registry;
}

/* ------------------------------------------------------------------ */
/* The run                                                             */
/* ------------------------------------------------------------------ */

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/* ------------------------------------------------------------------ */
/* Status — what the UX renders (one source of truth: the store)       */
/* ------------------------------------------------------------------ */

export interface DeliverStatusView {
  jobId: string;
  generateJobId: string;
  analyzeJobId: string;
  enrichJobId: string;
  feedJobId: string;
  sourceId: DataProviderId;
  dataset: string;
  channels: string[];
  slackChannel: string | null;
  emailTo: string | null;
  webhookUrl: string | null;
  universeLabel: string;
  cadenceMinutes: number;
  staleAfterMinutes: number;
  state: "never-run" | "ready";
  lastRun: DeliveryDatasetArtifact["run"] | null;
  /** Recent run history, newest first. */
  history: DeliveryDatasetArtifact["run"][];
  snapshot: {
    artifactId: string;
    asOf: string;
    ageSeconds: number;
    /** Reports with at least one delivered channel. */
    reportsDelivered: number;
    /** Channel pairs whose delivery exists (incl. already-delivered). */
    channelsDelivered: number;
    stale: boolean;
    /** Lineage: the generated artifact + run this copy derives from. */
    inputArtifactId: string;
    inputRunId: string;
    inputAsOf: string;
    /** Per-report outcomes: each channel's status + target. */
    reports: Array<{
      kind: string;
      title: string;
      channels: Array<{
        channel: string;
        status: DeliveryChannelRecord["status"];
        target: string | null;
      }>;
    }>;
  } | null;
}

export async function buildDeliverStatus(
  store: DeliveryDatasetStore,
  def: DeliverJobDefinition,
  nowMs: number,
): Promise<DeliverStatusView> {
  const [latest, usable, runArtifacts] = await Promise.all([
    store.latest(def.id),
    store.latestUsable(def.id),
    store.listRuns(def.id, 5),
  ]);
  const base: DeliverStatusView = {
    jobId: def.id,
    generateJobId: def.generateJobId,
    analyzeJobId: def.analyzeJobId,
    enrichJobId: def.enrichJobId,
    feedJobId: def.feedJobId,
    sourceId: def.sourceId,
    dataset: def.dataset,
    channels: [...def.channels],
    slackChannel: def.slackChannel,
    emailTo: def.emailTo,
    webhookUrl: def.webhookUrl,
    universeLabel: def.universe.label,
    cadenceMinutes: def.cadenceMinutes,
    staleAfterMinutes: def.staleAfterMinutes,
    state: latest ? "ready" : "never-run",
    lastRun: latest?.run ?? null,
    history: runArtifacts.map((a) => a.run),
    snapshot: null,
  };
  if (!usable) return base;
  const asOfMs = Date.parse(usable.createdAt);
  const ageSeconds = Number.isNaN(asOfMs) ? 0 : Math.max(0, Math.floor((nowMs - asOfMs) / 1000));
  return {
    ...base,
    snapshot: {
      artifactId: usable.id,
      asOf: usable.createdAt,
      ageSeconds,
      reportsDelivered: usable.summary.reportsDelivered,
      channelsDelivered: receivedChannelCount(usable),
      stale: ageSeconds > def.staleAfterMinutes * 60,
      inputArtifactId: usable.inputArtifactId,
      inputRunId: usable.inputRunId,
      inputAsOf: usable.inputAsOf,
      reports: usable.reports.map((r) => ({
        kind: r.kind,
        title: r.title,
        channels: r.channels.map((c) => ({
          channel: c.channel,
          status: c.status,
          target: c.target,
        })),
      })),
    },
  };
}

export {
  type DeliverJobDeps,
  type RunDeliverJobOptions,
  type DeliverRunResult,
  deliverPairKey,
  runDeliverJob,
} from "./deliverJobRun";
