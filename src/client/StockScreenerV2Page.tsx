/**
 * Stock Screener v2 (#7788) — the Microsoft Fluent pilot page.
 *
 * Brand-new additive surface: the existing Stock Hub is untouched.
 * Design is the owner-approved Fluent mock (header bar, KPI cards,
 * Opportunities / Positions / Schedules tabs, Run screener +
 * Schedule actions), built only from SupraExp seam components
 * (@supra/exp) — this page never imports @fluentui directly.
 *
 * Foundations, end to end: v2 doors only through platformApiClient;
 * PlatformContext consumed via usePlatformContext (identity/tier)
 * and the broker-environment seam (paper/live selection) — the page
 * constructs no context of its own; universe choices come from the
 * SupraReg catalogue (@supra/reg/client), never a hardcoded list.
 * Chat consumes the same operations through the MCP door (built-in
 * MCP client, #7793 ruling); this page is the API-door consumer.
 *
 * Real data only: opportunities from the screener doors, positions
 * and account KPIs from the broker doors, schedules from the
 * schedules door. Null means not reported and renders as an em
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
  opportunitiesFromPayload,
  screenDoorUniverse,
  screenRunMetaFromPayload,
  type OpportunityRow,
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
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: tokens.spacingHorizontalL,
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

function num(value: number | null, digits = 2): string {
  return value === null ? "—" : value.toFixed(digits);
}

export function StockScreenerV2Page({ userLogin }: { userLogin?: string }) {
  const styles = useStyles();
  const platformContext = usePlatformContext();
  const environment = useBrokerEnvironment();
  const [tenantProviders] = useTenantProviders();
  const universes = useMemo(() => pickerEntries("universe"), []);
  const [universeId, setUniverseId] = useState<string>(
    () => universes.find((u) => screenDoorUniverse(u.id))?.id ?? "",
  );
  const [tab, setTab] = useState<ScreenerTab>("opportunities");
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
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
  const [error, setError] = useState<string | null>(null);

  const headers = useMemo(
    () => ({
      "x-environment": environment,
      ...(userLogin ? { "x-user-login": userLogin } : {}),
    }),
    [environment, userLogin],
  );

  const loadSchedules = useCallback(async () => {
    const { data, error: err } = await platformApiClient.GET("/api/schedules", {
      headers,
    });
    if (err) throw new Error(errorText(err, "Schedules door did not answer."));
    setSchedules((data?.schedules ?? []) as ScheduleRow[]);
  }, [headers]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [latest, brokerPositions] = await Promise.all([
        platformApiClient.GET("/api/screener/latest", { headers }),
        platformApiClient.GET("/api/broker/positions", { headers }),
      ]);
      if (latest.error) {
        throw new Error(errorText(latest.error, "Screener door did not answer."));
      }
      setOpportunities(opportunitiesFromPayload(latest.data));
      setRunMeta(screenRunMetaFromPayload(latest.data));
      if (brokerPositions.error) {
        throw new Error(
          errorText(brokerPositions.error, "Broker positions door did not answer."),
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

  const runScreener = useCallback(async () => {
    const doorUniverse = screenDoorUniverse(universeId);
    if (!doorUniverse) {
      setError("The selected catalogue universe has no screen-door equivalent yet.");
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: err } = await platformApiClient.POST(
        "/api/market-data/screen",
        {
          headers,
          body: {
            universe: doorUniverse as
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
      setOpportunities(opportunitiesFromPayload(data));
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
    const doorUniverse = screenDoorUniverse(universeId);
    if (!doorUniverse) {
      setError("The selected catalogue universe has no screen-door equivalent yet.");
      return;
    }
    const built = buildMarketScreenCaptureSubmission({
      universe: doorUniverse,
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
        "/api/schedules/create",
        { headers, body: built.requestBody },
      );
      if (err || !data?.success) {
        throw new Error(errorText(err, "Failed to create schedule."));
      }
      setNotice(
        "Schedule created paused — resume it under Schedules to start it.",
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
    <div className={styles.kpiGrid}>
    <Card>
      <Text size={200}>Buying power</Text>
      <Text size={600} weight="semibold" block>
        {formatMoney(buyingPower)}
      </Text>
      <Text size={200}>
        {buyingPower === null
          ? "Not reported by the broker door"
          : `${brokerLabel} · ${environment}`}
      </Text>
    </Card>
    <Card>
      <Text size={200}>Day P&amp;L</Text>
      <Text size={600} weight="semibold" block>
        {formatSignedMoney(dayGain)}
      </Text>
      <Text size={200}>
        {dayGain === null
          ? "Not reported by the broker door"
          : `${positions.length} open position${positions.length === 1 ? "" : "s"}`}
      </Text>
    </Card>
    </div>
  );

  return (
    <SupraExpThemeProvider>
    <PageTemplate
      title="Stock Screener v2"
      scopeNote="Fluent pilot surface over the v2 screener, broker, and schedules doors. The existing Stock Hub is unchanged."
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
                    const supported = screenDoorUniverse(u.id) !== null;
                    return (
                      <option key={u.id} value={u.id} disabled={!supported}>
                        {supported
                          ? u.shortName
                          : `${u.shortName} (not on screen door yet)`}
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
            <Card>
              {runMeta ? (
                <Text size={200} block>
                  {[
                    runMeta.universe,
                    runMeta.provider,
                    runMeta.totalScanned !== null
                      ? `${runMeta.totalScanned} scanned`
                      : null,
                    runMeta.matchedCount !== null
                      ? `${runMeta.matchedCount} matched`
                      : null,
                    runMeta.scannedAt,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Latest screener run"}
                </Text>
              ) : null}
              {opportunities.length === 0 ? (
                <Text block>
                  No standout opportunities in the latest run. Run the screener
                  to screen the selected universe.
                </Text>
              ) : (
                <Table aria-label="Opportunities">
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell>Symbol</TableHeaderCell>
                      <TableHeaderCell>Signal</TableHeaderCell>
                      <TableHeaderCell>Score</TableHeaderCell>
                      <TableHeaderCell>Last price</TableHeaderCell>
                      <TableHeaderCell>Day change</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {opportunities.map((row) => (
                      <TableRow key={row.symbol}>
                        <TableCell>
                          <Text weight="semibold">{row.symbol}</Text>
                          {row.companyName ? (
                            <Text size={200} block>
                              {row.companyName}
                            </Text>
                          ) : null}
                        </TableCell>
                        <TableCell>{row.signal ?? "—"}</TableCell>
                        <TableCell>{num(row.momentumScore, 1)}</TableCell>
                        <TableCell>
                          {row.lastPrice === null
                            ? "—"
                            : formatMoney(row.lastPrice)}
                        </TableCell>
                        <TableCell>
                          {row.changePercent === null
                            ? "—"
                            : `${row.changePercent >= 0 ? "+" : ""}${row.changePercent.toFixed(2)}%`}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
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
                <Text block>No schedules reported by the schedules door.</Text>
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
