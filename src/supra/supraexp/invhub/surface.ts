/**
 * InvHub generated surface derivation (#7838) — the shared
 * descriptor types and schema derivation for every InvHub area surface under src/supra/supraexp/invhub/<area>/.
 *
 * Each area declares only a descriptor: which published operation
 * (endpoint Zod, published as OpenAPI) backs the section, which form
 * properties the surface presents, which SupraReg picker kind binds
 * each choice property, and which response array the table renders.
 * Form schema, table row schema and run wiring are DERIVED here from
 * the operation schema (generated/schemaSections) plus the canonical
 * SupraReg pickers — no area hand-builds a form, table or option
 * list. When an operation is not published yet (operation: null, or
 * absent from the document) derivation yields null schemas and the
 * view renders an honest not-published state; no field is invented.
 *
 * Custom sections are the only non-generated kind and are limited to
 * chart / digest / KPI placeholders (typed below); everything else
 * on an InvHub surface is generated.
 */
import { pickerEntries, type PickerKind } from "@supra/reg/client";
import {
  bindCatalogueEnum,
  operationSchemas,
  rowSchemaOf,
  type JsonSchema,
  type PresentationColumn,
} from "../generated/schemaSections";

/** The 21 InvHub areas, in surface order. Folder per area. */
export const INVHUB_AREAS = [
  "equity",
  "options",
  "forex",
  "futures",
  "commodities",
  "bonds",
  "crypto",
  "etf",
  "opphunt",
  "goal-screen",
  "market-screen",
  "ooda",
  "discovery",
  "planning",
  "risk",
  "capital",
  "simulation",
  "evaluation",
  "trading",
  "feed",
  "sandbox",
] as const;
export type InvHubAreaId = (typeof INVHUB_AREAS)[number];

/** Bind one form property to a canonical SupraReg picker kind. */
export interface PickerBinding {
  property: string;
  kind: PickerKind;
  /** Door value spelling: catalogue id as-is, or upper-cased. */
  valueCase?: "id" | "upper";
  /** Narrow the canonical list to these catalogue ids (door subset). */
  includeIds?: ReadonlyArray<string>;
}

export interface GeneratedSectionDescriptor {
  id: string;
  area: InvHubAreaId;
  title: string;
  kind: "generated";
  /** Published operation backing this section; null = not published yet. */
  operation: { path: string; method: "get" | "post" | "delete" } | null;
  form?: {
    submitLabel: string;
    /** Presentation subset of the operation request properties. */
    pickProperties?: ReadonlyArray<string>;
    pickers?: ReadonlyArray<PickerBinding>;
    defaults?: Record<string, unknown>;
  };
  table?: {
    /** Response array property whose items are the table rows. */
    rowProperty: string;
    ariaLabel: string;
    emptyText: string;
    presentation?: ReadonlyArray<PresentationColumn>;
    presentationOnly?: boolean;
  };
  /**
   * Card presentation instead of a table: only the declared title,
   * badges, description and key criteria render — internal row
   * fields (ids, scope keys, timestamps) never reach the surface.
   * Labels/formats/messages come from the externalized content
   * catalogue named by the section definition.
   */
  cards?: GeneratedCardDefinition;
}

export type GeneratedCardAction = "run" | "edit" | "clone";

export interface GeneratedCardDefinition {
  rowProperty: string;
  ariaLabel: string;
  titleProperty: string;
  /** Row property whose value selects the description/badges. */
  kindProperty: string;
  /** Row property holding the key-criteria object. */
  criteriaProperty: string;
  /** Badge row properties, labelled through content valueLabels. */
  badgeProperties: ReadonlyArray<string>;
  actions: ReadonlyArray<GeneratedCardAction>;
  /** Run is offered only when row[property] equals value. */
  runWhen?: { property: string; value: string };
  content: {
    emptyText: string;
    descriptions: Record<string, string>;
    valueLabels: Record<string, Record<string, string>>;
    actions: Record<GeneratedCardAction | "save" | "cancel", string>;
    runUnavailable: string;
    nameLabel: string;
    criteria: ReadonlyArray<{ key: string; label: string; format: string }>;
  };
}

export interface GeneratedCardModel {
  title: string;
  description: string;
  badges: string[];
  criteria: Array<{ key: string; label: string; value: string; raw: unknown }>;
  runAvailable: boolean;
}

function humanizeValue(value: string): string {
  const spaced = value.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function formatCardCriterion(format: string, value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (format === "currency")
      return value.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
      });
    if (format === "compactCurrency")
      return value.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 1,
      });
    if (format === "percent") return `${value}%`;
    if (format === "decimalPercent") return `${Math.round(value * 100)}%`;
    return value.toLocaleString("en-US");
  }
  return format === "enum" ? humanizeValue(String(value)) : String(value);
}

/** Derive card models from rows + definition; undeclared keys drop. */
export function deriveCardModels(
  definition: GeneratedCardDefinition,
  rows: ReadonlyArray<Record<string, unknown>>,
): GeneratedCardModel[] {
  return rows.map((row) => {
    const kind = String(row[definition.kindProperty] ?? "");
    const criteriaSource =
      row[definition.criteriaProperty] &&
      typeof row[definition.criteriaProperty] === "object"
        ? (row[definition.criteriaProperty] as Record<string, unknown>)
        : {};
    return {
      title: String(row[definition.titleProperty] ?? ""),
      description: definition.content.descriptions[kind] ?? "",
      badges: definition.badgeProperties
        .map(
          (property) =>
            definition.content.valueLabels[property]?.[
              String(row[property] ?? "")
            ],
        )
        .filter((label): label is string => Boolean(label)),
      criteria: definition.content.criteria
        .filter(
          (criterion) =>
            criteriaSource[criterion.key] !== undefined &&
            criteriaSource[criterion.key] !== null,
        )
        .map((criterion) => ({
          key: criterion.key,
          label: criterion.label,
          value: formatCardCriterion(
            criterion.format,
            criteriaSource[criterion.key],
          ),
          raw: criteriaSource[criterion.key],
        })),
      runAvailable:
        !definition.runWhen ||
        String(row[definition.runWhen.property] ?? "") ===
          definition.runWhen.value,
    };
  });
}

/** Custom is chart/digest/KPI only — typed placeholders, no fake data. */
export type CustomSectionKind = "chart" | "digest" | "kpi";
export interface CustomSectionDescriptor {
  id: string;
  area: InvHubAreaId;
  title: string;
  kind: "custom";
  customKind: CustomSectionKind;
}

export interface InvHubAreaSurface {
  area: InvHubAreaId;
  generated: ReadonlyArray<GeneratedSectionDescriptor>;
  custom: ReadonlyArray<CustomSectionDescriptor>;
}

export interface DerivedGeneratedSection {
  descriptor: GeneratedSectionDescriptor;
  /** Request schema with SupraReg pickers bound; null if unpublished. */
  formSchema: JsonSchema | null;
  /** Response row schema for the table; null derives from row keys. */
  rowSchema: JsonSchema | null;
  /** Run wiring derived from the operation; null if unpublished. */
  run: { path: string; method: string; submitLabel: string } | null;
}

/**
 * #8103 — project caller formData to the form schema's declared
 * properties before rendering. The operation schema is the one
 * definition: a caller key the schema does not declare (stale
 * page state, a field another section owns) must never reach
 * RJSF/AJV, where a strict schema's additionalProperties: false
 * would block submit with "must NOT have additional properties"
 * and no request would ever start. Declared values pass through
 * untouched; a schema without properties projects nothing away.
 */
export function projectFormDataToSchema(
  formData: Record<string, unknown> | undefined,
  schema: JsonSchema | null | undefined,
): Record<string, unknown> | undefined {
  if (!formData || !schema) return formData;
  const properties = schema.properties;
  if (typeof properties !== "object" || properties === null) return formData;
  const declared = properties as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(formData).filter(([key]) => key in declared),
  );
}

function pickProperties(
  schema: JsonSchema,
  pick: ReadonlyArray<string>,
): JsonSchema {
  const properties = schema.properties;
  if (typeof properties !== "object" || properties === null) return schema;
  const picked: Record<string, unknown> = {};
  for (const name of pick) {
    if (name in (properties as Record<string, unknown>)) {
      picked[name] = (properties as Record<string, unknown>)[name];
    }
  }
  if (pick.length === 0) return { type: "object", properties: {} };
  if (Object.keys(picked).length === 0) return schema;
  const required = Array.isArray(schema.required)
    ? schema.required.filter(
        (name) => typeof name === "string" && name in picked,
      )
    : undefined;
  return { ...schema, properties: picked, ...(required ? { required } : {}) };
}

/**
 * Derive one generated section from the published OpenAPI document:
 * form schema (presentation subset, SupraReg picker labels bound),
 * table row schema, and run wiring (operation path/method + submit
 * label). A schema change regenerates the section with no area code
 * change; an unpublished operation derives nulls, never inventions.
 */
export function deriveGeneratedSection(
  openApiDocument: unknown,
  descriptor: GeneratedSectionDescriptor,
): DerivedGeneratedSection {
  if (!descriptor.operation) {
    return { descriptor, formSchema: null, rowSchema: null, run: null };
  }
  const { request, response } = operationSchemas(
    openApiDocument,
    descriptor.operation.path,
    descriptor.operation.method,
  );
  let formSchema: JsonSchema | null = null;
  if (descriptor.form && request) {
    formSchema = descriptor.form.pickProperties
      ? pickProperties(request, descriptor.form.pickProperties)
      : request;
    // Section heading renders once (GeneratedSectionView); the
    // operation schema's internal title/description must not leak
    // into the form (live defect: request-body text shown twice).
    const {
      title: _t,
      description: _d,
      ...formRest
    } = formSchema as Record<string, unknown>;
    formSchema = formRest as JsonSchema;
    for (const binding of descriptor.form.pickers ?? []) {
      const options = pickerEntries(binding.kind)
        .filter(
          (entry) =>
            !binding.includeIds || binding.includeIds.includes(entry.id),
        )
        .map((entry) => ({
          value:
            binding.valueCase === "upper" ? entry.id.toUpperCase() : entry.id,
          label: entry.shortName,
        }));
      if (options.length > 0) {
        formSchema = bindCatalogueEnum(formSchema, binding.property, options);
      }
    }
  }
  return {
    descriptor,
    formSchema,
    rowSchema: descriptor.table
      ? rowSchemaOf(response, descriptor.table.rowProperty)
      : descriptor.cards
        ? rowSchemaOf(response, descriptor.cards.rowProperty)
        : null,
    run: descriptor.form
      ? {
          path: descriptor.operation.path,
          method: descriptor.operation.method.toUpperCase(),
          submitLabel: descriptor.form.submitLabel,
        }
      : null,
  };
}
