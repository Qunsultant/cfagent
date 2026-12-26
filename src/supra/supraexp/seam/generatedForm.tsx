/**
 * Generated-form seam (#7838 Slice 2, #7960) — the ONE place the
 * schema form renderer is imported. RJSF core renders the API-layer
 * operation schema; the Fluent v9 widgets/templates below are native
 * seam components (no fluentui-rc theme: its peer chain dragged a
 * migration/northstar React <=17 requirement against React 19, which
 * forced a legacy-peer-deps install exception and broke Docker). Validation is AJV against the same
 * published JSON Schema the door enforces. Renderer + widgets live
 * behind the SupraExp seam with Fluent itself, so the pair stays
 * swappable and no page imports @rjsf or @fluentui directly.
 */
import React from "react";
import Form from "@rjsf/core";
import validator from "@rjsf/validator-ajv8";
import {
  asNumber,
  enumOptionValueDecoder,
  enumOptionValueEncoder,
  getInputProps,
  type ArrayFieldTemplateProps,
  type BaseInputTemplateProps,
  type FieldTemplateProps,
  type ObjectFieldTemplateProps,
  type TemplatesType,
  type RegistryWidgetsType,
  type RJSFSchema,
  type WidgetProps,
} from "@rjsf/utils";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Radio,
  RadioGroup,
  Select,
  Text,
  Textarea,
} from "./fluent";

export interface GeneratedSchemaFormProps {
  schema: Record<string, unknown>;
  formData?: Record<string, unknown>;
  submitLabel: string;
  disabled?: boolean;
  onChange?: (formData: Record<string, unknown>) => void;
  onSubmit: (formData: Record<string, unknown>) => void;
}

function encodeEnumValue(value: unknown, enumOptions: Array<{ value: unknown }>): string {
  const index = enumOptions.findIndex((option) => option.value === value);
  return index >= 0 ? enumOptionValueEncoder(value, index) : "";
}

/** Fluent Input as the RJSF base input (text/number/date/email/...). */
function FluentBaseInputTemplate(props: BaseInputTemplateProps) {
  const { id, value, readonly, disabled, autofocus, placeholder, onChange, onBlur, onFocus, options, schema } = props;
  const inputProps = getInputProps(schema, props.type, options);
  const isNumber = inputProps.type === "number" || inputProps.type === "integer";
  return (
    <Input
      id={id}
      type={inputProps.type as React.ComponentProps<typeof Input>["type"]}
      value={value === undefined || value === null ? "" : String(value)}
      readOnly={readonly}
      disabled={disabled}
      autoFocus={autofocus}
      placeholder={placeholder}
      min={inputProps.min}
      max={inputProps.max}
      step={inputProps.step}
      onChange={(_event, data) => {
        if (props.onChangeOverride) {
          props.onChangeOverride({
            target: { value: data.value },
          } as React.ChangeEvent<HTMLInputElement>);
          return;
        }
        if (data.value === "") {
          onChange(options.emptyValue ?? undefined);
          return;
        }
        onChange(isNumber ? asNumber(data.value) : data.value);
      }}
      onBlur={() => onBlur(id, value)}
      onFocus={() => onFocus(id, value)}
    />
  );
}

function FluentTextareaWidget(props: WidgetProps) {
  const { id, value, readonly, disabled, autofocus, placeholder, onChange, onBlur, onFocus, options } = props;
  return (
    <Textarea
      id={id}
      value={value === undefined || value === null ? "" : String(value)}
      readOnly={readonly}
      disabled={disabled}
      autoFocus={autofocus}
      placeholder={placeholder}
      rows={typeof options.rows === "number" ? options.rows : undefined}
      onChange={(_event, data) => onChange(data.value === "" ? (options.emptyValue ?? undefined) : data.value)}
      onBlur={() => onBlur(id, value)}
      onFocus={() => onFocus(id, value)}
    />
  );
}

function FluentSelectWidget(props: WidgetProps) {
  const { id, value, readonly, disabled, autofocus, onChange, onBlur, onFocus, options, multiple } = props;
  const enumOptions = options.enumOptions ?? [];
  const unmatched =
    !multiple && value !== undefined && value !== null && value !== "" &&
    !enumOptions.some((option) => option.value === value);
  const selected = multiple
    ? (Array.isArray(value) ? value : []).map((entry) => encodeEnumValue(entry, enumOptions))
    : unmatched
      ? `unmatched:${String(value)}`
      : encodeEnumValue(value, enumOptions);
  return (
    <Select
      id={id}
      value={selected as string | string[]}
      disabled={disabled || readonly}
      autoFocus={autofocus}
      multiple={multiple}
      onChange={(event) => {
        if (multiple) {
          const values = [...event.target.selectedOptions].map((option) =>
            enumOptionValueDecoder(option.value, enumOptions),
          );
          onChange(values);
          return;
        }
        onChange(enumOptionValueDecoder(event.target.value, enumOptions));
      }}
      onBlur={() => onBlur(id, value)}
      onFocus={() => onFocus(id, value)}
    >
      {!multiple && !props.required ? <option value="" /> : null}
      {/* A selected value outside the offered options must never
          render blank: name it exactly until the user picks a
          catalogue value. */}
      {unmatched ? (
        <option value={selected as string}>{String(value)}</option>
      ) : null}
      {enumOptions.map((option) => (
        <option key={String(option.value)} value={encodeEnumValue(option.value, enumOptions)}>
          {option.label?.trim() ? option.label : String(option.value)}
        </option>
      ))}
    </Select>
  );
}

function FluentCheckboxWidget(props: WidgetProps) {
  const { id, value, readonly, disabled, autofocus, onChange, label, hideLabel } = props;
  return (
    <Checkbox
      id={id}
      checked={Boolean(value)}
      disabled={disabled || readonly}
      autoFocus={autofocus}
      label={hideLabel ? undefined : label}
      onChange={(_event, data) => onChange(Boolean(data.checked))}
    />
  );
}

function FluentCheckboxesWidget(props: WidgetProps) {
  const { id, value, readonly, disabled, onChange, options } = props;
  const enumOptions = options.enumOptions ?? [];
  const selected: unknown[] = Array.isArray(value) ? value : [];
  return (
    <div id={id}>
      {enumOptions.map((option) => (
        <Checkbox
          key={String(option.value)}
          checked={selected.includes(option.value)}
          disabled={disabled || readonly}
          label={option.label}
          onChange={(_event, data) => {
            const next = data.checked
              ? [...selected, option.value]
              : selected.filter((entry) => entry !== option.value);
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}

function FluentRadioWidget(props: WidgetProps) {
  const { id, value, readonly, disabled, onChange, options } = props;
  const enumOptions = options.enumOptions ?? [];
  return (
    <RadioGroup
      id={id}
      value={encodeEnumValue(value, enumOptions)}
      disabled={disabled || readonly}
      onChange={(_event, data) => onChange(enumOptionValueDecoder(data.value, enumOptions))}
    >
      {enumOptions.map((option) => (
        <Radio
          key={String(option.value)}
          value={encodeEnumValue(option.value, enumOptions)}
          label={option.label}
        />
      ))}
    </RadioGroup>
  );
}

/** Fluent Field wrapper: label, description, errors, help. */
function FluentFieldTemplate(props: FieldTemplateProps) {
  const { label, children, description, errors, help, hidden, required, displayLabel, rawErrors } = props;
  if (hidden) return <div style={{ display: "none" }}>{children}</div>;
  const hasErrors = Boolean(rawErrors && rawErrors.length > 0);
  return (
    <Field
      label={displayLabel ? label : undefined}
      required={required}
      validationState={hasErrors ? "error" : undefined}
      validationMessage={hasErrors ? errors : undefined}
      hint={help ?? undefined}
    >
      {description}
      {children}
    </Field>
  );
}

function FluentObjectFieldTemplate(props: ObjectFieldTemplateProps) {
  const { title, description, properties, fieldPathId } = props;
  const isRoot = fieldPathId.path.length === 0;
  return (
    <div>
      {!isRoot && title ? <Text weight="semibold">{title}</Text> : null}
      {description}
      {properties.map((property) => (
        <React.Fragment key={property.name}>{property.content}</React.Fragment>
      ))}
    </div>
  );
}

function FluentArrayFieldTemplate(props: ArrayFieldTemplateProps) {
  const { title, items, canAdd, onAddClick, disabled, readonly } = props;
  return (
    <div>
      {title ? <Text weight="semibold">{title}</Text> : null}
      {items}
      {canAdd ? (
        <Button type="button" appearance="secondary" disabled={disabled || readonly} onClick={onAddClick}>
          Add
        </Button>
      ) : null}
    </div>
  );
}

const fluentWidgets: RegistryWidgetsType = {
  TextWidget: FluentBaseInputTemplate,
  PasswordWidget: FluentBaseInputTemplate,
  EmailWidget: FluentBaseInputTemplate,
  URLWidget: FluentBaseInputTemplate,
  DateWidget: FluentBaseInputTemplate,
  DateTimeWidget: FluentBaseInputTemplate,
  TimeWidget: FluentBaseInputTemplate,
  ColorWidget: FluentBaseInputTemplate,
  UpDownWidget: FluentBaseInputTemplate,
  RangeWidget: FluentBaseInputTemplate,
  TextareaWidget: FluentTextareaWidget,
  SelectWidget: FluentSelectWidget,
  CheckboxWidget: FluentCheckboxWidget,
  CheckboxesWidget: FluentCheckboxesWidget,
  RadioWidget: FluentRadioWidget,
};

const fluentTemplates: Partial<TemplatesType> = {
  BaseInputTemplate: FluentBaseInputTemplate,
  FieldTemplate: FluentFieldTemplate,
  ObjectFieldTemplate: FluentObjectFieldTemplate,
  ArrayFieldTemplate: FluentArrayFieldTemplate,
};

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
      widgets={fluentWidgets}
      templates={fluentTemplates}
      showErrorList={false}
      noHtml5Validate
      onChange={(event) => onChange?.((event.formData ?? {}) as Record<string, unknown>)}
      onSubmit={(event) => onSubmit((event.formData ?? {}) as Record<string, unknown>)}
    >
      <Button type="submit" appearance="primary" disabled={disabled}>
        {submitLabel}
      </Button>
    </Form>
  );
}
