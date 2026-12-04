"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowUpDown, Check, ChevronDown } from "lucide-react";

export interface SortOption<T extends string = string> {
  value: T;
  label: string;
  sub: string;
  icon: React.ReactNode;
  toneBg?: string;
  toneFg?: string;
}

export function SortDropdown<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = "Sort results",
}: {
  options: SortOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hiIdx, setHiIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const selected = options.find((opt) => opt.value === value) ?? options[0];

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
        const idx = options.findIndex((opt) => opt.value === value);
        setHiIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const selectOption = (opt: SortOption<T>) => {
    onChange(opt.value);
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
    } else if (e.key === "Enter" && options[hiIdx]) {
      e.preventDefault();
      selectOption(options[hiIdx]);
    }
  };

  return (
    <div ref={wrapRef} className="sort-dd" onKeyDown={handleKeyDown}>
      <button
        type="button"
        className="sort-dd__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={toggleOpen}
      >
        <span className="sort-dd__ico" aria-hidden="true">
          <ArrowUpDown size={13} strokeWidth={2.1} />
        </span>
        <span className="sort-dd__prefix">Sort</span>
        <span className="sort-dd__val">{selected?.label}</span>
        <ChevronDown size={15} strokeWidth={2} className="sort-dd__chev" aria-hidden="true" />
      </button>

      {open && (
        <div id={listId} role="listbox" aria-label={ariaLabel} className="sort-dd__menu">
          <div className="sort-dd__head">Sort open roles by</div>
          <div className="sort-dd__list">
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHi = idx === hiIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`sort-dd__opt${isSelected ? " is-selected" : ""}${isHi ? " is-hi" : ""}`}
                  onMouseEnter={() => setHiIdx(idx)}
                  onClick={() => selectOption(opt)}
                >
                  <span
                    className="sort-dd__opt-ico"
                    style={
                      opt.toneBg
                        ? { background: opt.toneBg, color: opt.toneFg }
                        : undefined
                    }
                    aria-hidden="true"
                  >
                    {opt.icon}
                  </span>
                  <span className="sort-dd__opt-text">
                    <b>{opt.label}</b>
                    <small>{opt.sub}</small>
                  </span>
                  {isSelected && (
                    <span className="sort-dd__check" aria-hidden="true">
                      <Check size={13} strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
