/**
 * InvHub generated surface views (#7838): Fluent rendering of derived
 * generated sections and typed custom placeholders. Rendering only —
 * form fields, picker labels, table columns and run wiring all come
 * from deriveGeneratedSection (operation schema + SupraReg pickers);
 * this file names no business field and imports Fluent only through
 * the seam.
 */
import React, { useState } from "react";
import { Badge, Button, Card, Field, Input, Text, tokens } from "../seam";
import { GeneratedFormSection, GeneratedTableSection } from "../generated";
import {
  deriveCardModels,
  projectFormDataToSchema,
  type CustomSectionDescriptor,
  type DerivedGeneratedSection,
  type GeneratedCardAction,
} from "./surface";

export interface GeneratedCardEdit {
  name: string;
  criteria: Record<string, unknown>;
}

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
  /** Card action handler (run/edit/clone) from the section definition. */
  onCardAction?: (
    action: GeneratedCardAction,
    row: Record<string, unknown>,
    edit?: GeneratedCardEdit,
  ) => void;
}

export function GeneratedSectionView({
  section,
  rows = [],
  formData,
  running,
  onRun,
  unpublishedFallback,
  onCardAction,
}: GeneratedSectionViewProps) {
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editCriteria, setEditCriteria] = useState<Record<string, string>>({});
  const { descriptor, formSchema, rowSchema, run } = section;
  return (
    <Card
      data-invhub-area={descriptor.area}
      data-section-id={descriptor.id}
      data-section-kind="generated"
      style={{
        padding: tokens.spacingVerticalL,
        marginTop: tokens.spacingVerticalL,
      }}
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
          (unpublishedFallback ?? (
            <Text block>
              Generated form pending: the backing operation schema is not
              published yet, so no fields are shown rather than invented.
            </Text>
          ))
        ))}
      {descriptor.cards &&
        (() => {
          const definition = descriptor.cards;
          const models = deriveCardModels(definition, rows);
          if (models.length === 0)
            return <Text block>{definition.content.emptyText}</Text>;
          return (
            <div
              aria-label={definition.ariaLabel}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: tokens.spacingHorizontalM,
                marginTop: tokens.spacingVerticalM,
              }}
            >
              {models.map((model, index) => (
                <Card key={index} style={{ padding: tokens.spacingVerticalM }}>
                  {editing === index ? (
                    <>
                      <Field label={definition.content.nameLabel}>
                        <Input
                          value={editName}
                          onChange={(_, data) => setEditName(data.value)}
                        />
                      </Field>
                      {model.criteria
                        .filter(
                          (criterion) => typeof criterion.raw === "number",
                        )
                        .map((criterion) => (
                          <Field key={criterion.key} label={criterion.label}>
                            <Input
                              type="number"
                              value={
                                editCriteria[criterion.key] ??
                                String(criterion.raw)
                              }
                              onChange={(_, data) =>
                                setEditCriteria((prev) => ({
                                  ...prev,
                                  [criterion.key]: data.value,
                                }))
                              }
                            />
                          </Field>
                        ))}
                      <div
                        style={{
                          display: "flex",
                          gap: tokens.spacingHorizontalS,
                          marginTop: tokens.spacingVerticalM,
                        }}
                      >
                        <Button
                          appearance="primary"
                          onClick={() => {
                            const criteria: Record<string, unknown> = {
                              ...((rows[index]?.[
                                definition.criteriaProperty
                              ] as Record<string, unknown>) ?? {}),
                            };
                            for (const [key, value] of Object.entries(
                              editCriteria,
                            )) {
                              const parsed = Number(value);
                              if (value.trim() && Number.isFinite(parsed))
                                criteria[key] = parsed;
                            }
                            setEditing(null);
                            onCardAction?.("edit", rows[index], {
                              name: editName.trim() || model.title,
                              criteria,
                            });
                          }}
                        >
                          {definition.content.actions.save}
                        </Button>
                        <Button
                          appearance="secondary"
                          onClick={() => setEditing(null)}
                        >
                          {definition.content.actions.cancel}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Text as="h3" size={400} weight="semibold" block>
                        {model.title}
                      </Text>
                      <div
                        style={{
                          display: "flex",
                          gap: tokens.spacingHorizontalXS,
                          marginTop: tokens.spacingVerticalXS,
                        }}
                      >
                        {model.badges.map((badge) => (
                          <Badge key={badge} appearance="tint">
                            {badge}
                          </Badge>
                        ))}
                      </div>
                      {model.description && (
                        <Text
                          block
                          style={{ marginTop: tokens.spacingVerticalS }}
                        >
                          {model.description}
                        </Text>
                      )}
                      <dl style={{ margin: `${tokens.spacingVerticalS} 0 0` }}>
                        {model.criteria.map((criterion) => (
                          <div
                            key={criterion.key}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <dt>
                              <Text>{criterion.label}</Text>
                            </dt>
                            <dd style={{ margin: 0 }}>
                              <Text weight="semibold">{criterion.value}</Text>
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <div
                        style={{
                          display: "flex",
                          gap: tokens.spacingHorizontalS,
                          marginTop: tokens.spacingVerticalM,
                        }}
                      >
                        {definition.actions.includes("run") && (
                          <Button
                            appearance="primary"
                            disabled={!model.runAvailable || running}
                            title={
                              model.runAvailable
                                ? undefined
                                : definition.content.runUnavailable
                            }
                            onClick={() => onCardAction?.("run", rows[index])}
                          >
                            {definition.content.actions.run}
                          </Button>
                        )}
                        {definition.actions.includes("edit") && (
                          <Button
                            appearance="secondary"
                            onClick={() => {
                              setEditName(model.title);
                              setEditCriteria({});
                              setEditing(index);
                            }}
                          >
                            {definition.content.actions.edit}
                          </Button>
                        )}
                        {definition.actions.includes("clone") && (
                          <Button
                            appearance="secondary"
                            onClick={() => onCardAction?.("clone", rows[index])}
                          >
                            {definition.content.actions.clone}
                          </Button>
                        )}
                      </div>
                      {!model.runAvailable &&
                        definition.actions.includes("run") && (
                          <Text
                            block
                            style={{ marginTop: tokens.spacingVerticalXS }}
                          >
                            {definition.content.runUnavailable}
                          </Text>
                        )}
                    </>
                  )}
                </Card>
              ))}
            </div>
          );
        })()}
      {descriptor.table && (
        <GeneratedTableSection
          sectionId={`${descriptor.id}.table`}
          ariaLabel={descriptor.table.ariaLabel}
          rowSchema={rowSchema}
          rows={rows}
          presentation={descriptor.table.presentation}
          presentationOnly={descriptor.table.presentationOnly}
          emptyText={descriptor.table.emptyText}
        />
      )}
      {!descriptor.form && !descriptor.table && !descriptor.cards && (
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
      style={{
        padding: tokens.spacingVerticalL,
        marginTop: tokens.spacingVerticalL,
      }}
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
