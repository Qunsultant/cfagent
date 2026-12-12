/**
 * Issue #7494 — the one trigger surface (`?tab=schedules&view=trigger-now`).
 *
 * The row `Trigger Now` button and the bulk trigger verb both land here:
 * `?schedule=<id>` pre-selects one row, `?scope=<filter>` pre-filters
 * the list. Selection is explicit (checkboxes); the confirm names the
 * scope and its count, and the count lives in the confirm body only —
 * never in a label or a URL (bulk-confirm rule, #5878; no-numbers rule,
 * #7320 S2). Each trigger fires through the same `triggerSchedule` call
 * the row button used, and the toast renders the service's message
 * verbatim — the client composes no trigger copy (#7320). Paused rows
 * cannot be selected (a paused schedule must be resumed first, the same
 * rule as the row button). Feed rows (`kind: "ticker-push"`) are not
 * schedules and never appear here (#6503 step 14).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  EmptyState,
  Notice,
  Spinner,
  Stack,
  Table,
  useToast,
  type TableColumn,
} from "./components/ui";
import {
  listSchedules,
  serviceMessage,
  triggerSchedule,
  SERVICE_UNREACHABLE_MESSAGE,
} from "./jobsApi";
import { ConfirmModal } from "./scheduledOptionsManager/ConfirmModal";
import { scheduleTitle } from "./scheduledOptionsManager/scheduleDetail";
import { formatNextRun } from "./scheduledOptionsManager/format";
import { classifyScheduleKind } from "../services/scheduleKinds";
import {
  SCHEDULE_LIST_FILTER_LABELS,
  type ScheduleListFilter,
} from "../config/scheduleListModes";
import type { ScheduleItem } from "./SchedulesPanel";

export interface ScheduleTriggerPanelProps {
  activeEnv?: string;
  /** `?schedule=<id>`: pre-select one row; unknown ids show "Schedule not found". */
  focusScheduleId?: string | null;
  /** `?scope=<filter>`: pre-filter the list; null shows every schedule. */
  scope?: ScheduleListFilter | null;
}

export function ScheduleTriggerPanel({
  activeEnv,
  focusScheduleId = null,
  scope = null,
}: ScheduleTriggerPanelProps) {
  const toast = useToast();
  const [rows, setRows] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [focusMissing, setFocusMissing] = useState(false);
  const [focusApplied, setFocusApplied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const envHeaders = activeEnv ? { "x-environment": activeEnv } : undefined;

  const fetchSchedules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(
        (await listSchedules(envHeaders)) as unknown as ScheduleItem[],
      );
    } catch (err) {
      setError(serviceMessage(err) ?? "Failed to load schedules");
    } finally {
      setLoading(false);
    }
  }, [activeEnv]);

  useEffect(() => {
    void fetchSchedules();
  }, [fetchSchedules, refreshSignal]);

  const visibleRows = useMemo(() => {
    // #7523 hard rule: no feed job is runnable from UX except
    // Workflows — feed schedules never appear on trigger-now
    // (their schedule still fires; manual runs go through the
    // Workflows door).
    const schedules = rows.filter(
      (s) => s.kind !== "ticker-push" && classifyScheduleKind(s) !== "feeds",
    );
    if (scope === null || scope === "all") return schedules;
    return schedules.filter((s) => classifyScheduleKind(s) === scope);
  }, [rows, scope]);

  useEffect(() => {
    if (focusApplied || loading) return;
    if (focusScheduleId === null) {
      setFocusApplied(true);
      return;
    }
    const target = visibleRows.find((s) => s.id === focusScheduleId);
    if (target && !target.paused) {
      setSelected(new Set([target.id]));
    } else if (!target) {
      setFocusMissing(true);
    }
    setFocusApplied(true);
  }, [focusApplied, loading, focusScheduleId, visibleRows]);

  const selectableRows = useMemo(
    () => visibleRows.filter((s) => !s.paused),
    [visibleRows],
  );
  const allSelected =
    selectableRows.length > 0 &&
    selectableRows.every((s) => selected.has(s.id));

  const toggleRow = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleAllVisible = (checked: boolean) => {
    setSelected(
      checked ? new Set(selectableRows.map((s) => s.id)) : new Set(),
    );
  };

  const selectedRows = useMemo(
    () => visibleRows.filter((s) => selected.has(s.id)),
    [visibleRows, selected],
  );

  const runTrigger = async () => {
    setBusy(true);
    setActionError(null);
    let failures = 0;
    for (const row of selectedRows) {
      try {
        const result = await triggerSchedule(row.id, envHeaders);
        toast.success(result.message);
      } catch (err) {
        failures += 1;
        setActionError(serviceMessage(err) ?? SERVICE_UNREACHABLE_MESSAGE);
      }
    }
    setBusy(false);
    setConfirmOpen(false);
    if (failures === 0) setSelected(new Set());
    setRefreshSignal((n) => n + 1);
  };

  const columns: TableColumn<ScheduleItem>[] = [
    {
      key: "select",
      header: "",
      render: (s) => (
        <Checkbox
          checked={selected.has(s.id)}
          disabled={!!s.paused}
          onChange={(e) => toggleRow(s.id, e.target.checked)}
          aria-label={`Select ${scheduleTitle(s)}`}
        />
      ),
    },
    {
      key: "schedule",
      header: "Schedule",
      render: (s) => scheduleTitle(s),
    },
    {
      key: "kind",
      header: "Kind",
      render: (s) => SCHEDULE_LIST_FILTER_LABELS[classifyScheduleKind(s)],
    },
    {
      key: "next-run",
      header: "Next run",
      render: (s) => formatNextRun(s),
    },
    {
      key: "status",
      header: "Status",
      render: (s) => (s.paused ? "Paused" : "Active"),
    },
  ];

  return (
    <Stack gap="3">
      {focusMissing && (
        <Notice
          tone="warning"
          title="Schedule not found"
          onDismiss={() => setFocusMissing(false)}
        >
          The schedule {focusScheduleId} is not in the list.
        </Notice>
      )}
      {actionError !== null && (
        <Notice tone="danger" onDismiss={() => setActionError(null)}>
          {actionError}
        </Notice>
      )}
      {loading ? (
        <Spinner label="Loading schedules" />
      ) : error !== null ? (
        <Notice tone="danger">{error}</Notice>
      ) : visibleRows.length === 0 ? (
        <EmptyState
          title="No schedules in scope"
          description={
            scope !== null && scope !== "all"
              ? `No ${SCHEDULE_LIST_FILTER_LABELS[scope]} schedules to trigger.`
              : "No schedules to trigger."
          }
        />
      ) : (
        <>
          <Checkbox
            checked={allSelected}
            onChange={(e) => toggleAllVisible(e.target.checked)}
            label="Select all visible"
          />
          <Table columns={columns} rows={visibleRows} rowKey={(s) => s.id} />
          <div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={selected.size === 0 || busy}
              onClick={() => setConfirmOpen(true)}
            >
              Trigger
            </Button>
          </div>
        </>
      )}
      <ConfirmModal
        open={confirmOpen}
        title="Trigger schedules now?"
        confirmLabel="Trigger"
        cancelLabel="Cancel"
        tone="primary"
        busy={busy}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void runTrigger()}
      >
        <p>
          Trigger {selectedRows.length} selected{" "}
          {selectedRows.length === 1 ? "schedule" : "schedules"}. Each fires
          its callback now.
        </p>
      </ConfirmModal>
    </Stack>
  );
}
