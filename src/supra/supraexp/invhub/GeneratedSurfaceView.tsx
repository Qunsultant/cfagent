/**
 * InvHub generated surface views (#7838): Fluent rendering of derived
 * generated sections and typed custom placeholders. Rendering only —
 * form fields, picker labels, table columns and run wiring all come
 * from deriveGeneratedSection (operation schema + SupraReg pickers);
 * this file names no business field and imports Fluent only through
 * the seam.
 */
import React from "react";
import { Card, Text, tokens } from "../seam";
import { GeneratedFormSection, GeneratedTableSection } from "../generated";
import {
  projectFormDataToSchema,
  type CustomSectionDescriptor,
  type DerivedGeneratedSection,
} from "./surface";

export interface GeneratedSectionViewProps {
  section: DerivedGeneratedSection;
  rows?: ReadonlyArray<Record<string, unknown>>;
  formData?: Record<string, unknown>;
  running?: boolean;
  /** Run wiring handler; receives the derived run + submitted values. */
  onRun?: (
    run: NonNullable<DerivedGeneratedSection["run"]>,
    formData: Record<string, unknown>,
  ) => void;
  /** Fallback form rendered only while the operation schema is unpublished. */
  unpublishedFallback?: React.ReactNode;
}

export function GeneratedSectionView({
  section,
  rows = [],
  formData,
  running,
  onRun,
  unpublishedFallback,
}: GeneratedSectionViewProps) {
  const { descriptor, formSchema, rowSchema, run } = section;
  return (
    <Card
      data-invhub-area={descriptor.area}
      data-section-id={descriptor.id}
      data-section-kind="generated"
      style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}
    >
      <Text as="h2" size={400} weight="semibold" block>
        {descriptor.title}
      </Text>
      {descriptor.form &&
        (formSchema && run ? (
          <GeneratedFormSection
            sectionId={`${descriptor.id}.form`}
            schema={formSchema}
            formData={projectFormDataToSchema(
              formData ?? descriptor.form.defaults,
              formSchema,
            )}
            submitLabel={run.submitLabel}
            disabled={running}
            onSubmit={(values) => onRun?.(run, values)}
          />
        ) : descriptor.operation === null ? (
          <Text block>
            This section has no published operation yet, so no form is shown
            rather than a run form that cannot submit.
          </Text>
        ) : (
          unpublishedFallback ?? (
            <Text block>
              Generated form pending: the backing operation schema is not
              published yet, so no fields are shown rather than invented.
            </Text>
          )
        ))}
      {descriptor.table && (
        <GeneratedTableSection
          sectionId={`${descriptor.id}.table`}
          ariaLabel={descriptor.table.ariaLabel}
          rowSchema={rowSchema}
          rows={rows}
          presentation={descriptor.table.presentation}
          emptyText={descriptor.table.emptyText}
        />
      )}
      {!descriptor.form && !descriptor.table && (
        <Text block>Generated section pending its operation schema.</Text>
      )}
    </Card>
  );
}

/**
 * Typed custom placeholder: chart/digest/KPI only. Renders its slot
 * honestly with no fabricated values until the area's custom
 * component lands in <area>/custom.
 */
export function CustomPlaceholderView({
  section,
}: {
  section: CustomSectionDescriptor;
}) {
  return (
    <Card
      data-invhub-area={section.area}
      data-section-id={section.id}
      data-section-kind="custom"
      data-custom-kind={section.customKind}
      style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}
    >
      <Text as="h2" size={400} weight="semibold" block>
        {section.title}
      </Text>
      <Text block>
        Custom {section.customKind} placeholder — presentation beyond the
        operation schema; no values are shown until its data wiring lands.
      </Text>
    </Card>
  );
}
