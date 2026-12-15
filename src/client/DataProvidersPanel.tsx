/**
 * Data Providers settings section (issue #1180, consolidated #2723).
 *
 * Tabular admin surface for the data-provider platform: renders the
 * E3 lifecycle API's own view (GET /api/data-providers — configs,
 * verification evidence, declared capabilities, and the registry's
 * servability per capability route) along with consolidated provider
 * connectivity and health metrics from former ProviderConnectivityDashboard.
 *
 * Drives the lifecycle through standard actions:
 *   - Configure
 *   - Verify
 *   - Disable / Enable
 *   - Deprovision
 *
 * Issue #7523 — provider configuration, credentials, health, and
 * routes ONLY. Jobs, runs, and job status live on Workflows (one
 * run place, one ledger); the feed/enrich/analyze/generate/deliver/
 * chain columns landed there column for column (mapping in
 * docs/plans/CAIO/7523-feed-jobs-and-supratap-decisions.md 18.1).
 */

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, EmptyState, Flex, Notice, PageSection, Spinner, Stack, Table, type BadgeTone, type TableColumn, Tabs, TabPanel, TextInput, useToast, type TabOption } from "./components/ui";
import { useUrlSyncedTabs } from "./useUrlSyncedTabs";
import {
  fetchDataProviders,
  fmtCaptureBytes,
  fmtDataProviderTime,
  postDataProviderAction,
  providerDisplayName,
  type CapabilityRouteView,
  type DataProviderActionName,
  type DataProviderHealthStatus,
  type DataProviderView,
} from "./dataProvidersApi";
import { routeHref } from "./deepLinks";

const ACTION_PAST: Record<DataProviderActionName, string> = {
  configure: "configured",
  verify: "verified",
  enable: "enabled",
  disable: "disabled",
  deprovision: "deprovisioned",
};

interface ETradeScopePresence {
  loginScoped: boolean;
  unscoped: boolean;
  internalId: boolean;
  aliasLogin: boolean;
}

interface ETradeStatus {
  authenticated?: boolean;
  tokenScopes?: ETradeScopePresence;
}

function scopeLines(scopes: ETradeScopePresence): Array<{ scope: string; present: boolean }> {
  return [
    { scope: "login-scoped", present: scopes.loginScoped },
    { scope: "unscoped", present: scopes.unscoped },
    { scope: "internal-id", present: scopes.internalId },
    { scope: "alias-login", present: scopes.aliasLogin },
  ];
}

function isETradeProvider(view: DataProviderView): boolean {
  return view.adapterKind === "etrade" || view.id === "etrade";
}

/** Plain-language labels for the E6 capture-derived health status. */
const HEALTH_STATUS_LABELS: Record<DataProviderHealthStatus, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  down: "Down",
  "no-data": "No data yet",
};

const HEALTH_STATUS_TONES: Record<DataProviderHealthStatus, BadgeTone> = {
  healthy: "success",
  degraded: "warning",
  down: "danger",
  "no-data": "neutral",
};

/**
 * The provider table, shared by the overview tab (all providers) and
 * each provider tab (one row). One component: the two tables are the
 * same table with different columns and rows, not two bespoke tables;
 * the Table primitive's own `ui-table` styling applies, inside a
 * `ui-scroll-frame` container.
 */
function ProviderTable({
  columns,
  rows,
}: {
  columns: TableColumn<DataProviderView>[];
  rows: DataProviderView[];
}) {
  return (
    <Table<DataProviderView>
      columns={columns}
      rows={rows}
      rowKey={(view) => view.id}
      rowProps={(view) => ({
        "data-provider-id": view.id,
      } as React.HTMLAttributes<HTMLTableRowElement>)}
      containerClassName="ui-scroll-frame"
    />
  );
}

export function DataProvidersPanel() {
  const toast = useToast();
  const [providers, setProviders] = useState<DataProviderView[]>([]);
  const [routes, setRoutes] = useState<CapabilityRouteView[]>([]);
  const [etradeStatus, setEtradeStatus] = useState<ETradeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState("");
  /** Provider id with a POST outstanding — its buttons are disabled. */
  const [actingId, setActingId] = useState<string | null>(null);
  const [confirmingDeprovisionId, setConfirmingDeprovisionId] = useState<string | null>(null);
  const [configuringId, setConfiguringId] = useState<string | null>(null);
  const [configureRef, setConfigureRef] = useState("");
  const [configureName, setConfigureName] = useState("");
  const [registerId, setRegisterId] = useState("");
  const [registerPrecedence, setRegisterPrecedence] = useState("");
  const [registering, setRegistering] = useState(false);

  // #3978: the inner tabs live in `?providerTab=` via the shared hook
  // (the IAAA pattern, one level down — `view` is taken by the admin
  // section). The valid set is data-driven (provider ids arrive with
  // the list), so any non-empty value is accepted here; the render
  // falls back to overview for an id with no provider yet (unknown,
  // or still loading) — a deep link opened before the list loads still
  // lands on its tab once the list arrives.
  const { activeTab, handleTabChange } = useUrlSyncedTabs<string>({
    param: "providerTab",
    isValid: (value): value is string =>
      typeof value === "string" && value.length > 0,
    defaultTab: "overview",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchDataProviders();
      setProviders(data.providers);
      setRoutes(data.routes);
      setNeedsAuth(false);
    } catch (err: any) {
      if (err?.status === 401 || err?.code === "auth_required") {
        setNeedsAuth(true);
        setProviders([]);
        setRoutes([]);
      } else {
        setError(err?.message || "Failed to load data providers.");
        setProviders([]);
        setRoutes([]);
      }
    } finally {
      setLoading(false);
    }

    try {
      const res = await fetch("/api/v2/sec/etrade/oauth/status");
      const data = (await res.json().catch(() => null)) as ETradeStatus | null;
      setEtradeStatus(res.ok && data ? data : null);
    } catch {
      setEtradeStatus(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (
    view: DataProviderView,
    action: DataProviderActionName,
    body?: Record<string, unknown>
  ) => {
    setActingId(view.id);
    setError("");
    try {
      await postDataProviderAction(view.id, action, body);
      const past = ACTION_PAST[action] ?? `${action}d`;
      toast.success(`Provider "${view.id}" ${past}.`);
      setConfirmingDeprovisionId(null);
      setConfiguringId(null);
      await load();
    } catch (err: any) {
      setError(err?.message || `Failed to ${action} provider "${view.id}".`);
    } finally {
      setActingId(null);
    }
  };

  const handleConfigureSave = async (view: DataProviderView) => {
    const body: Record<string, unknown> = {
      credentialRef: configureRef.trim(),
    };
    if (configureName.trim()) body.displayName = configureName.trim();
    await runAction(view, "configure", body);
  };

  const handleRegister = async () => {
    const id = registerId.trim();
    if (!id) return;
    setRegistering(true);
    setError("");
    try {
      const body: Record<string, unknown> = {};
      const precedenceText = registerPrecedence.trim();
      if (precedenceText) {
        const precedence = Number.parseInt(precedenceText, 10);
        if (!Number.isNaN(precedence)) body.precedence = precedence;
      }
      await postDataProviderAction(id, "register", body);
      setRegisterId("");
      setRegisterPrecedence("");
      await load();
    } catch (err: any) {
      setError(err?.message || `Failed to register provider "${id}".`);
    } finally {
      setRegistering(false);
    }
  };

  const openConfigure = (view: DataProviderView) => {
    setConfiguringId(view.id);
    setConfigureRef(view.credentialRef ?? "");
    const name = view.config?.displayName;
    setConfigureName(typeof name === "string" ? name : "");
    setConfirmingDeprovisionId(null);
  };

  // #3978: the full detail columns, built once per render. The overview
  // reuses the same definitions filtered to its summary columns; the
  // provider-name cell is a deep link to that provider's tab only on
  // the overview (on its own tab the name is plain text — a link to
  // the current tab would go nowhere).
  const buildColumns = (linkProviderName: boolean): TableColumn<DataProviderView>[] => [
    {
      key: "provider",
      header: "Provider",
      render: (view) => (
        <Stack gap="0">
          {linkProviderName ? (
            <a
              className="ui-link"
              href={routeHref("data-hub", { providerTab: view.id })}
              onClick={(event) => {
                event.preventDefault();
                handleTabChange(view.id);
              }}
            >
              {providerDisplayName(view)}
            </a>
          ) : (
            <strong>{providerDisplayName(view)}</strong>
          )}
          <code className="ui-mono">{view.id}</code>
          <Stack gap="0" className="ui-meta">
            <span>{`Adapter: ${view.adapterKind}`}</span>
            <span>{`Precedence: ${view.precedence}`}</span>
          </Stack>
        </Stack>
      ),
    },
    {
      key: "state",
      header: "Lifecycle & State",
      render: (view) => (
        <Stack gap="0">
          <span className="ui-label">{view.lifecycleState}</span>
          <span className="ui-meta-sm">{view.enabled ? "Enabled" : "Disabled"}</span>
          <Stack gap="0" className="ui-meta">
            <span>{`Serving: ${view.serving ? "Yes" : "No"}`}</span>
            <span>
              {"Credential reference: "}
              {view.credentialRef ? <code>{view.credentialRef}</code> : "None"}
            </span>
            {view.verification ? (
              <span>
                {`Verified ${fmtDataProviderTime(view.verification.verifiedAt)} by ${view.verification.verifiedBy} — ${view.verification.summary}`}
              </span>
            ) : (
              <span>Not verified</span>
            )}
          </Stack>
        </Stack>
      ),
    },
    {
      key: "health",
      header: "Health & Telemetry",
      render: (view) => (
        <Stack gap="0">
          {view.health ? (
            <Stack gap="0" className="ui-meta">
              <Flex align="center" gap="2" wrap>
                <Badge size="sm" tone={HEALTH_STATUS_TONES[view.health.status]}>
                  {HEALTH_STATUS_LABELS[view.health.status] ?? view.health.status}
                </Badge>
                <span>{`Captures: ${view.health.totalCaptures}`}</span>
                <span>{`Failure rate: ${Math.round(view.health.failureRate * 100)}%`}</span>
                <span>{`Last 24h: ${view.health.capturesLast24h} captures, ${view.health.failuresLast24h} failed`}</span>
              </Flex>
              <Flex gap="2" wrap>
                <span>{`Last success: ${fmtDataProviderTime(view.health.lastSuccessAt)}`}</span>
                <span>{`Last failure: ${fmtDataProviderTime(view.health.lastFailureAt)}`}</span>
                <span>{`Captured data: ${fmtCaptureBytes(view.health.totalRawBytes)}`}</span>
              </Flex>
              {typeof view.health.fetchFailureRate === "number" &&
                typeof view.health.fetchAttempts === "number" && (
                  <Flex gap="2" wrap>
                    <span>{`Fetch failure rate: ${Math.round(view.health.fetchFailureRate * 100)}%`}</span>
                    <span>{`${view.health.fetchFailures ?? 0} of ${view.health.fetchAttempts} attempts failed`}</span>
                    {view.health.lastFetchFailureAt && (
                      <span>{`Latest fetch failure: ${fmtDataProviderTime(view.health.lastFetchFailureAt)}${
                        view.health.latestFetchFailureKind
                          ? ` (${view.health.latestFetchFailureKind})`
                          : ""
                      }`}</span>
                    )}
                  </Flex>
                )}
              {Object.keys(view.health.byCapability ?? {}).length > 0 && (
                <Stack gap="0">
                  {Object.entries(view.health.byCapability).map(([capability, agg]) => (
                    <span key={capability}>
                      {`${capability}: ${agg.totalCaptures} captures (${agg.failedCount} failed)`}
                    </span>
                  ))}
                </Stack>
              )}
            </Stack>
          ) : (
            <span className="ui-meta-sm">Health unavailable</span>
          )}
        </Stack>
      ),
    },
    {
      key: "capabilities",
      header: "Capabilities & Routes",
      render: (view) => {
        const myRoutes = routes.filter(
          (r) => r.primaryProviderId === view.id || r.gapFillProviderId === view.id
        );
        return (
          <Stack gap="0">
            <Stack gap="0" className="ui-meta">
              <span>
                {`Capabilities: ${
                  view.declaredCapabilities.length > 0
                    ? view.declaredCapabilities.join(", ")
                    : "None declared"
                }`}
              </span>
            </Stack>
            {myRoutes.length > 0 && (
              <Stack gap="0">
                {myRoutes.map((route) => (
                  <Flex key={route.capability} gap="2" wrap className="ui-meta-sm">
                    <strong>{route.capability}</strong>
                    <strong>{`Tier: ${route.minTier === "premium" ? "Premium" : "Freemium"}`}</strong>
                    <span>{`Primary: ${route.primaryProviderId}`}</span>
                    <span>{`Gap-fill: ${route.gapFillProviderId ?? "—"}`}</span>
                    <span>{`Resolves: ${route.resolves ? "Yes" : "No"}`}</span>
                    {route.error && <span className="ui-danger">{route.error}</span>}
                  </Flex>
                ))}
              </Stack>
            )}
          </Stack>
        );
      },
    },
    {
      key: "connectivity",
      header: "Connectivity & Session",
      render: (view) => (
        <Stack gap="0">
          {isETradeProvider(view) ? (
            <Stack gap="0" className="ui-meta">
              {etradeStatus === null ? (
                <span>E*TRADE session presence unavailable for this session.</span>
              ) : (
                <>
                  <span>
                    <strong>Panel (signed-in session):</strong>{" "}
                    {etradeStatus.authenticated ? "connected" : "not connected"}
                  </span>
                  <span>
                    <strong>Token presence by scope:</strong>{" "}
                    {etradeStatus.tokenScopes
                      ? scopeLines(etradeStatus.tokenScopes)
                          .map((line) => `${line.scope}: ${line.present ? "present" : "absent"}`)
                          .join(" · ")
                      : "scope presence unavailable"}
                  </span>
                </>
              )}
            </Stack>
          ) : (
            <Stack gap="0" className="ui-meta">
              <span>
                {view.verification ? "Connectivity verified" : "Awaiting verification"}
              </span>
              <span>
                {view.credentialRef ? "Credential reference set" : "No credential configured"}
              </span>
            </Stack>
          )}
        </Stack>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (view) => {
        const busy = actingId === view.id;
        return (
          <Stack gap="1">
            {confirmingDeprovisionId === view.id ? (
              <Flex align="center" gap="1" wrap>
                <span className="ui-meta">
                  Deprovision this provider? Its capability routes are withdrawn and its
                  credential reference is cleared.
                </span>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void runAction(view, "deprovision")}
                  loading={busy}
                  disabled={busy}
                >
                  Confirm deprovision
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmingDeprovisionId(null)}
                  disabled={busy}
                >
                  Cancel
                </Button>
              </Flex>
            ) : (
              <Flex align="center" gap="1" wrap>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => openConfigure(view)}
                >
                  Configure
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void runAction(view, "verify")}
                >
                  Verify
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void runAction(view, view.enabled ? "disable" : "enable")}
                >
                  {view.enabled ? "Disable" : "Enable"}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  tone="subtle"
                  disabled={busy}
                  onClick={() => {
                    setConfirmingDeprovisionId(view.id);
                    setConfiguringId(null);
                  }}
                >
                  Deprovision
                </Button>
              </Flex>
            )}

            {configuringId === view.id && (
              <Stack gap="2">
                <TextInput
                  id="dpp-configure-credential-ref"
                  label="Credential reference"
                  placeholder="env:PROVIDER_API_KEY"
                  value={configureRef}
                  onChange={(event) => setConfigureRef(event.target.value)}
                />
                <TextInput
                  id="dpp-configure-display-name"
                  label="Display name (optional)"
                  placeholder="e.g. Yahoo Finance"
                  value={configureName}
                  onChange={(event) => setConfigureName(event.target.value)}
                />
                <Flex gap="2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleConfigureSave(view)}
                    loading={busy}
                    disabled={busy}
                  >
                    Save configuration
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setConfiguringId(null)}
                    disabled={busy}
                  >
                    Cancel
                  </Button>
                </Flex>
              </Stack>
            )}
          </Stack>
        );
      },
    },
  ];

  // #3978: the inner tab strip. The valid set is data-driven (provider
  // ids arrive with the list), so the hook accepts any non-empty value
  // and the render falls back to overview for an id with no provider
  // yet (unknown, or still loading) — a deep link opened before the
  // list loads still lands on its tab once the list arrives.
  const activeProvider = providers.find((p) => p.id === activeTab) ?? null;
  const effectiveTab =
    activeTab === "add" ? "add" : activeProvider ? activeTab : "overview";
  const providerTabs: TabOption<string>[] = [
    { id: "overview", label: "Overview" },
    ...providers.map((p) => ({ id: p.id, label: providerDisplayName(p) })),
    { id: "add", label: "Add provider" },
  ];
  const columns = buildColumns(false);
  // Overview: the summary columns only — provider, lifecycle/state,
  // health. Every detail column lives on its provider tab.
  const overviewColumns = buildColumns(true).filter((column) =>
    ["provider", "state", "health"].includes(column.key),
  );

  return (
    <PageSection>
      <Stack gap="3">
      <p className="ui-meta">
        Market-data providers are provisioned through a unified lifecycle: register, configure a
        credential <em>reference</em> (never the secret itself), verify connectivity, then enable.
        Disabling preserves configuration; deprovisioning withdraws capability routes and clears credentials.
      </p>

      {error && (
        <Notice tone="danger" onDismiss={() => setError("")}>
          {error}
        </Notice>
      )}
      <Flex>
        <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading} disabled={loading}>
          ↻ Refresh
        </Button>
      </Flex>

      <Tabs
        tabs={providerTabs}
        value={effectiveTab}
        onChange={handleTabChange}
        ariaLabel="Data providers"
        idBase="data-providers"
      />
      <TabPanel idBase="data-providers" tabId="overview" active={effectiveTab === "overview"}>
        {loading ? (
          <Flex align="center" gap="2">
            <Spinner size="sm" /> Loading data providers…
          </Flex>
        ) : needsAuth ? (
          <EmptyState
            title="Sign-in required"
            description="Please log in to view and manage data providers."
          />
        ) : providers.length === 0 ? (
          <EmptyState
            title="No data providers configured"
            description="Register a provider below to start its provisioning lifecycle. Providers appear here with their lifecycle state, verification evidence, and capability routes."
          />
        ) : (
          <ProviderTable columns={overviewColumns} rows={providers} />
        )}
      </TabPanel>
      {providers.map((view) => (
        <TabPanel key={view.id} idBase="data-providers" tabId={view.id} active={effectiveTab === view.id}>
          <ProviderTable columns={columns} rows={[view]} />
        </TabPanel>
      ))}
      <TabPanel idBase="data-providers" tabId="add" active={effectiveTab === "add"}>
        {needsAuth ? (
          <EmptyState
            title="Sign-in required"
            description="Please log in to view and manage data providers."
          />
        ) : (
          <Flex align="end" gap="2" wrap>
            <TextInput
              id="dpp-register-id"
              label="New provider ID"
              placeholder="e.g. alpaca"
              value={registerId}
              onChange={(event) => setRegisterId(event.target.value)}
              wrapperClassName="ui-grow"
            />
            <TextInput
              id="dpp-register-precedence"
              label="Precedence (optional)"
              placeholder="e.g. 3"
              value={registerPrecedence}
              onChange={(event) => setRegisterPrecedence(event.target.value)}
              wrapperClassName="ui-grow"
            />
            <Button
              variant="primary"
              onClick={() => void handleRegister()}
              loading={registering}
              disabled={registering || registerId.trim() === ""}
            >
              Register provider
            </Button>
          </Flex>
        )}
      </TabPanel>
      </Stack>
    </PageSection>
  );
}
