/**
 * InvHub equity generated surface (#7838): the entire StockHub
 * section set (stocks, new-screen, run-screen, research, patterns,
 * opportunity-hunt, presets) as generated Fluent views, derived from
 * the operation schemas + SupraReg pickers. Custom slots are the
 * typed chart/digest/KPI placeholders only, shown with the section
 * they belong to. The v2 page mounts this surface; the original
 * StockHub surface is untouched.
 */
import React, { useCallback, useMemo } from "react";
import { Tab, TabList, tokens } from "../../../seam";
import type { EquityHubTabId } from "../../../composition/equityHubComposition";
import {
  deriveGeneratedSection,
  type GeneratedCardAction,
} from "../../surface";
import {
  CustomPlaceholderView,
  GeneratedSectionView,
  type GeneratedCardEdit,
} from "../../GeneratedSurfaceView";
import { EQUITY_CUSTOM_SECTIONS } from "../custom";
import { EQUITY_GENERATED_SECTIONS } from "./sections";
import { useUrlSyncedTabs } from "../../../../../client/useUrlSyncedTabs";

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
  onRun?: (
    run: { path: string; method: string; submitLabel: string },
    formData: Record<string, unknown>,
  ) => void;
  /** Form shown for run sections while the operation schema loads. */
  unpublishedFallback?: React.ReactNode;
  onCardAction?: (
    action: GeneratedCardAction,
    row: Record<string, unknown>,
    edit?: GeneratedCardEdit,
  ) => void;
}

/** Custom placeholder -> StockHub section it renders with. */
const CUSTOM_HOME: Record<string, EquityHubTabId> = {
  "invhub.equity.digest": "stocks",
  "invhub.equity.kpi": "stocks",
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
  onCardAction,
}: EquityGeneratedSurfaceProps) {
  // Shared URL-synced-tabs hook (#2027): the section param is read,
  // written, and back/forward-synced by the one platform behavior.
  const isSection = useCallback(
    (value: unknown): value is EquityHubTabId =>
      typeof value === "string" &&
      EQUITY_GENERATED_SECTIONS.some((x) => x.id === `invhub.equity.${value}`),
    [],
  );
  const { activeTab: internal, handleTabChange } =
    useUrlSyncedTabs<EquityHubTabId>({
      param: "section",
      isValid: isSection,
      defaultTab: "new-screen",
      initialTab: activeSection ?? null,
      onTabChange: onSectionChange,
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
    derived.find(
      (section) => section.descriptor.id === `invhub.equity.${active}`,
    ) ?? derived[0];
  const select = (section: EquityHubTabId) => handleTabChange(section);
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
          onRun={(run, values) => onRun?.(run, values)}
          unpublishedFallback={unpublishedFallback}
          onCardAction={onCardAction}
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
