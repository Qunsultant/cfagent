/**
 * Generated section components (#7838 Slice 2): a schema form section
 * and a schema table section, composed by surfaces — never hand-built
 * per page. Both render Fluent through the seam; neither names a
 * business field. Section ids are stable across folder moves.
 */
import React, { useMemo } from "react";
import {
  createTableColumn,
  DataGrid,
  DataGridBody,
  DataGridCell,
  DataGridHeader,
  DataGridHeaderCell,
  DataGridRow,
  GeneratedSchemaForm,
  Text,
  type TableColumnDefinition,
} from "../seam";
import {
  deriveColumns,
  flattenRow,
  formatCell,
  type JsonSchema,
  type PresentationColumn,
} from "./schemaSections";

export function GeneratedFormSection({
  sectionId,
  schema,
  formData,
  submitLabel,
  disabled,
  onChange,
  onSubmit,
}: {
  sectionId: string;
  schema: JsonSchema;
  formData?: Record<string, unknown>;
  submitLabel: string;
  disabled?: boolean;
  onChange?: (formData: Record<string, unknown>) => void;
  onSubmit: (formData: Record<string, unknown>) => void;
}) {
  return (
    <section data-section-id={sectionId} data-section-kind="generated">
      <GeneratedSchemaForm
        schema={schema}
        formData={formData}
        submitLabel={submitLabel}
        disabled={disabled}
        onChange={onChange}
        onSubmit={onSubmit}
      />
    </section>
  );
}

type FlatRow = Record<string, unknown> & { __rowId: string };

export function GeneratedTableSection({
  sectionId,
  ariaLabel,
  rowSchema,
  rows,
  presentation,
  presentationOnly,
  emptyText,
}: {
  sectionId: string;
  ariaLabel: string;
  rowSchema: JsonSchema | null;
  rows: ReadonlyArray<Record<string, unknown>>;
  presentation?: ReadonlyArray<PresentationColumn>;
  presentationOnly?: boolean;
  emptyText: string;
}) {
  const columns = useMemo(
    () => deriveColumns(rowSchema, rows, presentation ?? [], presentationOnly),
    [rowSchema, rows, presentation, presentationOnly],
  );
  const items = useMemo<FlatRow[]>(
    () => rows.map((row, index) => ({ ...flattenRow(row), __rowId: String(index) })),
    [rows],
  );
  const gridColumns = useMemo<Array<TableColumnDefinition<FlatRow>>>(
    () =>
      columns.map((column) =>
        createTableColumn<FlatRow>({
          columnId: column.key,
          renderHeaderCell: () => column.title,
          renderCell: (item) => formatCell(item[column.key]),
          compare: (a, b) => {
            const left = a[column.key];
            const right = b[column.key];
            if (typeof left === "number" && typeof right === "number") return left - right;
            return formatCell(left).localeCompare(formatCell(right));
          },
        }),
      ),
    [columns],
  );
  return (
    <section data-section-id={sectionId} data-section-kind="generated">
      {items.length === 0 || columns.length === 0 ? (
        <Text block>{emptyText}</Text>
      ) : (
        <DataGrid
          items={items}
          columns={gridColumns}
          sortable
          getRowId={(item) => item.__rowId}
          aria-label={ariaLabel}
        >
          <DataGridHeader>
            <DataGridRow>
              {({ renderHeaderCell }) => (
                <DataGridHeaderCell>{renderHeaderCell()}</DataGridHeaderCell>
              )}
            </DataGridRow>
          </DataGridHeader>
          <DataGridBody<FlatRow>>
            {({ item, rowId }) => (
              <DataGridRow<FlatRow> key={rowId}>
                {({ renderCell }) => <DataGridCell>{renderCell(item)}</DataGridCell>}
              </DataGridRow>
            )}
          </DataGridBody>
        </DataGrid>
      )}
    </section>
  );
}
