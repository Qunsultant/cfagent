/**
 * SupraPub generated surface (#7889, program #7579; CPO
 * coordination 2026-12-18).
 *
 * Consumption contract: SupraPub operations are registered in
 * SupraReg (SUPRAPUB_REGISTRY_ENTRY + the derived
 * SUPRAPUB_OPERATION_REGISTRATIONS in the gateway registry), and
 * the one SupraExp generated section renders them. This file is
 * composition only — it fetches the gateway catalogue (each
 * operation carries the input JSON Schema derived from its
 * registry Zod schema) and renders one GeneratedFormSection
 * (@supra/exp, the sole Fluent/RJSF importer) per operation.
 * No second schema-form generator lives here or anywhere in
 * SupraPub: the parallel SchemaOperationForm/SupraPubPanel were
 * deleted in this change.
 *
 * Submitting a generated form is a real invocation of that gateway;
 * the server-confirmed result or refusal is shown verbatim.
 * Gateways keep their own auth (scope, feature gates, webhook
 * HMAC) server-side. This surface owns no store and no
 * settings — channel enablement and social posting keep their
 * existing homes, linked below.
 */
import { useCallback, useEffect, useState } from "react";
import { GeneratedFormSection, SupraExpThemeProvider } from "@supra/exp";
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
import {
  fetchSupraPubGatewayCatalogue,
  invokeSupraPubOperation,
  isSupraPubUnauthenticated,
  type SupraPubCatalogueOperation,
  type SupraPubGatewayCatalogue,
} from "./suprapubApi";

type OperationOutcome =
  | { kind: "result"; body: unknown }
  | { kind: "error"; message: string };

export function SupraPubGeneratedSurface() {
  const [catalogue, setCatalogue] = useState<SupraPubGatewayCatalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [outcomes, setOutcomes] = useState<Record<string, OperationOutcome>>({});
  const [running, setRunning] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setUnauthenticated(false);
    try {
      setCatalogue(await fetchSupraPubGatewayCatalogue());
    } catch (err) {
      setCatalogue(null);
      if (isSupraPubUnauthenticated(err)) {
        setUnauthenticated(true);
      } else {
        setLoadError(
          err instanceof Error ? err.message : "Failed to load the SupraPub gateway.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (operation: SupraPubCatalogueOperation, values: Record<string, unknown>) => {
      setRunning((prev) => ({ ...prev, [operation.name]: true }));
      try {
        const body = await invokeSupraPubOperation(operation, values);
        setOutcomes((prev) => ({ ...prev, [operation.name]: { kind: "result", body } }));
      } catch (err) {
        setOutcomes((prev) => ({
          ...prev,
          [operation.name]: {
            kind: "error",
            message: err instanceof Error ? err.message : `${operation.name} failed.`,
          },
        }));
      } finally {
        setRunning((prev) => ({ ...prev, [operation.name]: false }));
      }
    },
    [],
  );

  return (
    <PageSection>
      <Stack gap="2">
        <CardHeader
          title="SupraPub"
          subtitle="The one delivery capability — every operation, rendered by the SupraExp generated section from its registered gateway schema"
        />
        <Notice tone="info">
          Each form below is the SupraExp generated section for a SupraReg-registered
          SupraPub operation; submitting invokes the real gateway and shows the
          server-confirmed result or refusal. Scope, feature gates, and webhook HMAC
          are enforced server-side. Channel enablement and social posting keep their
          existing homes — this surface links to them and stores nothing of its own.
        </Notice>

        {loading ? (
          <Spinner label="Loading SupraPub gateway" />
        ) : unauthenticated ? (
          <Notice tone="warning" title="Sign-in required">
            The SupraPub gateway need an authenticated session. Sign in, then reload this surface.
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
        ) : catalogue.operations.length === 0 ? (
          <EmptyState
            title="No operations registered"
            description="The gateway catalogue answered with no operations."
          />
        ) : (
          <SupraExpThemeProvider theme="light">
            <Stack gap="2">
              {catalogue.operations.map((operation) => {
                const outcome = outcomes[operation.name];
                return (
                  <Stack key={operation.name} gap="1">
                    <CardHeader
                      title={operation.name}
                      subtitle={`${operation.method.toUpperCase()} ${operation.path} · ${operation.scope}${
                        operation.ingressPath ? ` · ingress ${operation.ingressPath}` : ""
                      } — ${operation.description}`}
                    />
                    <GeneratedFormSection
                      sectionId={`suprapub.${operation.name}`}
                      schema={operation.inputSchema as Record<string, unknown>}
                      submitLabel={`Run ${operation.name}`}
                      disabled={running[operation.name]}
                      onSubmit={(values) => void run(operation, values)}
                    />
                    {outcome?.kind === "result" ? (
                      <Notice tone="success" title="Server result">
                        <pre>{JSON.stringify(outcome.body, null, 2)}</pre>
                      </Notice>
                    ) : outcome?.kind === "error" ? (
                      <Notice tone="danger">{outcome.message}</Notice>
                    ) : null}
                  </Stack>
                );
              })}
            </Stack>
          </SupraExpThemeProvider>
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
