/**
 * Issue #7322 — the user-request-quota settings panel.
 *
 * A self-fetching panel (the PipelinePolicyPanel pattern): it reads
 * the stored `quota.*` values from
 * GET /api/trading/settings/quota-policy and writes through the
 * same route — the server is the only source of truth, so the panel
 * never keeps a second copy and never touches localStorage. A field
 * with no stored value shows the resolver's default; saving posts
 * only the fields the operator changed, and a refused value comes
 * back as a 400 naming the key, which the panel shows verbatim.
 *
 * The limits are per-user settings, effective on the next run; the
 * env keys (USER_REQUEST_QUOTA_DAILY / WEEKLY / MONTHLY / ENABLED)
 * keep working as the env layer, and the recorded defaults are
 * daily 10, weekly 70, monthly 300.
 *
 * Renders only from src/client/components/ui/ primitives with
 * token-only styling.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Checkbox, Notice, Spinner, TextInput } from "./components/ui";
import {
  fetchQuotaPolicySettings,
  saveQuotaPolicySettings,
} from "./quotaPolicyApi";

const LIMIT_FIELDS = [
  { key: "quota.daily", label: "Daily limit", hint: "Whole runs, 1 or more" },
  { key: "quota.weekly", label: "Weekly limit", hint: "Whole runs, 1 or more" },
  { key: "quota.monthly", label: "Monthly limit", hint: "Whole runs, 1 or more" },
];

export function QuotaPolicyPanel() {
  const [stored, setStored] = useState<Record<string, string> | null>(null);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchQuotaPolicySettings();
      setStored(data.settings);
      setDefaults(data.defaults);
      setDraft({});
      setDirty({});
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load quota settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const valueFor = (key: string): string =>
    draft[key] ?? stored?.[key] ?? defaults[key] ?? "";

  const setValue = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty((prev) => ({ ...prev, [key]: true }));
    setSaved(false);
    setSaveError(null);
  };

  const save = async () => {
    const changed: Record<string, string> = {};
    for (const [key, isDirty] of Object.entries(dirty)) {
      if (isDirty) changed[key] = draft[key] ?? "";
    }
    if (Object.keys(changed).length === 0) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const data = await saveQuotaPolicySettings(changed);
      setStored(data.settings);
      setDefaults(data.defaults);
      setDraft({});
      setDirty({});
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save quota settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }

  if (loadError || stored === null) {
    return (
      <Card>
        <Notice tone="danger">
          Quota settings could not be loaded{loadError ? `: ${loadError}` : "."} The
          limits below are unavailable until the server answers.
        </Notice>
        <Button type="button" variant="secondary" onClick={() => void load()}>
          Retry
        </Button>
      </Card>
    );
  }

  const dirtyCount = Object.values(dirty).filter(Boolean).length;

  return (
    <Card>
      <div className="section-label-row">
        <span>Request quota</span>
        <small>Per-user report-run limits — per-user settings, effective on the next run</small>
      </div>

      <Checkbox
        label="Quota enforced"
        checked={valueFor("quota.enabled") !== "0"}
        onChange={(event) => setValue("quota.enabled", event.target.checked ? "1" : "0")}
        aria-label="Quota enforced"
      />
      {LIMIT_FIELDS.map((field) => (
        <TextInput
          key={field.key}
          label={field.label}
          hint={field.hint}
          value={valueFor(field.key)}
          onChange={(event) => setValue(field.key, event.target.value)}
          inputMode="numeric"
          aria-label={field.label}
        />
      ))}

      {saveError && <Notice tone="danger">{saveError}</Notice>}
      {saved && <Notice tone="success">Quota settings saved — they apply to the next run.</Notice>}
      <Button type="button" variant="primary" loading={saving} disabled={dirtyCount === 0} onClick={() => void save()}>
        {dirtyCount === 0 ? "No changes" : `Save ${dirtyCount} change${dirtyCount === 1 ? "" : "s"}`}
      </Button>
    </Card>
  );
}
