"use client";

import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Camera, Plus, Trash2, X } from "lucide-react";
import type {
  CandidateEducationEntry,
  CandidateWorkExperienceEntry,
  LanguageSkill,
} from "@/lib/api";
import { SearchableSelect } from "../SearchableSelect";

const LANGUAGE_OPTIONS = [
  "Khmer",
  "English",
  "Chinese (Mandarin)",
  "Japanese",
  "Korean",
  "French",
  "Thai",
  "Vietnamese",
];

const LANGUAGE_LEVELS = [
  { value: "Basic", label: "Basic", sub: "Elementary reading & greeting" },
  { value: "Conversational", label: "Conversational", sub: "Daily spoken communication" },
  { value: "Business", label: "Business", sub: "Meetings, email & reporting" },
  { value: "Fluent", label: "Fluent", sub: "Full professional working proficiency" },
  { value: "Native", label: "Native / Bilingual", sub: "Mother tongue fluency" },
];

const DEGREE_OPTIONS = [
  { value: "High School Diploma", label: "High School Diploma" },
  { value: "Associate Degree", label: "Associate Degree / Diploma" },
  { value: "Bachelor's Degree", label: "Bachelor's Degree" },
  { value: "Master's Degree", label: "Master's Degree" },
  { value: "Doctorate (PhD)", label: "Doctorate (PhD)" },
  { value: "Professional Certificate", label: "Professional Certificate" },
];

export type ProfileDrawerTab = "basic" | "skills" | "experience";

export interface CandidateProfileFormState {
  full_name: string;
  phone: string;
  location: string;
  current_position: string;
  current_company: string;
  experience_years: string;
  expected_salary: string;
  notice_period_days: string;
  bio: string;
  skills: string[];
  languages: LanguageSkill[];
  work_experience: CandidateWorkExperienceEntry[];
  education: CandidateEducationEntry[];
}

export interface CandidateProfileDrawerProps {
  open: boolean;
  profileTab: ProfileDrawerTab;
  savingProfile: boolean;
  profileError: string | null;
  profileForm: CandidateProfileFormState;
  skillDraft: string;
  avatarUrl?: string;
  displayName: string;
  initials: string;
  uploadingAvatar: boolean;
  setProfileTab: Dispatch<SetStateAction<ProfileDrawerTab>>;
  setProfileForm: Dispatch<SetStateAction<CandidateProfileFormState>>;
  setSkillDraft: Dispatch<SetStateAction<string>>;
  addSkillTag: (raw: string) => void;
  handleAvatarUpload: (file: File | undefined) => Promise<void>;
  handleAvatarRemove: () => Promise<void>;
  handleSaveProfile: (event: FormEvent) => Promise<void>;
  onClose: () => void;
}

export function CandidateProfileDrawer({
  open,
  profileTab,
  savingProfile,
  profileError,
  profileForm,
  skillDraft,
  avatarUrl,
  displayName,
  initials,
  uploadingAvatar,
  setProfileTab,
  setProfileForm,
  setSkillDraft,
  addSkillTag,
  handleAvatarUpload,
  handleAvatarRemove,
  handleSaveProfile,
  onClose,
}: CandidateProfileDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="layer"
      role="dialog"
      aria-modal="true"
      aria-label="Edit candidate profile"
    >
      <div className="scrim" onClick={() => !savingProfile && onClose()} />
      <aside className="drawer drawer--wide">
        <div className="drawer__head">
          <div>
            <h2>Edit Candidate Profile</h2>
            <p>Add your skills, language fluency, work experience, and education.</p>
          </div>
          <button
            type="button"
            className="ibtn ibtn--line"
            onClick={() => !savingProfile && onClose()}
            aria-label="Close profile editor"
          >
            <X size={16} />
          </button>
        </div>

        <form className="drawer__body" onSubmit={(e) => void handleSaveProfile(e)}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={profileTab === "basic" ? "btn btn--primary btn--sm" : "btn btn--sm"}
              onClick={() => setProfileTab("basic")}
            >
              Basic &amp; Bio
            </button>
            <button
              type="button"
              className={profileTab === "skills" ? "btn btn--primary btn--sm" : "btn btn--sm"}
              onClick={() => setProfileTab("skills")}
            >
              Skills &amp; Languages ({profileForm.skills.length + profileForm.languages.length})
            </button>
            <button
              type="button"
              className={profileTab === "experience" ? "btn btn--primary btn--sm" : "btn btn--sm"}
              onClick={() => setProfileTab("experience")}
            >
              Experience &amp; Education ({profileForm.work_experience.length + profileForm.education.length})
            </button>
          </div>

          {profileTab === "basic" && (
            <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  padding: 12,
                  borderRadius: 14,
                  background: "var(--well)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    className="av"
                    style={{
                      width: 48,
                      height: 48,
                      background: "var(--accent)",
                      color: "var(--on-accent)",
                    }}
                  >
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatarUrl} alt={displayName} />
                    ) : (
                      initials
                    )}
                  </span>
                  <div style={{ display: "grid", gap: 2 }}>
                    <b style={{ fontSize: "var(--fs-sm)" }}>Profile Photo</b>
                    <small className="muted">PNG, JPG, WEBP, or GIF · max 5 MB</small>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <label className="btn btn--sm" style={{ cursor: uploadingAvatar ? "wait" : "pointer" }}>
                    <Camera size={13} /> {uploadingAvatar ? "Uploading..." : avatarUrl ? "Change photo" : "Upload photo"}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
                      hidden
                      disabled={uploadingAvatar}
                      onChange={(e) => {
                        void handleAvatarUpload(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {avatarUrl && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={uploadingAvatar}
                      onClick={() => void handleAvatarRemove()}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Full Name *</span>
                  <input
                    className="input"
                    required
                    autoFocus
                    value={profileForm.full_name}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, full_name: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Phone Number</span>
                  <input
                    className="input"
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, phone: e.target.value }))
                    }
                    placeholder="+855 12 345 678"
                  />
                </label>
                <label className="field">
                  <span>City / Province</span>
                  <input
                    className="input"
                    value={profileForm.location}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, location: e.target.value }))
                    }
                    placeholder="Phnom Penh"
                  />
                </label>
                <label className="field">
                  <span>Current Position / Title</span>
                  <input
                    className="input"
                    value={profileForm.current_position}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, current_position: e.target.value }))
                    }
                    placeholder="e.g. Software Developer"
                  />
                </label>
                <label className="field">
                  <span>Current Company</span>
                  <input
                    className="input"
                    value={profileForm.current_company}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, current_company: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Total Experience (years)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={profileForm.experience_years}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, experience_years: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Expected Salary (USD / month)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={profileForm.expected_salary}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, expected_salary: e.target.value }))
                    }
                    placeholder="Optional"
                  />
                </label>
                <label className="field">
                  <span>Notice Period (days)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={profileForm.notice_period_days}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, notice_period_days: e.target.value }))
                    }
                  />
                </label>
                <label className="field" style={{ gridColumn: "1 / -1" }}>
                  <span>About Me / Career Summary</span>
                  <textarea
                    className="input"
                    rows={3}
                    value={profileForm.bio}
                    onChange={(e) =>
                      setProfileForm((curr) => ({ ...curr, bio: e.target.value }))
                    }
                    placeholder="Summarize your strengths, domain focus, and what role you are looking for..."
                  />
                </label>
              </div>
            </section>
          )}

          {profileTab === "skills" && (
            <div style={{ display: "grid", gap: 14 }}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div>
                  <b style={{ fontSize: "var(--fs-md)" }}>Skills &amp; Tools</b>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: "var(--fs-xs)" }}>
                    Type a skill and press Enter or click Add (you can also enter comma-separated items).
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="input"
                    value={skillDraft}
                    onChange={(e) => setSkillDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addSkillTag(skillDraft);
                      }
                    }}
                    placeholder="e.g. React, Python, Accounting, Customer Service"
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => addSkillTag(skillDraft)}
                    disabled={!skillDraft.trim()}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                {profileForm.skills.length === 0 ? (
                  <small className="muted">No skills added yet.</small>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {profileForm.skills.map((skill) => (
                      <span
                        key={skill}
                        className="pill pill--plain"
                        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                      >
                        {skill}
                        <button
                          type="button"
                          aria-label={`Remove ${skill}`}
                          onClick={() =>
                            setProfileForm((curr) => ({
                              ...curr,
                              skills: curr.skills.filter((s) => s !== skill),
                            }))
                          }
                          style={{
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            cursor: "pointer",
                            display: "inline-flex",
                            color: "inherit",
                          }}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <b style={{ fontSize: "var(--fs-md)" }}>Language Skills</b>
                    <p className="muted" style={{ margin: "2px 0 0", fontSize: "var(--fs-xs)" }}>
                      Add languages and your proficiency level.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setProfileForm((curr) => ({
                        ...curr,
                        languages: [
                          ...curr.languages,
                          { language: "English", level: "Conversational" },
                        ],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Language
                  </button>
                </div>

                {profileForm.languages.length === 0 ? (
                  <div
                    style={{
                      background: "var(--well)",
                      borderRadius: 12,
                      padding: "10px 12px",
                      fontSize: "var(--fs-xs)",
                    }}
                    className="muted"
                  >
                    No language added yet. Click &ldquo;Add Language&rdquo; to add Khmer, English, Chinese, etc.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 8 }}>
                    {profileForm.languages.map((item, idx) => (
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
                            setProfileForm((curr) => ({
                              ...curr,
                              languages: curr.languages.map((ls, i) =>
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
                            setProfileForm((curr) => ({
                              ...curr,
                              languages: curr.languages.map((ls, i) =>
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
                            setProfileForm((curr) => ({
                              ...curr,
                              languages: curr.languages.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={14} strokeWidth={1.8} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {profileTab === "experience" && (
            <div style={{ display: "grid", gap: 14 }}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <b style={{ fontSize: "var(--fs-md)" }}>Working Experience</b>
                    <p className="muted" style={{ margin: "2px 0 0", fontSize: "var(--fs-xs)" }}>
                      List past or current positions, internships, and responsibilities.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setProfileForm((curr) => ({
                        ...curr,
                        work_experience: [
                          ...curr.work_experience,
                          { role: "", company: "", period: "", summary: "" },
                        ],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Experience
                  </button>
                </div>

                {profileForm.work_experience.length === 0 ? (
                  <div
                    style={{
                      background: "var(--well)",
                      borderRadius: 12,
                      padding: "10px 12px",
                      fontSize: "var(--fs-xs)",
                    }}
                    className="muted"
                  >
                    No experience entries yet. Click &ldquo;Add Experience&rdquo; to add a role.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {profileForm.work_experience.map((exp, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: 12,
                          borderRadius: 14,
                          border: "1px solid var(--line)",
                          display: "grid",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <small className="muted" style={{ fontWeight: 700 }}>
                            Experience #{idx + 1}
                          </small>
                          <button
                            type="button"
                            className="ibtn ibtn--line ibtn--sm"
                            style={{ color: "var(--bad)" }}
                            aria-label={`Remove experience ${idx + 1}`}
                            onClick={() =>
                              setProfileForm((curr) => ({
                                ...curr,
                                work_experience: curr.work_experience.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="form-grid">
                          <label className="field">
                            <span>Job Title / Role</span>
                            <input
                              className="input"
                              value={exp.role}
                              placeholder="e.g. Junior Software Developer"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  work_experience: curr.work_experience.map((item, i) =>
                                    i === idx ? { ...item, role: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Company / Organization</span>
                            <input
                              className="input"
                              value={exp.company}
                              placeholder="e.g. Mekong Digital"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  work_experience: curr.work_experience.map((item, i) =>
                                    i === idx ? { ...item, company: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className="field" style={{ gridColumn: "1 / -1" }}>
                            <span>Period / Duration</span>
                            <input
                              className="input"
                              value={exp.period}
                              placeholder="e.g. Jan 2024 – Present"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  work_experience: curr.work_experience.map((item, i) =>
                                    i === idx ? { ...item, period: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className="field" style={{ gridColumn: "1 / -1" }}>
                            <span>Responsibilities &amp; Achievements</span>
                            <textarea
                              className="input"
                              rows={2}
                              value={exp.summary || ""}
                              placeholder="Key technologies used, accomplishments, or daily work..."
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  work_experience: curr.work_experience.map((item, i) =>
                                    i === idx ? { ...item, summary: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <b style={{ fontSize: "var(--fs-md)" }}>Education</b>
                    <p className="muted" style={{ margin: "2px 0 0", fontSize: "var(--fs-xs)" }}>
                      Add your university degree, major, and graduation year.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setProfileForm((curr) => ({
                        ...curr,
                        education: [
                          ...curr.education,
                          { school: "", degree: "Bachelor's Degree", field: "", year: "" },
                        ],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Education
                  </button>
                </div>

                {profileForm.education.length === 0 ? (
                  <div
                    style={{
                      background: "var(--well)",
                      borderRadius: 12,
                      padding: "10px 12px",
                      fontSize: "var(--fs-xs)",
                    }}
                    className="muted"
                  >
                    No education entries yet. Click &ldquo;Add Education&rdquo; to add one.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {profileForm.education.map((ed, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: 12,
                          borderRadius: 14,
                          border: "1px solid var(--line)",
                          display: "grid",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <small className="muted" style={{ fontWeight: 700 }}>
                            Education #{idx + 1}
                          </small>
                          <button
                            type="button"
                            className="ibtn ibtn--line ibtn--sm"
                            style={{ color: "var(--bad)" }}
                            aria-label={`Remove education ${idx + 1}`}
                            onClick={() =>
                              setProfileForm((curr) => ({
                                ...curr,
                                education: curr.education.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="form-grid">
                          <label className="field">
                            <span>School / University</span>
                            <input
                              className="input"
                              value={ed.school}
                              placeholder="e.g. Royal University of Phnom Penh"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  education: curr.education.map((item, i) =>
                                    i === idx ? { ...item, school: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                          <div className="field">
                            <span>Degree</span>
                            <SearchableSelect
                              ariaLabel={`Degree ${idx + 1}`}
                              searchPlaceholder="Choose degree..."
                              value={ed.degree}
                              onChange={(val) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  education: curr.education.map((item, i) =>
                                    i === idx ? { ...item, degree: val } : item
                                  ),
                                }))
                              }
                              options={DEGREE_OPTIONS}
                            />
                          </div>
                          <label className="field">
                            <span>Field of Study / Major</span>
                            <input
                              className="input"
                              value={ed.field}
                              placeholder="e.g. Computer Science"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  education: curr.education.map((item, i) =>
                                    i === idx ? { ...item, field: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Graduation Year</span>
                            <input
                              className="input"
                              value={ed.year || ""}
                              placeholder="e.g. 2025"
                              onChange={(e) =>
                                setProfileForm((curr) => ({
                                  ...curr,
                                  education: curr.education.map((item, i) =>
                                    i === idx ? { ...item, year: e.target.value } : item
                                  ),
                                }))
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {profileError && (
            <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>
              {profileError}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={savingProfile}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={savingProfile}
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
