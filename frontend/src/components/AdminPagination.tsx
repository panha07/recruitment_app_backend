"use client";

import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const ADMIN_PAGE_SIZE = 10;

export function AdminPageSizeSelect({
  pageSize,
  onPageSizeChange,
}: {
  pageSize: number;
  onPageSizeChange: (size: number) => void;
}) {
  return (
    <label className="admin-pagination__size">
      Rows
      <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} aria-label="Rows per page">
        {[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
    </label>
  );
}

export function AdminPagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "records",
  compact = false,
}: {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  compact?: boolean;
}) {
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(currentPage, pageCount);
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const pages = useMemo(() => {
    const first = Math.max(1, Math.min(page - 2, pageCount - 4));
    return Array.from({ length: Math.min(5, pageCount) }, (_, index) => first + index);
  }, [page, pageCount]);

  if (totalItems === 0) return null;

  return (
    <nav className="admin-pagination" aria-label={`${itemLabel} pagination`}>
      <span className="admin-pagination__summary">Showing <b>{start}–{end}</b> of <b>{totalItems}</b> {itemLabel}</span>
      <div className="admin-pagination__controls">
        <button type="button" className="btn btn--sm" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft size={15} /> Previous
        </button>
        {!compact && pages.map((value) => (
          <button
            key={value}
            type="button"
            className={`admin-pagination__page${value === page ? " is-current" : ""}`}
            onClick={() => onPageChange(value)}
            aria-current={value === page ? "page" : undefined}
            aria-label={`Page ${value}`}
          >
            {value}
          </button>
        ))}
        <button type="button" className="btn btn--sm" onClick={() => onPageChange(Math.min(pageCount, page + 1))} disabled={page >= pageCount} aria-label="Next page">
          Next <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}
