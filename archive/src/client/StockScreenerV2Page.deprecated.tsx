/**
 * @deprecated Superseded by src/client/EquityHub.tsx (#7838): the stock-screener-v2 pilot id is retired; EquityHub at the canonical stock-hub address is the one equity screener surface.
 * Archived path-mirrored per gitops §22; zero callers.
 */
/**
 * Stock Screener v2 (#7788) — the Microsoft Fluent pilot page.
 *
 * Brand-new additive surface: the existing Stock Hub is untouched.
 * Design is the owner-approved Fluent mock (header bar, KPI cards,
 * Opportunities / Positions / Schedules tabs, Run screener +
 * Schedule actions), built only from SupraExp seam components
 * (@supra/exp) — this page never imports @fluentui directly.
 *
 * Foundations, end to end: v2 gateway only through platformApiClient;
 * PlatformContext consumed via usePlatformContext (identity/tier)
 * and the broker-environment seam (paper/live selection) — the page
 * constructs no context of its own; universe choices come from the
 * SupraReg catalogue (@supra/reg/client), never a hardcoded list.
 * Chat consumes the same operations through the MCP gateway (built-in
 * MCP client, #7793 ruling); this page is the API-gateway consumer.
 *
 * Real data only: opportunities from the screener gateway, positions
 * and account KPIs from the broker gateway, schedules from the
 * schedules gateway. Null means not reported and renders as an em
 * dash — no mock rows, no fabricated numbers.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  CalendarAddRegular,
  Card,
  Field,
  MessageBar,
  MessageBarBody,
  makeStyles,
  PlayRegular,
  Select,
  Spinner,
  SupraExpThemeProvider,
  Tab,
  TabList,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
  bindCatalogueEnum,
  EQUITY_REPORT_PRESENTATION,
  GeneratedFormSection,
  GeneratedTableSection,
  KpiCards,
  operationSchemas,
  rowSchemaOf,
  RunDigestHeader,
  type JsonSchema,
  type TabValue,
} from "@supra/exp";
import { pickerEntries } from "@supra/reg/client";
import { PageTemplate } from "./components/ui/PageTemplate";
import { PageSection } from "./components/ui/PageShell";
import { platformApiClient } from "./v2/apiClient";
import { usePlatformContext } from "./platformContextStore";
import {
  switchBrokerEnvironment,
  useBrokerEnvironment,
  type BrokerEnvironment,
} from "./brokerEnvironment";
import { useTenantProviders, labelForBroker } from "./tenantProviders";
import {
  formatMoney,
  formatSignedMoney,
  portfolioFromPayload,
  portfolioSummary,
} from "./brokerPortfolio";
import { buildMarketScreenCaptureSubmission } from "./scheduledOptionsManager/payloadBuilders";
import {
  rawRowsFromPayload,
  screenGatewayUniverse,
  screenRunMetaFromPayload,
  type ScreenRunMeta,
} from "./stockScreenerV2Model";
import type { BrokerPosition } from "../types";


const useStyles = makeStyles({
  surface: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    padding: tokens.spacingVerticalL,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  headerBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalL,
    flexWrap: "wrap",
  },
  selectorRow: {
    display: "flex",
    alignItems: "end",
    gap: tokens.spacingHorizontalM,
    flexWrap: "wrap",
  },
  actionRow: {
    display: "flex",
    gap: tokens.spacingHorizontalS,
  },
  scheduleForm: {
    display: "flex",
    alignItems: "end",
    gap: tokens.spacingHorizontalM,
    flexWrap: "wrap",
    marginBottom: tokens.spacingVerticalM,
  },
});

type ScreenerTab = "opportunities" | "positions" | "schedules";

interface ScheduleRow {
  id: string;
  callback: string;
  cron?: string;
  intervalSeconds?: number;
  paused?: boolean;
}

function errorText(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "error" in error) {
    const message = (error as { error?: unknown }).error;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
}

export function StockScreenerV2Page({ userLogin }: { userLogin?: string }) {
  const styles = useStyles();
  const platformContext = usePlatformContext();
  const environment = useBrokerEnvironment();
  const [tenantProviders] = useTenantProviders();
  const universes = useMemo(() => pickerEntries("universe"), []);
  const [universeId, setUniverseId] = useState<string>(
    () => universes.find((u) => screenGatewayUniverse(u.id))?.id ?? "",
  );
  const [tab, setTab] = useState<ScreenerTab>("opportunities");
  const [runMeta, setRunMeta] = useState<ScreenRunMeta | null>(null);
  const [positions, setPositions] = useState<BrokerPosition[]>([]);
  const [buyingPower, setBuyingPower] = useState<number | null>(null);
  const [dayGain, setDayGain] = useState<number | null>(null);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [cadenceSeconds, setCadenceSeconds] = useState(3600);
  const [notice, setNotice] = useState<string | null>(null);
  const [rawOpportunities, setRawOpportunities] = useState<Array<Record<string, unknown>>>([]);
  const [rawAllSymbols, setRawAllSymbols] = useState<Array<Record<string, unknown>>>([]);
  const [runFormSchema, setRunFormSchema] = useState<JsonSchema | null>(null);
  const [rowSchema, setRowSchema] = useState<JsonSchema | null>(null);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const headers = useMemo(
    () => ({
      "x-environment": environment,
      ...(userLogin ? { "x-user-login": userLogin } : {}),
    }),
    [environment, userLogin],
  );

  const loadSchedules = useCallback(async () => {
    const { data, error: err } = await platformApiClient.GET(
      "/api/v2/tik/api_tik_schedule_list",
      { headers },
    );
    if (err) throw new Error(errorText(err, "Schedules gateway did not answer."));
    const rows = (data as { data?: unknown } | undefined)?.data;
    setSchedules((Array.isArray(rows) ? rows : []) as ScheduleRow[]);
  }, [headers]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [latest, brokerPositions] = await Promise.all([
        platformApiClient.GET("/api/v2/screener/latest", { headers }),
        platformApiClient.GET("/api/v2/broker/positions", { headers }),
      ]);
      if (latest.error) {
        throw new Error(errorText(latest.error, "Screener gateway did not answer."));
      }
      setRawOpportunities(rawRowsFromPayload(latest.data, "opportunities"));
      setRawAllSymbols(rawRowsFromPayload(latest.data, "allStocks"));
      setRunMeta(screenRunMetaFromPayload(latest.data));
      if (brokerPositions.error) {
        throw new Error(
          errorText(brokerPositions.error, "Broker positions gateway did not answer."),
        );
      }
      const portfolio = portfolioFromPayload(brokerPositions.data);
      const summary = portfolioSummary(portfolio.account, portfolio.positions);
      setPositions(portfolio.positions);
      setBuyingPower(summary.buyingPower);
      setDayGain(summary.dayGain);
      await loadSchedules();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load screener data.");
    } finally {
      setLoading(false);
    }
  }, [headers, loadSchedules]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Generated sections derive from the published operation schema
  // (API-layer Zod -> OpenAPI). Universe choices bind to the SupraReg
  // catalogue, mapped to gateway values; unsupported catalogue universes
  // are not offered.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v2/openapi.json", { headers });
        if (!response.ok) throw new Error(`spec gateway answered ${response.status}`);
        const document: unknown = await response.json();
        const { request, response: responseSchema } = operationSchemas(
          document,
          "/api/v2/screener/screen_run",
          "post",
        );
        if (cancelled) return;
        if (!request) throw new Error("screen operation schema not published");
        const catalogueOptions = universes.flatMap((entry) => {
          const gatewayValue = screenGatewayUniverse(entry.id);
          return gatewayValue ? [{ value: gatewayValue, label: entry.shortName }] : [];
        });
        setRunFormSchema(bindCatalogueEnum(request, "universe", catalogueOptions));
        setRowSchema(rowSchemaOf(responseSchema, "opportunities"));
        setSchemaError(null);
      } catch (cause) {
        if (!cancelled) {
          setSchemaError(
            cause instanceof Error ? cause.message : "Operation schema unavailable.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [headers, universes]);

  const runScreener = useCallback(async (formData?: Record<string, unknown>) => {
    const gatewayUniverse = screenGatewayUniverse(universeId);
    if (!gatewayUniverse) {
      setError("The selected catalogue universe has no screen-gateway equivalent yet.");
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: err } = await platformApiClient.POST(
        "/api/v2/screener/screen_run",
        {
          headers,
          body: {
            ...(formData ?? {}),
            universe: ((formData?.universe as string | undefined) ?? gatewayUniverse) as
              | "NASDAQ100"
              | "SP100"
              | "SP500"
              | "RUSSELL2000"
              | "ETF"
              | "LEV_ETF"
              | "ALL",
          },
        },
      );
      if (err) throw new Error(errorText(err, "Screen run failed."));
      setRawOpportunities(rawRowsFromPayload(data, "opportunities"));
      setRawAllSymbols(
        rawRowsFromPayload(data, "allStocks").length > 0
          ? rawRowsFromPayload(data, "allStocks")
          : rawRowsFromPayload(data, "stocks"),
      );
      setRunMeta(screenRunMetaFromPayload(data));
      setTab("opportunities");
      setNotice("Screen complete — opportunities below are the run's standouts.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Screen run failed.");
    } finally {
      setRunning(false);
    }
  }, [headers, universeId]);

  const createSchedule = useCallback(async () => {
    const gatewayUniverse = screenGatewayUniverse(universeId);
    if (!gatewayUniverse) {
      setError("The selected catalogue universe has no screen-gateway equivalent yet.");
      return;
    }
    const built = buildMarketScreenCaptureSubmission({
      universe: gatewayUniverse,
      filters: {},
      scheduleType: "interval",
      intervalSeconds: cadenceSeconds,
    });
    if ("error" in built) {
      setError(built.error);
      return;
    }
    setScheduling(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: err } = await platformApiClient.POST(
        "/api/v2/tik/api_tik_schedule_create",
        {
          headers,
          body: {
            operation: "mcp_screener_screen_run",
            cron: `*/${Math.max(1, Math.round(cadenceSeconds / 60))} * * * *`,
            timezone: "UTC",
            executionMode: "manual",
            provenance: { universe: gatewayUniverse, capture: built.requestBody },
          },
        },
      );
      if (err || !data) {
        throw new Error(errorText(err, "Failed to create schedule."));
      }
      setNotice(
        "Schedule created in manual mode — resume it under Schedules to start it.",
      );
      await loadSchedules();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to create schedule.");
    } finally {
      setScheduling(false);
    }
  }, [cadenceSeconds, headers, loadSchedules, universeId]);

  const brokerLabel = labelForBroker(tenantProviders, tenantProviders.brokerId);

  const kpiRibbon = (
    <KpiCards
      cards={[
        {
          label: "Buying power",
          value: formatMoney(buyingPower),
          detail:
            buyingPower === null
              ? "Not reported by the broker gateway"
              : `${brokerLabel} · ${environment}`,
        },
        {
          label: "Day P&L",
          value: formatSignedMoney(dayGain),
          detail:
            dayGain === null
              ? "Not reported by the broker gateway"
              : `${positions.length} open position${positions.length === 1 ? "" : "s"}`,
        },
      ]}
    />
  );

  return (
    <SupraExpThemeProvider>
    <PageTemplate
      title="Stock Screener v2"
      scopeNote="Fluent pilot surface over the v2 screener, broker, and schedules gateway. The existing Stock Hub is unchanged."
      kpiRibbon={kpiRibbon}
    >
      <PageSection>
        <div className={styles.surface}>
          <div className={styles.headerBar}>
            <Text size={500} weight="semibold">
              SupraExp · Screener
            </Text>
            <div className={styles.selectorRow}>
              <Field label="Universe">
                <Select
                  value={universeId}
                  onChange={(_, data) => setUniverseId(data.value)}
                >
                  {universes.map((u) => {
                    const supported = screenGatewayUniverse(u.id) !== null;
                    return (
                      <option key={u.id} value={u.id} disabled={!supported}>
                        {supported
                          ? u.shortName
                          : `${u.shortName} (not on screen gateway yet)`}
                      </option>
                    );
                  })}
                </Select>
              </Field>
              <Field label="Environment">
                <Select
                  value={environment}
                  onChange={(_, data) =>
                    void switchBrokerEnvironment(data.value as BrokerEnvironment)
                  }
                >
                  <option value="paper">Paper</option>
                  <option value="live">Live</option>
                </Select>
              </Field>
              <Badge appearance="tint">
                {brokerLabel}
                {platformContext ? ` · ${platformContext.tier}` : ""}
              </Badge>
            </div>
          </div>

          <div className={styles.headerBar}>
            <TabList
              selectedValue={tab}
              onTabSelect={(_, data) => setTab(data.value as ScreenerTab)}
            >
              <Tab value={"opportunities" as TabValue}>Opportunities</Tab>
              <Tab value={"positions" as TabValue}>Positions</Tab>
              <Tab value={"schedules" as TabValue}>Schedules</Tab>
            </TabList>
            <div className={styles.actionRow}>
              <Button
                appearance="primary"
                icon={<PlayRegular />}
                disabled={running || loading}
                onClick={() => void runScreener()}
              >
                {running ? "Running…" : "Run screener"}
              </Button>
              <Button
                icon={<CalendarAddRegular />}
                onClick={() => setTab("schedules")}
              >
                Schedule
              </Button>
            </div>
          </div>

          {error ? (
            <MessageBar intent="error">
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          ) : null}
          {notice ? (
            <MessageBar intent="success">
              <MessageBarBody>{notice}</MessageBarBody>
            </MessageBar>
          ) : null}

          {loading ? (
            <Spinner label="Loading screener data" />
          ) : tab === "opportunities" ? (
            <>
              <Card>
                <Text size={400} weight="semibold" block>
                  Run a screen
                </Text>
                {schemaError ? (
                  <MessageBar intent="warning">
                    <MessageBarBody>
                      Generated form unavailable: {schemaError}. The Run
                      screener button above still runs the selected universe.
                    </MessageBarBody>
                  </MessageBar>
                ) : runFormSchema ? (
                  <GeneratedFormSection
                    sectionId="equityhub.run-form"
                    schema={runFormSchema}
                    formData={
                      screenGatewayUniverse(universeId)
                        ? { universe: screenGatewayUniverse(universeId) }
                        : {}
                    }
                    submitLabel={running ? "Running…" : "Run screener"}
                    disabled={running}
                    onSubmit={(formData) => void runScreener(formData)}
                  />
                ) : (
                  <Spinner label="Loading operation schema" />
                )}
              </Card>
              <Card>
                <RunDigestHeader run={runMeta} />
                <Text size={400} weight="semibold" block>
                  Opportunities
                </Text>
                <GeneratedTableSection
                  sectionId="equityhub.opportunities-table"
                  ariaLabel="Opportunities"
                  rowSchema={rowSchema}
                  rows={rawOpportunities}
                  presentation={EQUITY_REPORT_PRESENTATION}
                  emptyText="No standout opportunities in the latest run. Run the screener to screen the selected universe."
                />
                {rawAllSymbols.length > 0 ? (
                  <>
                    <Text size={400} weight="semibold" block>
                      All screened symbols
                    </Text>
                    <GeneratedTableSection
                      sectionId="equityhub.all-symbols-table"
                      ariaLabel="All screened symbols"
                      rowSchema={rowSchema}
                      rows={rawAllSymbols}
                      presentation={EQUITY_REPORT_PRESENTATION}
                      emptyText="No screened symbols reported."
                    />
                  </>
                ) : null}
              </Card>
            </>
          ) : tab === "positions" ? (
            <Card>
              {positions.length === 0 ? (
                <Text block>
                  No open positions reported for {brokerLabel} ({environment}).
                </Text>
              ) : (
                <Table aria-label="Positions">
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell>Symbol</TableHeaderCell>
                      <TableHeaderCell>Quantity</TableHeaderCell>
                      <TableHeaderCell>Market value</TableHeaderCell>
                      <TableHeaderCell>Day gain</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positions.map((position, index) => (
                      <TableRow key={`${position.symbol}-${index}`}>
                        <TableCell>
                          <Text weight="semibold">{position.symbol}</Text>
                        </TableCell>
                        <TableCell>{position.quantity}</TableCell>
                        <TableCell>{formatMoney(position.marketValue)}</TableCell>
                        <TableCell>
                          {formatSignedMoney(position.daysGain)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          ) : (
            <Card>
              <div className={styles.scheduleForm}>
                <Field label="Cadence">
                  <Select
                    value={String(cadenceSeconds)}
                    onChange={(_, data) =>
                      setCadenceSeconds(Number(data.value))
                    }
                  >
                    <option value="3600">Every hour</option>
                    <option value="86400">Every day</option>
                  </Select>
                </Field>
                <Button
                  appearance="primary"
                  icon={<CalendarAddRegular />}
                  disabled={scheduling}
                  onClick={() => void createSchedule()}
                >
                  {scheduling ? "Scheduling…" : "Schedule this screen"}
                </Button>
              </div>
              {schedules.length === 0 ? (
                <Text block>No schedules reported by the schedules gateway.</Text>
              ) : (
                <Table aria-label="Schedules">
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell>Job</TableHeaderCell>
                      <TableHeaderCell>Cadence</TableHeaderCell>
                      <TableHeaderCell>State</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {schedules.map((schedule) => (
                      <TableRow key={schedule.id}>
                        <TableCell>{schedule.callback}</TableCell>
                        <TableCell>
                          {schedule.cron ??
                            (schedule.intervalSeconds
                              ? `Every ${schedule.intervalSeconds}s`
                              : "—")}
                        </TableCell>
                        <TableCell>
                          {schedule.paused ? "Paused" : "Active"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          )}
        </div>
      </PageSection>
    </PageTemplate>
    </SupraExpThemeProvider>
  );
}
