/**
 * Startup jobs switch (#7882) — Platform Admin > Engine Tuning.
 * One global SupraSet setting (`startupGate.enabled`, family
 * `startupGate`) governing whether migration+seeding run once at
 * startup. Disabling proves the app serves without startup jobs;
 * readiness then reports "disabled". Effective next startup.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Checkbox, Notice, Spinner } from "./components/ui";

const PATH = "/api/v2/set/settings/startupGate";
const KEY = "startupGate.enabled";

interface SettingsResponse {
  settings: Record<string, string>;
  defaults: Record<string, string>;
}

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    return typeof data.error === "string" && data.error ? data.error : res.statusText;
  } catch {
    return res.statusText;
  }
}

export function StartupGateSettingsPanel(): React.ReactElement {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [savedEnabled, setSavedEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(PATH, { headers: { Accept: "application/json" } });
      if (!res.ok) { setError(await readError(res)); return; }
      const data = (await res.json()) as SettingsResponse;
      const value = data.settings[KEY] ?? data.defaults[KEY] ?? "1";
      const on = value !== "0" && value.toLowerCase() !== "false";
      setEnabled(on);
      setSavedEnabled(on);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (enabled === null) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch(PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: { [KEY]: enabled ? "1" : "0" } }),
      });
      if (!res.ok) { setError(await readError(res)); return; }
      setSavedEnabled(enabled);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (enabled === null && !error) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }
  return (
    <Card>
      <div className="section-label-row">
        <span>Startup jobs</span>
        <small>
          Migration + seeding run once at startup. Disable to prove the app
          serves without them; effective next startup.
        </small>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      <Checkbox
        label="Startup jobs enabled"
        checked={enabled ?? true}
        onChange={(event) => setEnabled(event.target.checked)}
        aria-label="Startup jobs enabled"
      />
      {saved && <Notice tone="success">Saved — applies at next startup.</Notice>}
      <Button
        type="button"
        variant="primary"
        loading={saving}
        disabled={enabled === savedEnabled}
        onClick={() => void save()}
      >
        {enabled === savedEnabled ? "No changes" : "Save"}
      </Button>
    </Card>
  );
}
