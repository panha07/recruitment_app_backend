"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  sub?: string;
  badge?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select option...",
  searchPlaceholder = "Search...",
  icon,
  pill = false,
  autoWidth = false,
  disabled = false,
  ariaLabel,
  emptyLabel = "No matching options",
  clearSearchLabel = "Clear search",
  searchable = true,
}: {
  options: SelectOption[];
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  icon?: React.ReactNode;
  pill?: boolean;
  autoWidth?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  emptyLabel?: string;
  clearSearchLabel?: string;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hiIdx, setHiIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();

  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    if (!searchable) return options;
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.sub && o.sub.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q))
    );
  }, [options, query, searchable]);

  const activeHi = Math.min(hiIdx, Math.max(0, filtered.length - 1));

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

  useEffect(() => {
    if (!open || !searchable) return;
    const timer = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(timer);
  }, [open, searchable]);

  const choose = (opt: SelectOption) => {
    onChange(opt.value);
    setOpen(false);
    setQuery("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        if (!disabled) {
          setQuery("");
          setHiIdx(0);
          setOpen(true);
        }
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHiIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHiIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && filtered[activeHi]) {
      e.preventDefault();
      choose(filtered[activeHi]);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`combo${autoWidth ? " combo--auto" : ""}`}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        className={`combo__btn${pill ? " is-pill" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setQuery("");
          setHiIdx(0);
          setOpen((v) => !v);
        }}
      >
        <span className="combo__val">
          {icon && <span className="combo__val-ico">{icon}</span>}
          <span className="combo__val-text">
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown size={15} strokeWidth={2} className="combo__chev" />
      </button>

      {open && (
        <div className="combo__menu">
          {searchable && (
            <div className="combo__search">
              <Search size={14} strokeWidth={2} />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHiIdx(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {query && (
                <button
                  type="button"
                  aria-label={clearSearchLabel}
                  onClick={() => setQuery("")}
                  style={{ color: "var(--muted)", display: "grid", placeItems: "center" }}
                >
                  <X size={13} strokeWidth={2} />
                </button>
              )}
            </div>
          )}

          <div className="combo__list" id={listId} role="listbox">
            {!filtered.length ? (
              <div
                className="muted"
                style={{ padding: "14px 10px", textAlign: "center", fontSize: "var(--fs-xs)" }}
              >
                {emptyLabel}
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSel = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    className={`combo__opt${idx === activeHi ? " is-hi" : ""}${
                      isSel ? " is-selected" : ""
                    }`}
                    onMouseEnter={() => setHiIdx(idx)}
                    onClick={() => choose(opt)}
                  >
                    <span className="combo__opt-text">
                      <b>{opt.label}</b>
                      {opt.sub && <small>{opt.sub}</small>}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {opt.badge && <span className="tag">{opt.badge}</span>}
                      {isSel && (
                        <span className="combo__check" aria-hidden="true">
                          <Check size={12} strokeWidth={2.6} />
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
