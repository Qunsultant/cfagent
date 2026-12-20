import { useEffect, useMemo, useState } from "react";
import { apiFetch as fetch } from "./apiFetch";
import { platformApiClient } from "./v2/apiClient";
import { createResearchWorkbook, encodeBase64, type ResearchReportSheet } from "../supra/supradoc/client/researchReports";
import { Button, CardHeader, TextInput } from "./components/ui";
import "./researchReports.css";

interface ResearchReportActionsProps {
  title: string;
  query: string;
  sheets: ResearchReportSheet[];
  userLogin?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

/**
 * #7390 slice 5 — the typed-call twin of `postJson`: the same throw
 * contract (the error body's message, else `Request failed (status)`),
 * but the request goes through `createPlatformApiClient`, so the path,
 * body and response are typed against the generated OpenAPI spec. Only
 * the in-spec calls use it; the reports calls stay on `postJson`
 * (their paths are not declared in the spec).
 */
async function postTyped<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    const message =
      typeof error === "object" && error !== null && typeof (error as { error?: unknown }).error === "string"
        ? (error as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

function safeFilePart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "research";
}

export function ResearchReportActions({ title, query, sheets, userLogin }: ResearchReportActionsProps) {
  const [email, setEmail] = useState("");
  const [slackChannel, setSlackChannel] = useState("");
  const [nlq, setNlq] = useState(query);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const rowsAvailable = useMemo(() => sheets.some((sheet) => sheet.rows.length > 0), [sheets]);

  useEffect(() => setNlq(query), [query]);

  const workbook = () => createResearchWorkbook(sheets);
  const fileName = `${safeFilePart(title)}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  const runAction = async (name: string, action: () => Promise<string>) => {
    setBusy(name);
    setStatus("");
    setError("");
    try {
      setStatus(await action());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Research report action failed.");
    } finally {
      setBusy("");
    }
  };

  const download = () => runAction("download", async () => {
    const bytes = await workbook();
    const blobBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(blobBuffer).set(bytes);
    const url = URL.createObjectURL(new Blob([blobBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
    return "Workbook downloaded.";
  });

  const sendEmail = () => runAction("email", async () => {
    if (!email.trim()) throw new Error("Enter an email address.");
    const bytes = await workbook();
    const response = await postJson<{ status?: string; confirmationId?: string }>("/api/trading/reports/email", {
      to: email.trim(),
      fileName,
      attachmentBase64: encodeBase64(bytes),
      query,
      title,
    });
    // Issue #277: with the HITL setting on, dispatch is held for
    // confirmation — report the pending state, never a fake success.
    if (response.status === "pending_confirmation") {
      return `Workbook held for confirmation (ID ${response.confirmationId}). Approve it in Settings to dispatch.`;
    }
    return `Workbook emailed to ${email.trim()}.`;
  });

  const sendSlack = () => runAction("slack", async () => {
    if (!nlq.trim()) throw new Error("Enter an NLQ to send to Slack.");
    const response = await postTyped<{ handled?: boolean; error?: string }>(
      platformApiClient.POST("/api/trading/slack/test", {
        body: {
          type: "event_callback",
          event: {
            type: "app_mention",
            text: nlq.trim(),
            channel: slackChannel.trim(),
            user: userLogin || "research_report",
            ts: String(Date.now() / 1000),
            ...(email.trim() ? { email_to: email.trim() } : {}),
          },
        },
      }),
    );
    if (!response.handled) throw new Error("Slack did not handle the research query.");
    return "Research query submitted to the Slack agent.";
  });

  const askVoice = () => runAction("voice", async () => {
    if (!nlq.trim()) throw new Error("Enter an NLQ to send to the voice agent.");
    const response = await postTyped<{ spokenText?: string }>(
      platformApiClient.POST("/api/trading/voice/turn", {
        body: {
          transcript: nlq.trim(),
          userLogin,
        },
      }),
    );
    return response.spokenText || "Research query submitted to the voice agent.";
  });

  const publishWebhook = () => runAction("webhook", async () => {
    const response = await postJson<{ status?: string; confirmationId?: string }>("/api/trading/reports/webhook", {
      eventType: "research.recommendations",
      title,
      query,
      sheets,
    });
    // Issue #277: with the HITL setting on, dispatch is held for
    // confirmation — report the pending state, never a fake success.
    if (response.status === "pending_confirmation") {
      return `Recommendation report held for confirmation (ID ${response.confirmationId}). Approve it in Settings to dispatch.`;
    }
    return "Recommendation report sent to the configured signed webhook.";
  });

  return (
    <section className="research-report-actions" aria-label={`${title} export and delivery`}>
      <CardHeader title="Export and share this research" />
      <div className="research-report-controls">
        <Button type="button" disabled={Boolean(busy) || !rowsAvailable} onClick={() => void download()} loading={busy === "download"}>
          {"Download .xlsx"}
        </Button>
        <TextInput label="Email recipient (workbook or NLQ response)" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
        <Button type="button" disabled={Boolean(busy) || !rowsAvailable || !email.trim()} onClick={() => void sendEmail()} loading={busy === "email"}>
          {"Send email"}
        </Button>
      </div>
      <TextInput label="Submit the same research question to Slack or voice" multiline value={nlq} onChange={(event) => setNlq(event.target.value)} rows={2} />
      <div className="research-report-controls">
        <TextInput label="Slack channel ID" value={slackChannel} onChange={(event) => setSlackChannel(event.target.value)} placeholder="C0123456789" />
        <Button type="button" disabled={Boolean(busy) || !nlq.trim() || !slackChannel.trim()} onClick={() => void sendSlack()} loading={busy === "slack"}>
          {"Submit to Slack"}
        </Button>
        <Button type="button" disabled={Boolean(busy) || !nlq.trim()} onClick={() => void askVoice()} loading={busy === "voice"}>
          {"Ask voice agent"}
        </Button>
        <Button type="button" disabled={Boolean(busy) || !rowsAvailable} onClick={() => void publishWebhook()} loading={busy === "webhook"}>
          {"Publish recommendations"}
        </Button>
      </div>
      {status && <p className="research-report-status" role="status">{status}</p>}
      {error && <p className="research-report-error" role="alert">{error}</p>}
      <p className="ui-footnote">Research only. These channels do not place trades; report values reflect the data currently loaded in this view.</p>
    </section>
  );
}
