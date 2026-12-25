import React from "react";
import {
  constructTable,
  coreFeatures,
  createCoreRowModel,
  type RowData,
} from "@tanstack/react-table";
import {
  row_getVisibleCells,
  table_getCoreRowModel,
} from "@tanstack/react-table/static-functions";

export interface TableColumn<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  align?: "left" | "center" | "right";
  /** aria-sort for the column's <th> (sortable-column tables, #1837). */
  ariaSort?: "ascending" | "descending" | "none";
  /** Class applied to every body cell in this column (surface cell styles); a function computes it per row. */
  cellClassName?: string | ((row: T) => string);
  /** Class applied to the column's <th> (e.g. sticky first columns). */
  headerClassName?: string;
  /** Inline style for the column's body cells, computed per row (e.g. heatmap shading). */
  cellStyle?: (row: T) => React.CSSProperties;
}

export interface TableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  caption?: string;
  /** Rendered instead of the table when rows is empty (usually EmptyState). */
  empty?: React.ReactNode;
  rowClassName?: string | ((row: T) => string);
  className?: string;
  containerClassName?: string;
  /** Row click handler, attached to the <tr> (clickable-row tables, #1837). */
  onRowClick?: (row: T) => void;
  /** title for every row's <tr> (string or per-row function). */
  rowTitle?: string | ((row: T) => string);
  /** Extra HTML attributes (e.g. data-* attrs) for every row's <tr> (#2723). */
  rowProps?: (row: T, index: number) => React.HTMLAttributes<HTMLTableRowElement>;
  /** Keep the header cells stuck to the top of the scroll container. */
  stickyHeader?: boolean;
}

/**
 * Hookless synchronous reactivity preset for `@tanstack/react-table` / `table-core`
 * so `Table(...)` works both via React JSX `<Table />` and direct function calls in tests.
 */
function createSyncTableReactivity() {
  return {
    createOptionsStore: false,
    wrapExternalAtoms: false,
    addSubscription: () => {},
    unmount: () => {},
    schedule: (fn: () => void) => queueMicrotask(fn),
    batch: <R,>(fn: () => R) => fn(),
    untrack: <R,>(fn: () => R) => fn(),
    commit: () => {},
    createReadonlyAtom: <V,>(fn: () => V) => ({
      get: fn,
      subscribe: () => () => {},
    }),
    createWritableAtom: <V,>(initialValue: V) => {
      let value = initialValue;
      return {
        get: () => value,
        set: (updater: V | ((prev: V) => V)) => {
          value = typeof updater === "function" ? (updater as (prev: V) => V)(value) : updater;
        },
        subscribe: () => () => {},
      };
    },
  };
}

/**
 * Table (#492 / #7352 Wave 3C)
 * Semantic data table powered by `@tanstack/react-table` with design-token styling
 * (docs/architecture/domains/UX/ux-architecture.md section 6 & 13). Styles: ./primitives.css.
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  rowClassName = "",
  className = "",
  containerClassName = "",
  onRowClick,
  rowTitle,
  rowProps,
  stickyHeader = false,
}: TableProps<T>) {
  const columnByKey = new Map(columns.map((col) => [col.key, col]));

  const tanstackColumns = columns.map((col) => ({
    id: col.key,
    accessorFn: (row: RowData) => row as T,
    header: () => col.header,
  }));

  const table = constructTable({
    features: {
      ...coreFeatures,
      coreReactivityFeature: createSyncTableReactivity() as never,
      coreRowModel: createCoreRowModel(),
    } as never,
    data: rows as unknown as RowData[],
    columns: tanstackColumns as never,
    getRowId: (original: RowData, index: number) => rowKey(original as T, index),
  } as never);

  if (rows.length === 0 && empty) return <>{empty}</>;

  const tableRows = table_getCoreRowModel(table as never).rows.map((tableRow) => ({
    tableRow,
    row: tableRow.original as T,
  }));

  return (
    <div className={containerClassName || undefined}>
      <table className={`ui-table ${className}`}>
        {caption && <caption className="ui-table-caption">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={col.ariaSort}
                className={`${col.headerClassName ?? ""} ${stickyHeader ? "sticky-head" : ""} ${col.align ? `align-${col.align}` : ""}`.trim() || undefined}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tableRows.map(({ tableRow, row }, rowIdx) => (
            <tr
              key={tableRow.id || rowKey(row, rowIdx)}
              className={
                (typeof rowClassName === "function" ? rowClassName(row) : rowClassName) || undefined
              }
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              title={typeof rowTitle === "function" ? rowTitle(row) : rowTitle}
              {...(rowProps ? rowProps(row, rowIdx) : undefined)}
            >
              {row_getVisibleCells(tableRow).map((cell) => {
                const col = columnByKey.get(cell.column.id)!;
                return (
                  <td
                    key={col.key}
                    className={`${typeof col.cellClassName === "function" ? col.cellClassName(row) : (col.cellClassName ?? "")} ${col.align ? `align-${col.align}` : ""}`.trim() || undefined}
                    style={col.cellStyle?.(row)}
                  >
                    {col.render(row)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
