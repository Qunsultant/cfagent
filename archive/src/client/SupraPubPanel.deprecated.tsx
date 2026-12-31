/** @deprecated Superseded by SupraPubGeneratedSurface consuming the SupraExp generated section (#7889, CPO coordination 2026-12-18). Archived path-mirrored per gitops §22; zero callers. */
/**
 * SupraPub panel (issue #7858, program #7579 slice 6).
 *
 * The dedicated operator surface for the one delivery
 * capability: the gateway catalogue (channels + API/MCP/edge
 * gateway), the email/social channel descriptors, and a
 * send-test form that posts one real test delivery through
 * POST /api/v2/pub/send with a fresh deliveryKey per submit.
 *
 * Built strictly with src/client/components/ui/ primitives
 * and token-only styling per
 * docs/architecture/domains/UX/ux-architecture.md §6/§20 — no
 * hardcoded colors, no inline-style layout, loading is a
 * Spinner (never an empty state), async submit uses the
 * Button loading prop, and status is badge text, never color
 * alone.
 *
 * Boundaries, stated on the surface:
 * - This panel owns no store and no settings. Channel
 *   enablement stays on the Channels tab, social posting on
 *   the Marketing Hub; the links below go to those existing
 *   surfaces instead of duplicating their state here.
 * - A test send is a real delivery to the destination typed
 *   in — it is not a simulation — and the result shown is
 *   the server-confirmed status, never an optimistic "sent".
 * - Descriptors are presence booleans only; no secret value
 *   is ever read or shown here.
 *
 * All calls go through src/client/suprapubApi.ts (the typed
 * platform client, #7390).
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  CardHeader,
  EmptyState,
  Flex,
  Notice,
  PageSection,
  Select,
  Spinner,
  Stack,
  Table,
  TextInput,
  type TableColumn,
} from "./components/ui";
import { navigateToTab } from "./router";
import {
  fetchSupraPubGatewayCatalogue,
  fetchSupraPubEmailChannel,
  fetchSupraPubSocialChannel,
  isSupraPubUnauthenticated,
  newSupraPubTestDeliveryKey,
  sendSupraPubTest,
  type SupraPubGateway,
  type SupraPubGatewayCatalogue,
  type SupraPubEmailChannel,
  type SupraPubSendChannel,
  type SupraPubSendResult,
  type SupraPubSocialChannel,
} from "./suprapubApi";

const GATEWAY_COLUMNS: TableColumn<SupraPubGateway>[] = [
  { key: "name", header: "Gateway", render: (gateway) => <code>{gateway.name}</code> },
  {
    key: "surface",
    header: "Surface",
    render: (gateway) => (
      <Badge tone={gateway.surface === "api" ? "accent" : gateway.surface === "mcp" ? "info" : "neutral"} size="sm">
        {gateway.surface.toUpperCase()}
      </Badge>
    ),
  },
  { key: "path", header: "Path", render: (gateway) => <code>{gateway.path}</code> },
  { key: "description", header: "Description", render: (gateway) => gateway.description },
];

function resultTone(status: string): "success" | "warning" | "danger" {
  if (status === "delivered") return "success";
  if (status === "already_delivered" || status === "not_configured") return "warning";
  return "danger";
}

export function SupraPubPanel() {
  const [catalogue, setCatalogue] = useState<SupraPubGatewayCatalogue | null>(null);
  const [email, setEmail] = useState<SupraPubEmailChannel | null>(null);
  const [social, setSocial] = useState<SupraPubSocialChannel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [descriptorNote, setDescriptorNote] = useState("");

  const [channel, setChannel] = useState<SupraPubSendChannel>("slack");
  const [destination, setDestination] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendUnauthenticated, setSendUnauthenticated] = useState(false);
  const [result, setResult] = useState<SupraPubSendResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setUnauthenticated(false);
    setDescriptorNote("");
    try {
      // The catalogue is the panel; the descriptors enrich it.
      // A descriptor failure is noted, never fatal — and never
      // presented as "not configured", which would be a lie.
      const [gateway, emailResult, socialResult] = await Promise.all([
        fetchSupraPubGatewayCatalogue(),
        fetchSupraPubEmailChannel().then(
          (value) => ({ value, failed: false }),
          () => ({ value: null, failed: true }),
        ),
        fetchSupraPubSocialChannel().then(
          (value) => ({ value, failed: false }),
          () => ({ value: null, failed: true }),
        ),
      ]);
      setCatalogue(gateway);
      setEmail(emailResult.value);
      setSocial(socialResult.value);
      const missing = [
        emailResult.failed ? "email" : null,
        socialResult.failed ? "social" : null,
      ].filter(Boolean);
      if (missing.length > 0) {
        setDescriptorNote(
          `The ${missing.join(" and ")} channel descriptor could not be loaded; ` +
            "its configuration state is unknown, not unconfigured.",
        );
      }
    } catch (err) {
      setCatalogue(null);
      if (isSupraPubUnauthenticated(err)) {
        setUnauthenticated(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load the SupraPub gateway.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const canSend = destination.trim().length > 0 && text.trim().length > 0 && !sending;

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSend) return;
    setSending(true);
    setSendError("");
    setSendUnauthenticated(false);
    setResult(null);
    try {
      const trimmedSubject = subject.trim();
      setResult(
        await sendSupraPubTest({
          deliveryKey: newSupraPubTestDeliveryKey(),
          channel,
          destination: destination.trim(),
          ...(channel === "email" && trimmedSubject ? { subject: trimmedSubject } : {}),
          text: text.trim(),
        }),
      );
    } catch (err) {
      if (isSupraPubUnauthenticated(err)) {
        setSendUnauthenticated(true);
      } else {
        setSendError(err instanceof Error ? err.message : "The test send failed.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <PageSection>
      <Stack gap="2">
        <CardHeader
          title="SupraPub"
          subtitle="The one delivery capability — gateway catalogue, channel descriptors, and a real send test"
        />
        <Notice tone="info">
          A test send below is a real delivery to the destination you type, claimed once under a
          fresh delivery key. Channel enablement and social posting keep their existing homes —
          this panel links to them and stores nothing of its own.
        </Notice>

        {loading ? (
          <Spinner label="Loading SupraPub gateway" />
        ) : unauthenticated ? (
          <Notice tone="warning" title="Sign-in required">
            The SupraPub gateway need an authenticated session. Sign in, then reload this panel.
          </Notice>
        ) : loadError || catalogue === null ? (
          <Stack gap="2">
            <Notice tone="danger">{loadError || "The SupraPub gateway could not be loaded."}</Notice>
            <div>
              <Button type="button" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          </Stack>
        ) : (
          <>
            <Stack gap="1">
              <CardHeader title="Channels" subtitle="Every channel SupraPub delivers on" />
              <Flex gap="2" wrap>
                {catalogue.channels.map((name) => (
                  <Badge key={name} tone="accent" size="sm">
                    {name}
                  </Badge>
                ))}
              </Flex>
            </Stack>

            <Stack gap="1">
              <CardHeader title="Gateways" subtitle="API, MCP, and edge surfaces from the one registry" />
              <Table
                columns={GATEWAY_COLUMNS}
                rows={catalogue.gateway}
                rowKey={(gateway) => `${gateway.surface}:${gateway.name}:${gateway.path}`}
                caption="SupraPub gateway"
                empty={
                  <EmptyState
                    title="No gateway registered"
                    description="The gateway catalogue answered with no gateway."
                  />
                }
              />
            </Stack>

            {descriptorNote && <Notice tone="warning">{descriptorNote}</Notice>}

            {email && (
              <Stack gap="1">
                <CardHeader title="Email channel" subtitle="Configured transports (presence only)" />
                <Flex gap="2" wrap>
                  <Badge tone={email.transports.cloudflareEmailBinding ? "success" : "neutral"} size="sm">
                    Cloudflare email binding: {email.transports.cloudflareEmailBinding ? "configured" : "not configured"}
                  </Badge>
                  <Badge tone={email.transports.cfpayEmail ? "success" : "neutral"} size="sm">
                    cfpay email: {email.transports.cfpayEmail ? "configured" : "not configured"}
                  </Badge>
                </Flex>
              </Stack>
            )}

            {social && (
              <Stack gap="1">
                <CardHeader
                  title="Social channel"
                  subtitle={`Posting ${social.postingEnabled ? "enabled" : "disabled"} · live publishing ${
                    social.livePublishing ? "on" : "off"
                  }`}
                />
                <Flex gap="2" wrap>
                  {social.platforms.map((platform) => (
                    <Badge
                      key={platform.platform}
                      tone={platform.tokenConfigured ? "success" : "neutral"}
                      size="sm"
                    >
                      {platform.platform}: {platform.disposition} · token{" "}
                      {platform.tokenConfigured ? "configured" : "not configured"}
                    </Badge>
                  ))}
                </Flex>
              </Stack>
            )}
          </>
        )}

        <Stack gap="1">
          <CardHeader
            title="Send a test"
            subtitle="One real delivery through the SupraPub send gateway"
          />
          <form onSubmit={(event) => void handleSend(event)}>
            <Stack gap="2">
              <Select
                id="suprapub-test-channel"
                label="Channel"
                value={channel}
                onChange={(event) => setChannel(event.target.value as SupraPubSendChannel)}
              >
                <option value="slack">Slack</option>
                <option value="email">Email</option>
              </Select>
              <TextInput
                id="suprapub-test-destination"
                label="Destination"
                hint={channel === "slack" ? "Slack channel id or name" : "Recipient email address"}
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                required
              />
              {channel === "email" && (
                <TextInput
                  id="suprapub-test-subject"
                  label="Subject (optional)"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                />
              )}
              <TextInput
                id="suprapub-test-text"
                label="Text"
                multiline
                rows={4}
                value={text}
                onChange={(event) => setText(event.target.value)}
                required
              />
              {sendUnauthenticated && (
                <Notice tone="warning" title="Sign-in required">
                  The send gateway needs an authenticated session. Sign in, then send the test again —
                  nothing was delivered.
                </Notice>
              )}
              {sendError && <Notice tone="danger">{sendError}</Notice>}
              {result && (
                <Notice tone={resultTone(result.status)} title={`Status: ${result.status}`}>
                  {result.error
                    ? result.error
                    : result.status === "delivered"
                      ? `Delivered on ${result.channel} to ${destination.trim()}.`
                      : `The server recorded this test as ${result.status}; nothing further was sent.`}{" "}
                  <span className="ui-meta-sm">deliveryKey {result.deliveryKey}</span>
                </Notice>
              )}
              <div>
                <Button type="submit" variant="primary" disabled={!canSend} loading={sending}>
                  Send test
                </Button>
              </div>
            </Stack>
          </form>
        </Stack>

        <Stack gap="1">
          <CardHeader
            title="Existing settings surfaces"
            subtitle="SupraPub settings keep their current homes — nothing is duplicated here"
          />
          <Flex gap="2" wrap>
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigateToTab("platform-admin", "channels")}
            >
              Channel enablement (Channels tab)
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigateToTab("marketing-hub", "social")}
            >
              Social posting (Marketing Hub)
            </Button>
          </Flex>
        </Stack>
      </Stack>
    </PageSection>
  );
}
