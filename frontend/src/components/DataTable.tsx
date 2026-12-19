"use client";

import React from "react";
import { EmptyState } from "./AdminListControls";

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  hidePhone?: boolean;
  dataLabel?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => React.Key;
  emptyMessage?: React.ReactNode;
  className?: string;
  wrapInCard?: boolean;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
}

/**
 * Reusable responsive data table supporting Kindro `.table--cards` mobile stacking,
 * parameterized column alignment/visibility, and a unified empty state row.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = "No records found.",
  className = "table table--cards",
  wrapInCard = false,
  onRowClick,
  rowClassName,
}: DataTableProps<T>) {
  const tableEl = (
    <table className={className}>
      <thead>
        <tr>
          {columns.map((col) => (
            <th
              key={col.key}
              className={col.headerClassName}
              style={col.align && col.align !== "left" ? { textAlign: col.align } : undefined}
            >
              {col.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {!rows.length ? (
          <tr className="tr-empty">
            <td colSpan={Math.max(1, columns.length)} style={{ padding: 0 }}>
              {typeof emptyMessage === "string" ? (
                <EmptyState variant="table" title={emptyMessage} />
              ) : (
                emptyMessage
              )}
            </td>
          </tr>
        ) : (
          rows.map((row) => {
            const extraClass = rowClassName?.(row);
            const combinedClass = [onRowClick ? "is-click" : "", extraClass || ""]
              .filter(Boolean)
              .join(" ");
            return (
              <tr
                key={rowKey(row)}
                className={combinedClass || undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        const target = event.target as HTMLElement | null;
                        if (
                          target &&
                          target.closest("a,button,input,select,textarea,[role='button']")
                        ) {
                          return;
                        }
                        event.preventDefault();
                        onRowClick(row);
                      }
                    : undefined
                }
              >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={col.className}
                  data-hide-phone={col.hidePhone ? "true" : undefined}
                  data-label={col.dataLabel}
                  style={col.align && col.align !== "left" ? { textAlign: col.align } : undefined}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  return wrapInCard ? <div className="table-wrap">{tableEl}</div> : tableEl;
}
