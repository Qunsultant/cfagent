/**
 * SupraPub panel (#7889, program #7579 slice D; originally
 * #7858 slice 6).
 *
 * Schema-driven operator surface for the one delivery
 * capability: the panel reads the door catalogue, and every
 * catalogue operation renders with a form generated from the
 * input JSON Schema the catalogue carries (derived
 * server-side from the registry Zod schema). There is no
 * hand-written form, no hand-rendered badge section, and no
 * per-operation UI code — a new registry operation appears
 * here operable with zero panel change, and the panel cannot
 * drift from the doors.
 *
 * Boundaries, stated on the surface:
 * - Submitting a generated form is a real invocation of that
 *   door, not a simulation; the result shown is the
 *   server-confirmed body or refusal, never optimistic.
 * - Doors keep their own auth: scope, feature gates, and
 *   HMAC ingress (webhook operations) are enforced
 *   server-side and a refusal is shown verbatim.
 * - This panel owns no store and no settings. Channel
 *   enablement stays on the Channels tab, social posting on
 *   the Marketing Hub; the links below go to those existing
 *   surfaces instead of duplicating their state here.
 *
 * Built strictly with src/client/components/ui/ primitives
 * and token-only styling per
 * docs/architecture/UX/ux-architecture.md §6/§20. All calls
 * go through src/client/suprapubApi.ts.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  CardHeader,
  EmptyState,
  Flex,
  Notice,
  PageSection,
  Spinner,
  Stack,
} from "./components/ui";
import { navigateToTab } from "./router";
import { SchemaOperationForm } from "./SchemaOperationForm";
import {
  fetchSupraPubDoorCatalogue,
  invokeSupraPubOperation,
  isSupraPubUnauthenticated,
  type SupraPubDoorCatalogue,
} from "./suprapubApi";

export function SupraPubPanel() {
  const [catalogue, setCatalogue] = useState<SupraPubDoorCatalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [unauthenticated, setUnauthenticated] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setUnauthenticated(false);
    try {
      setCatalogue(await fetchSupraPubDoorCatalogue());
    } catch (err) {
      setCatalogue(null);
      if (isSupraPubUnauthenticated(err)) {
        setUnauthenticated(true);
      } else {
        setLoadError(
          err instanceof Error ? err.message : "Failed to load the SupraPub doors.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PageSection>
      <Stack gap="2">
        <CardHeader
          title="SupraPub"
          subtitle="The one delivery capability — every operation, with a form generated from its door schema"
        />
        <Notice tone="info">
          Each form below is generated from the operation&apos;s input schema in the door
          catalogue; submitting invokes the real door and shows the server-confirmed result
          or refusal. Scope, feature gates, and webhook HMAC are enforced server-side.
          Channel enablement and social posting keep their existing homes — this panel links
          to them and stores nothing of its own.
        </Notice>

        {loading ? (
          <Spinner label="Loading SupraPub doors" />
        ) : unauthenticated ? (
          <Notice tone="warning" title="Sign-in required">
            The SupraPub doors need an authenticated session. Sign in, then reload this panel.
          </Notice>
        ) : loadError || catalogue === null ? (
          <Stack gap="2">
            <Notice tone="danger">{loadError || "The SupraPub doors could not be loaded."}</Notice>
            <div>
              <Button type="button" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          </Stack>
        ) : catalogue.operations.length === 0 ? (
          <EmptyState
            title="No operations registered"
            description="The door catalogue answered with no operations."
          />
        ) : (
          catalogue.operations.map((operation) => (
            <Stack key={operation.name} gap="1">
              <CardHeader
                title={operation.name}
                subtitle={`${operation.method.toUpperCase()} ${operation.path} · ${operation.scope}${
                  operation.ingressPath
                    ? ` · ingress ${operation.ingressPath}`
                    : ""
                } — ${operation.description}`}
              />
              <SchemaOperationForm
                idPrefix={`suprapub-op-${operation.name}`}
                inputSchema={
                  operation.inputSchema as Record<string, unknown>
                }
                submitLabel={`Run ${operation.name}`}
                onSubmit={(values) => invokeSupraPubOperation(operation, values)}
              />
            </Stack>
          ))
        )}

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
