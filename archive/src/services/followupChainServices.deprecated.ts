/**
 * @deprecated Superseded by src/supra/suprapub/adapters/followupChainServices.ts (SupraPub slice 5, #7579).
 * Archived path-mirrored per gitops §22; zero callers.
 */
/**
 * Issue #6699 — the screener followup chain (report adoption,
 * per-channel delivery, lifecycle notifications) as residency-
 * neutral services over explicit ports. Extracted from the
 * async-job capabilities in supra/supraflo/core/asyncJobs.ts
 * with no behavior change: the DO executor adapts its context
 * to these ports, and workflow residency runs the same chain
 * inline over D1/R2 ports instead of wandering to the
 * Orchestrator DO. Policy (pipeline gates, recipient
 * verification, suppression, blocking audit) lives here;
 * transport lives behind the delivery port.
 */
import { codedMessage } from "../outcomes/outcomeAspects";
import { recordBlockingAuditAsync } from "@supra/sec/audit/auditChain";
import { auditEventPort } from "../data/createAuditEventPorts";
import {
  deliveryDestinationFor,
  scopedDeliveryClaimRunId,
} from "@supra/pub";
import {
  inferTenantFromDeliveryId,
  resolveAndVerifySlackRecipientAtDelivery,
  resolveAndVerifyWebhookRecipientAtDelivery,
  resolveEnvChannelRecipientBinding,
  verifyEmailRecipientAtDelivery,
} from "./channelRecipientVerification";
import {
  formatLifecycleNotification,
  formatUndeliverableNotification,
  isEmailAllowed,
  resolveScreenerFollowupConfig,
  type FollowupLifecycleEvent,
  type ScreenerRunOutcome,
} from "./screenerFollowups";
import { readPipelineSettings, resolvePipelinePolicy, shouldNotify } from "@supra/set";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { Env } from "../types";
import type { AsyncJobChannel } from "../types";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/followupChainServices",
});

export interface FollowupChainSuppressor {
  tryClaim(runId: string, destination: string): Promise<boolean>;
  release(runId: string, destination: string): Promise<void>;
}

export interface FollowupChainPorts {
  env: Env;
  sessionKey: () => string;
  readSettingRaw?: (key: string) => string | null;
  audit: (type: string, payload: Record<string, unknown>) => void;
  suppressor: FollowupChainSuppressor;
  reportPort: {
    getStockPdf: (userLogin: string, key: string) => Promise<{ fileName: string } | null>;
    getOptionsPdf: (userLogin: string, key: string) => Promise<{ fileName: string } | null>;
  };
  deliveryPort: {
    deliver: (input: {
      channel: AsyncJobChannel;
      userLogin: string;
      outcome: ScreenerRunOutcome;
      artifacts: Array<{ key: string; fileName: string }>;
      signal?: AbortSignal;
    }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
    notify: (input: {
      channel: AsyncJobChannel;
      userLogin: string;
      text: string;
      emailTo?: string;
      slackChannel?: string;
      signal?: AbortSignal;
    }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
  };
  findCanonicalReport: (id: string) => Promise<unknown>;
  recordOptionsServeReport: (
    outcome: ScreenerRunOutcome & { userLogin?: string },
  ) => Promise<boolean>;
  recordKeylessOptionsServe: (outcome: ScreenerRunOutcome, reason: string) => Promise<void>;
  deadline?: { signal?: AbortSignal; promise?: Promise<never> };
}

function raceDeadline<T>(ports: FollowupChainPorts, work: Promise<T>): Promise<T> {
  return ports.deadline?.promise ? Promise.race([work, ports.deadline.promise]) : work;
}

/**
 * The keyless-options serve record (a run with no adoptable
 * artifact still lands its rows), shared by both residencies:
 * the recorder is the residency's serve-record service.
 */
export async function recordKeylessOptionsServeWith(
  record: (outcome: ScreenerRunOutcome & { userLogin?: string }) => Promise<boolean>,
  outcome: ScreenerRunOutcome,
  reason: string,
): Promise<void> {
  if (outcome.kind !== "options" || !outcome.timestamp) return;
  type FormatStatus = NonNullable<ScreenerRunOutcome["pdfStatus"]>;
  const normalize = (
    status: FormatStatus | undefined,
    key: string | undefined,
    error: string | undefined,
  ): { status: FormatStatus; error?: string } => {
    const resolved = status ?? (key ? "generated" : "failed");
    return resolved === "failed"
      ? { status: resolved, error: error ?? reason }
      : { status: resolved };
  };
  const pdf = normalize(outcome.pdfStatus, outcome.pdfKeys?.[0], outcome.pdfError);
  const xlsx = normalize(outcome.xlsxStatus, outcome.xlsxKey, outcome.xlsxError);
  const csv = normalize(outcome.csvStatus, outcome.csvKey, outcome.csvError);
  await record({
    ...outcome,
    pdfStatus: pdf.status,
    ...(pdf.error ? { pdfError: pdf.error } : {}),
    xlsxStatus: xlsx.status,
    ...(xlsx.error ? { xlsxError: xlsx.error } : {}),
    csvStatus: csv.status,
    ...(csv.error ? { csvError: csv.error } : {}),
  });
}

export async function runFollowupReport(
  ports: FollowupChainPorts,
  input: { outcome: ScreenerRunOutcome; userLogin?: string; jobId: string },
): Promise<unknown> {
  let result: unknown;
  // Issue #1123 S2: secure the run's report artifact for the
  // pipeline. The run generates the PDF once (inside the screening
  // pipeline); this sub-job verifies and adopts the stored artifact
  // so S3's deliveries all share the same bytes. A failed run
  // generation completes as 'skipped' with the reason — never a
  // stale-PDF fallback (the #822 honesty rule).
  const outcome = input.outcome;
  const userLogin = input.userLogin ?? ports.sessionKey();
  if (!outcome || typeof outcome !== "object") throw new Error("followup.report job requires an outcome payload.");
  // Issue #2599 (F4): serve is per format, not per PDF. A
  // failed PDF leg skips serve ONLY when no tabular format
  // survived with it; when XLSX and/or CSV generated, serve
  // adopts those (status ready, perFormat pdf: failed, coded
  // pdfNote) and the options serve record is still written,
  // so a PDF failure no longer suppresses successful XLSX/CSV
  // delivery. The PDF failure itself stays coded and visible
  // (pdfNote + the serve record's pdfError), never silent.
  const tabularAdoptable =
    (outcome.xlsxKey && outcome.xlsxStatus !== "failed") ||
    (outcome.csvKey && outcome.csvStatus !== "failed");
  if (outcome.pdfStatus === "failed" && !tabularAdoptable) {
    // Issue #3264: the run is still recorded (canonical +
    // history + outcome rows, per-format failures named) before
    // the serve job skips — a failed run must not vanish.
    const reason = codedMessage("FAILURE_REPORT_PDF_GENERATION", outcome.pdfError || undefined);
    await ports.recordKeylessOptionsServe(outcome, reason);
    result = { status: "skipped", reason };
  } else if (outcome.canonicalReportId) {
    // Consolidation C4 (#1329): serve's schedulable content for
    // runs whose artifact is a canonical row (discovery, goal) —
    // verify the row exists via the serve stage. A missing row
    // fails the serve job explicitly (the chain's stop point),
    // exactly like a missing PDF key below.
    const { serveReportStage } = await import("./unifiedReportPipeline");
    // Issue #6558: NO deadline signal here — serveReportStage
    // reads local ORM rows only (no outbound I/O), so there is
    // nothing to abort; the race is a backstop. This is the one
    // signal-less race site, pinned in
    // tests/engine_unit_deadline_abort_6558.test.ts.
    const checked = await raceDeadline(ports,       serveReportStage({
        canonicalReportId: outcome.canonicalReportId,
        findCanonicalReport: (id: string) => ports.findCanonicalReport(id),
      }));
    if (!checked.verified) {
      throw new Error(codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", checked.reason));
    }
    result = { status: "ready", artifacts: [], canonicalReportId: outcome.canonicalReportId };
  } else if ((!outcome.pdfKeys || outcome.pdfKeys.length === 0) && !tabularAdoptable) {
    // Issue #3264: same record-before-skip as the PDF-failed
    // branch above — a keyless run still lands its rows.
    const reason = codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", "The run produced no report artifact key.");
    await ports.recordKeylessOptionsServe(outcome, reason);
    result = { status: "skipped", reason };
  } else {
    const port = ports.reportPort;
    const artifacts: Array<{ key: string; fileName: string; kind?: "pdf" | "xlsx" | "csv" }> = [];
    const missing: string[] = [];
    for (const key of outcome.pdfKeys ?? []) {
      const pdf = outcome.kind === "stock"
        ? await port.getStockPdf(userLogin, key)
        : await port.getOptionsPdf(userLogin, key);
      if (pdf) artifacts.push({ key, fileName: pdf.fileName, kind: "pdf" });
      else missing.push(key);
    }
    // Issue #1191 (#1173 R3): adopt the run's XLSX alongside the
    // PDF so deliveries carry text + PDF + XLSX. persistRun only
    // stamps the key after a successful store, so the outcome's
    // word is the adoption evidence (the delivery port's byte
    // fetch is the verification — a missing XLSX is reported in
    // the delivery detail, never fabricated). A failed XLSX
    // generation is recorded on the result, not silent.
    let xlsxNote: string | undefined;
    if (outcome.xlsxKey && outcome.xlsxStatus !== "failed") {
      artifacts.push({ key: outcome.xlsxKey, fileName: "screener-report.xlsx", kind: "xlsx" });
    } else if (outcome.xlsxStatus === "failed") {
      xlsxNote = codedMessage("FAILURE_REPORT_XLSX_GENERATION", outcome.xlsxError || undefined);
    }
    // Issue #1346: adopt the run's CSV on the same terms as the
    // XLSX (outcome's word is the evidence; the delivery port's
    // byte fetch verifies). perFormat records each format's
    // adoption so a missing format is visible, not silent.
    let csvNote: string | undefined;
    if (outcome.csvKey && outcome.csvStatus !== "failed") {
      artifacts.push({ key: outcome.csvKey, fileName: "screener-report.csv", kind: "csv" });
    } else if (outcome.csvStatus === "failed") {
      // Issue #2599 (F4): a CSV failure carries the CSV code
      // (single outcome catalog), not the PDF code this line
      // previously reused — per-format failures must name
      // their own format.
      csvNote = codedMessage("FAILURE_REPORT_CSV_GENERATION", outcome.csvError || undefined);
    }
    // Issue #2599 (F4): the no-artifact throw moves here,
    // after tabular adoption — a run whose PDF failed but
    // whose XLSX/CSV adopted has artifacts and must not
    // throw for its missing PDF. A run with nothing adopted
    // still fails explicitly, as before.
    if (artifacts.length === 0) {
      throw new Error(codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", `Report artifact(s) referenced by the run are missing from storage: ${missing.join(", ")}`));
    }
    const pdfNote = outcome.pdfStatus === "failed"
      ? codedMessage("FAILURE_REPORT_PDF_GENERATION", outcome.pdfError || undefined)
      : undefined;
    const perFormat: Record<string, string> = {
      pdf: artifacts.some((a) => a.kind === "pdf")
        ? "adopted"
        : outcome.pdfStatus === "failed"
          ? "failed"
          : "missing",
      xlsx: outcome.xlsxKey && outcome.xlsxStatus !== "failed"
        ? "adopted"
        : outcome.xlsxStatus === "failed"
          ? "failed"
          : "missing",
      csv: outcome.csvKey && outcome.csvStatus !== "failed"
        ? "adopted"
        : outcome.csvStatus === "failed"
          ? "failed"
          : "missing",
    };
    result = { status: "ready", artifacts, missingKeys: missing, perFormat, ...(pdfNote ? { pdfNote } : {}), ...(xlsxNote ? { xlsxNote } : {}), ...(csvNote ? { csvNote } : {}) };
    // Issue #2091: sharded options runs produced blobs but no
    // record — the serve stage now writes the canonical row +
    // history row so Docs and Reports can list the run. Record
    // failures warn inside the helper and never fail the job.
    if (outcome.kind === "options" && outcome.timestamp) {
      await ports.recordOptionsServeReport({ ...outcome, userLogin });
    }
  }
  return result;
}


export async function runFollowupDeliver(
  ports: FollowupChainPorts,
  input: {
    channel: AsyncJobChannel;
    outcome: ScreenerRunOutcome;
    artifacts?: Array<{ key: string; fileName: string; kind?: "pdf" | "xlsx" | "csv" }>;
    userLogin?: string;
    jobId: string;
    tenantId?: string | null;
    skipReason?: string;
  },
): Promise<unknown> {
  let result: unknown;
  // Issue #1123 S3: deliver the shared report artifact on one
  // channel. Policy lives here (skip passthrough, the Assessment's
  // email allowlist); transport lives behind the delivery port.
  const channel = input.channel;
  const outcome = input.outcome;
  const artifacts = input.artifacts ?? [];
  const userLogin = input.userLogin ?? ports.sessionKey();
  // Issue #1191 (#1173 R3): the pipeline policy gates deliveries
  // per channel + event — an operator's explicit off switch
  // completes the job as 'skipped' with the reason recorded,
  // instead of the pre-R3 behavior where coverage depended on
  // incidental config.
  // Issue #4782 S3 — the per-login settings map rides the
  // gate: an operator's `pipeline.*` tuning takes effect on
  // deliveries. Absent reader → env-only, as before.
  const pipelinePolicy = resolvePipelinePolicy(
    ports.env as unknown as Record<string, unknown>,
    ports.readSettingRaw ? readPipelineSettings(ports.readSettingRaw) : undefined,
  );
  if (typeof input.skipReason === "string" && input.skipReason) {
    // Issue #1228 (#1209 F2): the 'completed' notify job was
    // suppressed on this channel because the delivery was to be
    // the completion message — so a delivery that has nothing to
    // attach must still SPEAK (completion text + the reason) or
    // the channel hears nothing about a completed run. Policy
    // gates it exactly like a completed notification; best-effort.
    let noticeSent = false;
    if (channel !== "webhook" && shouldNotify(pipelinePolicy, "completed", channel)) {
      try {
        const notice = await raceDeadline(ports,           ports.deliveryPort.notify({
          channel,
          userLogin,
          text: formatUndeliverableNotification(outcome, input.skipReason),
          ...(channel === "email" && outcome.emailTo ? { emailTo: outcome.emailTo } : {}),
          ...(channel === "slack" && outcome.slackChannel ? { slackChannel: outcome.slackChannel } : {}),
          // Issue #6558: the deadline signal rides the port
          // input; transport consumption is follow-up work.
          signal: ports.deadline?.signal,
          }));
        noticeSent = notice.ok;
      } catch (noticeError) {
        structuredLog.warn("asyncJobs.undeliverable_notice_failed", {
          message: "[asyncJobs] undeliverable-notice failed:",
          error: noticeError instanceof Error ? noticeError.message : String(noticeError),
        });
      }
    }
    result = { status: "skipped", reason: input.skipReason, channel, noticeSent };
  } else if (!shouldNotify(pipelinePolicy, "completed", channel)) {
    result = { status: "skipped", reason: `Pipeline policy disables completed-run deliveries on ${channel}.`, channel };
  // Issue #1347 (owner ruling 2026-10-24, reversing #277 for
  // RUN deliveries): screener follow-up deliveries send
  // immediately — no confirmation hold, no held announcement.
  // The research-report dispatch gate is untouched: it lives
  // in reportDispatch / the reports routes, not this executor.
  } else {
    // Issue #2867: (runId, destination) delivery suppression,
    // checked after the policy gates above and before any
    // send — a deliver job that sent and then failed to
    // complete must not send the same run to the same
    // destination again on retry. The claim completes the
    // job as skipped with the reason on the job, never a
    // silent drop and never a second send.
    const suppressor = ports.suppressor;
    const resolvedTenantId =
      input.tenantId ??
      outcome.tenantId ??
      inferTenantFromDeliveryId(outcome.deliveryId ?? input.jobId);
    const deliveryRunId = scopedDeliveryClaimRunId(
      outcome.deliveryId ?? input.jobId,
      resolvedTenantId,
    );
    const deliveryDestination = deliveryDestinationFor(channel, outcome.emailTo);
    if (!(await suppressor.tryClaim(deliveryRunId, deliveryDestination))) {
      ports.audit("followup.delivery_suppressed", {
        jobId: input.jobId,
        runId: deliveryRunId,
        destination: deliveryDestination,
        channel,
      });
      result = {
        status: "skipped",
        reason: `Duplicate delivery suppressed for run ${deliveryRunId} to ${deliveryDestination}.`,
        channel,
      };
    } else {
      const config = resolveScreenerFollowupConfig(ports.env as unknown as Record<string, unknown>);
      const effectiveRecipient =
        channel === "email"
          ? outcome.emailTo ?? config.channels.email.to
          : channel === "slack"
            ? outcome.slackChannel ?? config.channels.slack.channel
            : outcome.webhookUrl ?? config.channels.webhook.url;
      const runScope = {
        tenantId: resolvedTenantId,
        runId: outcome.deliveryId ?? input.jobId,
        scheduleId: outcome.scheduleId ?? null,
        userLogin,
      };
      const binding =
        outcome.recipientBinding ?? resolveEnvChannelRecipientBinding(ports.env, runScope);
      const recipientCheck =
        channel === "email"
          ? await verifyEmailRecipientAtDelivery({
              recipient: effectiveRecipient,
              env: ports.env,
              run: runScope,
              ownerEmail: outcome.ownerEmail,
              binding,
              layer: "executor.deliver",
              audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
            })
          : channel === "slack"
            ? await resolveAndVerifySlackRecipientAtDelivery({
                requestedChannel: outcome.slackChannel,
                envFallbackChannel: config.channels.slack.channel,
                env: ports.env,
                run: runScope,
                binding,
                layer: "executor.deliver",
                audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
              })
            : await resolveAndVerifyWebhookRecipientAtDelivery({
                requestedUrl: outcome.webhookUrl,
                envFallbackUrl: config.channels.webhook.url,
                env: ports.env,
                run: runScope,
                binding,
                layer: "executor.deliver",
                audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
              });
      if (!recipientCheck.allowed) {
        await suppressor.release(deliveryRunId, deliveryDestination);
        throw new Error(recipientCheck.error);
      }
      if (channel === "webhook" && "url" in recipientCheck && typeof recipientCheck.url === "string" && recipientCheck.url) {
        outcome.webhookUrl = recipientCheck.url;
      }
      if (channel === "email") {
        // Per-task override wins over the env recipient (S5b); the
        // allowlist applies to the effective recipient either way.
        const to = outcome.emailTo ?? config.channels.email.to;
        if (!to) {
          await suppressor.release(deliveryRunId, deliveryDestination);
          throw new Error("Email delivery is not configured (SCREENER_EMAIL_TO is unset).");
        }
        if (!isEmailAllowed(config, to, outcome)) {
          const error = codedMessage("FAILURE_DELIVERY_RECIPIENT_NOT_ALLOWED", `recipient ${to}`);
          ports.audit("delivery.recipient_refused", {
            jobId: input.jobId,
            channel: "email",
            recipient: to,
            tenantId: resolvedTenantId,
            runId: outcome.deliveryId ?? input.jobId,
            scheduleId: outcome.scheduleId ?? null,
            userLogin,
            reason: "recipient_not_in_tenant_run",
            detail: `recipient ${to}`,
            error,
            layer: "executor.deliver",
          });
          await suppressor.release(deliveryRunId, deliveryDestination);
          throw new Error(error);
        }
      }
      // Issue #2867: a failed send releases the claim, so
      // a retry may send (the recipient holds nothing). A
      // post-send failure below does NOT release — the
      // recipient already holds the artifact, so the retry
      // is the duplicate this suppressor exists to stop.
      let delivery: { ok: boolean; error?: string; detail?: string };
      try {
        delivery = await raceDeadline(ports,           ports.deliveryPort.deliver({
            channel,
            userLogin,
            outcome,
            artifacts,
            // Issue #6558: the deadline signal rides the port
            // input; transport consumption is follow-up work.
            signal: ports.deadline?.signal,
          }));
        if (!delivery.ok) throw new Error(codedMessage("FAILURE_DELIVERY_CHANNEL_FAILED", delivery.error || `Delivery via ${channel} failed.`));
      } catch (sendErr) {
        await suppressor.release(deliveryRunId, deliveryDestination);
        throw sendErr;
      }
      // Issue #2178 (Q7 S2): the delivery claim is consequential —
      // audit it through the blocking helper before the job can
      // complete as sent. A throwing store propagates to the
      // executor's catch, which marks the job failed: the recipient
      // may already hold the artifact, but the system never reports
      // an unrecorded delivery as success.
      // #6102: the blocking claim writes to D1 now; a null port
      // (AGENT_DB unbound) throws — the job fails, never reports
      // an unrecorded delivery as success.
      await recordBlockingAuditAsync(await auditEventPort(ports.env as unknown as { AGENT_DB?: unknown }), {
        id: crypto.randomUUID(),
        sessionId: userLogin,
        type: "followup.delivered",
        agent: "orchestrator",
        payload: { jobId: input.jobId, channel, userLogin, detail: delivery.detail },
        createdAt: new Date().toISOString(),
      });
      result = { status: "sent", channel, detail: delivery.detail };
    }
  }
  return result;
}


export async function runFollowupNotify(
  ports: FollowupChainPorts,
  input: {
    channel: AsyncJobChannel;
    event: FollowupLifecycleEvent;
    outcome: ScreenerRunOutcome;
    userLogin?: string;
    jobId: string;
    tenantId?: string | null;
    detail?: string;
  },
): Promise<unknown> {
  let result: unknown;
  // Issue #1123 S4: one lifecycle notification on one channel.
  // Text-only; the email allowlist applies exactly as for
  // deliveries (Assessment cross-channel rule).
  const channel = input.channel;
  const event = input.event;
  const outcome = input.outcome;
  const userLogin = input.userLogin ?? ports.sessionKey();
  // Issue #1191 (#1173 R3): pipeline policy gate, mirroring the
  // deliver branch — a policy-off event/channel completes as
  // 'skipped' with the reason on the job, never a silent drop.
  // Issue #4782 S3 — as the deliver branch above: the
  // per-login settings map rides the notify gate.
  const notifyPolicy = resolvePipelinePolicy(
    ports.env as unknown as Record<string, unknown>,
    ports.readSettingRaw ? readPipelineSettings(ports.readSettingRaw) : undefined,
  );
  if (!shouldNotify(notifyPolicy, event, channel)) {
    result = { status: "skipped", reason: `Pipeline policy disables ${event} notifications on ${channel}.`, channel, event };
  } else {
  const config = resolveScreenerFollowupConfig(ports.env as unknown as Record<string, unknown>);
  const resolvedTenantId =
    input.tenantId ??
    outcome.tenantId ??
    inferTenantFromDeliveryId(outcome.deliveryId ?? input.jobId);
  const effectiveRecipient =
    channel === "email"
      ? outcome.emailTo ?? config.channels.email.to
      : channel === "slack"
        ? outcome.slackChannel ?? config.channels.slack.channel
        : outcome.webhookUrl ?? config.channels.webhook.url;
  const runScope = {
    tenantId: resolvedTenantId,
    runId: outcome.deliveryId ?? input.jobId,
    scheduleId: outcome.scheduleId ?? null,
    userLogin,
  };
  const binding =
    outcome.recipientBinding ?? resolveEnvChannelRecipientBinding(ports.env, runScope);
  const recipientCheck =
    channel === "email"
      ? await verifyEmailRecipientAtDelivery({
          recipient: effectiveRecipient,
          env: ports.env,
          run: runScope,
          ownerEmail: outcome.ownerEmail,
          binding,
          layer: "executor.notify",
          audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
        })
      : channel === "slack"
        ? await resolveAndVerifySlackRecipientAtDelivery({
            requestedChannel: outcome.slackChannel,
            envFallbackChannel: config.channels.slack.channel,
            env: ports.env,
            run: runScope,
            binding,
            layer: "executor.notify",
            audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
          })
        : await resolveAndVerifyWebhookRecipientAtDelivery({
            requestedUrl: outcome.webhookUrl,
            envFallbackUrl: config.channels.webhook.url,
            env: ports.env,
            run: runScope,
            binding,
            layer: "executor.notify",
            audit: (type, p) => ports.audit(type, { jobId: input.jobId, ...p }),
          });
  if (!recipientCheck.allowed) {
    throw new Error(recipientCheck.error);
  }
  if (channel === "email") {
    // Issue #1191: per-task recipient wins (mirrors deliveries);
    // the allowlist applies to the effective recipient.
    const to = outcome.emailTo ?? config.channels.email.to;
    if (!to) throw new Error("Email notification is not configured (SCREENER_EMAIL_TO is unset).");
    if (!isEmailAllowed(config, to, outcome)) {
      const error = codedMessage("FAILURE_DELIVERY_RECIPIENT_NOT_ALLOWED", `notification recipient ${to}`);
      ports.audit("delivery.recipient_refused", {
        jobId: input.jobId,
        channel: "email",
        recipient: to,
        tenantId: resolvedTenantId,
        runId: outcome.deliveryId ?? input.jobId,
        scheduleId: outcome.scheduleId ?? null,
        userLogin,
        reason: "recipient_not_in_tenant_run",
        detail: `notification recipient ${to}`,
        error,
        layer: "executor.notify",
      });
      throw new Error(error);
    }
  }
  const text = formatLifecycleNotification(
    event,
    outcome,
    input.detail,
  );
  const sent = await raceDeadline(ports,     ports.deliveryPort.notify({
      channel,
      userLogin,
      text,
      ...(channel === "email" && outcome.emailTo ? { emailTo: outcome.emailTo } : {}),
      ...(channel === "slack" && outcome.slackChannel ? { slackChannel: outcome.slackChannel } : {}),
      // Issue #6558: the deadline signal rides the port input;
      // transport consumption is follow-up work.
      signal: ports.deadline?.signal,
    }));
  if (!sent.ok) throw new Error(sent.error || `Notification via ${channel} failed.`);
  result = { status: "notified", channel, event };
  }
  return result;
}

