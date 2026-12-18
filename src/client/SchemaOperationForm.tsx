/**
 * Generic schema-driven operation form (#7889, program #7579
 * slice D).
 *
 * One renderer for every operation whose catalogue entry
 * carries an input JSON Schema derived server-side from its
 * registry Zod schema (`z.toJSONSchema`): enum → Select,
 * string → TextInput, boolean → Checkbox, number/integer →
 * numeric TextInput, and nested object/array/record/union →
 * JSON textarea (parsed client-side before submit, validated
 * again by the door's strict schema server-side). Required
 * fields are marked and enforced before submit; optional empty
 * fields are omitted, never sent as empty strings.
 *
 * No per-operation code lives here or in its consumers: adding
 * a registry operation adds its form. Built strictly with
 * src/client/components/ui/ primitives and token-only styling
 * per docs/architecture/UX/ux-architecture.md §6/§20.
 */
import { useState, type FormEvent } from "react";
import {
  Button,
  Checkbox,
  Notice,
  Select,
  Stack,
  TextInput,
} from "./components/ui";

/** A JSON Schema node as carried by a catalogue operation. */
export type OperationJsonSchema = Record<string, unknown>;

export interface SchemaField {
  name: string;
  schema: OperationJsonSchema;
  required: boolean;
}

export type SchemaFieldKind = "enum" | "string" | "boolean" | "number" | "json";

/** Raw form state: text for every kind except boolean. */
export type SchemaFormRawValues = Record<string, string | boolean>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Top-level fields of an object input schema, in schema order. */
export function schemaFields(schema: OperationJsonSchema): SchemaField[] {
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((name): name is string => typeof name === "string")
      : [],
  );
  return Object.entries(properties).map(([name, fieldSchema]) => ({
    name,
    schema: isRecord(fieldSchema) ? fieldSchema : {},
    required: required.has(name),
  }));
}

/** Which control a field schema renders as. */
export function schemaFieldKind(schema: OperationJsonSchema): SchemaFieldKind {
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return "enum";
  if (schema.type === "string") return "string";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "number" || schema.type === "integer") return "number";
  // Nested object/array/record, union (type array / anyOf), or
  // anything unrecognized: JSON textarea — still schema-driven,
  // never a hand field.
  return "json";
}

export class SchemaFormError extends Error {
  readonly fieldErrors: Record<string, string>;
  constructor(fieldErrors: Record<string, string>) {
    super(
      Object.entries(fieldErrors)
        .map(([field, message]) => `${field}: ${message}`)
        .join("; "),
    );
    this.name = "SchemaFormError";
    this.fieldErrors = fieldErrors;
  }
}

/**
 * Coerce raw form state to the operation input object.
 * Throws SchemaFormError naming every invalid field; the door
 * re-validates with its strict Zod schema regardless.
 */
export function coerceSchemaFormValues(
  schema: OperationJsonSchema,
  raw: SchemaFormRawValues,
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of schemaFields(schema)) {
    const kind = schemaFieldKind(field.schema);
    const rawValue = raw[field.name];
    if (kind === "boolean") {
      values[field.name] = rawValue === true;
      continue;
    }
    const text = typeof rawValue === "string" ? rawValue.trim() : "";
    if (text.length === 0) {
      if (field.required) errors[field.name] = "required";
      continue;
    }
    if (kind === "number") {
      const parsed = Number(text);
      if (!Number.isFinite(parsed)) {
        errors[field.name] = "must be a number";
      } else if (field.schema.type === "integer" && !Number.isInteger(parsed)) {
        errors[field.name] = "must be an integer";
      } else {
        values[field.name] = parsed;
      }
      continue;
    }
    if (kind === "json") {
      try {
        values[field.name] = JSON.parse(text) as unknown;
      } catch {
        errors[field.name] = "must be valid JSON";
      }
      continue;
    }
    values[field.name] = text;
  }
  if (Object.keys(errors).length > 0) throw new SchemaFormError(errors);
  return values;
}

function fieldHint(field: SchemaField): string | undefined {
  const parts: string[] = [];
  if (typeof field.schema.description === "string") {
    parts.push(field.schema.description);
  }
  if (typeof field.schema.pattern === "string") {
    parts.push(`Pattern: ${field.schema.pattern}`);
  }
  if (schemaFieldKind(field.schema) === "json") {
    parts.push("JSON value, validated by the door schema");
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function jsonPlaceholder(schema: OperationJsonSchema): string {
  return schema.type === "array" ? "[]" : "{}";
}

export interface SchemaOperationFormProps {
  /** Stable id prefix; field ids are `${idPrefix}-${field}`. */
  idPrefix: string;
  inputSchema: OperationJsonSchema;
  submitLabel: string;
  /** Invoke the operation; resolves with the server result. */
  onSubmit: (values: Record<string, unknown>) => Promise<unknown>;
}

/**
 * The generated form for one operation: fields from its input
 * JSON Schema, submit coerces + invokes, and the
 * server-confirmed result or refusal is shown verbatim —
 * never an optimistic success.
 */
export function SchemaOperationForm({
  idPrefix,
  inputSchema,
  submitLabel,
  onSubmit,
}: SchemaOperationFormProps) {
  const fields = schemaFields(inputSchema);
  const [raw, setRaw] = useState<SchemaFormRawValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<unknown>(null);
  const [submitError, setSubmitError] = useState("");

  const setField = (name: string, value: string | boolean) =>
    setRaw((previous) => ({ ...previous, [name]: value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    let values: Record<string, unknown>;
    try {
      values = coerceSchemaFormValues(inputSchema, raw);
    } catch (err) {
      if (err instanceof SchemaFormError) {
        setFieldErrors(err.fieldErrors);
        return;
      }
      throw err;
    }
    setFieldErrors({});
    setSubmitting(true);
    setSubmitError("");
    setResult(null);
    try {
      setResult(await onSubmit(values));
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "The operation failed.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <Stack gap="2">
        {fields.map((field) => {
          const kind = schemaFieldKind(field.schema);
          const id = `${idPrefix}-${field.name}`;
          const label = field.required ? `${field.name} *` : field.name;
          const rawText = raw[field.name];
          const textValue: string = typeof rawText === "string" ? rawText : "";
          const error = fieldErrors[field.name];
          if (kind === "boolean") {
            return (
              <Checkbox
                key={field.name}
                id={id}
                label={label}
                checked={raw[field.name] === true}
                onChange={(event) => setField(field.name, event.target.checked)}
              />
            );
          }
          if (kind === "enum") {
            const options = (field.schema.enum as unknown[]).map(String);
            return (
              <Select
                key={field.name}
                id={id}
                label={label}
                hint={fieldHint(field)}
                error={error}
                required={field.required}
                value={textValue}
                onChange={(event) => setField(field.name, event.target.value)}
              >
                <option value="">{field.required ? "Select…" : "(optional)"}</option>
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            );
          }
          const maxLength =
            typeof field.schema.maxLength === "number"
              ? field.schema.maxLength
              : undefined;
          const multiline =
            kind === "json" ||
            (kind === "string" && (maxLength === undefined || maxLength > 256));
          return (
            <TextInput
              key={field.name}
              id={id}
              label={label}
              hint={fieldHint(field)}
              error={error}
              required={field.required}
              type={kind === "number" ? "number" : "text"}
              step={
                kind === "number"
                  ? field.schema.type === "integer"
                    ? "1"
                    : "any"
                  : undefined
              }
              multiline={multiline}
              rows={multiline ? 4 : undefined}
              placeholder={kind === "json" ? jsonPlaceholder(field.schema) : undefined}
              value={textValue}
              onChange={(event) => setField(field.name, event.target.value)}
            />
          );
        })}
        {submitError && <Notice tone="danger">{submitError}</Notice>}
        {result !== null && (
          <Notice tone="success" title="Server result">
            <pre>{JSON.stringify(result, null, 2)}</pre>
          </Notice>
        )}
        <div>
          <Button type="submit" variant="primary" loading={submitting}>
            {submitLabel}
          </Button>
        </div>
      </Stack>
    </form>
  );
}
