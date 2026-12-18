"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

export const ADMIN_PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export interface PaginationController<T = unknown> {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  pageCount: number;
  startIndex: number;
  endIndex: number;
  pagedItems: T[];
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

export type PaginationItem = number | "ellipsis-left" | "ellipsis-right";

/**
 * Computes a bounded page-number window centered around the current page.
 */
export function getPaginationWindow(
  currentPage: number,
  pageCount: number,
  maxButtons = 5
): number[] {
  const safeCount = Math.max(1, pageCount);
  const safeMax = Math.max(1, maxButtons);
  const offset = Math.floor(safeMax / 2);
  const first = Math.max(1, Math.min(currentPage - offset, safeCount - (safeMax - 1)));
  return Array.from({ length: Math.min(safeMax, safeCount) }, (_, index) => first + index);
}

/**
 * Computes user-friendly pagination items always keeping first & last page reachable
 * with ellipsis (`1 ... 7 8 9 ... 75`) when pageCount exceeds the visible window.
 */
export function getPaginationItems(
  currentPage: number,
  pageCount: number,
  siblingCount = 1
): PaginationItem[] {
  const safeCount = Math.max(1, pageCount);
  const safeCurrent = Math.min(Math.max(1, currentPage), safeCount);
  const totalSlots = siblingCount * 2 + 5;

  if (safeCount <= totalSlots) {
    return Array.from({ length: safeCount }, (_, i) => i + 1);
  }

  const leftSibling = Math.max(safeCurrent - siblingCount, 1);
  const rightSibling = Math.min(safeCurrent + siblingCount, safeCount);
  const showLeftEllipsis = leftSibling > 3;
  const showRightEllipsis = rightSibling < safeCount - 2;

  if (!showLeftEllipsis && showRightEllipsis) {
    const leftCount = 3 + siblingCount * 2;
    return [
      ...Array.from({ length: leftCount }, (_, i) => i + 1),
      "ellipsis-right",
      safeCount,
    ];
  }

  if (showLeftEllipsis && !showRightEllipsis) {
    const rightCount = 3 + siblingCount * 2;
    const start = safeCount - rightCount + 1;
    return [
      1,
      "ellipsis-left",
      ...Array.from({ length: rightCount }, (_, i) => start + i),
    ];
  }

  return [
    1,
    "ellipsis-left",
    ...Array.from({ length: rightSibling - leftSibling + 1 }, (_, i) => leftSibling + i),
    "ellipsis-right",
    safeCount,
  ];
}

/**
 * Reusable client-side pagination state + slicing hook.
 * Automatically clamps pages when items shrink and resets to page 1 when `resetKey` or `pageSize` changes.
 */
export function usePagination<T>(
  items: readonly T[],
  options?: {
    initialPageSize?: number;
    pageSize?: number;
    resetKey?: string | number | boolean;
  }
): PaginationController<T> {
  const initialPageSize = options?.initialPageSize ?? ADMIN_PAGE_SIZE;
  const controlledPageSize = options?.pageSize;
  const rawResetKey = options?.resetKey ?? "";
  const effectiveResetKey =
    controlledPageSize !== undefined ? `${controlledPageSize}:${rawResetKey}` : rawResetKey;

  const [pageState, setPageState] = useState({ page: 1, resetKey: effectiveResetKey });
  const [internalPageSize, setInternalPageSize] = useState(initialPageSize);
  const pageSize = Math.max(1, controlledPageSize ?? internalPageSize);

  const totalItems = items.length;
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));
  const rawPage = pageState.resetKey === effectiveResetKey ? pageState.page : 1;
  const currentPage = Math.min(Math.max(1, rawPage), pageCount);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(currentPage * pageSize, totalItems);

  const pagedItems = useMemo(
    () => items.slice(startIndex, startIndex + pageSize),
    [items, startIndex, pageSize]
  );

  const setPage = useCallback(
    (nextPage: number) => {
      setPageState({ page: Math.max(1, nextPage), resetKey: effectiveResetKey });
    },
    [effectiveResetKey]
  );

  const setPageSize = useCallback(
    (nextSize: number) => {
      setInternalPageSize(Math.max(1, nextSize));
      setPageState({ page: 1, resetKey: effectiveResetKey });
    },
    [effectiveResetKey]
  );

  return {
    currentPage,
    pageSize,
    totalItems,
    pageCount,
    startIndex,
    endIndex,
    pagedItems,
    setPage,
    setPageSize,
  };
}

export function AdminPageSizeSelect({
  pageSize,
  onPageSizeChange,
  options = PAGE_SIZE_OPTIONS,
  label = "Rows",
  ariaLabel = "Rows per page",
  perPageLabel = "per page",
}: {
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  options?: readonly number[];
  label?: string;
  ariaLabel?: string;
  perPageLabel?: string;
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
        const idx = options.indexOf(pageSize);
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
      setHiIdx((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHiIdx((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(options[hiIdx] ?? options[0]);
    }
  };

  return (
    <div className="admin-pagination__size">
      <span className="pagesize-dd__label">{label}</span>
      <div ref={wrapRef} className="pagesize-dd" onKeyDown={handleKeyDown}>
        <button
          type="button"
          className="pagesize-dd__btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={ariaLabel}
          onClick={toggleOpen}
        >
          <span>{pageSize}</span>
          <ChevronDown size={14} strokeWidth={2.1} className="pagesize-dd__chev" aria-hidden="true" />
        </button>

        {open && (
          <div id={listId} role="listbox" aria-label={ariaLabel} className="pagesize-dd__menu">
            <div className="pagesize-dd__head">{ariaLabel}</div>
            {options.map((size, idx) => {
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
                    <small>{perPageLabel}</small>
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

function PageJumpForm({
  currentPage,
  pageCount,
  onJump,
  label = "Go to",
}: {
  currentPage: number;
  pageCount: number;
  onJump?: (page: number) => void;
  label?: string;
}) {
  const [draft, setDraft] = useState("");
  const inputId = useId();

  if (pageCount <= 7 || !onJump) return null;

  const commitJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(draft.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setDraft("");
      return;
    }
    const target = Math.min(Math.max(1, parsed), pageCount);
    setDraft("");
    if (target !== currentPage) {
      onJump(target);
    }
  };

  return (
    <form className="pagination-jump" onSubmit={commitJump}>
      <label htmlFor={inputId} className="pagination-jump__label">
        {label}
      </label>
      <input
        id={inputId}
        type="number"
        min={1}
        max={pageCount}
        inputMode="numeric"
        className="pagination-jump__input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={String(currentPage)}
        aria-label={`Jump to page (1 to ${pageCount})`}
      />
    </form>
  );
}

export interface PaginationProps {
  pagination?: Pick<PaginationController, "currentPage" | "totalItems" | "pageSize" | "setPage">;
  currentPage?: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  itemLabel?: string;
  ariaLabel?: string;
  variant?: "admin" | "career" | "simple";
  compact?: boolean;
  footer?: boolean;
  hideWhenSinglePage?: boolean;
  maxButtons?: number;
  className?: string;
  previousLabel?: React.ReactNode;
  nextLabel?: React.ReactNode;
  goToLabel?: string;
  extraControls?: React.ReactNode;
  formatPageLabel?: (page: number) => string;
  renderSummary?: (info: {
    start: number;
    end: number;
    total: number;
    page: number;
    pageCount: number;
  }) => React.ReactNode;
}

/**
 * Unified reusable pagination bar supporting admin tables/grids, public career lists, and compact prev/next layouts.
 * Accepts either a `usePagination()` controller via `pagination` or explicit page/total props for server-side lists.
 */
export function Pagination({
  pagination,
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "records",
  ariaLabel,
  variant = "admin",
  compact = false,
  footer = false,
  hideWhenSinglePage = false,
  maxButtons = 5,
  className = "",
  previousLabel,
  nextLabel,
  goToLabel,
  extraControls,
  formatPageLabel,
  renderSummary,
}: PaginationProps) {
  const resolvedPage = pagination?.currentPage ?? currentPage ?? 1;
  const resolvedTotal = pagination?.totalItems ?? totalItems ?? 0;
  const resolvedPageSize = Math.max(1, pagination?.pageSize ?? pageSize ?? ADMIN_PAGE_SIZE);
  const handlePageChange = onPageChange ?? pagination?.setPage;

  const pageCount = Math.max(1, Math.ceil(resolvedTotal / resolvedPageSize));
  const page = Math.min(Math.max(1, resolvedPage), pageCount);
  const start = resolvedTotal === 0 ? 0 : (page - 1) * resolvedPageSize + 1;
  const end = Math.min(page * resolvedPageSize, resolvedTotal);
  const siblingCount = maxButtons >= 7 ? 2 : 1;
  const items = useMemo(
    () => getPaginationItems(page, pageCount, siblingCount),
    [page, pageCount, siblingCount]
  );

  if (resolvedTotal === 0 || (hideWhenSinglePage && pageCount <= 1)) {
    return null;
  }

  const navAriaLabel = ariaLabel || `${itemLabel} pagination`;

  if (variant === "simple") {
    return (
      <nav className={`blog-pagination${className ? ` ${className}` : ""}`} aria-label={navAriaLabel}>
        <button
          type="button"
          className="btn"
          disabled={page <= 1}
          onClick={() => handlePageChange?.(Math.max(1, page - 1))}
        >
          {previousLabel ?? "Previous"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={page >= pageCount}
          onClick={() => handlePageChange?.(Math.min(pageCount, page + 1))}
        >
          {nextLabel ?? "Next"}
        </button>
      </nav>
    );
  }

  if (variant === "career") {
    return (
      <nav className={`career-pagination${className ? ` ${className}` : ""}`} aria-label={navAriaLabel}>
        <div className="career-pagination__meta">
          {renderSummary ? (
            <span className="career-pagination__summary" role="status">
              {renderSummary({ start, end, total: resolvedTotal, page, pageCount })}
            </span>
          ) : (
            <span className="career-pagination__summary" role="status">
              Showing <b>{start}–{end}</b> of <b>{resolvedTotal}</b> {itemLabel}
            </span>
          )}
          <span className="pill pill--plain career-pagination__counter">
            {page} / {pageCount}
          </span>
          {extraControls}
        </div>

        <div className="career-pagination__controls">
          <button
            type="button"
            className="btn btn--sm career-pagination__nav"
            disabled={page <= 1}
            onClick={() => handlePageChange?.(Math.max(1, page - 1))}
            aria-label="Previous page"
          >
            <ChevronLeft size={15} aria-hidden="true" />
            <span>{previousLabel ?? "Previous"}</span>
          </button>

          {!compact && pageCount > 1 && (
            <div className="career-pagination__pages">
              {items.map((item) =>
                typeof item === "string" ? (
                  <span key={item} className="career-pagination__ellipsis" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className={`career-pagination__page${item === page ? " is-current" : ""}`}
                    aria-label={formatPageLabel ? formatPageLabel(item) : `Page ${item}`}
                    aria-current={item === page ? "page" : undefined}
                    onClick={() => {
                      if (item !== page) handlePageChange?.(item);
                    }}
                  >
                    {item}
                  </button>
                )
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn--sm career-pagination__nav"
            disabled={page >= pageCount}
            onClick={() => handlePageChange?.(Math.min(pageCount, page + 1))}
            aria-label="Next page"
          >
            <span>{nextLabel ?? "Next"}</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>

          {!compact && (
            <PageJumpForm
              currentPage={page}
              pageCount={pageCount}
              onJump={handlePageChange}
              label={goToLabel}
            />
          )}
        </div>
      </nav>
    );
  }

  return (
    <nav
      className={`admin-pagination${footer ? " admin-list-pagination" : ""}${className ? ` ${className}` : ""}`}
      aria-label={navAriaLabel}
    >
      <span className="admin-pagination__summary">
        {renderSummary ? (
          renderSummary({ start, end, total: resolvedTotal, page, pageCount })
        ) : (
          <>
            Showing <b>{start}–{end}</b> of <b>{resolvedTotal}</b> {itemLabel}
          </>
        )}
      </span>
      <div className="admin-pagination__controls">
        {extraControls}
        <div className="admin-pagination__pager">
          <button
            type="button"
            className="btn btn--sm admin-pagination__nav"
            onClick={() => handlePageChange?.(Math.max(1, page - 1))}
            disabled={page <= 1}
            aria-label="Previous page"
          >
            {previousLabel ?? (
              <>
                <ChevronLeft size={15} />
                <span className="admin-pagination__btn-text">Previous</span>
              </>
            )}
          </button>
          {!compact &&
            items.map((item) =>
              typeof item === "string" ? (
                <span key={item} className="admin-pagination__ellipsis" aria-hidden="true">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`admin-pagination__page${item === page ? " is-current" : ""}`}
                  onClick={() => handlePageChange?.(item)}
                  aria-current={item === page ? "page" : undefined}
                  aria-label={formatPageLabel ? formatPageLabel(item) : `Page ${item}`}
                >
                  {item}
                </button>
              )
            )}
          <button
            type="button"
            className="btn btn--sm admin-pagination__nav"
            onClick={() => handlePageChange?.(Math.min(pageCount, page + 1))}
            disabled={page >= pageCount}
            aria-label="Next page"
          >
            {nextLabel ?? (
              <>
                <span className="admin-pagination__btn-text">Next</span>
                <ChevronRight size={15} />
              </>
            )}
          </button>
        </div>
        {!compact && (
          <PageJumpForm
            currentPage={page}
            pageCount={pageCount}
            onJump={handlePageChange}
            label={goToLabel}
          />
        )}
      </div>
    </nav>
  );
}

export function AdminPagination(props: PaginationProps) {
  return <Pagination {...props} variant={props.variant ?? "admin"} />;
}
