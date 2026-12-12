/**
 * Issue #6799 — Feed Jobs section of Platform Admin → Engine Tuning.
 *
 * The ONE UX surface for feed-job config: it reads and writes the
 * SAME D1 rows (`agent_feed_job_config`) the server reads, through
 * GET/POST /api/data-providers/feed-jobs/config. Every row shows its
 * effective value and its source (env / d1 / file); a value set by a
 * deployment env knob is shown read-only (edit it in the deployment,
 * not here). Clearing a D1 override (null) returns the value to env /
 * file. Built only from src/client/components/ui primitives with
 * token-only styling. The server is the access control (operator-only);
 * a 403 here renders the server's message.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "./components/ui/Button";
import { CardHeader } from "./components/ui/CardHeader";
import { Notice } from "./components/ui/Notice";
import { Select } from "./components/ui/Select";
import { Stack } from "./components/ui/Stack";
import { Table } from "./components/ui/Table";
import { TextInput } from "./components/ui/TextInput";
import {
  FeedJobConfigApiError,
  getFeedJobConfig,
  saveFeedJobConfig,
  type FeedJobConfigSource,
  type FeedJobConfigView,
} from "./feedJobConfigApi";

const TIMEOUT_FIELDS = [
  { key: "feedJob:timeouts:refreshMs", label: "Universe refresh timeout (ms)" },
  { key: "feedJob:timeouts:fetchMs", label: "Fetch timeout (ms)" },
  { key: "feedJob:timeouts:captureMs", label: "Capture timeout (ms)" },
  { key: "feedJob:timeouts:executionMs", label: "Execution timeout (ms)" },
  { key: "feedJob:timeouts:verifyMs", label: "Verify timeout (ms)" },
] as const;

const FRESHNESS_FIELDS = [
  { key: "feedJob:maxAgeDays:wikipedia", label: "Wikipedia lists fresh for (days)" },
  { key: "feedJob:maxAgeDays:holdings", label: "Holdings lists fresh for (days)" },
] as const;

/** #7416 — the Alpaca options-chains fetch caps (were code literals). */
const OPTIONS_CHAINS_FIELDS = [
  { key: "feedJob:optionsChains:contractPageCap", label: "Options contract pages per underlying" },
  { key: "feedJob:optionsChains:contractLimit", label: "Options contracts per page" },
  { key: "feedJob:optionsChains:snapshotSymbolLimit", label: "Options snapshot symbols per chunk" },
] as const;

const HOLDINGS_FIELDS = [
  { key: "feedJob:holdings:urlTemplate", label: "Holdings CSV URL template" },
  { key: "feedJob:userAgent", label: "Fetch user agent" },
] as const;

const SOURCE_LABEL: Record<FeedJobConfigSource, string> = {
  env: "env",
  d1: "D1 override",
  file: "default",
};

type FieldKind = "number" | "text" | "json" | "csv" | "select" | "boolean";

function displayValue(value: unknown, kind: FieldKind): string {
  if (value === undefined || value === null) return "";
  if (kind === "json") return JSON.stringify(value, null, 2);
  if (kind === "csv") return Array.isArray(value) ? value.join(", ") : String(value);
  return String(value);
}

function parseDraft(kind: FieldKind, raw: string): unknown {
  if (kind === "number") {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`"${raw}" is not a positive integer.`);
    }
    return parsed;
  }
  if (kind === "boolean") {
    const lowered = raw.trim().toLowerCase();
    if (lowered === "true") return true;
    if (lowered === "false") return false;
    throw new Error(`"${raw}" is not true or false.`);
  }
  if (kind === "json") return JSON.parse(raw) as unknown;
  if (kind === "csv") {
    return raw
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
  }
  return raw;
}

function SourceBadge({ source }: { source: FeedJobConfigSource }) {
  return (
    <span className="ui-meta-sm" aria-label={`source: ${SOURCE_LABEL[source]}`}>
      {SOURCE_LABEL[source]}
    </span>
  );
}

/**
 * The API payload is not trusted: a non-JSON error page, an empty
 * body, or a partial view must surface as a load error, never be
 * committed to state — the render reads `view.config` / `view.jobs`
 * unguarded once a view exists, so a config-less view crashes the
 * whole Engine Tuning tab (pinned by #3694).
 */
function assertFeedJobConfigView(value: unknown): FeedJobConfigView {
  if (
    !value ||
    typeof value !== "object" ||
    !("config" in value) ||
    typeof (value as { config: unknown }).config !== "object" ||
    (value as { config: unknown }).config === null ||
    !Array.isArray(((value as unknown) as { jobs: unknown }).jobs)
  ) {
    throw new Error("Feed-job config could not be loaded.");
  }
  return value as FeedJobConfigView;
}

export function FeedJobConfigSection() {
  const [view, setView] = useState<FeedJobConfigView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = assertFeedJobConfigView(await getFeedJobConfig());
      setView(next);
      const nextDraft: Record<string, string> = {};
      const put = (key: string, value: unknown, kind: FieldKind) => {
        nextDraft[key] = displayValue(value, kind);
      };
      for (const field of TIMEOUT_FIELDS) {
        put(field.key, next.config[field.key]?.value, "number");
      }
      for (const field of FRESHNESS_FIELDS) {
        put(field.key, next.config[field.key]?.value, "number");
      }
      for (const field of OPTIONS_CHAINS_FIELDS) {
        put(field.key, next.config[field.key]?.value, "number");
      }
      for (const field of HOLDINGS_FIELDS) {
        put(field.key, next.config[field.key]?.value, "text");
      }
      put(
        "feedJob:holdings:products",
        next.config["feedJob:holdings:products"]?.value,
        "json",
      );
      put(
        "feedJob:indexLists:keepPerIndex",
        next.config["feedJob:indexLists:keepPerIndex"]?.value,
        "number",
      );
      put(
        "feedJob:indexLists:etfExcludeSymbols",
        next.config["feedJob:indexLists:etfExcludeSymbols"]?.value,
        "csv",
      );
      // #7422 — the definitions switch: a boolean D1 override
      // (false = file-only, the default).
      put(
        "feedJob:useStoredDefinitions",
        next.config["feedJob:useStoredDefinitions"]?.value,
        "boolean",
      );
      for (const [key, entry] of Object.entries(next.config)) {
        if (key.startsWith("feedJob:holdings:etf:")) {
          put(key, entry.value, "text");
        } else if (key.startsWith("feedJob:wikipedia:layout:")) {
          put(key, entry.value, "json");
        } else if (key.startsWith("feedJob:indexSource:")) {
          put(key, entry.value, "text");
        }
      }
      for (const job of next.jobs) {
        put(`feedJob:${job.id}:cadenceMinutes`, job.cadenceMinutes, "number");
        put(`feedJob:${job.id}:staleAfterMinutes`, job.staleAfterMinutes, "number");
        put(`feedJob:${job.id}:optionsChainsShards`, job.optionsChainsShards, "number");
      }
      setDraft(nextDraft);
    } catch (err) {
      setError(
        err instanceof FeedJobConfigApiError
          ? err.message
          : "Feed-job config could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const perIndexRows = useMemo(() => {
    if (!view || !view.config) return [];
    const indices = new Set<string>();
    for (const key of Object.keys(view.config)) {
      const etf = key.match(/^feedJob:holdings:etf:(.+)$/);
      if (etf) indices.add(etf[1]);
      const layout = key.match(/^feedJob:wikipedia:layout:(.+)$/);
      if (layout) indices.add(layout[1]);
      const source = key.match(/^feedJob:indexSource:(.+)$/);
      if (source) indices.add(source[1]);
    }
    return [...indices].sort();
  }, [view]);

  const setField = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSuccessMsg(null);
  };

  const save = async () => {
    if (!view) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const values: Record<string, unknown> = {};
      const kinds: Record<string, FieldKind> = {};
      for (const field of TIMEOUT_FIELDS) kinds[field.key] = "number";
      for (const field of FRESHNESS_FIELDS) kinds[field.key] = "number";
      for (const field of OPTIONS_CHAINS_FIELDS) kinds[field.key] = "number";
      for (const field of HOLDINGS_FIELDS) kinds[field.key] = "text";
      kinds["feedJob:holdings:products"] = "json";
      kinds["feedJob:indexLists:keepPerIndex"] = "number";
      kinds["feedJob:indexLists:etfExcludeSymbols"] = "csv";
      kinds["feedJob:useStoredDefinitions"] = "boolean";
      for (const key of Object.keys(view.config)) {
        if (key.startsWith("feedJob:holdings:etf:")) kinds[key] = "text";
        else if (key.startsWith("feedJob:wikipedia:layout:")) kinds[key] = "json";
        else if (key.startsWith("feedJob:indexSource:")) kinds[key] = "select";
      }
      for (const job of view.jobs) {
        kinds[`feedJob:${job.id}:cadenceMinutes`] = "number";
        kinds[`feedJob:${job.id}:staleAfterMinutes`] = "number";
        kinds[`feedJob:${job.id}:optionsChainsShards`] = "number";
      }
      for (const [key, kind] of Object.entries(kinds)) {
        const entry = view.config[key];
        const current = displayValue(entry?.value, kind);
        const edited = draft[key] ?? "";
        if (edited === current) continue;
        // A D1 override cleared to empty returns the value to env /
        // file (null deletes the row); a file/env value left empty
        // is not a change and was skipped above.
        if (edited.trim() === "" && entry?.source === "d1") {
          values[key] = null;
          continue;
        }
        if (edited.trim() === "") continue;
        try {
          values[key] = parseDraft(kind, edited);
        } catch (err) {
          throw new Error(
            `${key}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      if (Object.keys(values).length === 0) {
        setSuccessMsg("No changes to save.");
        return;
      }
      const next = assertFeedJobConfigView(await saveFeedJobConfig(values));
      setView(next);
      setSuccessMsg(
        `Saved ${Object.keys(values).length} feed-job setting${Object.keys(values).length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      setError(
        err instanceof FeedJobConfigApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Feed-job config could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  const clearKeyOverride = async (key: string, kind: FieldKind, label: string) => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = assertFeedJobConfigView(
        await saveFeedJobConfig({ [key]: null }),
      );
      setView(next);
      setDraft((prev) => ({
        ...prev,
        [key]: displayValue(next.config[key]?.value, kind),
      }));
      setSuccessMsg(`Cleared the ${label} override.`);
    } catch (err) {
      setError(
        err instanceof FeedJobConfigApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Feed-job config could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  const clearJobOverride = async (jobId: string, field: "cadenceMinutes" | "staleAfterMinutes" | "optionsChainsShards") => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = await saveFeedJobConfig({
        [`feedJob:${jobId}:${field}`]: null,
      });
      setView(next);
      setSuccessMsg(`Cleared the ${field} override for ${jobId}.`);
    } catch (err) {
      setError(
        err instanceof FeedJobConfigApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Feed-job config could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Stack gap="16">
        <CardHeader
          title="Feed Jobs"
          subtitle="Feed-job parameters — definitions, cadence, freshness, timeouts, holdings source, index lists"
        />
        <p className="ui-meta">Loading feed-job config…</p>
      </Stack>
    );
  }

  if (!view) {
    return (
      <Stack gap="16">
        <CardHeader
          title="Feed Jobs"
          subtitle="Feed-job parameters — definitions, cadence, freshness, timeouts, holdings source, index lists"
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button variant="secondary" onClick={() => void load()}>
          Retry
        </Button>
      </Stack>
    );
  }

  const entry = (key: string) => view.config[key];

  return (
    <Stack gap="16">
      <CardHeader
        title="Feed Jobs"
        subtitle="Feed-job parameters — definitions, cadence, freshness, timeouts, holdings source, index lists. Values set by a deployment env knob are read-only here; everything else is a D1 override (source: D1) or a file default."
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {successMsg ? <Notice tone="success">{successMsg}</Notice> : null}

      <Stack gap="8">
        <CardHeader title="Definitions" />
        <Select
          aria-label="Use stored D1 definitions"
          value={draft["feedJob:useStoredDefinitions"] ?? ""}
          disabled={entry("feedJob:useStoredDefinitions")?.source === "env"}
          onChange={(event) =>
            setField("feedJob:useStoredDefinitions", event.target.value)
          }
        >
          <option value="false">Off — run from file (default)</option>
          <option value="true">On — use stored D1 definitions</option>
        </Select>
        <p className="ui-meta">
          Off (default): feed jobs run from the file catalogue — the
          stored definitions table is never read or written. On: the
          stored D1 definitions registry is the source of truth, as
          before. Source:{" "}
          {SOURCE_LABEL[entry("feedJob:useStoredDefinitions")?.source ?? "file"]}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={
            saving || entry("feedJob:useStoredDefinitions")?.source !== "d1"
          }
          onClick={() =>
            void clearKeyOverride(
              "feedJob:useStoredDefinitions",
              "boolean",
              "stored-definitions switch",
            )
          }
        >
          Clear override
        </Button>
      </Stack>

      <Stack gap="8">
        <CardHeader title="Timeouts" />
        {TIMEOUT_FIELDS.map((field) => (
          <TextInput
            key={field.key}
            label={`${field.label} — ${SOURCE_LABEL[entry(field.key)?.source ?? "file"]}`}
            type="number"
            min={1}
            step={1}
            value={draft[field.key] ?? ""}
            disabled={entry(field.key)?.source === "env"}
            onChange={(event) => setField(field.key, event.target.value)}
          />
        ))}
      </Stack>

      <Stack gap="8">
        <CardHeader title="Options chains" />
        {OPTIONS_CHAINS_FIELDS.map((field) => (
          <TextInput
            key={field.key}
            label={`${field.label} — ${SOURCE_LABEL[entry(field.key)?.source ?? "file"]}`}
            type="number"
            min={1}
            step={1}
            value={draft[field.key] ?? ""}
            disabled={entry(field.key)?.source === "env"}
            onChange={(event) => setField(field.key, event.target.value)}
          />
        ))}
      </Stack>

      <Stack gap="8">
        <CardHeader title="Freshness budgets" />
        {FRESHNESS_FIELDS.map((field) => (
          <TextInput
            key={field.key}
            label={`${field.label} — ${SOURCE_LABEL[entry(field.key)?.source ?? "file"]}`}
            type="number"
            min={1}
            step={1}
            value={draft[field.key] ?? ""}
            disabled={entry(field.key)?.source === "env"}
            onChange={(event) => setField(field.key, event.target.value)}
          />
        ))}
      </Stack>

      <Stack gap="8">
        <CardHeader title="Holdings source" />
        {HOLDINGS_FIELDS.map((field) => (
          <TextInput
            key={field.key}
            label={`${field.label} — ${SOURCE_LABEL[entry(field.key)?.source ?? "file"]}`}
            value={draft[field.key] ?? ""}
            disabled={entry(field.key)?.source === "env"}
            onChange={(event) => setField(field.key, event.target.value)}
          />
        ))}
        <TextInput
          label={`Holdings products (ticker → { productId, slug }) — ${SOURCE_LABEL[entry("feedJob:holdings:products")?.source ?? "file"]}`}
          multiline
          rows={6}
          value={draft["feedJob:holdings:products"] ?? ""}
          onChange={(event) =>
            setField("feedJob:holdings:products", event.target.value)
          }
        />
      </Stack>

      <Stack gap="8">
        <CardHeader title="Index lists" />
        <TextInput
          label={`Snapshots kept per index — ${SOURCE_LABEL[entry("feedJob:indexLists:keepPerIndex")?.source ?? "file"]}`}
          type="number"
          min={1}
          step={1}
          value={draft["feedJob:indexLists:keepPerIndex"] ?? ""}
          onChange={(event) =>
            setField("feedJob:indexLists:keepPerIndex", event.target.value)
          }
        />
        <TextInput
          label={`ETF symbols excluded from holdings lists (comma-separated) — ${SOURCE_LABEL[entry("feedJob:indexLists:etfExcludeSymbols")?.source ?? "file"]}`}
          value={draft["feedJob:indexLists:etfExcludeSymbols"] ?? ""}
          onChange={(event) =>
            setField("feedJob:indexLists:etfExcludeSymbols", event.target.value)
          }
        />
      </Stack>

      <Stack gap="8">
        <CardHeader title="Per-index source" />
        <Table
          columns={[
            {
              key: "index",
              header: "Index",
              render: (index: string) => index,
            },
            {
              key: "source",
              header: "Source",
              render: (index: string) => (
                <Select
                  aria-label={`Source for ${index}`}
                  value={draft[`feedJob:indexSource:${index}`] ?? ""}
                  onChange={(event) =>
                    setField(`feedJob:indexSource:${index}`, event.target.value)
                  }
                >
                  <option value="wikipedia">wikipedia</option>
                  <option value="holdings">holdings</option>
                  <option value="listings">listings</option>
                </Select>
              ),
            },
            {
              key: "etf",
              header: "Holdings ETF",
              render: (index: string) => {
                const key = `feedJob:holdings:etf:${index}`;
                return entry(key) ? (
                  <TextInput
                    aria-label={`Holdings ETF for ${index}`}
                    value={draft[key] ?? ""}
                    onChange={(event) => setField(key, event.target.value)}
                  />
                ) : (
                  <span className="ui-meta">—</span>
                );
              },
            },
            {
              key: "layout",
              header: "Wikipedia layout (JSON)",
              render: (index: string) => {
                const key = `feedJob:wikipedia:layout:${index}`;
                return entry(key) ? (
                  <TextInput
                    aria-label={`Wikipedia layout for ${index}`}
                    multiline
                    rows={3}
                    value={draft[key] ?? ""}
                    onChange={(event) => setField(key, event.target.value)}
                  />
                ) : (
                  <span className="ui-meta">—</span>
                );
              },
            },
            {
              key: "sourceOf",
              header: "Source",
              render: (index: string) => (
                <SourceBadge
                  source={entry(`feedJob:indexSource:${index}`)?.source ?? "file"}
                />
              ),
            },
          ]}
          rows={perIndexRows}
          rowKey={(index) => index}
        />
      </Stack>

      <Stack gap="8">
        <CardHeader title="Per-job cadence & freshness" />
        <Table
          columns={[
            {
              key: "id",
              header: "Job",
              render: (job) => `${job.id} (${job.sourceId} · ${job.dataset})`,
            },
            {
              key: "cadence",
              header: "Cadence (min)",
              render: (job) => (
                <TextInput
                  aria-label={`Cadence minutes for ${job.id}`}
                  type="number"
                  min={1}
                  step={1}
                  value={draft[`feedJob:${job.id}:cadenceMinutes`] ?? ""}
                  disabled={job.cadenceSource === "env"}
                  onChange={(event) =>
                    setField(`feedJob:${job.id}:cadenceMinutes`, event.target.value)
                  }
                />
              ),
            },
            {
              key: "cadenceSource",
              header: "Cadence source",
              render: (job) => <SourceBadge source={job.cadenceSource} />,
            },
            {
              key: "stale",
              header: "Stale after (min)",
              render: (job) => (
                <TextInput
                  aria-label={`Stale minutes for ${job.id}`}
                  type="number"
                  min={1}
                  step={1}
                  value={draft[`feedJob:${job.id}:staleAfterMinutes`] ?? ""}
                  disabled={job.staleSource === "env"}
                  onChange={(event) =>
                    setField(`feedJob:${job.id}:staleAfterMinutes`, event.target.value)
                  }
                />
              ),
            },
            {
              key: "staleSource",
              header: "Stale source",
              render: (job) => <SourceBadge source={job.staleSource} />,
            },
            {
              key: "shards",
              header: "Options shards",
              render: (job) => (
                <TextInput
                  aria-label={`Options-chains shards for ${job.id}`}
                  type="number"
                  min={1}
                  step={1}
                  value={draft[`feedJob:${job.id}:optionsChainsShards`] ?? ""}
                  disabled={job.optionsChainsShardsSource === "env"}
                  onChange={(event) =>
                    setField(`feedJob:${job.id}:optionsChainsShards`, event.target.value)
                  }
                />
              ),
            },
            {
              key: "shardsSource",
              header: "Shards source",
              render: (job) => <SourceBadge source={job.optionsChainsShardsSource} />,
            },
            {
              key: "clear",
              header: "Clear override",
              render: (job) => (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={
                    saving ||
                    (job.cadenceSource !== "d1" && job.staleSource !== "d1" && job.optionsChainsShardsSource !== "d1")
                  }
                  onClick={() => {
                    if (job.cadenceSource === "d1") {
                      void clearJobOverride(job.id, "cadenceMinutes");
                    } else if (job.staleSource === "d1") {
                      void clearJobOverride(job.id, "staleAfterMinutes");
                    } else if (job.optionsChainsShardsSource === "d1") {
                      void clearJobOverride(job.id, "optionsChainsShards");
                    }
                  }}
                >
                  Clear
                </Button>
              ),
            },
          ]}
          rows={view.jobs}
          rowKey={(job) => job.id}
        />
      </Stack>

      <Button variant="primary" loading={saving} onClick={() => void save()}>
        Save feed-job settings
      </Button>
    </Stack>
  );
}
