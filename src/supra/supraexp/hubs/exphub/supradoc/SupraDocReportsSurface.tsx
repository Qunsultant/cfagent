/** SupraDoc reports surface (#7800): list/generate/serve over the one
 * V2 door. Options mirror the SupraDoc door schema; a derived-invariant
 * test asserts equality with SUPRADOC_TYPES/SUPRADOC_FORMAT_LIST (SW-23),
 * so this client surface never imports server code. */
import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Checkbox, Field, Input, MessageBar, MessageBarBody, Select, Spinner, Text, Textarea } from "../../../seam";

export const SUPRADOC_UI_TYPES = ["screener", "options", "research", "opportunity-hunt", "goal-screen", "discovery"] as const;
export const SUPRADOC_UI_FORMATS = ["pdf", "xlsx", "csv", "json", "markdown", "ux", "chat"] as const;
export interface SupraDocAssetMeta { key: string; fileName: string; storedAt: string; }

type FetchFn = typeof fetch;
export async function listSupraDocAssets(fetchFn: FetchFn = fetch): Promise<SupraDocAssetMeta[]> {
  const r = await fetchFn("/api/v2/supradoc/assets");
  const body = await r.json().catch(() => null) as { ok?: boolean; assets?: SupraDocAssetMeta[]; error?: string } | null;
  if (!r.ok || body?.ok !== true) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return body.assets ?? [];
}
export async function generateSupraDocAsset(input: unknown, fetchFn: FetchFn = fetch): Promise<unknown> {
  const r = await fetchFn("/api/v2/supradoc/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  const body = await r.json().catch(() => null) as { ok?: boolean; error?: string } | null;
  if (!r.ok || body?.ok !== true) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return body;
}
export async function serveSupraDocAsset(key: string, fetchFn: FetchFn = fetch): Promise<{ fileName: string; base64: string }> {
  const r = await fetchFn(`/api/v2/supradoc/assets/${encodeURIComponent(key)}`);
  const body = await r.json().catch(() => null) as { ok?: boolean; fileName?: string; base64?: string; error?: string } | null;
  if (!r.ok || body?.ok !== true || !body.base64) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return { fileName: body.fileName ?? key, base64: body.base64 };
}
function download(fileName: string, base64: string): void {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = document.createElement("a"); a.href = url; a.download = fileName; a.click();
  URL.revokeObjectURL(url);
}

export function SupraDocReportsSurface() {
  const [assets, setAssets] = useState<SupraDocAssetMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [type, setType] = useState<string>(SUPRADOC_UI_TYPES[0]);
  const [formats, setFormats] = useState<string[]>(["pdf"]);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [dataJson, setDataJson] = useState("{}");
  const refresh = useCallback(async () => {
    setLoading(true); setError(null);
    try { setAssets(await listSupraDocAssets()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const onGenerate = async () => {
    setError(null); setNotice(null);
    try {
      const data = JSON.parse(dataJson) as Record<string, unknown>;
      if (title) data.title = title;
      if (summary) data.summary = summary;
      await generateSupraDocAsset({ type, data, formats });
      setNotice("Generated."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const onServe = async (key: string) => {
    setError(null);
    try { const a = await serveSupraDocAsset(key); download(a.fileName, a.base64); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Card>
      <Text weight="semibold" size={500}>SupraDoc</Text>
      <Text>Generate, list, and download report assets through the one SupraDoc door.</Text>
      {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
      {notice && <MessageBar intent="success"><MessageBarBody>{notice}</MessageBarBody></MessageBar>}
      <Field label="Report type">
        <Select value={type} onChange={(_, d) => setType(d.value)}>
          {SUPRADOC_UI_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
      </Field>
      <Field label="Formats">
        {SUPRADOC_UI_FORMATS.map((f) => (
          <Checkbox key={f} label={f} checked={formats.includes(f)}
            onChange={(_, d) => setFormats((s) => d.checked ? [...s, f] : s.filter((x) => x !== f))} />
        ))}
      </Field>
      <Field label="Title"><Input value={title} onChange={(_, d) => setTitle(d.value)} /></Field>
      <Field label="Summary"><Input value={summary} onChange={(_, d) => setSummary(d.value)} /></Field>
      <Field label="Canonical data (JSON)"><Textarea value={dataJson} onChange={(_, d) => setDataJson(d.value)} /></Field>
      <Button appearance="primary" onClick={() => void onGenerate()}>Generate</Button>
      <Button onClick={() => void refresh()}>Refresh</Button>
      {loading ? <Spinner label="Loading assets" /> : assets.length === 0
        ? <Text>No SupraDoc assets yet.</Text>
        : assets.map((a) => (
          <div key={a.key}>
            <Text>{a.fileName} · {a.storedAt}</Text>
            <Button onClick={() => void onServe(a.key)}>Download</Button>
          </div>
        ))}
    </Card>
  );
}
