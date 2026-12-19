/**
 * Generated-form seam (#7838 Slice 2) — the ONE place the schema
 * form renderer is imported. RJSF (react-jsonschema-form) with its
 * official Fluent UI v9 theme renders the API-layer operation schema
 * as real Fluent components; validation is AJV against the same
 * published JSON Schema the door enforces. Renderer + theme live
 * behind the SupraExp seam with Fluent itself, so the pair stays
 * swappable and no page imports @rjsf or @fluentui directly.
 */
import React from "react";
import Form from "@rjsf/fluentui-rc";
import validator from "@rjsf/validator-ajv8";
import type { RJSFSchema } from "@rjsf/utils";
import { Button } from "./fluent";

export interface GeneratedSchemaFormProps {
  schema: Record<string, unknown>;
  formData?: Record<string, unknown>;
  submitLabel: string;
  disabled?: boolean;
  onChange?: (formData: Record<string, unknown>) => void;
  onSubmit: (formData: Record<string, unknown>) => void;
}

export function GeneratedSchemaForm({
  schema,
  formData,
  submitLabel,
  disabled,
  onChange,
  onSubmit,
}: GeneratedSchemaFormProps) {
  return (
    <Form
      schema={schema as RJSFSchema}
      validator={validator}
      formData={formData}
      disabled={disabled}
      showErrorList={false}
      onChange={(event) => onChange?.((event.formData ?? {}) as Record<string, unknown>)}
      onSubmit={(event) => onSubmit((event.formData ?? {}) as Record<string, unknown>)}
    >
      <Button type="submit" appearance="primary" disabled={disabled}>
        {submitLabel}
      </Button>
    </Form>
  );
}
