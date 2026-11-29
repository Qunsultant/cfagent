/**
 * Issue #6604 (P0) — Patterns tab panel: the stock pattern catalog
 * read from D1 via CatalogService, with the minimal create-entry
 * surface (the seeding surface).
 *
 * The read-model shape stays (issue #2884): each entry renders as
 * the label / description / signature / indicators / guardrails /
 * paired-strategies card it always did, and Apply hands its screen
 * filter to the hub exactly as before. What changed is the SOURCE:
 * the entries come from GET /api/catalog/entries?kind=stock, not
 * from the hardcoded setup catalog. Guardrails with no filter field
 * stay visible as pattern metadata and are NEVER silently
 * converted (trend_breakout's volumeRatioMin 1.2 has no
 * volume-ratio filter field — it lands in `unmappedGuardrails`,
 * shown in the catalog, not in the filter).
 *
 * Seeding: entries are created here as drafts through POST
 * /api/catalog/entries, reviewed in this list, then activated with
 * the Activate button (POST .../status) — activation is a lifecycle
 * flip, not a new version. There is no seed script anywhere: the
 * form is the only way entries enter the catalog. The definition is
 * entered as JSON and validated client-side (the same structural
 * rules the service enforces as a backstop); an out-of-bounds value
 * is rejected, never clamped silently.
 *
 * JSON files first (P0 amendment): the definitions live as JSON
 * files in the repo (config/catalog) and are loaded into D1 with the
 * one-click "Load file definitions" button, which follows the
 * server-computed sync state (GET /api/catalog/definitions): missing
 * → create as draft, different → new version as draft (PUT), identical
 * → skip. The panel lists every stock layer: patterns + strategies as
 * full cards, indicators + signals as compact cards carrying the same
 * Activate control (POST .../status) — no layer is left without a way
 * to activate it from the UI. An entry created here for testing is marked
 * "UI test" until it is promoted: the Export button downloads the
 * exact JSON file content to add to the repo (the UI cannot write to
 * the repo — export is the bridge, the file goes in through a PR).
 */
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, CardHeader, FieldShell, Flex, Notice, PageSection, Stack, TextInput } from "./components/ui";
import {
  createCatalogEntry,
  listCatalogDefinitions,
  listCatalogEntries,
  setCatalogEntryStatus,
  updateCatalogEntry,
  type CatalogEntry,
} from "./catalogApi";
import type { CatalogFileDefinition } from "../data/catalogDefinitions";
import { downloadTextFile } from "./runExport";
import type { StockPattern } from "../workflows/stockPatternCatalog";
import type { StockScreenerFilter } from "../types";

export interface PatternsPanelProps {
  onApplyPattern?: (filter: StockScreenerFilter, patternId: string, pattern: StockPattern) => void;
}

const DEFINITION_TEMPLATE = JSON.stringify(
  {
    parameters: [],
    dataRequirements: {
      fields: [],
      barsMinimum: 1,
      timeframe: "1D",
      provider: "yahoo",
      freshness: "daily",
      failClosed: true,
    },
    outputContract: { thesis: "", outputs: [] },
  },
  null,
  2,
);

/** Map a catalog entry onto the #2884 read-model shape (pure). */
export function catalogEntryToPattern(entry: CatalogEntry): StockPattern {
  const details = (entry.definition.details ?? {}) as Record<string, unknown>;
  const indicators = Array.isArray(details.indicators)
    ? (details.indicators as unknown[]).filter((v): v is string => typeof v === "string")
    : [];
  const riskNotes = Array.isArray(details.riskNotes)
    ? (details.riskNotes as unknown[]).filter((v): v is string => typeof v === "string")
    : [];
  const paired = details.pairedStrategies;
  const pairedStrategies: string[] = Array.isArray(paired)
    ? paired
        .map((p) =>
          typeof p === "string"
            ? p
            : typeof p === "object" && p !== null && typeof (p as { id?: unknown }).id === "string"
              ? (p as { id: string }).id
              : null,
        )
        .filter((v): v is string => v !== null)
    : [];
  const screenFilter: StockScreenerFilter = {};
  if (typeof details.momentum === "string") {
    screenFilter.momentum = details.momentum as StockScreenerFilter["momentum"];
  }
  const unmappedGuardrails: string[] = [];
  for (const [key, value] of Object.entries(entry.gates)) {
    if (key === "rsiMax") screenFilter.maxRsi = value;
    else if (key === "rsiMin") screenFilter.minRsi = value;
    else unmappedGuardrails.push(key);
  }
  return {
    id: entry.id,
    version: String(entry.version),
    label: entry.name,
    description: entry.definition.outputContract.thesis,
    assetClass: "stock",
    signatureDescription:
      typeof details.signatureDescription === "string"
        ? details.signatureDescription
        : entry.definition.outputContract.thesis,
    indicators,
    guardrails: entry.gates,
    pairedStrategies,
    riskNotes,
    screenFilter,
    unmappedGuardrails,
  };
}

function filterChips(filter: StockScreenerFilter): string[] {
  const chips: string[] = [];
  if (filter.momentum) chips.push(`Momentum: ${filter.momentum}`);
  if (filter.maxRsi !== undefined) chips.push(`Max RSI: ${filter.maxRsi}`);
  if (filter.minRsi !== undefined) chips.push(`Min RSI: ${filter.minRsi}`);
  if (chips.length === 0) chips.push("No mappable filter — catalog only");
  return chips;
}

/**
 * Client-side structural validation of a definition payload — the
 * same rules the service enforces (validateCatalogDefinition).
 * Returns the parsed definition + gates, or the reason it is invalid.
 */
export function parseCatalogEntryInput(
  definitionText: string,
  gatesText: string,
): { definition: unknown; gates: Record<string, number> } | { error: string } {
  let definition: unknown;
  try {
    definition = JSON.parse(definitionText) as unknown;
  } catch {
    return { error: "Definition is not valid JSON." };
  }
  let gates: unknown;
  try {
    gates = JSON.parse(gatesText) as unknown;
  } catch {
    return { error: "Gates are not valid JSON." };
  }
  if (!gates || typeof gates !== "object" || Array.isArray(gates)) {
    return { error: "Gates must be a JSON object of numbers." };
  }
  for (const [key, value] of Object.entries(gates as Record<string, unknown>)) {
    if (typeof value !== "number") {
      return { error: `Gate "${key}" must be a number.` };
    }
  }
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
    return { error: "Definition must be a JSON object." };
  }
  const def = definition as Record<string, unknown>;
  if (!Array.isArray(def.parameters) || def.parameters.length === 0) {
    return { error: "Definition needs a non-empty parameters array." };
  }
  for (const param of def.parameters as Array<Record<string, unknown>>) {
    if (!param || typeof param.name !== "string" || !param.name) {
      return { error: "Every parameter needs a name." };
    }
    if (param.type === undefined || param.default === undefined) {
      return { error: `Parameter "${param.name}" needs a type and a default.` };
    }
    if (typeof param.version !== "number" || param.version < 1) {
      return { error: `Parameter "${param.name}" needs a version >= 1.` };
    }
    const bounds = param.bounds as { min?: unknown; max?: unknown } | undefined;
    if (
      bounds &&
      typeof bounds.min === "number" &&
      typeof bounds.max === "number" &&
      bounds.min > bounds.max
    ) {
      return { error: `Parameter "${param.name}" has min > max.` };
    }
  }
  const req = def.dataRequirements as Record<string, unknown> | undefined;
  if (!req || typeof req !== "object") {
    return { error: "Definition needs a dataRequirements block." };
  }
  if (!Array.isArray(req.fields) || req.fields.length === 0) {
    return { error: "dataRequirements.fields must be a non-empty array." };
  }
  if (typeof req.barsMinimum !== "number" || req.barsMinimum < 1) {
    return { error: "dataRequirements.barsMinimum must be >= 1." };
  }
  if (!req.timeframe || !req.provider || !req.freshness) {
    return { error: "dataRequirements needs timeframe, provider and freshness." };
  }
  if (typeof req.failClosed !== "boolean") {
    return { error: "dataRequirements.failClosed must be a boolean." };
  }
  const out = def.outputContract as Record<string, unknown> | undefined;
  if (!out || typeof out.thesis !== "string" || out.thesis.length === 0) {
    return { error: "outputContract.thesis is required." };
  }
  if (!Array.isArray(out.outputs) || out.outputs.length === 0) {
    return { error: "outputContract.outputs must be a non-empty array." };
  }
  return { definition, gates: gates as Record<string, number> };
}

/**
 * The exact JSON file content for an entry — the promotion bridge:
 * a UI-tested entry becomes a repo file by downloading this and
 * adding it under config/catalog/<layer>/<id>.json through a PR.
 * The file status is always "draft" (activation happens in the UI
 * after the load); the layer is details.entryKind, defaulting to
 * "pattern" for entries created in this panel, which predate the
 * layer field.
 */
export function catalogEntryToFileJson(entry: CatalogEntry): CatalogFileDefinition {
  const details = (entry.definition.details ?? {}) as Record<string, unknown>;
  return {
    id: entry.id,
    kind: entry.kind,
    name: entry.name,
    status: "draft",
    owner: entry.owner,
    definition: {
      ...entry.definition,
      details: { ...details, entryKind: typeof details.entryKind === "string" ? details.entryKind : "pattern" },
    },
    gates: entry.gates,
  };
}

/** The catalog layer of an entry — details.entryKind, defaulting to
 * "pattern" for entries created in this panel, which predate the
 * layer field (the same default catalogEntryToFileJson stamps). */
function catalogEntryLayer(entry: CatalogEntry): "indicator" | "pattern" | "strategy" | "signal" {
  const entryKind = (entry.definition.details as Record<string, unknown> | undefined)
    ?.entryKind;
  return entryKind === "indicator" || entryKind === "strategy" || entryKind === "signal"
    ? entryKind
    : "pattern";
}

/** The layers rendered as full pattern cards — Apply needs a screen filter, which indicators and signals do not have. */
function isPanelLayer(entry: CatalogEntry): boolean {
  const layer = catalogEntryLayer(entry);
  return layer === "pattern" || layer === "strategy";
}

export function PatternsPanel({ onApplyPattern }: PatternsPanelProps) {
  const [entries, setEntries] = useState<CatalogEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [entryId, setEntryId] = useState("");
  const [entryName, setEntryName] = useState("");
  const [definitionText, setDefinitionText] = useState(DEFINITION_TEMPLATE);
  const [gatesText, setGatesText] = useState("{}");
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setEntries(await listCatalogEntries("stock"));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load the catalog.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Patterns + strategies render as full cards below; indicators and
  // signals render as compact cards in the section after them — every
  // stock layer gets an Activate control (no layer is panel-less).
  const visibleEntries = (entries ?? []).filter(isPanelLayer);
  const otherEntries = (entries ?? []).filter(
    (e) => catalogEntryLayer(e) === "indicator" || catalogEntryLayer(e) === "signal",
  );
  const patterns = visibleEntries.map(catalogEntryToPattern);
  const entryById = new Map(visibleEntries.map((e) => [e.id, e]));

  const apply = (pattern: StockPattern) => {
    setAppliedId(pattern.id);
    onApplyPattern?.(pattern.screenFilter, pattern.id, pattern);
  };

  const create = async () => {
    setFormError(null);
    setFormNotice(null);
    if (!entryId.trim() || !entryName.trim()) {
      setFormError("Id and name are required.");
      return;
    }
    const parsed = parseCatalogEntryInput(definitionText, gatesText);
    if ("error" in parsed) {
      setFormError(parsed.error);
      return;
    }
    setSaving(true);
    try {
      await createCatalogEntry({
        id: entryId.trim(),
        kind: "stock",
        name: entryName.trim(),
        status: "draft",
        definition: parsed.definition as CatalogEntry["definition"],
        gates: parsed.gates,
        owner: "cio",
      });
      setFormNotice(
        `Entry "${entryId.trim()}" created as a draft — review it below, then activate it.`,
      );
      setEntryId("");
      setEntryName("");
      setDefinitionText(DEFINITION_TEMPLATE);
      setGatesText("{}");
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create the entry.");
    } finally {
      setSaving(false);
    }
  };

  const activate = async (id: string) => {
    setFormError(null);
    try {
      await setCatalogEntryStatus(id, "active");
      setFormNotice(`Entry "${id}" activated.`);
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to activate the entry.");
    }
  };

  /**
   * One-click load of the stock file definitions into D1, following
   * the server-computed sync state: missing → create as draft,
   * different → new version as draft, identical → skip. Loads every
   * stock-kind file (patterns, strategies, indicators, signals);
   * this panel displays every stock layer.
   */
  const loadFromFiles = async () => {
    setFormError(null);
    setFormNotice(null);
    setLoadingFiles(true);
    try {
      const defs = await listCatalogDefinitions();
      const stock = defs.filter((d) => d.kind === "stock");
      let created = 0;
      let updated = 0;
      let skipped = 0;
      for (const def of stock) {
        if (!def.inDb) {
          await createCatalogEntry({
            id: def.id,
            kind: def.kind,
            name: def.name,
            status: "draft",
            definition: def.definition,
            gates: def.gates,
            owner: "cio",
          });
          created++;
        } else if (def.definitionMatches === false) {
          await updateCatalogEntry(def.id, {
            definition: def.definition,
            gates: def.gates,
            changeReason: "load from file",
          });
          updated++;
        } else {
          skipped++;
        }
      }
      setFormNotice(
        `Loaded the stock file definitions: ${created} created as drafts, ${updated} new versions as drafts, ${skipped} already in sync. Review drafts below, then activate.`,
      );
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to load file definitions.");
    } finally {
      setLoadingFiles(false);
    }
  };

  const exportEntry = (entry: CatalogEntry) => {
    // Export download goes through the one shared exporter
    // (runExport.downloadTextFile) — #1065 pins that no other client
    // file creates blob URLs for an export.
    downloadTextFile(
      `${entry.id}.json`,
      `${JSON.stringify(catalogEntryToFileJson(entry), null, 2)}\n`,
      "application/json",
    );
    setFormNotice(
      `Exported "${entry.id}.json" — add it under config/catalog/ through a PR to make it a file definition.`,
    );
  };

  return (
    <PageSection title="Stock patterns">
      <Notice tone="info" density="compact">
        Stock patterns from the strategy catalog in D1 — applying one fills the New Screen criteria, it never
        overwrites preset storage. Definitions live as JSON files in the repo first and are loaded below;
        entries are created as drafts, reviewed here, then activated.
      </Notice>
      {loadError && (
        <Notice tone="danger" density="compact">
          Could not load the catalog ({loadError}). No entries are shown — the catalog is not silently replaced
          by code definitions.
        </Notice>
      )}
      {appliedId && (
        <Notice tone="success" density="compact">
          Pattern applied — the New Screen criteria now carry its filter. Run the screen there.
        </Notice>
      )}
      {entries !== null && entries.length === 0 && !loadError && (
        <Notice tone="warning" density="compact">
          No catalog entries yet — create the seed entries below.
        </Notice>
      )}
      <Stack gap="4">
        <Stack gap="3">
          {patterns.map((pattern) => {
          const entry = entryById.get(pattern.id);
          const pendingPaired =
            entry && Array.isArray(entry.definition.details?.pairedStrategies)
              ? (entry.definition.details?.pairedStrategies as Array<Record<string, unknown>>)
                  .filter((p) => p.status === "pending_p2")
                  .map((p) => String(p.id))
              : [];
          return (
            <Card key={pattern.id}>
              <Flex gap="2" align="center" wrap>
                <CardHeader title={pattern.label} />
                <Badge tone="neutral">stock</Badge>
                <Badge tone={entry?.status === "active" ? "success" : "neutral"}>
                  {entry?.status ?? "unknown"} · v{pattern.version}
                </Badge>
                {entry && (
                  <Badge tone={entry.fileBacked ? "success" : "warning"}>
                    {entry.fileBacked ? "file" : "UI test"}
                  </Badge>
                )}
                {pendingPaired.length > 0 && (
                  <Badge tone="warning">paired strategy pending P2: {pendingPaired.join(", ")}</Badge>
                )}
              </Flex>
              <p style={{ color: "var(--color-text-muted)" }}>{pattern.description}</p>
              <p>{pattern.signatureDescription}</p>
              <Flex gap="2" wrap>
                {pattern.indicators.map((indicator) => (
                  <Badge key={indicator} tone="neutral">{indicator}</Badge>
                ))}
              </Flex>
              {Object.keys(pattern.guardrails).length > 0 && (
                <p style={{ fontSize: "var(--font-size-body-sm)", color: "var(--color-text-muted)" }}>
                  Guardrails: {Object.entries(pattern.guardrails).map(([k, v]) => `${k} = ${v}`).join(", ")}
                  {pattern.unmappedGuardrails.length > 0 && (
                    <> — not mappable to a screen filter ({pattern.unmappedGuardrails.join(", ")}), shown here, never converted.</>
                  )}
                </p>
              )}
              <p style={{ fontSize: "var(--font-size-body-sm)", color: "var(--color-text-muted)" }}>
                Pairs with: {pattern.pairedStrategies.join(", ")}
              </p>
              <ul style={{ fontSize: "var(--font-size-body-sm)", color: "var(--color-text-muted)" }}>
                {pattern.riskNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
              <Flex gap="2" wrap align="center">
                {filterChips(pattern.screenFilter).map((chip) => (
                  <Badge key={chip} tone="neutral">{chip}</Badge>
                ))}
                <Button variant="secondary" size="sm" onClick={() => apply(pattern)}>
                  Apply to New Screen
                </Button>
                {entry?.status === "draft" && (
                  <Button variant="secondary" size="sm" onClick={() => void activate(pattern.id)}>
                    Activate
                  </Button>
                )}
                {entry && (
                  <Button variant="secondary" size="sm" onClick={() => exportEntry(entry)}>
                    Export JSON
                  </Button>
                )}
              </Flex>
            </Card>
          );
        })}
        </Stack>

        {otherEntries.length > 0 && (
          <Stack gap="3">
            <Card>
              <CardHeader title="Indicators & signals" />
              <p>
                Indicator and signal definitions from the same catalog. They carry no screen filter to apply,
                so each card carries only review and activation: a draft activates with the same lifecycle flip
                as a pattern, and Export JSON downloads the file content for the repo.
              </p>
            </Card>
            {otherEntries.map((entry) => (
              <Card key={entry.id}>
                <Flex gap="2" align="center" wrap>
                  <CardHeader title={entry.name} />
                  <Badge tone="neutral">{catalogEntryLayer(entry)}</Badge>
                  <Badge tone={entry.status === "active" ? "success" : "neutral"}>
                    {entry.status} · v{entry.version}
                  </Badge>
                  <Badge tone={entry.fileBacked ? "success" : "warning"}>
                    {entry.fileBacked ? "file" : "UI test"}
                  </Badge>
                </Flex>
                <p>{entry.definition.outputContract.thesis}</p>
                <Flex gap="2" wrap align="center">
                  {entry.status === "draft" && (
                    <Button variant="secondary" size="sm" onClick={() => void activate(entry.id)}>
                      Activate
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => exportEntry(entry)}>
                    Export JSON
                  </Button>
                </Flex>
              </Card>
            ))}
          </Stack>
        )}

        <Card>
          <CardHeader title="Create catalog entry" />
          <p style={{ color: "var(--color-text-muted)" }}>
            The seeding surface: entries are created as drafts, reviewed above, then activated. The definition
            carries the parameter schema, the data-requirements block and the output contract; gates are the
            numeric guardrails. JSON files first: the definitions live as files in the repo (config/catalog).
            Loading them creates missing entries as drafts and writes a new draft version where a file differs —
            nothing is overwritten silently, and identical entries are skipped.
          </p>
          <div>
            <Button variant="secondary" onClick={() => void loadFromFiles()} loading={loadingFiles}>
              Load file definitions
            </Button>
          </div>
          {formError && (
            <Notice tone="danger" density="compact">{formError}</Notice>
          )}
          {formNotice && (
            <Notice tone="success" density="compact">{formNotice}</Notice>
          )}
          <Stack gap="3">
            <FieldShell id="catalog-entry-id" label="Canonical id">
              <TextInput
                id="catalog-entry-id"
                value={entryId}
                onChange={(event) => setEntryId(event.target.value)}
                placeholder="mean_reversion"
                aria-label="Canonical id"
              />
            </FieldShell>
            <FieldShell id="catalog-entry-name" label="Name">
              <TextInput
                id="catalog-entry-name"
                value={entryName}
                onChange={(event) => setEntryName(event.target.value)}
                placeholder="Mean Reversion (dip)"
                aria-label="Name"
              />
            </FieldShell>
            <FieldShell id="catalog-entry-definition" label="Definition (JSON) — parameters, data requirements, output contract">
              <TextInput
                id="catalog-entry-definition"
                multiline
                rows={14}
                value={definitionText}
                onChange={(event) => setDefinitionText(event.target.value)}
                aria-label="Definition (JSON)"
              />
            </FieldShell>
            <FieldShell id="catalog-entry-gates" label="Gates (JSON) — numeric guardrails">
              <TextInput
                id="catalog-entry-gates"
                multiline
                rows={3}
                value={gatesText}
                onChange={(event) => setGatesText(event.target.value)}
                aria-label="Gates (JSON)"
              />
            </FieldShell>
            <div>
              <Button variant="primary" onClick={() => void create()} loading={saving}>
                Create as draft
              </Button>
            </div>
          </Stack>
        </Card>
      </Stack>
    </PageSection>
  );
}
