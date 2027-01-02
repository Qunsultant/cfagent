/** Deliver-job execution (split from deliverJobs.ts, #8446). */
import {
  DeliverJobError,
  DeliverJobRegistry,
  DELIVER_JOB_CODES,
  DELIVER_JOB_RUN_FAILED,
  DELIVER_GAP_CODES,
  validateDeliverChannels,
  structuredLog,
  safeJson,
  type DeliverChannel,
  type DeliverChannelSenders,
  type DeliverJobDefinition,
} from "./deliverJobs";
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

export interface DeliverJobDeps {
  /** The generated-dataset store (the input copies). */
  generatedStore: GeneratedDatasetStore;
  /** The delivery-dataset store (this stage's persisted output). */
  deliveryStore: DeliveryDatasetStore;
  /** The channel senders for this residency (injected). */
  senders: DeliverChannelSenders;
  /** Per-channel coded reasons a sender could not be built
   *  (createDeliverChannelSenders' second return). */
  unconfiguredReasons?: Partial<Record<DeliverChannel, string>>;
  /**
   * The duplicate-delivery suppressor for this residency
   * (#3943): the ONE module (screenDeliverySuppression),
   * injected with the residency's store — the host injects
   * the durable mas_delivery_claims store, the workflow
   * residency the door-backed async suppressor (#4438).
   * Either seam is awaited uniformly at the claim site.
   * Absent ⇒ a fresh in-memory suppressor (the screener
   * executor's fallback idiom): claims then hold only for
   * this run.
   */
  suppressor?: DeliverySuppressor | AsyncDeliverySuppressor;
}

export interface RunDeliverJobOptions {
  trigger?: JobRunTrigger;
  /** Issue #4767 — the run kind (original / re-run / resume / replay). */
  kind?: JobRunKind;
  /**
   * Issue #5102 (F5 of #5094): the binding tuple of the run that
   * generated the report this run delivers, when the caller
   * carries it. The pipeline step caller has no binding in its
   * context (the engine instance carries none — see the F5
   * follow-on), so a pipeline-dispatched run stamps explicit
   * nulls and still records; a caller that knows the generating
   * run's tuple passes it here and the delivery run carries it.
   */
  accountType?: string | null;
  accountId?: string | null;
  bindingScope?: string | null;
  bindingSource?: string | null;
  /** The run id to record under (the pipeline engine's run id,
   *  when dispatched through the plane — one run, one id). */
  runId?: string;
  /** Injectable clock (tests); defaults to now. */
  nowMs?: number;
  /** Channel override (the pipeline definition's configured
   *  params win over the registry defaults). */
  channels?: readonly string[];
  /** Target overrides (configuration, same rule). */
  slackChannel?: string | null;
  emailTo?: string | null;
  webhookUrl?: string | null;
  /**
   * Shard partition: deliver only these (report × channel)
   * pair keys ("<report kind>:<channel>") of the run's full
   * pair set (the plane's sharded shape — the pair list is
   * computed from the persisted input, so partitions and the
   * whole-input run can never disagree on membership).
   */
  pairKeys?: readonly string[];
}

export interface DeliverRunResult {
  jobId: string;
  runId: string;
  status: "completed" | "partial" | "failed";
  artifactId: string | null;
  /** (Report × channel) pairs the run set out to deliver
   *  (not_configured pairs excluded — see the store's rule). */
  requested: number;
  /** Pairs whose delivery exists (this run's + already-delivered). */
  received: number;
  failed: number;
  codedError: string | null;
  errorMessage: string | null;
  /** The generated artifact consumed (lineage), when one was. */
  inputArtifactId: string | null;
  inputRunId: string | null;
  /** Reports with at least one delivered channel. */
  reportsDelivered: string[];
  /** Per-pair outcomes, in delivery order. */
  channelOutcomes: Array<{
    reportKind: string;
    channel: string;
    status: DeliveryChannelRecord["status"];
  }>;
  /**
   * The suppression claims that suppressed a pair in this
   * run (#4438): the display strings (`runId -> destination`)
   * whose held claim turned a send into already_delivered.
   * A display identifier only, not a storage key (#6117).
   * The run record's visibility for delivery suppression —
   * the step output carries these into the run's artifacts.
   */
  suppressedClaims: string[];
}

/** The deterministic pair key for one (report, channel) pair. */
export function deliverPairKey(reportKind: string, channel: string): string {
  return `${reportKind}:${channel}`;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The report's deliverable content, from the persisted
 *  generated artifact alone: the text body a channel carries
 *  (markdown preferred, then json, then a deterministic
 *  lineage summary), the pdf attachment when one was
 *  generated, and the formats actually available. */
function reportContent(report: GeneratedReportRecord): {
  text: string;
  textFormat: string | null;
  pdf: { bytes: Uint8Array; base64: string; fileName: string } | null;
  formats: string[];
} {
  const generated = report.formats.filter((f) => f.status === "generated");
  const formats = generated.map((f) => f.format);
  const markdown = generated.find((f) => f.format === "markdown" && f.bodyText !== null);
  const json = generated.find((f) => f.format === "json" && f.bodyText !== null);
  const anyText = generated.find((f) => f.bodyText !== null);
  const textRecord = markdown ?? json ?? anyText;
  const pdfRecord = generated.find((f) => f.format === "pdf" && f.bodyBase64 !== null);
  return {
    text: textRecord?.bodyText ?? report.title,
    textFormat: textRecord?.format ?? null,
    pdf: pdfRecord
      ? {
          bytes: base64ToBytes(pdfRecord.bodyBase64!),
          base64: pdfRecord.bodyBase64!,
          fileName: `${report.kind}.pdf`,
        }
      : null,
    formats,
  };
}

const scrubbed = (err: unknown): string =>
  scrubFailureMessage(err instanceof Error ? err.message : String(err));

/**
 * Run one deliver job: resolve the persisted generated input,
 * deliver each of its reports over the configured channels
 * (skipping pairs an earlier run over the same input already
 * delivered), persist the delivery artifact. Every send ALSO
 * claims its (runId, destination) pair through the ONE
 * suppressor module with the injected store (#3943) — a
 * re-run/replay with the same run id never re-sends.
 * Outcomes are RETURNED (the failed-input run is recorded
 * first); only an unknown job id throws (a caller bug, the
 * #3530 idiom).
 */
export async function runDeliverJob(
  registry: DeliverJobRegistry,
  deps: DeliverJobDeps,
  jobId: string,
  opts: RunDeliverJobOptions = {},
): Promise<DeliverRunResult> {
  const def = registry.get(jobId);
  if (!def) {
    throw new DeliverJobError(
      DELIVER_JOB_CODES.jobNotFound,
      `Deliver job "${jobId}" is not registered.`,
    );
  }
  const startedMs = opts.nowMs ?? Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const runId = opts.runId ?? `deliver-run-${crypto.randomUUID()}`;
  const trigger = normalizeJobRunTrigger(opts.trigger);
  const kind = normalizeJobRunKind(opts.kind);
  const channels = validateDeliverChannels(opts.channels ?? def.channels);
  const slackChannel = opts.slackChannel !== undefined ? opts.slackChannel : def.slackChannel;
  const emailTo = opts.emailTo !== undefined ? opts.emailTo : def.emailTo;
  const webhookUrl = opts.webhookUrl !== undefined ? opts.webhookUrl : def.webhookUrl;
  const pairFilter = opts.pairKeys ? new Set(opts.pairKeys) : null;
  // The duplicate-delivery suppressor for this run (#3943):
  // the one module, injected store. Absent ⇒ a fresh
  // in-memory suppressor — claims then hold only for this
  // run (the screener executor's fallback idiom).
  const suppressor = deps.suppressor ?? createDeliverySuppressor();
  // The suppression claim keys that suppressed a pair in
  // this run (#4438): collected by deliverOneChannel as
  // held claims turn sends into already_delivered, and
  // carried on the result for run-record visibility.
  const suppressedClaims: string[] = [];

  const finish = async (
    partial: Omit<
      DeliverRunResult,
      | "jobId"
      | "runId"
      | "artifactId"
      | "inputArtifactId"
      | "inputRunId"
      | "reportsDelivered"
      | "channelOutcomes"
      | "suppressedClaims"
    > & {
      reports: DeliveryReportRecord[];
      inputArtifact: GeneratedDatasetArtifact | undefined;
    },
  ): Promise<DeliverRunResult> => {
    const finishedAt = new Date(opts.nowMs ?? Date.now()).toISOString();
    const summary: DeliveryDatasetArtifact["summary"] = {
      reportsDelivered: partial.reports.filter((r) =>
        r.channels.some((c) => c.status === "delivered" || c.status === "already_delivered"),
      ).length,
      channelsDelivered: partial.reports.reduce(
        (sum, r) => sum + r.channels.filter((c) => c.status === "delivered").length,
        0,
      ),
      channelsAlreadyDelivered: partial.reports.reduce(
        (sum, r) => sum + r.channels.filter((c) => c.status === "already_delivered").length,
        0,
      ),
      channelsFailed: partial.reports.reduce(
        (sum, r) => sum + r.channels.filter((c) => c.status === "failed").length,
        0,
      ),
      channelsNotConfigured: partial.reports.reduce(
        (sum, r) => sum + r.channels.filter((c) => c.status === "not_configured").length,
        0,
      ),
    };
    // #7523 — no input artifact: the delivery row's
    // input_artifact_id is NOT NULL FK to generated datasets, so
    // storing with "" could never land and the coded failure was
    // lost with a throw. Skip the artifact store; the engine
    // ledger records the coded failure, artifactId is null.
    const artifact = partial.inputArtifact
      ? await deps.deliveryStore.store({
          jobId: def.id,
          generateJobId: def.generateJobId,
          analyzeJobId: def.analyzeJobId,
          enrichJobId: def.enrichJobId,
          feedJobId: def.feedJobId,
          sourceId: def.sourceId,
          dataset: def.dataset,
          universe: partial.inputArtifact?.universe ?? {
            kind: "index",
            index: def.universe.index,
            label: def.universe.label,
            snapshotDate: null,
            sourceLabel: null,
            size: 0,
          },
          inputArtifactId: partial.inputArtifact?.id ?? "",
          inputRunId: partial.inputArtifact?.run.runId ?? "",
          inputAsOf: partial.inputArtifact?.createdAt ?? "",
          channelsRequested: channels,
          reports: partial.reports,
          summary,
          run: {
            runId,
            trigger,
            kind,
            // Issue #5102 (F5 of #5094): the generating run's tuple
            // when the caller carries it; explicit nulls otherwise —
            // the run still records, it is not a failure.
            accountType: opts.accountType ?? null,
            accountId: opts.accountId ?? null,
            bindingScope: opts.bindingScope ?? null,
            bindingSource: opts.bindingSource ?? null,
            startedAt,
            finishedAt,
            status: partial.status,
            requested: partial.requested,
            received: partial.received,
            failed: partial.failed,
            codedError: partial.codedError,
            errorMessage: partial.errorMessage,
          },
          nowIso: finishedAt,
        })
      : null;
    if (partial.status === "failed") {
      structuredLog.warn(DELIVER_JOB_RUN_FAILED, {
        message: `[deliverJobs] ${partial.codedError ?? "DELIVER_RUN_FAILED"}: deliver job "${def.id}" run ${runId} failed (${partial.errorMessage ?? "no detail"})`,
        jobId: def.id,
        runId,
        codedError: partial.codedError,
      });
    }
    return {
      jobId: def.id,
      runId,
      status: partial.status,
      artifactId: artifact?.id ?? null,
      requested: partial.requested,
      received: partial.received,
      failed: partial.failed,
      codedError: partial.codedError,
      errorMessage: partial.errorMessage,
      inputArtifactId: partial.inputArtifact?.id ?? null,
      inputRunId: partial.inputArtifact?.run.runId ?? null,
      reportsDelivered: partial.reports
        .filter((r) =>
          r.channels.some((c) => c.status === "delivered" || c.status === "already_delivered"),
        )
        .map((r) => r.kind),
      channelOutcomes: partial.reports.flatMap((r) =>
        r.channels.map((c) => ({ reportKind: r.kind, channel: c.channel, status: c.status })),
      ),
      suppressedClaims: [...suppressedClaims],
    };
  };

  // The input: the generate job's newest USABLE persisted
  // artifact, by its exact job id — reads never fetch and
  // delivery never regenerates.
  const inputArtifact = await deps.generatedStore.latestUsable(def.generateJobId);
  if (!inputArtifact) {
    return finish({
      status: "failed",
      requested: 0,
      received: 0,
      failed: 0,
      codedError: DELIVER_JOB_CODES.inputMissing,
      errorMessage: scrubFailureMessage(
        `No usable persisted generated dataset for generate job "${def.generateJobId}": the deliver run was refused rather than fetching live or delivering another job's copy.`,
      ),
      reports: [],
      inputArtifact: undefined,
    });
  }

  // Resume state: the pairs earlier runs over THIS input
  // already delivered (the sender is never called for them
  // again — a completed channel is never delivered twice for
  // the same generated copy).
  const priorArtifacts = await deps.deliveryStore.listForInput(def.id, inputArtifact.id);
  const alreadyDelivered = new Map<string, { runId: string; target: string | null }>();
  for (const prior of priorArtifacts) {
    for (const report of prior.reports) {
      for (const channel of report.channels) {
        if (channel.status === "delivered") {
          const key = deliverPairKey(report.kind, channel.channel);
          if (!alreadyDelivered.has(key)) {
            alreadyDelivered.set(key, { runId: prior.run.runId, target: channel.target });
          }
        }
      }
    }
  }

  const deliveredReports: DeliveryReportRecord[] = [];
  let requested = 0;
  let received = 0;
  let failed = 0;
  const failureMessages: string[] = [];

  for (const report of inputArtifact.reports) {
    const content = reportContent(report);
    if (content.formats.length === 0) {
      // Nothing was generated for this report (its format
      // failures are recorded on the input artifact itself);
      // it contributes no delivery pairs.
      continue;
    }
    const channelRecords: DeliveryChannelRecord[] = [];
    for (const channel of channels) {
      const pairKey = deliverPairKey(report.kind, channel);
      if (pairFilter && !pairFilter.has(pairKey)) continue;
      const prior = alreadyDelivered.get(pairKey);
      if (prior) {
        channelRecords.push({
          channel,
          status: "already_delivered",
          target: prior.target,
          formats: content.formats,
          codedError: null,
          errorMessage: null,
          detail: `Delivered by run ${prior.runId} over this generated copy; not sent again.`,
        });
        requested++;
        received++;
        continue;
      }
      const record = await deliverOneChannel({
        channel: channel as DeliverChannel,
        def,
        report,
        content,
        inputArtifact,
        deps,
        suppressor,
        suppressedClaims,
        runId,
        slackChannel,
        emailTo,
        webhookUrl,
      });
      channelRecords.push(record);
      if (record.status === "delivered") {
        requested++;
        received++;
      } else if (record.status === "already_delivered") {
        // A suppressor-held pair counts as received, like a
        // store-held pair above: the recipient already holds
        // the report.
        requested++;
        received++;
      } else if (record.status === "failed") {
        requested++;
        failed++;
        failureMessages.push(
          `${report.kind}/${channel}: ${record.errorMessage ?? record.codedError ?? "failed"}`,
        );
      }
      // not_configured pairs are recorded but excluded from
      // the requested tally (the header's discipline).
    }
    if (channelRecords.length > 0) {
      deliveredReports.push({ kind: report.kind, title: report.title, channels: channelRecords });
    }
  }

  const allFailed = requested > 0 && received === 0;
  return finish({
    status: allFailed
      ? "failed"
      : failed > 0 || (requested === 0 && deliveredReports.length > 0)
        ? "partial"
        : "completed",
    requested,
    received,
    failed,
    codedError: allFailed ? DELIVER_JOB_CODES.allChannelsFailed : null,
    errorMessage: allFailed
      ? scrubFailureMessage(
          `Every attempted channel failed for deliver job "${def.id}": ${failureMessages.join("; ")}`,
        )
      : null,
    reports: deliveredReports,
    inputArtifact,
  });
}

/** Attempt one (report, channel) pair and build its record.
 *  Never throws: a sender throw is that channel's failure. */
async function deliverOneChannel(args: {
  channel: DeliverChannel;
  def: DeliverJobDefinition;
  report: GeneratedReportRecord;
  content: ReturnType<typeof reportContent>;
  inputArtifact: GeneratedDatasetArtifact;
  deps: DeliverJobDeps;
  /** The one suppressor module, injected store (#3943) — sync or async seam, awaited uniformly (#4438). */
  suppressor: DeliverySuppressor | AsyncDeliverySuppressor;
  /** Collected claim pairs that suppressed a send in this run (#4438, run-record visibility). */
  suppressedClaims: string[];
  /** This deliver run's id — the claim's run id. */
  runId: string;
  slackChannel: string | null;
  emailTo: string | null;
  webhookUrl: string | null;
}): Promise<DeliveryChannelRecord> {
  const {
    channel,
    def,
    report,
    content,
    inputArtifact,
    deps,
    suppressor,
    suppressedClaims,
    runId,
  } = args;
  const base = { channel, formats: content.formats };
  const notConfigured = (codedError: string, errorMessage: string): DeliveryChannelRecord => ({
    ...base,
    status: "not_configured",
    target: null,
    codedError,
    errorMessage,
    detail: null,
  });
  const failedRecord = (errorMessage: string): DeliveryChannelRecord => ({
    ...base,
    status: "failed",
    target: null,
    codedError: DELIVER_GAP_CODES.channelSendFailed,
    errorMessage: scrubbed(errorMessage),
    detail: null,
  });
  /**
   * Claim this pair's (runId, destination) before sending
   * (#3943): the screener's key space, one module. A held
   * claim ⇒ already_delivered — the sender is never called.
   * The claim is taken ONLY here, after every
   * not-configured early-return, so a pair that cannot be
   * attempted never claims; a send that does not happen
   * (failed, or unconfiguredReason) releases it below.
   */
  const suppressedRecord = async (
    destination: string,
    target: string | null,
  ): Promise<DeliveryChannelRecord | null> => {
    if (await suppressor.tryClaim(runId, destination)) return null;
    // Display identifier only, not a storage key (#6117).
    const claimDisplay = `${runId} -> ${destination}`;
    suppressedClaims.push(claimDisplay);
    return {
      ...base,
      status: "already_delivered",
      target,
      formats: content.formats,
      codedError: null,
      errorMessage: null,
      detail: `Suppressed by delivery claim ${runId} -> ${destination} (already claimed by an earlier send); not sent again.`,
    };
  };

  if (channel === "ux") {
    // Verified read-back through the same store port the
    // panel's surface view reads (see the header): the
    // generated copy must be readable on the UX data path.
    try {
      const current = await deps.generatedStore.latestUsable(def.generateJobId);
      if (!current) {
        return {
          ...base,
          status: "failed",
          target: "ux",
          codedError: DELIVER_GAP_CODES.uxSurfaceUnavailable,
          errorMessage:
            "The generated copy is not readable on the UX data path (no usable generated artifact); nothing was surfaced.",
          detail: null,
        };
      }
      const surfaces = ["Data Providers panel (generated copy)"];
      if (report.canonical.status === "stored" || report.canonical.status === "deduped") {
        surfaces.push("Reports view (canonical copy)");
      }
      return {
        ...base,
        status: "delivered",
        target: "ux",
        codedError: null,
        errorMessage: null,
        detail: `Surfaces: ${surfaces.join("; ")}.${
          report.canonical.status === "not_wired"
            ? " Reports view: canonical copy not stored — the generate run recorded its canonical leg not_wired."
            : ""
        }`,
      };
    } catch (err) {
      return {
        ...base,
        status: "failed",
        target: "ux",
        codedError: DELIVER_GAP_CODES.uxSurfaceUnavailable,
        errorMessage: scrubbed(err),
        detail: null,
      };
    }
  }

  if (channel === "slack") {
    const sender = deps.senders.slack;
    if (!sender) {
      return notConfigured(
        deps.unconfiguredReasons?.slack ?? DELIVER_GAP_CODES.slackTransportNotConfigured,
        "No Slack transport is configured in this residency (no cfpay A2A, no SLACK_BOT_TOKEN, no SLACK_WEBHOOK_URL); the delivery was not attempted.",
      );
    }
    const slackDestination = deliveryDestinationFor("slack");
    const suppressed = await suppressedRecord(slackDestination, args.slackChannel ?? null);
    if (suppressed) return suppressed;
    try {
      const r = await sender({
        text: content.text,
        ...(args.slackChannel ? { channel: args.slackChannel } : {}),
        ...(content.pdf
          ? {
              pdf: {
                bytes: content.pdf.bytes,
                fileName: content.pdf.fileName,
                title: report.title,
                comment: report.title,
              },
            }
          : {}),
      });
      if (r.unconfiguredReason) {
        await suppressor.release(runId, slackDestination);
        return notConfigured(r.unconfiguredReason, r.error ?? r.unconfiguredReason);
      }
      if (!r.ok) {
        await suppressor.release(runId, slackDestination);
        return failedRecord(r.error ?? "Slack delivery failed.");
      }
      return {
        ...base,
        status: "delivered",
        target: args.slackChannel ?? null,
        formats: content.pdf
          ? [...(content.textFormat ? [content.textFormat] : []), "pdf"]
          : content.textFormat
            ? [content.textFormat]
            : [],
        codedError: null,
        errorMessage: null,
        detail: null,
      };
    } catch (err) {
      await suppressor.release(runId, slackDestination);
      return failedRecord(scrubbed(err));
    }
  }

  if (channel === "email") {
    if (!args.emailTo) {
      return notConfigured(
        DELIVER_GAP_CODES.emailRecipientNotConfigured,
        "The deliver job names the email channel but no recipient is configured; delivery never guesses a recipient.",
      );
    }
    const sender = deps.senders.email;
    if (!sender) {
      return notConfigured(
        deps.unconfiguredReasons?.email ?? DELIVER_GAP_CODES.emailTransportNotConfigured,
        "No email transport is configured in this residency (no cfpay A2A, no EMAIL binding); the delivery was not attempted.",
      );
    }
    const emailDestination = deliveryDestinationFor("email", args.emailTo);
    const suppressed = await suppressedRecord(emailDestination, args.emailTo);
    if (suppressed) return suppressed;
    try {
      const html = `<p>${content.text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/\n/g, "<br/>")}</p>`;
      const r = await sender({
        to: args.emailTo,
        subject: report.title,
        text: content.text,
        html,
        ...(content.pdf
          ? {
              attachment: {
                fileName: content.pdf.fileName,
                contentType: "application/pdf",
                contentBase64: content.pdf.base64,
              },
            }
          : {}),
      });
      if (r.unconfiguredReason) {
        await suppressor.release(runId, emailDestination);
        return notConfigured(r.unconfiguredReason, r.error ?? r.unconfiguredReason);
      }
      if (!r.ok) {
        await suppressor.release(runId, emailDestination);
        return failedRecord(r.error ?? "Email delivery failed.");
      }
      return {
        ...base,
        status: "delivered",
        target: args.emailTo,
        formats: content.pdf
          ? [...(content.textFormat ? [content.textFormat] : []), "pdf"]
          : content.textFormat
            ? [content.textFormat]
            : [],
        codedError: null,
        errorMessage: null,
        detail: null,
      };
    } catch (err) {
      await suppressor.release(runId, emailDestination);
      return failedRecord(scrubbed(err));
    }
  }

  // webhook
  const sender = deps.senders.webhook;
  if (!sender) {
    return notConfigured(
      deps.unconfiguredReasons?.webhook ?? DELIVER_GAP_CODES.webhookUrlNotConfigured,
      "No webhook sender is configured in this residency; the delivery was not attempted.",
    );
  }
  const webhookDestination = deliveryDestinationFor("webhook");
  const suppressed = await suppressedRecord(webhookDestination, null);
  if (suppressed) return suppressed;
  try {
    const r = await sender({
      event: "pipeline.report",
      data: {
        deliverJobId: def.id,
        generateJobId: def.generateJobId,
        reportKind: report.kind,
        title: report.title,
        formats: content.formats,
        generatedArtifactId: inputArtifact.id,
        generatedRunId: inputArtifact.run.runId,
        ...(content.textFormat === "json"
          ? { report: safeJson(content.text) }
          : { text: content.text }),
      },
      ...(args.webhookUrl ? { url: args.webhookUrl } : {}),
    });
    if (r.unconfiguredReason) {
      await suppressor.release(runId, webhookDestination);
      return notConfigured(r.unconfiguredReason, r.error ?? r.unconfiguredReason);
    }
    if (!r.ok) {
      await suppressor.release(runId, webhookDestination);
      return failedRecord(r.error ?? "Webhook dispatch failed.");
    }
    return {
      ...base,
      status: "delivered",
      target: r.target ?? null,
      formats: ["json"],
      codedError: null,
      errorMessage: null,
      detail: null,
    };
  } catch (err) {
    await suppressor.release(runId, webhookDestination);
    return failedRecord(scrubbed(err));
  }
}
