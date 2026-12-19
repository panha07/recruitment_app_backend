"use client";

import React from "react";
import {
  Building2,
  Clock,
  FileText,
  GraduationCap,
  Languages,
  MapPin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { AgreementItem, ClientItem, JobItem, LocationItem } from "@/lib/api";
import { getDistrictsForProvince } from "@/lib/cambodiaLocations";
import { useModalA11y } from "@/lib/useModalA11y";
import { DraftNotice, PasteCopiedNotice } from "../AdminListControls";
import { JobIcon } from "../JobIcon";
import { SearchableSelect } from "../SearchableSelect";
import {
  EDUCATION_LEVELS,
  JobFormState,
  LANGUAGE_LEVELS,
  LANGUAGE_OPTIONS,
} from "./jobFormConfig";

export interface JobFormDrawerProps {
  open: boolean;
  editingJob: JobItem | null;
  form: JobFormState;
  setForm: React.Dispatch<React.SetStateAction<JobFormState>>;
  submitting: boolean;
  formError: string | null;
  clients: ClientItem[];
  agreements: AgreementItem[];
  clientAgreements: AgreementItem[];
  locations: LocationItem[];
  categoryOptions: Array<{ value: string; label: string; badge?: string }>;
  provinceOptions: string[];
  districtOptions: string[];
  copiedLabel?: string | null;
  draftRestored: boolean;
  onClose: () => void;
  onSave: (event: React.FormEvent) => void;
  onPasteCopied: () => void;
  onClearCopied: () => void;
  onDiscardDraft: () => void;
  onClientChange: (clientId: number) => void;
  onLocationPresetChange: (locationId: string) => void;
  onManageCategories?: () => void;
}

export function JobFormDrawer({
  open,
  editingJob,
  form,
  setForm,
  submitting,
  formError,
  clients,
  agreements,
  clientAgreements,
  locations,
  categoryOptions,
  provinceOptions,
  districtOptions,
  copiedLabel,
  draftRestored,
  onClose,
  onSave,
  onPasteCopied,
  onClearCopied,
  onDiscardDraft,
  onClientChange,
  onLocationPresetChange,
  onManageCategories,
}: JobFormDrawerProps) {
  const drawerRef = useModalA11y(open, onClose, { escapeDisabled: submitting });

  if (!open) return null;

  return (
    <div
      className="layer"
      role="dialog"
      aria-modal="true"
      aria-label={editingJob ? "Edit job" : "Create job"}
    >
      <div className="scrim" onClick={() => !submitting && onClose()} />
      <aside ref={drawerRef} tabIndex={-1} className="drawer drawer--wide drawer--xl">
        <div className="drawer__head">
          <div>
            <h2>{editingJob ? `Edit ${editingJob.job_code}` : "Create New Job"}</h2>
            <p>
              Configure client agreement, structured location, and job details.
            </p>
          </div>
          <button
            type="button"
            className="ibtn ibtn--line"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close job drawer"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <form className="drawer__body" onSubmit={onSave}>
          {!editingJob && (
            <PasteCopiedNotice
              copiedLabel={copiedLabel ?? undefined}
              entityName="job"
              onPaste={onPasteCopied}
              onClear={onClearCopied}
            />
          )}
          {!editingJob && <DraftNotice visible={draftRestored} onDiscard={onDiscardDraft} />}

          <div className="formgrid">
            <div className="field">
              <span>
                <Building2 size={13} style={{ display: "inline", marginRight: 4 }} />
                Client
              </span>
              <SearchableSelect
                disabled={Boolean(editingJob)}
                ariaLabel="Select Client"
                searchPlaceholder="Search client name or code..."
                value={String(form.client_id)}
                onChange={(val) => onClientChange(Number(val))}
                options={clients.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  sub: c.industry,
                  badge: c.code,
                }))}
              />
            </div>

            <div className="field">
              <span>Active Agreement</span>
              <SearchableSelect
                disabled={Boolean(editingJob)}
                ariaLabel="Select Agreement"
                searchPlaceholder="Search agreement code..."
                value={String(form.agreement_id)}
                onChange={(val) =>
                  setForm((f) => ({ ...f, agreement_id: Number(val) }))
                }
                options={(clientAgreements.length ? clientAgreements : agreements).map(
                  (a) => ({
                    value: String(a.id),
                    label: a.agreement_code,
                    sub: `${a.fee_type} · ${a.fee_value}${a.fee_type === "percentage" ? "%" : ` ${a.currency}`}`,
                    badge: a.status,
                  })
                )}
              />
            </div>

            <label className="field span2">
              <span>Job Title *</span>
              <input
                required
                className="input"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Senior Full-Stack Engineer"
              />
            </label>

            <div className="field">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span>Department / Category</span>
                {onManageCategories && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    style={{ height: 22, padding: "0 8px", fontSize: "var(--fs-2xs)" }}
                    onClick={() => {
                      onClose();
                      onManageCategories();
                    }}
                  >
                    Manage
                  </button>
                )}
              </div>
              <SearchableSelect
                ariaLabel="Select Department or Category"
                placeholder="Select category..."
                searchPlaceholder="Search department or Telegram category..."
                value={form.department}
                onChange={(val) => setForm((f) => ({ ...f, department: val }))}
                options={categoryOptions}
              />
            </div>

            <div className="field">
              <span>Priority</span>
              <SearchableSelect
                ariaLabel="Select Priority"
                searchPlaceholder="Filter priority..."
                value={form.priority}
                onChange={(val) => setForm((f) => ({ ...f, priority: val }))}
                options={[
                  { value: "low", label: "Low", sub: "Standard queue" },
                  { value: "medium", label: "Medium", sub: "Normal SLA" },
                  { value: "high", label: "High", sub: "Priority sourcing" },
                  { value: "urgent", label: "Urgent", sub: "Immediate shortlist", badge: "Hot" },
                ]}
              />
            </div>

            <div className="field span2" role="radiogroup" aria-label="Employment Type">
              <span>Employment Type</span>
              <div className="emp-radios">
                {(
                  [
                    {
                      value: "full_time",
                      title: "Full-time",
                      sub: "40h/wk · Core team",
                      icon: <JobIcon size={15} />,
                    },
                    {
                      value: "part_time",
                      title: "Part-time",
                      sub: "Flexible shift hours",
                      icon: <Clock size={15} strokeWidth={1.9} />,
                    },
                    {
                      value: "contract",
                      title: "Contract",
                      sub: "Fixed project term",
                      icon: <FileText size={15} strokeWidth={1.9} />,
                    },
                  ] as const
                ).map((opt) => {
                  const active = form.employment_type === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`emp-radio${active ? " is-active" : ""}`}
                    >
                      <input
                        type="radio"
                        name="employment_type"
                        value={opt.value}
                        checked={active}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, employment_type: e.target.value }))
                        }
                        className="sr"
                      />
                      <span className="emp-radio__top">
                        <span className="emp-radio__ico">{opt.icon}</span>
                        <span className="emp-radio__dot" aria-hidden="true" />
                      </span>
                      <span className="emp-radio__label">
                        <b>{opt.title}</b>
                        <small>{opt.sub}</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="span2 formgrid__3">
              <label className="field">
                <span>Headcount</span>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={form.headcount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, headcount: Number(e.target.value) || 1 }))
                  }
                />
              </label>

              <label className="field">
                <span>Experience (Years)</span>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={form.experience_years}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      experience_years: Number(e.target.value) || 0,
                    }))
                  }
                />
              </label>

              <div className="field">
                <div className="field__head">
                  <span>Gender</span>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: "var(--fs-2xs)",
                      fontWeight: 600,
                      color: form.show_gender_public ? "var(--muted)" : "var(--act)",
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!form.show_gender_public}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          show_gender_public: !e.target.checked,
                        }))
                      }
                      style={{ width: 14, height: 14, accentColor: "var(--act)" }}
                    />
                    Hide in public
                  </label>
                </div>
                <SearchableSelect
                  ariaLabel="Select preferred gender"
                  searchable={false}
                  value={form.gender}
                  onChange={(val) => setForm((f) => ({ ...f, gender: val }))}
                  options={[
                    { value: "both", label: "Both" },
                    { value: "male", label: "Male" },
                    { value: "female", label: "Female" },
                  ]}
                />
              </div>
            </div>

            <label className="field">
              <span>Min Salary ({form.currency})</span>
              <input
                type="number"
                min={0}
                className="input"
                value={form.salary_min}
                onChange={(e) => setForm((f) => ({ ...f, salary_min: e.target.value }))}
              />
            </label>

            <label className="field">
              <span>Max Salary ({form.currency})</span>
              <input
                type="number"
                min={0}
                className="input"
                value={form.salary_max}
                onChange={(e) => setForm((f) => ({ ...f, salary_max: e.target.value }))}
              />
            </label>

            {/* Structured Location */}
            <div className="field span2">
              <span>Saved Location Preset (Optional)</span>
              <SearchableSelect
                ariaLabel="Saved Location Preset"
                searchPlaceholder="Search province, district, or street..."
                icon={<MapPin size={15} strokeWidth={1.8} />}
                value={form.location_id}
                onChange={onLocationPresetChange}
                options={[
                  {
                    value: "",
                    label: "Custom location below",
                    sub: "Enter province/city, district & address manually",
                  },
                  ...locations.map((loc) => ({
                    value: String(loc.id),
                    label: `${loc.province_city} — ${loc.district}`,
                    sub: loc.address_detail,
                  })),
                ]}
              />
            </div>

            <div className="field">
              <span>Province / City (Cambodia)</span>
              <SearchableSelect
                ariaLabel="Select Province or City"
                placeholder="Select province / city..."
                searchPlaceholder="Search Cambodia province or city..."
                icon={<MapPin size={15} strokeWidth={1.8} />}
                value={form.province_city}
                onChange={(nextProvince) => {
                  const nextDistricts = getDistrictsForProvince(nextProvince);
                  setForm((f) => ({
                    ...f,
                    location_id: "",
                    province_city: nextProvince,
                    district: nextDistricts.includes(f.district) ? f.district : "",
                  }));
                }}
                options={provinceOptions.map((prov) => {
                  const dCount = getDistrictsForProvince(prov).length;
                  return {
                    value: prov,
                    label: prov,
                    sub: dCount ? `${dCount} districts / khans` : "Custom location",
                  };
                })}
              />
            </div>

            <div className="field">
              <span>District / Khan</span>
              <SearchableSelect
                ariaLabel="Select District or Khan"
                disabled={!form.province_city}
                placeholder={
                  form.province_city
                    ? "Select district / khan..."
                    : "Select province first"
                }
                searchPlaceholder="Search district or khan..."
                value={form.district}
                onChange={(nextDistrict) =>
                  setForm((f) => ({ ...f, location_id: "", district: nextDistrict }))
                }
                options={[
                  { value: "", label: "Any district / citywide" },
                  ...districtOptions.map((d) => ({
                    value: d,
                    label: d,
                    sub: form.province_city,
                  })),
                ]}
              />
            </div>

            <label className="field span2">
              <span>Address Detail</span>
              <input
                className="input"
                value={form.address_detail}
                onChange={(e) =>
                  setForm((f) => ({ ...f, address_detail: e.target.value }))
                }
                placeholder="Street, building, or floor details"
              />
            </label>

            <div className="field span2">
              <span>Education Level</span>
              <SearchableSelect
                ariaLabel="Select Education Level"
                placeholder="Select minimum education..."
                searchPlaceholder="Search education level..."
                icon={<GraduationCap size={15} strokeWidth={1.8} />}
                value={form.education_level}
                onChange={(val) => setForm((f) => ({ ...f, education_level: val }))}
                options={EDUCATION_LEVELS.map((ed) => ({
                  value: ed.value,
                  label: ed.label,
                  sub: ed.sub,
                }))}
              />
            </div>

            <div className="field span2">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span style={{ color: "var(--ink-2)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Languages size={14} strokeWidth={1.9} />
                  Language Skills & Levels
                </span>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      language_skills: [
                        ...f.language_skills,
                        { language: "English", level: "Conversational" },
                      ],
                    }))
                  }
                >
                  <Plus size={13} strokeWidth={2} /> Add Language
                </button>
              </div>

              {!form.language_skills.length ? (
                <div
                  style={{
                    background: "var(--well)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "var(--fs-xs)",
                  }}
                  className="muted"
                >
                  No language requirement added yet. Click &ldquo;Add Language&rdquo; to specify language &amp; fluency.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {form.language_skills.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto",
                        gap: 8,
                        alignItems: "center",
                      }}
                    >
                      <SearchableSelect
                        ariaLabel={`Language ${idx + 1}`}
                        searchPlaceholder="Search language..."
                        value={item.language}
                        onChange={(val) =>
                          setForm((f) => ({
                            ...f,
                            language_skills: f.language_skills.map((ls, i) =>
                              i === idx ? { ...ls, language: val } : ls
                            ),
                          }))
                        }
                        options={Array.from(
                          new Set([...LANGUAGE_OPTIONS, ...(item.language ? [item.language] : [])])
                        ).map((lang) => ({ value: lang, label: lang }))}
                      />

                      <SearchableSelect
                        ariaLabel={`Proficiency level ${idx + 1}`}
                        searchPlaceholder="Search level..."
                        value={item.level}
                        onChange={(val) =>
                          setForm((f) => ({
                            ...f,
                            language_skills: f.language_skills.map((ls, i) =>
                              i === idx ? { ...ls, level: val } : ls
                            ),
                          }))
                        }
                        options={LANGUAGE_LEVELS.map((lvl) => ({
                          value: lvl.value,
                          label: lvl.label,
                          sub: lvl.sub,
                        }))}
                      />

                      <button
                        type="button"
                        className="ibtn ibtn--line ibtn--sm"
                        aria-label={`Remove language ${idx + 1}`}
                        style={{ color: "var(--bad)" }}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            language_skills: f.language_skills.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={14} strokeWidth={1.8} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label className="field span2">
              <span>Required Skills (comma-separated)</span>
              <input
                className="input"
                value={form.skillsText}
                onChange={(e) => setForm((f) => ({ ...f, skillsText: e.target.value }))}
                placeholder="Python, Flask, React, PostgreSQL"
              />
            </label>

            <label className="field span2">
              <span className="field__head">
                <span>Job Description (JD)</span>
                <span className="field__meta">
                  {form.description.trim()
                    ? `${form.description.split(/\r?\n/).filter((l) => l.trim()).length} lines · ${form.description.length} chars`
                    : "Supports multi-line bullets"}
                </span>
              </span>
              <textarea
                className="textarea textarea--lg"
                rows={9}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Role overview, mission, and day-to-day responsibilities..."
              />
            </label>

            <label className="field span2">
              <span className="field__head">
                <span>Job Requirements (JR)</span>
                <span className="field__meta">
                  {form.requirements.trim()
                    ? `${form.requirements.split(/\r?\n/).filter((l) => l.trim()).length} lines · ${form.requirements.length} chars`
                    : "Supports multi-line bullets"}
                </span>
              </span>
              <textarea
                className="textarea textarea--lg"
                rows={9}
                value={form.requirements}
                onChange={(e) => setForm((f) => ({ ...f, requirements: e.target.value }))}
                placeholder="Minimum years of experience, qualifications, must-have skills..."
              />
            </label>
          </div>

          {formError && (
            <div
              style={{
                background: "var(--bad-soft)",
                color: "var(--bad)",
                borderRadius: 12,
                padding: "10px 12px",
                fontSize: "var(--fs-sm)",
                fontWeight: 600,
              }}
            >
              {formError}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              paddingTop: 6,
            }}
          >
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={form.is_public}
                onChange={(e) => setForm((f) => ({ ...f, is_public: e.target.checked }))}
                style={{ width: 16, height: 16, accentColor: "var(--act)" }}
              />
              Publish to external career portal
            </label>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={submitting}
              >
                {submitting
                  ? "Saving..."
                  : editingJob
                    ? "Save Changes"
                    : "Create Draft Job"}
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>
  );
}
