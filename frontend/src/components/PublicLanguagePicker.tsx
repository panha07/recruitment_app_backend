"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { JobIcon } from "./JobIcon";
import { usePublicLanguage } from "./usePublicLanguage";

const languages = [
  { value: "en", code: "EN", label: "English" },
  { value: "km", code: "KM", label: "ខ្មែរ" },
] as const;

export function PublicLanguagePicker() {
  const { language, setLanguage, t } = usePublicLanguage();
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const active = language === "km" ? languages[1] : languages[0];

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [open]);

  function closeAndFocusTrigger() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={picker}
      className="sort-dd public-language"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeAndFocusTrigger();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="sort-dd__btn"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${t("Language")} — ${active.label}`}
        onClick={() => setOpen((visible) => !visible)}
      >
        <span className="sort-dd__ico" aria-hidden="true">
          <JobIcon size={16} />
        </span>
        <span className="sort-dd__prefix">{t("Language")}</span>
        <span className="sort-dd__val" lang={active.value}>{active.label}</span>
        <ChevronDown className="sort-dd__chev" size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <div
        id={panelId}
        className="sort-dd__menu"
        role="group"
        aria-label={t("Language")}
        hidden={!open}
      >
        <div className="sort-dd__head">{t("Language")}</div>
        <div className="sort-dd__list">
          {languages.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`sort-dd__opt${option.value === language ? " is-selected" : ""}`}
              aria-pressed={option.value === language}
              onClick={() => {
                setLanguage(option.value);
                closeAndFocusTrigger();
              }}
            >
              <span className="sort-dd__opt-ico" aria-hidden="true">{option.code}</span>
              <span className="sort-dd__opt-text"><b lang={option.value}>{option.label}</b></span>
              {option.value === language && (
                <span className="sort-dd__check" aria-hidden="true"><Check size={13} strokeWidth={2.5} /></span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
