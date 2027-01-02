/**
 * Schema-generated sections (#7838 Slice 2) — pure derivation logic.
 *
 * Generation source is the API-layer operation schema as published in
 * the platform OpenAPI document (itself generated from the door's Zod
 * definition — one schema generates API + MCP + this UI). Nothing here
 * names a business field: form fields, table columns and titles all
 * derive from the schema (and, for untyped row schemas, from the keys
 * the door actually returned). A schema change regenerates the
 * section with no UX code change — pinned in
 * tests/generated_screener_7838.test.tsx.
 */
export type JsonSchema = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Resolve local `#/...` $refs against the document root (cycle-safe). */
export function dereferenceRefs(schema: unknown, root: unknown, seen = new Set<string>()): unknown {
  if (Array.isArray(schema)) return schema.map((item) => dereferenceRefs(item, root, seen));
  if (!isRecord(schema)) return schema;
  const ref = schema.$ref;
  if (typeof ref === "string" && ref.startsWith("#/") && !seen.has(ref)) {
    let target: unknown = root;
    for (const part of ref.slice(2).split("/")) {
      target = isRecord(target) ? target[part.replace(/~1/g, "/").replace(/~0/g, "~")] : undefined;
    }
    if (target !== undefined) {
      const { $ref: _dropped, ...siblings } = schema;
      const resolved = dereferenceRefs(target, root, new Set([...seen, ref]));
      return isRecord(resolved) ? { ...resolved, ...siblings } : resolved;
    }
  }
  return Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [key, dereferenceRefs(value, root, seen)]),
  );
}

export interface OperationSchemas {
  request: JsonSchema | null;
  response: JsonSchema | null;
}

/** Request/response JSON Schemas for one published operation. */
export function operationSchemas(
  openApiDocument: unknown,
  path: string,
  method: string,
): OperationSchemas {
  if (!isRecord(openApiDocument) || !isRecord(openApiDocument.paths)) {
    return { request: null, response: null };
  }
  // #7949: a view operation carries its query (runs?view=latest);
  // the document keys the collection path only.
  const pathItem = openApiDocument.paths[path.split("?")[0]];
  const operation = isRecord(pathItem) ? pathItem[method.toLowerCase()] : undefined;
  if (!isRecord(operation)) return { request: null, response: null };
  const jsonSchemaOf = (holder: unknown): JsonSchema | null => {
    if (!isRecord(holder) || !isRecord(holder.content)) return null;
    const json = holder.content["application/json"];
    if (!isRecord(json) || !isRecord(json.schema)) return null;
    const resolved = dereferenceRefs(json.schema, openApiDocument);
    return isRecord(resolved) ? resolved : null;
  };
  const responses = isRecord(operation.responses) ? operation.responses : {};
  const success = responses["200"] ?? responses["201"] ?? responses["202"] ?? responses.default;
  return {
    request: jsonSchemaOf(operation.requestBody),
    response: jsonSchemaOf(success),
  };
}

/**
 * Bind one enum property to canonical catalogue options (SupraReg
 * picker entries mapped to door values by the caller). The schema
 * keeps governing validation; only the offered choices narrow to the
 * canonical list — no local option list is invented here.
 */
export function bindCatalogueEnum(
  schema: JsonSchema,
  property: string,
  options: ReadonlyArray<{ value: string; label: string }>,
): JsonSchema {
  if (!isRecord(schema.properties) || !isRecord(schema.properties[property])) return schema;
  const original = schema.properties[property];
  // The operation schema's own `enum` must go: RJSF optionsList
  // prefers `enum` over `oneOf`, so keeping both renders raw enum
  // values (or a blank selection when the form value is spelled
  // for the catalogue list) and the catalogue labels never reach
  // the surface. oneOf const/title carries value + label and
  // still validates against exactly the canonical list.
  const { enum: _enum, enumNames: _enumNames, ...rest } = original;
  return {
    ...schema,
    properties: {
      ...schema.properties,
      [property]: {
        ...rest,
        oneOf: options.map((option) => ({
          const: option.value,
          title: option.label?.trim() ? option.label : option.value,
        })),
      },
    },
  };
}

/** The row schema inside a response schema's named array property. */
export function rowSchemaOf(response: JsonSchema | null, property: string): JsonSchema | null {
  if (!response) return null;
  // Coded-result doors publish success|failure unions (anyOf/oneOf):
  // the row schema lives in the branch carrying the named array.
  if (!isRecord(response.properties)) {
    const branches = [
      ...(Array.isArray(response.anyOf) ? response.anyOf : []),
      ...(Array.isArray(response.oneOf) ? response.oneOf : []),
    ];
    for (const branch of branches) {
      const found = isRecord(branch) ? rowSchemaOf(branch, property) : null;
      if (found) return found;
    }
    return null;
  }
  const arraySchema = response.properties[property];
  if (!isRecord(arraySchema) || !isRecord(arraySchema.items)) return null;
  return arraySchema.items;
}

export interface GeneratedColumn {
  /** Dotted path into the (flattened) row. */
  key: string;
  title: string;
}

export interface PresentationColumn {
  key: string;
  title: string;
}

function humanize(key: string): string {
  const leaf = key.split(".").pop() ?? key;
  const spaced = leaf
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Flatten nested plain objects one level deep into dotted keys. */
export function flattenRow(row: Record<string, unknown>): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (isRecord(value)) {
      for (const [nestedKey, nestedValue] of Object.entries(value)) {
        flat[`${key}.${nestedKey}`] = nestedValue;
      }
    } else {
      flat[key] = value;
    }
  }
  return flat;
}

/**
 * Columns for a generated table. Typed row schema properties win
 * (schema order + titles). When the door publishes an untyped row
 * schema (no properties — the current screener row gap), columns
 * derive from the keys actually present in returned rows: the
 * surface's presentation order/labels first, remaining keys after,
 * humanized. No column is invented for data the door did not send.
 */
export function deriveColumns(
  rowSchema: JsonSchema | null,
  rows: ReadonlyArray<Record<string, unknown>>,
  presentation: ReadonlyArray<PresentationColumn> = [],
  presentationOnly = false,
): GeneratedColumn[] {
  if (presentationOnly && presentation.length > 0) return presentation.map((c) => ({ ...c }));
  const presentationByKey = new Map(presentation.map((column) => [column.key, column.title]));
  if (rowSchema && isRecord(rowSchema.properties)) {
    const schemaColumns = Object.entries(rowSchema.properties).map(([key, property]) => ({
      key,
      title:
        presentationByKey.get(key) ??
        (isRecord(property) && typeof property.title === "string" ? property.title : humanize(key)),
    }));
    if (schemaColumns.length > 0) return schemaColumns;
  }
  const present = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(flattenRow(row))) present.add(key);
  }
  const ordered: GeneratedColumn[] = [];
  for (const column of presentation) {
    if (present.has(column.key)) {
      ordered.push(column);
      present.delete(column.key);
    }
  }
  for (const key of [...present].sort()) {
    ordered.push({ key, title: humanize(key) });
  }
  return ordered;
}

/** Honest cell rendering: null/undefined is "not reported", never zero. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
