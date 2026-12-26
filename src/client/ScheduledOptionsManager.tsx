import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button, Card, CardHeader, Flex, Notice, Stack } from "./components/ui";
import { subscribeOptionsLatest, refreshOptionsLatest } from "./optionsLatestShared";
import { apiFetch as fetch } from "./apiFetch";
import { defaultUniverseId } from "../config/defaultUniverse";
import {
  cancelSchedule,
  createSchedule,
  getSchedule,
  listSchedules,
  pauseSchedule,
  resumeSchedule,
  serviceCodedMessage,
  triggerSystemJob,
} from "./jobsApi";
import { listProfiles } from "./scannerApi";
import { listPresets, type ScreenerPreset } from "./ScreenerPresetManager";
import type { StrategyProfile } from "../trading/client";
import { etToUtcCron } from "./options/cronTime";
import "./scheduledOptions.css";
import type {
  CreatableJob,
  DiscoveryInputModel,
  DiscoveryRequestDraft,
  NoViewConstraintsDraft,
  OptionsRunSummary,
  ScheduleFormState,
  ScheduleMode,
  ScheduledOptionsManagerProps,
  ScheduledTaskItem,
} from "./scheduledOptionsManager/types";
import {
  TRIGGER_ROUTES,
  systemJobFor,
  triggerRouteFor,
} from "./scheduledOptionsManager/systemJobs";
import {
  blankDiscoveryRequestDraft,
  discoveryDraftFromRequest,
} from "./scheduledOptionsManager/discoveryRequests";
import { profileDerivationBlockReason } from "./scheduledOptionsManager/profileDerived";
import {
  blankNoViewConstraintsDraft,
  noViewDraftFromConstraintSets,
} from "./scheduledOptionsManager/noView";
import { cadenceNeedsOptIn, payloadOf } from "./scheduledOptionsManager/format";
import { scheduleTitle } from "./scheduledOptionsManager/scheduleDetail";
import { saveEditedSchedule } from "./scheduledOptionsManager/scheduleEdit";
import {
  buildOptionsRunNowPayload,
  buildScheduleSubmission,
  parseSymbolsText,
} from "./scheduledOptionsManager/payloadBuilders";
import { LiveResultPreview } from "./scheduledOptionsManager/LiveResultPreview";
import { LatestRunsSection } from "./scheduledOptionsManager/LatestRunsSection";
import { SchedulesSection } from "./scheduledOptionsManager/SchedulesSection";
import { ScheduleFormModal } from "./scheduledOptionsManager/ScheduleFormModal";
import { QuickCreateModal } from "./scheduledOptionsManager/QuickCreateModal";
import {
  quickCreateJobs,
  runQuickCreate,
  type QuickCreateJob,
  type QuickCreateResultItem,
} from "./scheduledOptionsManager/quickCreate";
import { ScheduleDetailModal } from "./scheduledOptionsManager/ScheduleDetailModal";
import { ConfirmModal } from "./scheduledOptionsManager/ConfirmModal";

export type {
  CreatableJob,
  DiscoveryInputModel,
  DiscoveryRequestDraft,
  NoViewConstraintsDraft,
  OptionsRunSummary,
  ScheduleFormState,
  ScheduleMode,
  ScheduledOptionsManagerProps,
  ScheduledTaskItem,
  SystemJobInfo,
} from "./scheduledOptionsManager/types";
export {
  JOB_CALLBACKS,
  SYSTEM_JOBS,
  TRIGGER_ROUTES,
  systemJobFor,
  triggerRouteFor,
} from "./scheduledOptionsManager/systemJobs";
export {
  DISCOVERY_REQUEST_LIMIT,
  blankDiscoveryRequestDraft,
  buildDiscoveryRequests,
  discoveryDraftFromRequest,
} from "./scheduledOptionsManager/discoveryRequests";
export {
  buildProfileDerivedPayload,
  parseDerivedSymbols,
  profileDerivationBlockReason,
} from "./scheduledOptionsManager/profileDerived";
export {
  NO_VIEW_DEFAULT_MIN_POP,
  blankNoViewConstraintsDraft,
  buildNoViewPayload,
  formatNoViewConstraints,
  noViewDraftFromConstraintSets,
} from "./scheduledOptionsManager/noView";
export { formatNextRun, formatPayloadValue } from "./scheduledOptionsManager/format";
export {
  buildOptionsRunNowPayload,
  buildScheduleSubmission,
  parseSymbolsText,
  validateScheduleCriteriaClient,
} from "./scheduledOptionsManager/payloadBuilders";
import { createClientLogger } from "./clientLogger";

const log = createClientLogger("client/ScheduledOptionsManager");

export function ScheduledOptionsManager({
  activeEnv = "paper",
  userLogin,
  onPreviewTrade,
  onSendPrompt,
  groupFilter = "all",
  refreshSignal,
  // Issue #4329 S2 (#4331): the schedules home owns the ONE list and passes
  // false; the standalone default keeps the embedded section as before.
  showSchedulesSection = true,
  // Issue #4332 (#4329 S3): the two fields the latest-runs card carried now ride
  // the one ledger; the schedules home hides the card, standalone use keeps it.
  showLatestRuns = true,
  // Issue #7320 S2: the creation hero lives on the create view only.
  showCreateHero = true,
  // The page's Edit control asks this manager to open its form for a schedule
  // the hosted section used to own; the nonce lets the same id re-open.
  editRequest,
}: ScheduledOptionsManagerProps) {
  // Schedules List State
  const [schedules, setSchedules] = useState<ScheduledTaskItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Issue #223: autonomous options runs persisted by the DO (last 20 kept).
  const [latestRuns, setLatestRuns] = useState<OptionsRunSummary[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  // Issue #5895 — quick create: one action creates schedules for each
  // job with defaults (the catalogue's form jobs, all creatable ones
  // ticked). Results stay in the dialog until it closes.
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateSubmitting, setQuickCreateSubmitting] = useState(false);
  const [quickCreateResults, setQuickCreateResults] = useState<QuickCreateResultItem[] | null>(
    null,
  );
  // Destructive actions confirm in one dialog that names the schedule
  // (Details and Edit are non-destructive, so they are separate dialogs).
  const [deleteTarget, setDeleteTarget] = useState<ScheduledTaskItem | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);

  // Form State
  const [jobType, setJobType] = useState<CreatableJob>("optionsAnalysis");
  const [targetSymbols, setTargetSymbols] = useState("");
  const [maxItems, setMaxItems] = useState(100);
  const [targetUniverse, setTargetUniverse] = useState<string>(defaultUniverseId());
  const [sector, setSector] = useState("Technology");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minMarketCap, setMinMarketCap] = useState("");
  const [maxPe, setMaxPe] = useState("");
  const [trendFilter, setTrendFilter] = useState("");
  // Issue #1499 (#940-E): stored stocks preset for market-screen schedules.
  const [presetId, setPresetId] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleMode>("interval");
  const [intervalSeconds, setIntervalSeconds] = useState(3600);
  const [cronExpression, setCronExpression] = useState(() =>
    etToUtcCron({ hour: 9, minute: 30, daysOfWeek: "1-5" }),
  );
  const [delaySeconds, setDelaySeconds] = useState(1800);
  const [scheduledDate, setScheduledDate] = useState("");
  // Issue #4235 — the owner's explicit opt-in to a sub-daily
  // cadence for this schedule. Off by default; the create form
  // resets it, the edit form hydrates it from the schedule's
  // current cadence.
  const [subDailyOptIn, setSubDailyOptIn] = useState(false);
  const [thesis, setThesis] = useState<"bullish" | "bearish" | "neutral" | "directional">(
    "bullish",
  );
  const [riskProfile, setRiskProfile] = useState<"conservative" | "balanced" | "aggressive">(
    "balanced",
  );
  // Issue #5189: the schedule's run target. Empty = the tenant's context.
  const [brokerId, setBrokerId] = useState<string>("");
  const [mode, setMode] = useState<"" | "paper" | "live">("");
  const [accountId, setAccountId] = useState<string>("");
  const [pushToSlack, setPushToSlack] = useState(true);
  const [slackChannel, setSlackChannel] = useState("#options-alerts");
  const [emailTo, setEmailTo] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  // Saved discovery views edited by the create form (issue #126).
  const [discoveryRequests, setDiscoveryRequests] = useState<DiscoveryRequestDraft[]>([
    blankDiscoveryRequestDraft(),
  ]);
  // Profile-derived discovery form state (issue #533): the input
  // model switch, the symbol source (symbols XOR watchlist name),
  // and the Strategy Profile picker.
  const [discoveryInputModel, setDiscoveryInputModel] =
    useState<DiscoveryInputModel>("saved-request");
  const [derivedSource, setDerivedSource] = useState<"symbols" | "watchlist">("symbols");
  const [derivedSymbolsText, setDerivedSymbolsText] = useState("");
  const [derivedWatchlistName, setDerivedWatchlistName] = useState("");
  const [derivedProfileId, setDerivedProfileId] = useState("");
  const [profiles, setProfiles] = useState<StrategyProfile[]>([]);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  // Issue #3655 S4b: the caller's stocks presets, for resolving a
  // stock schedule's presetId to its name in the list row and the
  // Details dialog. Best-effort, like the profiles load: a failed
  // load leaves the list empty and the detail falls back to the
  // stored preset id — the client never invents a preset name.
  // The create form keeps its own fetch (it predates this slice);
  // rewiring its ownership is out of scope here.
  const [stockPresets, setStockPresets] = useState<ScreenerPreset[]>([]);
  // No-view discovery form state (issue #534): the shared constraint
  // editor, plus whether the schedule being edited was armed with
  // per-symbol constraints the shared editor cannot represent
  // verbatim (surfaced in the form when true).
  const [noViewDraft, setNoViewDraft] = useState<NoViewConstraintsDraft>(
    blankNoViewConstraintsDraft(),
  );
  const [noViewDivergent, setNoViewDivergent] = useState(false);

  const updateNoViewDraft = (patch: Partial<NoViewConstraintsDraft>) =>
    setNoViewDraft((prev) => ({ ...prev, ...patch }));

  const updateDiscoveryRequest = (idx: number, patch: Partial<DiscoveryRequestDraft>) =>
    setDiscoveryRequests((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  // On-Demand Execution State: which trigger is in flight — "hero" for
  // the banner Trigger Now button, otherwise the schedule's id.
  const [triggeringKey, setTriggeringKey] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<any | null>(null);

  // Details dialog state (GET /api/schedules/:id, fetched when the
  // dialog opens). The dialog renders the row's canonical model
  // immediately and adds the server's run definition once it lands.
  const [detailsTarget, setDetailsTarget] = useState<ScheduledTaskItem | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) => ({
      ...extra,
      "x-environment": activeEnv,
      "x-user-login": userLogin,
    }),
    [activeEnv, userLogin],
  );

  // Fetch Schedules (issue #3121 Phase 2, #3123 — the one client module).
  const fetchSchedules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rawList = await listSchedules(authHeaders());
      const items = rawList.filter(
        (s: any) =>
          s &&
          typeof s === "object" &&
          typeof s.id === "string" &&
          (s.callback === "autonomousMarketScreen" ||
            s.callback === "autonomousOptionsAnalysis" ||
            s.callback === "autonomousStrategyDiscovery"),
      );
      // Boundary cast (same precedent as SchedulesPanel, #3123): the
      // list item's `type` is optional — a paused/legacy row may carry
      // no timing type — while ScheduledTaskItem requires one of the
      // four forms. The cards tolerate that, as they did when this
      // fetch was untyped; the rows are the same endpoint's rows.
      setSchedules(items as unknown as ScheduledTaskItem[]);
    } catch (err: any) {
      log.warn("scheduledOptionsManager.fetch_schedules_failed", {
        message: "[ScheduledOptionsManager] Note on fetching schedules",
        error: err instanceof Error ? err.message : String(err),
      });
      setSchedules([]);
      // A server error message rides the thrown error (as before,
      // when the else branch read data.error); a bare transport
      // failure keeps the generic message.
      setError(
        err instanceof Error && err.message && !err.message.startsWith("HTTP")
          ? err.message
          : "Unable to connect to durable scheduling service. Check your connection or trigger analysis directly.",
      );
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  // Strategy Profiles for the profile-derived discovery form and
  // for resolving profile names on schedule rows (issue #533; rows since #2329).
  // Best-effort: a failed load leaves the picker empty with the
  // error shown in the form, and cards fall back to the stored
  // profile id — the client never invents a profile name.
  useEffect(() => {
    let cancelled = false;
    listProfiles(activeEnv, userLogin)
      .then((list) => {
        if (!cancelled) {
          setProfiles(list);
          setProfilesError(null);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setProfiles([]);
          setProfilesError(err?.message || "Failed to load strategy profiles");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeEnv, userLogin]);

  useEffect(() => {
    let cancelled = false;
    listPresets(userLogin)
      .then((all) => {
        if (!cancelled) setStockPresets(all.filter((p) => p.assetClass === "stocks"));
      })
      .catch(() => {
        if (!cancelled) setStockPresets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userLogin]);

  // Issue #4329 S2 (#4331): the page's Edit control carries a request; honor it
  // once the schedule it names is loaded. A ref stops the effect re-firing.
  const lastEditNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!editRequest) return;
    if (lastEditNonce.current === editRequest.nonce) return;
    const item = schedules.find((s) => s.id === editRequest.scheduleId);
    if (!item) return;
    lastEditNonce.current = editRequest.nonce;
    handleEditSchedule(item);
  }, [editRequest, schedules]);

  // Issue #2470 S4: latest autonomous options runs, via the shared
  // subscription (one network poll per cadence even when
  // AutonomousOptionsRuns is mounted too). Cadence, hidden-pause,
  // and externalized tuning live in the shared module, unchanged
  // from #2422. Mount and host-refresh show the loading flag; poll
  // ticks update silently, so the indicator no longer flashes every
  // cadence (data updates identically). Failure is reported, never
  // faked.
  useEffect(() => {
    setRunsLoading(true);
    return subscribeOptionsLatest((snap) => {
      setRunsLoading(false);
      if (snap.ok) {
        setLatestRuns((snap.runs as OptionsRunSummary[]).slice(0, 5));
        setRunsError(null);
      } else {
        setRunsError(snap.error || `HTTP ${snap.status}`);
      }
    });
  }, []);

  // Open the modal for a NEW schedule (never an edit session).
  const openCreateModal = () => {
    setEditingScheduleId(null);
    setJobType("optionsAnalysis");
    setTargetUniverse(defaultUniverseId());
    setTargetSymbols("");
    setMaxItems(100);
    setSector("Technology");
    setMinPrice("");
    setMaxPrice("");
    setMinMarketCap("");
    setMaxPe("");
    setTrendFilter("");
    setPresetId("");
    setDiscoveryRequests([blankDiscoveryRequestDraft()]);
    setDiscoveryInputModel("saved-request");
    setDerivedSource("symbols");
    setDerivedSymbolsText("");
    setDerivedWatchlistName("");
    setDerivedProfileId("");
    setNoViewDraft(blankNoViewConstraintsDraft());
    setNoViewDivergent(false);
    // Issue #2438: create applies the CREATE defaults — never the
    // leftovers of a previous edit session.
    setPushToSlack(true);
    setSlackChannel("#options-alerts");
    setEmailTo("");
    setWebhookUrl("");
    // Issue #4235: a new schedule starts opted out (the default
    // daily ceiling); the owner opts in per schedule, explicitly.
    setSubDailyOptIn(false);
    setModalOpen(true);
  };

  // Issue #5895 — open the quick-create modal (fresh results each time).
  const openQuickCreateModal = () => {
    setQuickCreateResults(null);
    setQuickCreateOpen(true);
  };

  // Issue #5895 — create the ticked jobs in one action through the
  // existing POST /api/schedules/create wrapper (one call per job,
  // per-job results). Created rows refetch into the one list, where
  // the existing Edit control edits them like any other row.
  const handleQuickCreateSubmit = async (selected: QuickCreateJob[]) => {
    setQuickCreateSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const results = await runQuickCreate(
        selected,
        (body) => createSchedule(body, authHeaders()),
        activeEnv,
      );
      setQuickCreateResults(results);
      const created = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok);
      if (created > 0) {
        // Issue #6482 — quick-created schedules land paused; only an
        // explicit resume starts them.
        setSuccessMsg(
          `✓ Quick create: ${created} of ${results.length} schedules created paused. Resume them under Schedules to start them.`,
        );
        fetchSchedules();
      }
      if (failed.length > 0) {
        setError(
          `Quick create: ${failed
            .map((r) => `${r.label}: ${r.error ?? "Create failed"}`)
            .join("; ")}`,
        );
      }
    } finally {
      setQuickCreateSubmitting(false);
    }
  };

  // Edit a user-created stock screen, options screen, or discovery schedule.
  const handleEditSchedule = (item: ScheduledTaskItem) => {
    setEditingScheduleId(item.id);
    const payload = payloadOf(item);
    if (item.callback === "autonomousStrategyDiscovery") {
      setJobType("strategyDiscovery");
      if (payload.inputModel === "no-view") {
        // Hydrate the no-view editor from the payload's constraint
        // sets (issue #534): the model switch, the symbol list, and
        // the shared constraints (with the divergence flag when the
        // sets were armed per-symbol).
        setDiscoveryInputModel("no-view");
        const { draft, shared } = noViewDraftFromConstraintSets(
          Array.isArray(payload.constraintSets) ? payload.constraintSets : [],
        );
        setNoViewDraft(draft);
        setNoViewDivergent(!shared);
        setDiscoveryRequests([blankDiscoveryRequestDraft()]);
      } else if (payload.inputModel === "profile-derived") {
        // Hydrate the profile-derived editor from the payload
        // (issue #533): the model switch, the one symbol source the
        // payload carries, and the profile it derives under.
        setDiscoveryInputModel("profile-derived");
        const syms = Array.isArray(payload.symbols)
          ? payload.symbols.filter((s: any) => typeof s === "string")
          : [];
        setDerivedSymbolsText(syms.join(", "));
        const watchlistName =
          typeof payload.watchlistName === "string" ? payload.watchlistName : "";
        setDerivedWatchlistName(watchlistName);
        setDerivedSource(watchlistName ? "watchlist" : "symbols");
        setDerivedProfileId(typeof payload.profileId === "string" ? payload.profileId : "");
        setDiscoveryRequests([blankDiscoveryRequestDraft()]);
      } else {
        setDiscoveryInputModel("saved-request");
        const saved = Array.isArray(payload.requests) ? payload.requests : [];
        setDiscoveryRequests(
          saved.length > 0 ? saved.map(discoveryDraftFromRequest) : [blankDiscoveryRequestDraft()],
        );
      }
      // Issue #2438 (conflicting-state rule): hydrate delivery from the
      // stored payload, never from form leftovers. The discovery schema
      // persists slackChannel/emailTo/webhookUrl but NOT pushToSlack, so
      // the checkbox derives from stored channel presence — the same
      // condition the save path uses to keep the channel — which keeps
      // the edit round-trip exact without inventing a stored flag.
      setSlackChannel(typeof payload.slackChannel === "string" ? payload.slackChannel : "");
      setPushToSlack(
        typeof payload.slackChannel === "string" && payload.slackChannel.trim() !== "",
      );
      setEmailTo(typeof payload.emailTo === "string" ? payload.emailTo : "");
      setWebhookUrl(typeof payload.webhookUrl === "string" ? payload.webhookUrl : "");
    } else {
      setJobType(item.callback === "autonomousMarketScreen" ? "marketScreen" : "optionsAnalysis");
      const syms = payload.symbols;
      setTargetSymbols(Array.isArray(syms) ? syms.join(", ") : "");
      setMaxItems(Number.isSafeInteger(payload.maxItems) ? payload.maxItems : 100);
      setTargetUniverse(
        typeof payload.universe === "string"
          ? payload.universe
          : item.callback === "autonomousMarketScreen"
            ? defaultUniverseId()
            : "",
      );
      setSector(typeof payload.sector === "string" ? payload.sector : "Technology");
      setPresetId(typeof payload.presetId === "string" ? payload.presetId : "");
      setThesis(payload.thesis || "bullish");
      setRiskProfile(payload.riskProfile || "balanced");
      // Issue #5189: hydrate the stored run target; absent stays "tenant default".
      setBrokerId(typeof payload.brokerId === "string" ? payload.brokerId : "");
      setMode(payload.mode === "paper" || payload.mode === "live" ? payload.mode : "");
      setAccountId(typeof payload.accountId === "string" ? payload.accountId : "");
      // Issue #2438 (conflicting-state rule): edit shows the stored
      // value or the empty/off state — never the create defaults.
      // Previously an absent pushToSlack read as true (!== false) and
      // an absent channel kept the previous/default value, while
      // Details showed "Not configured" for the same record.
      setPushToSlack(payload.pushToSlack === true);
      setSlackChannel(typeof payload.slackChannel === "string" ? payload.slackChannel : "");
      setEmailTo(typeof payload.emailTo === "string" ? payload.emailTo : "");
      setWebhookUrl(typeof payload.webhookUrl === "string" ? payload.webhookUrl : "");
      if (payload.filters) {
        setMinPrice(payload.filters.minPrice != null ? String(payload.filters.minPrice) : "");
        setMaxPrice(payload.filters.maxPrice != null ? String(payload.filters.maxPrice) : "");
        setMinMarketCap(
          payload.filters.minMarketCap != null ? String(payload.filters.minMarketCap) : "",
        );
        // Issue #959: the canonical filter fields are maxPeRatio and
        // momentum. The pre-#959 form sent filters.maxPe / filters.trend,
        // which are NOT StockScreenerFilter fields and were silently
        // ignored by the engine. maxPe hydrates from the legacy name
        // for stored schedules (same meaning, renamed field); the
        // legacy trend values never had engine semantics, so only the
        // canonical momentum hydrates.
        setMaxPe(
          payload.filters.maxPeRatio != null
            ? String(payload.filters.maxPeRatio)
            : payload.filters.maxPe != null
              ? String(payload.filters.maxPe)
              : "",
        );
        setTrendFilter(payload.filters.momentum || "");
      } else {
        setMinPrice("");
        setMaxPrice("");
        setMinMarketCap("");
        setMaxPe("");
        setTrendFilter("");
      }
    }
    setScheduleType(
      item.type === "cron" || item.type === "delayed" || item.type === "scheduled"
        ? item.type
        : "interval",
    );
    if (item.intervalSeconds) setIntervalSeconds(item.intervalSeconds);
    if (item.cron) setCronExpression(item.cron);
    if (item.delayInSeconds) setDelaySeconds(item.delayInSeconds);
    // Issue #4235 — an edited schedule keeps its opt-in: a
    // sub-daily cadence hydrates checked (the schedule was already
    // opted in when it was created), a daily-or-less one unchecked.
    setSubDailyOptIn(
      cadenceNeedsOptIn(
        item.type,
        item.type === "interval"
          ? item.intervalSeconds
          : item.type === "cron"
            ? item.cron
            : undefined,
      ),
    );
    setModalOpen(true);
  };

  // Create or Update Schedule
  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    // S7: the one payload-construction path — the kind builders in
    // scheduledOptionsManager/payloadBuilders (golden-pinned against
    // the bodies this inline code used to submit).
    const built = buildScheduleSubmission({
      jobType,
      targetSymbols,
      maxItems,
      targetUniverse,
      sector,
      minPrice,
      maxPrice,
      minMarketCap,
      maxPe,
      trendFilter,
      presetId,
      scheduleType,
      intervalSeconds,
      cronExpression,
      delaySeconds,
      scheduledDate,
      subDailyOptIn,
      thesis,
      riskProfile,
      brokerId,
      mode,
      accountId,
      pushToSlack,
      slackChannel,
      emailTo,
      webhookUrl,
      discoveryRequests,
      discoveryInputModel,
      derivedSource,
      derivedSymbolsText,
      derivedWatchlistName,
      derivedProfileId,
      noViewDraft,
      environment: activeEnv,
    });
    if ("error" in built) {
      setError(built.error);
      setSubmitting(false);
      return;
    }
    const requestBody: any = built.requestBody;

    try {
      // Issue #6210 — create FIRST, cancel the replaced schedule
      // only after the create succeeds (saveEditedSchedule): a
      // refused create leaves the original schedule untouched
      // instead of deleting it.
      const result = await saveEditedSchedule(
        {
          create: (body) => createSchedule(body as any, authHeaders()),
          cancel: (id) => cancelSchedule(id, authHeaders()),
        },
        editingScheduleId,
        requestBody,
      );

      if (result.ok) {
        setSuccessMsg(
          editingScheduleId
            ? `✓ Schedule updated successfully!${result.warning ? ` ${result.warning}` : ""}`
            : // Issue #6482 — a new schedule is created paused; only an
              // explicit resume starts it.
              `✓ Schedule created paused! Resume it under Schedules to start it. (ID: ${result.scheduleId || "paused"})`,
        );
        setEditingScheduleId(null);
        setModalOpen(false);
        fetchSchedules();
      } else {
        setError(result.error || "Failed to save schedule");
      }
    } catch (err: any) {
      setError((serviceCodedMessage(err) ?? err.message) || "Failed to save schedule");
    } finally {
      setSubmitting(false);
    }
  };

  // Cancel Schedule — the actual POST.
  const doCancelSchedule = async (scheduleId: string) => {
    try {
      const data = await cancelSchedule(scheduleId, authHeaders());
      if (data.cancelled) {
        setSuccessMsg(`✓ Schedule ${scheduleId} cancelled`);
        fetchSchedules();
      } else {
        setError("Failed to cancel schedule");
      }
    } catch (err: any) {
      setError((serviceCodedMessage(err) ?? err.message) || "Failed to cancel schedule");
    }
  };

  const handleCancelSchedule = async (item: ScheduledTaskItem) => {
    setDeleteTarget(item);
  };

  // S7: pause/resume folded in from the nav panel (issue #273
  // routes). Pausing keeps the definition in the unified store; the
  // list keeps the row with its Paused badge.
  const handlePauseResume = async (item: ScheduledTaskItem) => {
    setError(null);
    setSuccessMsg(null);
    try {
      if (item.paused) {
        await resumeSchedule(item.id, authHeaders());
      } else {
        await pauseSchedule(item.id, authHeaders());
      }
      setSuccessMsg(`✓ Schedule ${item.id} ${item.paused ? "resumed" : "paused"}`);
      fetchSchedules();
    } catch (err: any) {
      setError((serviceCodedMessage(err) ?? err.message) || "Failed to update schedule");
    }
  };

  // Run one schedule's own job on demand, via that job's trigger route.
  const handleTriggerCard = async (item: ScheduledTaskItem) => {
    const route = triggerRouteFor(item.callback);
    if (!route) return;
    setTriggeringKey(item.id);
    setError(null);
    setSuccessMsg(null);
    try {
      const data = await triggerSystemJob(route, payloadOf(item), authHeaders());
      if (data && data.success !== false && !data.error) {
        const label = systemJobFor(item.callback)?.label || "Autonomous Options Intelligence";
        if (item.callback === "autonomousOptionsAnalysis") {
          if (data.data) setLiveResult(data.data);
          setSuccessMsg(
            `✓ ${label} executed! Found ${data.data?.withTrades ?? 0} actionable setups.`,
          );
        } else if (item.callback === "autonomousStrategyDiscovery") {
          const d = data.data;
          if (d && typeof d === "object") {
            const failedNote =
              (d.failedCount ?? 0) > 0
                ? ` ${d.failedCount} failed${
                    Array.isArray(d.failures) && d.failures.length > 0
                      ? `: ${d.failures.map((f: any) => `${f.symbol} (${f.error})`).join("; ")}`
                      : ""
                  }.`
                : "";
            // The unit the run counted: saved views, or constraint
            // sets for a no-view schedule (issue #534) — a no-view
            // run is never reported as views.
            const unitLabel =
              payloadOf(item).inputModel === "no-view" ? "constraint sets" : "saved views";
            setSuccessMsg(
              `✓ ${label} executed! ${d.completedCount ?? 0} of ${d.requestCount ?? 0} ${unitLabel} produced results.${failedNote}`,
            );
          } else {
            setSuccessMsg(`✓ ${label} executed.${data.message ? ` ${data.message}` : ""}`);
          }
        } else if (
          item.callback === "collectIvHistory" &&
          data.data &&
          typeof data.data === "object"
        ) {
          const d = data.data;
          setSuccessMsg(
            `✓ ${label} executed for ${d.date || "today"}: ${d.recorded ?? 0} recorded, ` +
              `${d.alreadyRecorded ?? 0} already recorded, ${d.failed ?? 0} failed.`,
          );
        } else {
          setSuccessMsg(`✓ ${label} executed.${data.message ? ` ${data.message}` : ""}`);
        }
      } else {
        setError(data.error || "Execution failed");
      }
    } catch (err: any) {
      setError((serviceCodedMessage(err) ?? err.message) || "Failed to execute schedule");
    } finally {
      setTriggeringKey(null);
    }
  };

  // Hero "Trigger Now": an immediate options analysis with the form state.
  const handleTriggerNow = async () => {
    setTriggeringKey("hero");
    setError(null);
    setSuccessMsg(null);
    setLiveResult(null);

    const symbols = parseSymbolsText(targetSymbols);
    if (!targetUniverse && symbols.length === 0) {
      setError("Choose a universe or enter at least one symbol.");
      setTriggeringKey(null);
      return;
    }

    // S7: the hero payload comes from the same builders module as
    // the schedule payloads (its own shape — no trigger stamp).
    const payload = buildOptionsRunNowPayload({
      jobType,
      targetSymbols,
      maxItems,
      targetUniverse,
      sector,
      minPrice,
      maxPrice,
      minMarketCap,
      maxPe,
      trendFilter,
      scheduleType,
      intervalSeconds,
      cronExpression,
      delaySeconds,
      scheduledDate,
      thesis,
      riskProfile,
      brokerId,
      mode,
      accountId,
      pushToSlack,
      slackChannel,
      emailTo,
      webhookUrl,
      discoveryRequests,
      discoveryInputModel,
      derivedSource,
      derivedSymbolsText,
      derivedWatchlistName,
      derivedProfileId,
      noViewDraft,
      environment: activeEnv,
    });

    try {
      const data = await triggerSystemJob(
        TRIGGER_ROUTES.autonomousOptionsAnalysis,
        payload,
        authHeaders(),
      );

      if (data.success) {
        setLiveResult(data.data);
        setSuccessMsg(
          `✓ Autonomous options analysis executed! Found ${data.data?.withTrades ?? 0} actionable setups.`,
        );
      } else {
        setError(data.error || "Execution failed");
      }
    } catch (err: any) {
      setError((serviceCodedMessage(err) ?? err.message) || "Failed to execute options analysis");
    } finally {
      setTriggeringKey(null);
    }
  };

  // Details dialog: open immediately from the row's own data, then read
  // the authoritative SDK Schedule by id (the server record, not a guess).
  const readDetails = async (item: ScheduledTaskItem) => {
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const data = await getSchedule(item.id, authHeaders());
      if (data && typeof data === "object" && typeof data.id === "string") {
        setDetail(data);
      } else {
        setDetailError("Schedule details unavailable.");
      }
    } catch (err: any) {
      setDetailError(err.message || "Schedule details unavailable.");
    } finally {
      setDetailLoading(false);
    }
  };

  const openDetails = (item: ScheduledTaskItem) => {
    setDetailsTarget(item);
    void readDetails(item);
  };

  const closeDetails = () => {
    setDetailsTarget(null);
    setDetail(null);
    setDetailError(null);
  };

  // The hosting SchedulesPanel owns the page's ONE Refresh control:
  // one bump refetches everything this surface reads — the schedule
  // list, the latest runs, and the audit trail.
  const prevRefreshSignal = useRef(refreshSignal);
  useEffect(() => {
    if (prevRefreshSignal.current !== refreshSignal) {
      prevRefreshSignal.current = refreshSignal;
      fetchSchedules();
      setRunsLoading(true);
      refreshOptionsLatest();
    }
  }, [refreshSignal, fetchSchedules]);

  // S7: the host's tab filter narrows which screening kinds show.
  const visibleSchedules = schedules.filter((s) =>
    groupFilter === "stocks"
      ? s.callback === "autonomousMarketScreen"
      : groupFilter === "options"
        ? s.callback === "autonomousOptionsAnalysis" || s.callback === "autonomousStrategyDiscovery"
        : true,
  );

  const selectedDerivedProfile = profiles.find((p) => p.id === derivedProfileId);
  const selectedDerivedProfileReason = selectedDerivedProfile
    ? profileDerivationBlockReason(selectedDerivedProfile)
    : null;

  return (
    <Stack gap="6">
      <ScheduleDetailModal
        item={detailsTarget}
        detail={detail}
        loading={detailLoading}
        error={detailError}
        profiles={profiles}
        activeEnv={activeEnv}
        userLogin={userLogin}
        presets={stockPresets}
        onRetry={() => {
          if (detailsTarget) void readDetails(detailsTarget);
        }}
        onClose={closeDetails}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        title="Cancel this schedule?"
        confirmLabel="Cancel schedule"
        cancelLabel="Keep schedule"
        busy={cancelling}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          const target = deleteTarget;
          if (!target) return;
          setCancelling(true);
          try {
            await doCancelSchedule(target.id);
          } finally {
            setCancelling(false);
            setDeleteTarget(null);
          }
        }}
      >
        <p>
          <strong>{deleteTarget ? scheduleTitle(deleteTarget, profiles) : "This schedule"}</strong>{" "}
          (<code>{deleteTarget?.id}</code>) stops firing and its definition is removed from the
          schedule store. This cannot be undone.
        </p>
      </ConfirmModal>
      {/* Issue #7320 S2 — the creation hero lives on the create view only;
          the list view hides it (its buttons open the create modals, which
          stay mounted for the row Edit flow). */}
      {showCreateHero && (
        <>
          {/* Top Hero Banner — Card + Flex (Wave 2 W2-1, #7294): the
          bespoke sched-hero-banner / sched-hero-actions / sched-hero-info
          shell is the Card chrome + the Flex row; the copy is ui-meta. */}
          <Card>
            <Flex gap="4" align="center" justify="between" wrap>
              <Stack gap="1">
                <CardHeader
                  title={
                    <>
                      <span aria-hidden="true">⏰</span> Autonomous Options Screening &amp;
                      Schedulers
                    </>
                  }
                />
                <p className="ui-meta">
                  <strong>Persistent Background Timers</strong> (
                  <code className="ui-mono">schedule</code> /{" "}
                  <code className="ui-mono">scheduleEvery</code>) run inside the autonomous
                  orchestration runtime — each registered job fires on its own schedule, whether or
                  not your browser tab is open. Results are broadcast to connected app clients, and
                  notifications are sent only to the channels configured on that job (Slack, email,
                  webhook); a channel the job does not configure receives nothing.
                </p>
              </Stack>

              <Flex gap="2" align="center" wrap>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleTriggerNow()}
                  disabled={triggeringKey !== null}
                  title="Trigger the options intelligence scan immediately, on demand"
                  loading={triggeringKey === "hero"}
                >
                  {"Trigger Now"}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={openCreateModal}
                  title="Register a new durable schedule"
                >
                  <span aria-hidden="true">+</span> New Schedule
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={openQuickCreateModal}
                  title="Create schedules for each job with defaults, in one action"
                >
                  Quick create
                </Button>
              </Flex>
            </Flex>
          </Card>

          <Notice tone="info" variant="box" density="compact" icon="🛡️">
            <strong>Page-independent execution guarantee:</strong> timers live in server-side
            distributed state, so closing this browser never stops a scheduled job.
          </Notice>
        </>
      )}

      {error && (
        <Notice tone="danger" title="Schedule action failed" onDismiss={() => setError(null)}>
          {error}
        </Notice>
      )}
      {successMsg && (
        <Notice tone="success" onDismiss={() => setSuccessMsg(null)}>
          {successMsg}
        </Notice>
      )}

      {/* Live Result Preview Banner */}
      <LiveResultPreview liveResult={liveResult} thesis={thesis} onPreviewTrade={onPreviewTrade} />

      {/* Latest autonomous options runs (#223): persisted analysis runs, newest first. */}
      {showLatestRuns && (
        <LatestRunsSection
          latestRuns={latestRuns}
          runsLoading={runsLoading}
          runsError={runsError}
        />
      )}

      {/* Active Schedules Section — rendered only when the caller keeps the
          embedded list; the schedules home hosts the ONE list (#4331). */}
      {showSchedulesSection && (
        <SchedulesSection
          schedules={visibleSchedules}
          loading={loading}
          openCreateModal={openCreateModal}
          activeEnv={activeEnv}
          userLogin={userLogin}
          profiles={profiles}
          presets={stockPresets}
          busyKey={triggeringKey}
          onShowDetails={openDetails}
          onEdit={handleEditSchedule}
          onTrigger={handleTriggerCard}
          onTogglePause={handlePauseResume}
          onCancel={handleCancelSchedule}
        />
      )}

      {/* Issue #7320 S2 — the audit trail lives on the Run ledger view
          (`ScheduleAuditTrailPanel`), never here. */}

      {/* Quick Create Modal (issue #5895) */}
      {quickCreateOpen && (
        <QuickCreateModal
          jobs={quickCreateJobs()}
          submitting={quickCreateSubmitting}
          results={quickCreateResults}
          onClose={() => setQuickCreateOpen(false)}
          onSubmit={handleQuickCreateSubmit}
        />
      )}

      {/* Create Schedule Modal */}
      {modalOpen && (
        <ScheduleFormModal
          editingScheduleId={editingScheduleId}
          submitting={submitting}
          setModalOpen={setModalOpen}
          handleCreateSchedule={handleCreateSchedule}
          jobType={jobType}
          setJobType={setJobType}
          targetUniverse={targetUniverse}
          setTargetUniverse={setTargetUniverse}
          targetSymbols={targetSymbols}
          setTargetSymbols={setTargetSymbols}
          maxItems={maxItems}
          setMaxItems={setMaxItems}
          sector={sector}
          setSector={setSector}
          minPrice={minPrice}
          setMinPrice={setMinPrice}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          minMarketCap={minMarketCap}
          setMinMarketCap={setMinMarketCap}
          maxPe={maxPe}
          setMaxPe={setMaxPe}
          trendFilter={trendFilter}
          setTrendFilter={setTrendFilter}
          presetId={presetId}
          setPresetId={setPresetId}
          userLogin={userLogin}
          discoveryInputModel={discoveryInputModel}
          setDiscoveryInputModel={setDiscoveryInputModel}
          discoveryRequests={discoveryRequests}
          setDiscoveryRequests={setDiscoveryRequests}
          updateDiscoveryRequest={updateDiscoveryRequest}
          derivedSource={derivedSource}
          setDerivedSource={setDerivedSource}
          derivedSymbolsText={derivedSymbolsText}
          setDerivedSymbolsText={setDerivedSymbolsText}
          derivedWatchlistName={derivedWatchlistName}
          setDerivedWatchlistName={setDerivedWatchlistName}
          derivedProfileId={derivedProfileId}
          setDerivedProfileId={setDerivedProfileId}
          profiles={profiles}
          profilesError={profilesError}
          selectedDerivedProfileReason={selectedDerivedProfileReason}
          noViewDraft={noViewDraft}
          updateNoViewDraft={updateNoViewDraft}
          noViewDivergent={noViewDivergent}
          scheduleType={scheduleType}
          setScheduleType={setScheduleType}
          intervalSeconds={intervalSeconds}
          setIntervalSeconds={setIntervalSeconds}
          cronExpression={cronExpression}
          setCronExpression={setCronExpression}
          delaySeconds={delaySeconds}
          setDelaySeconds={setDelaySeconds}
          scheduledDate={scheduledDate}
          setScheduledDate={setScheduledDate}
          subDailyOptIn={subDailyOptIn}
          setSubDailyOptIn={setSubDailyOptIn}
          thesis={thesis}
          setThesis={setThesis}
          riskProfile={riskProfile}
          setRiskProfile={setRiskProfile}
          brokerId={brokerId}
          setBrokerId={setBrokerId}
          mode={mode}
          setMode={setMode}
          accountId={accountId}
          setAccountId={setAccountId}
          pushToSlack={pushToSlack}
          setPushToSlack={setPushToSlack}
          slackChannel={slackChannel}
          setSlackChannel={setSlackChannel}
          emailTo={emailTo}
          setEmailTo={setEmailTo}
          webhookUrl={webhookUrl}
          setWebhookUrl={setWebhookUrl}
        />
      )}
    </Stack>
  );
}
