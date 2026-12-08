"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

export const ADMIN_PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export function AdminPageSizeSelect({
  pageSize,
  onPageSizeChange,
}: {
  pageSize: number;
  onPageSizeChange: (size: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hiIdx, setHiIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = PAGE_SIZE_OPTIONS.indexOf(pageSize as (typeof PAGE_SIZE_OPTIONS)[number]);
        setHiIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const choose = (size: number) => {
    onPageSizeChange(size);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHiIdx((i) => (i + 1) % PAGE_SIZE_OPTIONS.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHiIdx((i) => (i - 1 + PAGE_SIZE_OPTIONS.length) % PAGE_SIZE_OPTIONS.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(PAGE_SIZE_OPTIONS[hiIdx] ?? PAGE_SIZE_OPTIONS[0]);
    }
  };

  return (
    <div className="admin-pagination__size">
      <span className="pagesize-dd__label">Rows</span>
      <div ref={wrapRef} className="pagesize-dd" onKeyDown={handleKeyDown}>
        <button
          type="button"
          className="pagesize-dd__btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label="Rows per page"
          onClick={toggleOpen}
        >
          <span>{pageSize}</span>
          <ChevronDown size={14} strokeWidth={2.1} className="pagesize-dd__chev" aria-hidden="true" />
        </button>

        {open && (
          <div id={listId} role="listbox" aria-label="Rows per page" className="pagesize-dd__menu">
            <div className="pagesize-dd__head">Rows per page</div>
            {PAGE_SIZE_OPTIONS.map((size, idx) => {
              const isSelected = size === pageSize;
              const isHi = idx === hiIdx;
              return (
                <button
                  key={size}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`pagesize-dd__opt${isSelected ? " is-selected" : ""}${isHi ? " is-hi" : ""}`}
                  onMouseEnter={() => setHiIdx(idx)}
                  onClick={() => choose(size)}
                >
                  <span>
                    <b>{size}</b>
                    <small>per page</small>
                  </span>
                  {isSelected && (
                    <span className="pagesize-dd__check" aria-hidden="true">
                      <Check size={12} strokeWidth={2.6} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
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
