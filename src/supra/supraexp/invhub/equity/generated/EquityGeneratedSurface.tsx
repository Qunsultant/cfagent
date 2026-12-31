/**
 * InvHub equity generated surface (#7838): the entire StockHub
 * section set (stocks, new-screen, run-screen, research, patterns,
 * opportunity-hunt, presets) as generated Fluent views, derived from
 * the operation schemas + SupraReg pickers. Custom slots are the
 * typed chart/digest/KPI placeholders only, shown with the section
 * they belong to. The v2 page mounts this surface; the original
 * StockHub surface is untouched.
 */
import React, { useMemo, useState } from "react";
import { Tab, TabList, tokens } from "../../../seam";
import type { EquityHubTabId } from "../../../composition/equityHubComposition";
import { deriveGeneratedSection } from "../../surface";
import {
  CustomPlaceholderView,
  GeneratedSectionView,
} from "../../GeneratedSurfaceView";
import { EQUITY_CUSTOM_SECTIONS } from "../custom";
import { EQUITY_GENERATED_SECTIONS } from "./sections";

export interface EquityGeneratedSurfaceProps {
  /** Published OpenAPI document the sections derive from, if loaded. */
  openApiDocument?: unknown;
  activeSection?: EquityHubTabId;
  onSectionChange?: (section: EquityHubTabId) => void;
  rowsBySection?: Partial<
    Record<EquityHubTabId, ReadonlyArray<Record<string, unknown>>>
  >;
  formData?: Record<string, unknown>;
  running?: boolean;
  onRun?: (formData: Record<string, unknown>) => void;
  /** Form shown for run sections while the operation schema loads. */
  unpublishedFallback?: React.ReactNode;
}

/** Custom placeholder -> StockHub section it renders with. */
const CUSTOM_HOME: Record<string, EquityHubTabId> = {
  "invhub.equity.digest": "stocks",
  "invhub.equity.kpi": "stocks",
  "invhub.equity.chart": "opportunity-hunt",
};

export function EquityGeneratedSurface({
  openApiDocument,
  activeSection,
  onSectionChange,
  rowsBySection,
  formData,
  running,
  onRun,
  unpublishedFallback,
}: EquityGeneratedSurfaceProps) {
  const [internal, setInternal] = useState<EquityHubTabId>(() => {
    if (typeof window === "undefined") return "new-screen";
    const q = new URLSearchParams(window.location.search).get("section");
    return EQUITY_GENERATED_SECTIONS.some((x) => x.id === `invhub.equity.${q}`)
      ? (q as EquityHubTabId)
      : "new-screen";
  });
  const active = activeSection ?? internal;
  const derived = useMemo(
    () =>
      EQUITY_GENERATED_SECTIONS.map((descriptor) =>
        deriveGeneratedSection(openApiDocument, descriptor),
      ),
    [openApiDocument],
  );
  const current =
    derived.find((section) => section.descriptor.id === `invhub.equity.${active}`) ??
    derived[0];
  const select = (section: EquityHubTabId) => {
    setInternal(section);
    onSectionChange?.(section);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", section);
      window.history.pushState(null, "", url);
    }
  };
  return (
    <div data-invhub-area="equity" data-invhub-surface="equity">
      <TabList
        aria-label="StockHub sections"
        selectedValue={active}
        onTabSelect={(_, data) => select(String(data.value) as EquityHubTabId)}
        style={{ marginTop: tokens.spacingVerticalM }}
      >
        {EQUITY_GENERATED_SECTIONS.map((section) => (
          <Tab
            key={section.id}
            value={section.id.replace("invhub.equity.", "")}
          >
            {section.title}
          </Tab>
        ))}
      </TabList>
      {current && (
        <GeneratedSectionView
          section={current}
          rows={rowsBySection?.[active] ?? []}
          formData={formData}
          running={running}
          onRun={(_, values) => onRun?.(values)}
          unpublishedFallback={unpublishedFallback}
        />
      )}
      {EQUITY_CUSTOM_SECTIONS.filter(
        (section) => CUSTOM_HOME[section.id] === active,
      ).map((section) => (
        <CustomPlaceholderView key={section.id} section={section} />
      ))}
    </div>
  );
}
