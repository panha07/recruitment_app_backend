"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Building2, Check, ClipboardPaste, FilePenLine, Inbox, Minus, Phone, RefreshCw, Search, Trash2, UserRound, X } from "lucide-react";
import type { ClientContactItem, ClientItem } from "@/lib/api";
import { AdminPageSizeSelect, type PaginationController } from "./AdminPagination";
import { DATE_PERIOD_OPTIONS, DatePeriod } from "@/lib/dateFilter";

export interface FilterTabOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Reusable Kindro page header with dot-separated summary metadata,
 * optional circular refresh button, and right-aligned primary actions.
 */
export function PageHeader({
  title,
  meta,
  subtitle,
  onRefresh,
  refreshing = false,
  refreshDisabled = false,
  refreshLabel = "Reload",
  actions,
}: {
  title: string;
  meta?: React.ReactNode[];
  subtitle?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshDisabled?: boolean;
  refreshLabel?: string;
  actions?: React.ReactNode;
}) {
  const visibleMeta = meta?.filter(Boolean) ?? [];

  return (
    <header className="phead">
      <div className="phead__text">
        <h1>{title}</h1>
        {visibleMeta.length > 0 && (
          <p className="daysum">
            {visibleMeta.map((item, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <i aria-hidden="true" />}
                {typeof item === "string" || typeof item === "number" ? <span>{item}</span> : item}
              </React.Fragment>
            ))}
          </p>
        )}
        {subtitle && <p>{subtitle}</p>}
      </div>

      {(onRefresh || actions) && (
        <div className="phead__actions">
          {onRefresh && (
            <button
              type="button"
              className="ibtn admin-list-refresh"
              onClick={onRefresh}
              disabled={refreshDisabled}
              title={refreshLabel}
              aria-label={refreshLabel}
            >
              <RefreshCw
                size={16}
                strokeWidth={1.8}
                aria-hidden="true"
                className={refreshing ? "animate-spin" : undefined}
              />
            </button>
          )}
          {actions}
        </div>
      )}
    </header>
  );
}

/**
 * Reusable Kindro sliding pill status tabs bar supporting both
 * the dark active capsule (`tone="dark"`) and lime highlight (`tone="lime"`).
 */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  tone = "lime",
  className = "",
}: {
  tabs: FilterTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  tone?: "dark" | "lime";
  className?: string;
}) {
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [indicator, setIndicator] = useState({ left: 4, width: 88, ready: false });

  useLayoutEffect(() => {
    const sync = () => {
      const el = tabsRef.current;
      if (!el) return;
      const active = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) {
        setIndicator({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
      }
    };
    sync();
    const el = tabsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    document.fonts?.ready.then(sync).catch(() => {});
    return () => ro.disconnect();
  }, [tabs, value]);

  return (
    <div
      className={`tabs${tone === "dark" ? " tabs--dark" : ""}${className ? ` ${className}` : ""}`}
      ref={tabsRef}
      role="tablist"
      aria-label={ariaLabel}
    >
      <span
        className="tabs__line"
        style={{
          width: indicator.width,
          transform: `translateX(${indicator.left}px)`,
          opacity: indicator.ready ? 1 : 0,
        }}
      />
      {tabs.map((tab) => {
        const isActive = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onChange(tab.value)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && <span className="badge">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Reusable pill segmented control for filtering records by Today / Week / Month / Year.
 */
export function DatePeriodFilter({
  value,
  onChange,
  ariaLabel = "Filter by time period",
}: {
  value: DatePeriod;
  onChange: (period: DatePeriod) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="dash__periods" role="group" aria-label={ariaLabel}>
      {DATE_PERIOD_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`dash__period-btn${value === option.value ? " is-active" : ""}`}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Reusable search + filter toolbar with optional right-aligned Rows per page dropdown.
 */
export function FilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
  searchLabel,
  searchType = "text",
  filters,
  periodFilter,
  onPeriodFilterChange,
  pagination,
  pageSize,
  onPageSizeChange,
}: {
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  searchType?: "text" | "search";
  filters?: React.ReactNode;
  periodFilter?: DatePeriod;
  onPeriodFilterChange?: (period: DatePeriod) => void;
  pagination?: Pick<PaginationController, "pageSize" | "setPageSize">;
  pageSize?: number;
  onPageSizeChange?: (size: number) => void;
}) {
  const resolvedPageSize = pageSize ?? pagination?.pageSize;
  const resolvedOnPageSizeChange = onPageSizeChange ?? pagination?.setPageSize;

  return (
    <div className="toolbar">
      <div className="toolbar__search inwrap">
        <Search size={16} strokeWidth={1.8} aria-hidden="true" />
        <input
          className="input"
          type={searchType}
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={searchLabel || searchPlaceholder}
          placeholder={searchPlaceholder}
        />
      </div>

      {filters}

      {periodFilter !== undefined && onPeriodFilterChange && (
        <DatePeriodFilter value={periodFilter} onChange={onPeriodFilterChange} />
      )}

      {resolvedPageSize !== undefined && resolvedOnPageSizeChange && (
        <div className="admin-list-page-size">
          <AdminPageSizeSelect pageSize={resolvedPageSize} onPageSizeChange={resolvedOnPageSizeChange} />
        </div>
      )}
    </div>
  );
}

/**
 * Custom animated Kindro checkbox supporting checked and indeterminate states.
 */
export function SelectCheckbox({
  checked,
  indeterminate = false,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = !checked && indeterminate;
    }
  }, [checked, indeterminate]);

  const stateClass = checked
    ? " is-checked"
    : indeterminate
      ? " is-indeterminate"
      : "";

  return (
    <span
      className={`kcheck${stateClass}${disabled ? " is-disabled" : ""}`}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        type="checkbox"
        className="kcheck__input"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        aria-label={ariaLabel}
        aria-checked={checked ? true : indeterminate ? "mixed" : false}
      />
      <span className="kcheck__box" aria-hidden="true">
        {checked ? (
          <Check size={12} strokeWidth={3} />
        ) : indeterminate ? (
          <Minus size={12} strokeWidth={3} />
        ) : null}
      </span>
    </span>
  );
}

export interface SelectionController<T = unknown, K extends string | number = number> {
  totalCount: number;
  selectedItems: T[];
  selectedCount: number;
  allSelected: boolean;
  isPartial: boolean;
  isSelected: (key: K) => boolean;
  toggleItem: (key: K) => void;
  toggleAll: () => void;
  clear: () => void;
}

/**
 * Reusable selection state hook supporting single toggle, Select all, and automatic reset via `resetKey`.
 */
export function useSelection<T, K extends string | number = number>(
  items: readonly T[],
  getKey: (item: T) => K,
  resetKey: string | number | boolean = ""
): SelectionController<T, K> {
  const [state, setState] = useState<{ keys: Set<K>; resetKey: string | number | boolean }>(() => ({
    keys: new Set<K>(),
    resetKey,
  }));

  const activeKeys = useMemo(
    () => (state.resetKey === resetKey ? state.keys : new Set<K>()),
    [state, resetKey]
  );

  const selectedItems = useMemo(
    () => items.filter((item) => activeKeys.has(getKey(item))),
    [items, activeKeys, getKey]
  );

  const totalCount = items.length;
  const selectedCount = selectedItems.length;
  const allSelected = totalCount > 0 && selectedCount === totalCount;
  const isPartial = selectedCount > 0 && !allSelected;

  const isSelected = useCallback((key: K) => activeKeys.has(key), [activeKeys]);

  const toggleItem = useCallback(
    (key: K) => {
      setState((current) => {
        const base = current.resetKey === resetKey ? current.keys : new Set<K>();
        const next = new Set(base);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return { keys: next, resetKey };
      });
    },
    [resetKey]
  );

  const toggleAll = useCallback(() => {
    setState((current) => {
      const base = current.resetKey === resetKey ? current.keys : new Set<K>();
      const everySelected = items.length > 0 && items.every((item) => base.has(getKey(item)));
      const next = new Set(base);
      if (everySelected) {
        items.forEach((item) => next.delete(getKey(item)));
      } else {
        items.forEach((item) => next.add(getKey(item)));
      }
      return { keys: next, resetKey };
    });
  }, [items, getKey, resetKey]);

  const clear = useCallback(() => {
    setState({ keys: new Set<K>(), resetKey });
  }, [resetKey]);

  return {
    totalCount,
    selectedItems,
    selectedCount,
    allSelected,
    isPartial,
    isSelected,
    toggleItem,
    toggleAll,
    clear,
  };
}

/**
 * Reusable capsule control for selecting/clearing filtered records in a list toolbar.
 * Accepts either a `useSelection()` controller via `selection` or explicit count/toggle props.
 */
export function SelectAllControl({
  selection,
  totalCount,
  selectedCount,
  allSelected,
  onToggleAll,
  onClear,
  label = "Select all",
  ariaLabel,
}: {
  selection?: Pick<
    SelectionController<unknown, never>,
    "totalCount" | "selectedCount" | "allSelected" | "toggleAll" | "clear"
  >;
  totalCount?: number;
  selectedCount?: number;
  allSelected?: boolean;
  onToggleAll?: () => void;
  onClear?: () => void;
  label?: string;
  ariaLabel?: string;
}) {
  const resolvedTotal = selection?.totalCount ?? totalCount ?? 0;
  const resolvedSelected = selection?.selectedCount ?? selectedCount ?? 0;
  const resolvedAll = selection?.allSelected ?? allSelected ?? false;
  const handleToggleAll = selection?.toggleAll ?? onToggleAll;
  const handleClear = selection?.clear ?? onClear;

  if (resolvedTotal <= 0 || !handleToggleAll) return null;

  const isPartial = resolvedSelected > 0 && !resolvedAll;
  const toneClass = resolvedAll ? " is-all" : isPartial ? " is-partial" : "";

  return (
    <div className={`select-all-pill${toneClass}`}>
      <label className="select-all-pill__trigger">
        <SelectCheckbox
          checked={resolvedAll}
          indeterminate={isPartial}
          onChange={handleToggleAll}
          ariaLabel={ariaLabel || `${label} (${resolvedTotal})`}
        />
        <span className="select-all-pill__label">{label}</span>
        <span className="select-all-pill__badge">
          {resolvedSelected > 0
            ? resolvedAll
              ? `${resolvedTotal} selected`
              : `${resolvedSelected}/${resolvedTotal}`
            : resolvedTotal}
        </span>
      </label>

      {resolvedSelected > 0 && handleClear && (
        <button
          type="button"
          className="select-all-pill__clear"
          onClick={handleClear}
          aria-label="Clear selection"
          title="Clear selection"
        >
          <X size={12} strokeWidth={2.6} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Reusable contextual action strip shown when 1+ rows/cards are selected.
 */
export function BulkActionBar({
  selectedCount,
  itemLabel = "selected",
  onClear,
  actions,
}: {
  selectedCount: number;
  itemLabel?: string;
  onClear?: () => void;
  actions: React.ReactNode;
}) {
  if (selectedCount <= 0) return null;

  return (
    <div className="bulk-bar" role="region" aria-label="Bulk actions">
      <div className="bulk-bar__summary">
        <span className="bulk-bar__count">{selectedCount}</span>
        <span>{itemLabel} selected</span>
      </div>
      <div className="bulk-bar__actions">
        {actions}
        {onClear && (
          <button type="button" className="btn btn--sm bulk-bar__clear" onClick={onClear}>
            <X size={13} strokeWidth={2.2} aria-hidden="true" /> Clear
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Tactile Kindro empty state with halo icon badge, concise copy, and optional action buttons.
 */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  variant = "card",
  loading = false,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  variant?: "card" | "table" | "compact";
  loading?: boolean;
}) {
  return (
    <div
      className={`kempty kempty--${variant}${loading ? " is-loading" : ""}`}
      role={loading ? "status" : undefined}
    >
      <div className="kempty__emblem" aria-hidden="true">
        <span className="kempty__core">{icon ?? <Inbox size={20} strokeWidth={1.8} />}</span>
        <span className="kempty__dot" />
      </div>
      <div className="kempty__copy">
        <h3 className="kempty__title">{title}</h3>
        {description && <p className="kempty__desc">{description}</p>}
      </div>
      {actions && <div className="kempty__actions">{actions}</div>}
    </div>
  );
}

/**
 * Subtle header action to reopen an unfinished local draft on demand.
 */
export function ResumeDraftButton({
  visible,
  onClick,
  label = "Resume draft",
}: {
  visible: boolean;
  onClick: () => void;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <button type="button" className="btn draft-resume-btn" onClick={onClick}>
      <span className="draft-resume-btn__dot" aria-hidden="true" />
      <FilePenLine size={14} strokeWidth={1.9} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Inline drawer notice showing that a saved local draft is loaded, with one-click discard.
 */
export function DraftNotice({
  visible,
  onDiscard,
  label = "Saved draft restored",
}: {
  visible: boolean;
  onDiscard: () => void;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <div className="draft-notice" role="status">
      <span className="draft-notice__text">
        <FilePenLine size={14} strokeWidth={1.9} aria-hidden="true" />
        <span>{label}</span>
      </span>
      <button type="button" className="btn btn--sm" onClick={onDiscard}>
        <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" /> Discard draft
      </button>
    </div>
  );
}

/**
 * Header button to open the Create drawer pre-filled from a copied record.
 */
export function PasteCopiedButton({
  visible,
  onClick,
  label = "Paste copied",
}: {
  visible: boolean;
  onClick: () => void;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <button type="button" className="btn" onClick={onClick}>
      <ClipboardPaste size={14} strokeWidth={1.9} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Inline drawer notice allowing the user to paste a copied record into the Create form.
 */
export function PasteCopiedNotice({
  copiedLabel,
  entityName,
  onPaste,
  onClear,
}: {
  copiedLabel?: string | null;
  entityName: string;
  onPaste: () => void;
  onClear?: () => void;
}) {
  if (!copiedLabel) return null;
  return (
    <div className="draft-notice" role="status">
      <span className="draft-notice__text">
        <ClipboardPaste size={14} strokeWidth={1.9} aria-hidden="true" />
        <span>
          Copied {entityName}: <b>{copiedLabel}</b>
        </span>
      </span>
      <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn btn--lime btn--sm" onClick={onPaste}>
          <ClipboardPaste size={13} strokeWidth={1.9} aria-hidden="true" /> Paste into form
        </button>
        {onClear && (
          <button
            type="button"
            className="btn btn--sm"
            onClick={onClear}
            aria-label={`Clear copied ${entityName}`}
          >
            <X size={13} strokeWidth={1.8} aria-hidden="true" /> Clear
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Normalized list of contact persons for a company (supporting multiple contacts + legacy fallback).
 */
export function getClientContacts(client?: ClientItem | null): ClientContactItem[] {
  if (!client) return [];
  const listed = (client.contacts ?? []).filter((c) => c.name?.trim());
  if (listed.length > 0) return listed;
  if (client.contact_person || client.contact_phone || client.contact_position) {
    return [
      {
        name: client.contact_person || "Primary Contact",
        phone: client.contact_phone || "",
        title: client.contact_position || "",
        is_primary: true,
      },
    ];
  }
  return [];
}

/**
 * Stable lookup key for selecting one contact person from a company's contact list.
 */
export function getClientContactKey(contact: ClientContactItem, index: number): string {
  return contact.id !== undefined ? `id:${contact.id}` : `idx:${index}`;
}

/**
 * Compact preview of the ONE chosen company contact person shared for an interview.
 */
export function CompanyContactPreview({
  client,
  contact,
  onUseAddress,
}: {
  client?: ClientItem | null;
  contact?: ClientContactItem | null;
  onUseAddress?: (address: string) => void;
}) {
  if (!client) return null;

  const activeContact =
    contact ?? getClientContacts(client)[0] ?? null;

  return (
    <div className="company-contact-card" aria-label="Company contact details">
      <div className="company-contact-card__head">
        <span className="company-contact-card__title">
          <Building2 size={14} strokeWidth={1.9} aria-hidden="true" />
          <b>{client.name}</b>
        </span>
        <span className="tag">Shared with candidate</span>
      </div>

      <div className="company-contact-card__grid">
        <div className="company-contact-card__item">
          <small>Contact Name</small>
          <span>
            <UserRound size={12} aria-hidden="true" />
            {activeContact?.name?.trim() || "Not set"}
          </span>
        </div>

        <div className="company-contact-card__item">
          <small>Position</small>
          <span>{activeContact?.title?.trim() || "Not set"}</span>
        </div>

        <div className="company-contact-card__item">
          <small>Contact Number</small>
          <span>
            <Phone size={12} aria-hidden="true" />
            {activeContact?.phone?.trim() ? (
              <a href={`tel:${activeContact.phone.trim()}`}>{activeContact.phone}</a>
            ) : (
              "Not set"
            )}
          </span>
        </div>
      </div>

      {onUseAddress && client.address?.trim() && (
        <button
          type="button"
          className="btn btn--sm"
          style={{ justifySelf: "start" }}
          onClick={() => onUseAddress(client.address!.trim())}
        >
          Use office address
        </button>
      )}
    </div>
  );
}
