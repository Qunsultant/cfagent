/**
 * Issue #8015 — the ONE generated criteria panel for both screeners.
 *
 * Rows are generated from the filter field definition
 * (screenerFilterFields.ts): every server filter field gets a
 * toggleable row, so the form exposes the full vocabulary by
 * construction and a new field appears here when its descriptor
 * lands. The stock/options panels in src/client/ are thin wrappers
 * that bind their field set, title, and value formatting — no
 * hand-defined rows anywhere.
 *
 * Built ONLY from src/client/components/ui/ primitives with token
 * styling — no raw HTML controls, no hand-rolled cards.
 *
 * Toggle semantics (unchanged from #1496/#1498): Off omits the field
 * from the next run request WITHOUT clearing its value. Off is the
 * default for every criterion, so the generated panel changes no
 * existing run behavior until a criterion is turned on.
 *
 * The "Last run's criteria" view shows the criteria SENT with the
 * last run (client-known, labeled as sent), generated over the same
 * field definition, with "Not set — no constraint" for unset fields.
 */
import React from "react";
import { Card } from "../../../client/components/ui/Card";
import { FieldShell } from "../../../client/components/ui/Field";
import { TextInput } from "../../../client/components/ui/TextInput";
import { Select } from "../../../client/components/ui/Select";
import { Button } from "../../../client/components/ui/Button";
import { Flex } from "../../../client/components/ui/Flex";
import { Grid } from "../../../client/components/ui/Grid";
import { PageSection } from "../../../client/components/ui/PageShell";
import { EmptyState } from "../../../client/components/ui/EmptyState";
import { CardHeader } from "../../../client/components/ui";
import { Stack } from "../../../client/components/ui/Stack";
import type {
  ScreenerCriteriaState,
  ScreenerFilterFieldDescriptor,
} from "./screenerFilterFields";

export interface ScreenerCriteriaPanelProps<K extends string> {
  fields: ReadonlyArray<ScreenerFilterFieldDescriptor<K>>;
  criteria: ScreenerCriteriaState<K>;
  onChange: (next: ScreenerCriteriaState<K>) => void;
  /** Run request object sent with the last run (null before any run). */
  lastSentFilters: Record<string, unknown> | null;
  /** DOM id prefix: rows render as `${idPrefix}-${field.key}`. */
  idPrefix: string;
  title: string;
  description: string;
  /** Format a sent filter value for the last-run view. */
  formatValue: (key: string, value: unknown) => string;
}

export function ScreenerCriteriaPanel<K extends string>({
  fields,
  criteria,
  onChange,
  lastSentFilters,
  idPrefix,
  title,
  description,
  formatValue,
}: ScreenerCriteriaPanelProps<K>) {
  const setValue = (key: K, value: string) =>
    onChange({ ...criteria, [key]: { ...criteria[key], value } });
  const setEnabled = (key: K) =>
    onChange({
      ...criteria,
      [key]: { ...criteria[key], enabled: !criteria[key].enabled },
    });

  const row = (field: ScreenerFilterFieldDescriptor<K>) => {
    const state = criteria[field.key];
    const id = `${idPrefix}-${field.key}`;
    const control =
      field.kind === "select" || field.kind === "boolean" ? (
        <Select
          id={id}
          value={state.value}
          disabled={!state.enabled}
          onChange={(event) => setValue(field.key, event.target.value)}
        >
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      ) : (
        <TextInput
          id={id}
          type={field.kind === "number" ? "number" : "text"}
          value={state.value}
          disabled={!state.enabled}
          onChange={(event) => setValue(field.key, event.target.value)}
          {...(field.input ?? {})}
        />
      );
    return (
      <Flex gap="2" align="center" key={field.key}>
        <Button
          type="button"
          variant={state.enabled ? "primary" : "secondary"}
          aria-pressed={state.enabled}
          aria-label={`Toggle ${field.label}`}
          onClick={() => setEnabled(field.key)}
        >
          {state.enabled ? "On" : "Off"}
        </Button>
        <FieldShell id={id} label={field.label} hint={field.hint}>
          {control}
        </FieldShell>
      </Flex>
    );
  };

  const sentDisplay = (field: ScreenerFilterFieldDescriptor<K>): string => {
    if (!lastSentFilters) return "Not set — no constraint";
    const value = lastSentFilters[field.key];
    if (value === undefined || value === null || value === "") {
      return "Not set — no constraint";
    }
    return formatValue(field.key, value);
  };

  return (
    <PageSection title={title} description={description}>
      <Card>
        <Grid autoFit minColumnWidth="sm" gap="2">
          {fields.map(row)}
        </Grid>
        <CardHeader title="Last run's criteria" />
        {lastSentFilters === null ? (
          <EmptyState title="No run yet — the criteria above apply to the next run." />
        ) : (
          <Grid autoFit minColumnWidth="sm" gap="2">
            {fields.map((field) => (
              <Card key={field.key} padding="sm">
                <Stack gap="1">
                  <span className="ui-meta">{field.label}</span>
                  <strong>{sentDisplay(field)}</strong>
                </Stack>
              </Card>
            ))}
          </Grid>
        )}
      </Card>
    </PageSection>
  );
}
