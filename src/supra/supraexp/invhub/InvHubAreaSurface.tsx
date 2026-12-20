/**
 * InvHub area surface (#7838): renders one registered area — its
 * generated sections derived from the published operation schemas +
 * SupraReg pickers, plus its typed chart/digest/KPI custom
 * placeholders. Equity has its own section-tabbed surface
 * (equity/generated/EquityGeneratedSurface); every other area
 * renders through this registry-driven view.
 */
import React, { useMemo } from "react";
import { deriveAreaSurface } from "./registry";
import type { InvHubAreaId } from "./surface";
import {
  CustomPlaceholderView,
  GeneratedSectionView,
  type GeneratedSectionViewProps,
} from "./GeneratedSurfaceView";

export interface InvHubAreaSurfaceViewProps {
  area: InvHubAreaId;
  openApiDocument?: unknown;
  rowsBySection?: Record<string, ReadonlyArray<Record<string, unknown>>>;
  formData?: Record<string, unknown>;
  running?: boolean;
  onRun?: GeneratedSectionViewProps["onRun"];
}

export function InvHubAreaSurfaceView({
  area,
  openApiDocument,
  rowsBySection,
  formData,
  running,
  onRun,
}: InvHubAreaSurfaceViewProps) {
  const { surface, sections } = useMemo(
    () => deriveAreaSurface(openApiDocument, area),
    [openApiDocument, area],
  );
  return (
    <div data-invhub-area={area} data-invhub-surface={area}>
      {sections.map((section) => (
        <GeneratedSectionView
          key={section.descriptor.id}
          section={section}
          rows={rowsBySection?.[section.descriptor.id] ?? []}
          formData={formData}
          running={running}
          onRun={onRun}
        />
      ))}
      {surface.custom.map((section) => (
        <CustomPlaceholderView key={section.id} section={section} />
      ))}
    </div>
  );
}
