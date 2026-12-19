"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock3,
  DollarSign,
  Download,
  FileText,
  Globe,
  GraduationCap,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  UploadCloud,
  UserCheck,
  UserRound,
} from "lucide-react";
import {
  AuthUser,
  CandidateDocumentItem,
  CandidateItem,
  CandidatePayload,
  CandidatePortalApplication,
  CandidatePortalJob,
  InterviewItem,
  downloadCandidateDocument,
  fetchCandidateApplications,
  fetchCandidateInterviews,
  fetchCandidateJobs,
  fetchCandidatePortalDocuments,
  fetchCandidatePortalProfile,
  removeUserAvatar,
  updateCandidatePortalProfile,
  uploadCandidatePortalDocument,
  uploadUserAvatar,
} from "@/lib/api";
import {
  formatPublicLocation,
  formatSalaryBand,
  getDepartmentTone,
  getJobRouteRef,
  splitJdAndJr,
} from "@/lib/jobHelpers";
import { JobIcon } from "./JobIcon";
import { PublicApplyModal } from "./PublicApplyModal";
import {
  CandidateProfileDrawer,
  type CandidateProfileFormState,
  type ProfileDrawerTab,
} from "./portal/CandidateProfileDrawer";
import { useSession } from "./SessionContext";

function initialsForName(name?: string | null) {
  const parts = (name || "Candidate")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function stagePillClass(stage: string) {
  if (["offered", "accepted", "placed"].includes(stage)) return "pill pill--good";
  if (["shortlisted", "submitted", "interviewing", "screening"].includes(stage)) {
    return "pill pill--info";
  }
  if (["rejected", "withdrawn", "offer_declined", "no_show"].includes(stage)) {
    return "pill pill--warn";
  }
  return "pill pill--plain";
}

function formatStageLabel(stage: string) {
  return stage
    .split("_")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export function CandidatePortalView({ user }: { user: AuthUser }) {
  const { setUser, showToast } = useSession();
  const [profile, setProfile] = useState<CandidateItem | null>(null);
  const [jobs, setJobs] = useState<CandidatePortalJob[]>([]);
  const [applications, setApplications] = useState<CandidatePortalApplication[]>([]);
  const [interviews, setInterviews] = useState<InterviewItem[]>([]);
  const [documents, setDocuments] = useState<CandidateDocumentItem[]>([]);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cvSuccess, setCvSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [applyTarget, setApplyTarget] = useState<CandidatePortalJob | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [profileTab, setProfileTab] = useState<ProfileDrawerTab>("basic");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [skillDraft, setSkillDraft] = useState("");
  const [profileForm, setProfileForm] = useState<CandidateProfileFormState>({
    full_name: user.full_name || "",
    phone: "",
    location: "",
    current_position: "",
    current_company: "",
    experience_years: "0",
    expected_salary: "",
    notice_period_days: "0",
    bio: "",
    skills: [],
    languages: [],
    work_experience: [],
    education: [],
  });

  const appliedJobIds = new Set(applications.map((application) => application.job_id));

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileRes, jobsResult, applicationsResult, interviewsResult, docsResult] =
        await Promise.all([
          fetchCandidatePortalProfile().catch(() => null),
          fetchCandidateJobs(),
          fetchCandidateApplications(),
          fetchCandidateInterviews().catch(() => ({ items: [] })),
          fetchCandidatePortalDocuments().catch(() => ({ items: [] })),
        ]);
      setProfile(profileRes);
      setJobs(jobsResult.items || []);
      setApplications(applicationsResult.items || []);
      setInterviews(interviewsResult.items || []);
      setDocuments(docsResult.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load candidate portal data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadPortal);
  }, [loadPortal]);

  const openProfileEditor = (initialTab: ProfileDrawerTab = "basic") => {
    const rawWork = Array.isArray(profile?.preferences?.work_experience)
      ? profile.preferences.work_experience
      : [];
    const rawEdu = Array.isArray(profile?.education) ? profile.education : [];
    const rawLangs = Array.isArray(profile?.languages) ? profile.languages : [];

    setProfileForm({
      full_name: profile?.full_name || user.full_name || "",
      phone: profile?.phone || "",
      location: profile?.location || "",
      current_position: profile?.current_position || "",
      current_company: profile?.current_company || "",
      experience_years: String(profile?.experience_years ?? 0),
      expected_salary:
        profile?.expected_salary !== null && profile?.expected_salary !== undefined
          ? String(profile.expected_salary)
          : "",
      notice_period_days: String(profile?.notice_period_days ?? 0),
      bio: typeof profile?.preferences?.bio === "string" ? profile.preferences.bio : "",
      skills: [...(profile?.skills || [])],
      languages: rawLangs.map((ls) => ({
        language: ls.language || "English",
        level: ls.level || "Conversational",
      })),
      work_experience: rawWork.map((w) => ({
        role: w.role || "",
        company: w.company || "",
        period: w.period || "",
        summary: w.summary || "",
      })),
      education: rawEdu.map((ed) => ({
        school: ed.school || "",
        degree: ed.degree || "Bachelor's Degree",
        field: ed.field || "",
        year: ed.year || "",
      })),
    });
    setSkillDraft("");
    setProfileTab(initialTab);
    setProfileError(null);
    setProfileDrawerOpen(true);
  };

  const addSkillTag = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    setProfileForm((curr) => {
      const seen = new Set(curr.skills.map((s) => s.toLowerCase()));
      const next = [...curr.skills];
      for (const item of parts) {
        if (!seen.has(item.toLowerCase())) {
          seen.add(item.toLowerCase());
          next.push(item);
        }
      }
      return { ...curr, skills: next };
    });
    setSkillDraft("");
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = profileForm.full_name.trim();
    if (cleanName.length < 2) {
      setProfileTab("basic");
      setProfileError("Full name must be at least 2 characters.");
      return;
    }

    const pendingSkills = skillDraft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedSkills = [...profileForm.skills];
    const seen = new Set(mergedSkills.map((s) => s.toLowerCase()));
    for (const s of pendingSkills) {
      if (!seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        mergedSkills.push(s);
      }
    }

    const cleanedLanguages = profileForm.languages
      .filter((ls) => ls.language.trim())
      .map((ls) => ({ language: ls.language.trim(), level: ls.level.trim() || "Conversational" }));

    const cleanedWork = profileForm.work_experience
      .filter((w) => w.role.trim() || w.company.trim())
      .map((w) => ({
        role: w.role.trim(),
        company: w.company.trim(),
        period: w.period.trim(),
        summary: (w.summary || "").trim(),
      }));

    const cleanedEducation = profileForm.education
      .filter((ed) => ed.school.trim() || ed.field.trim())
      .map((ed) => ({
        school: ed.school.trim(),
        degree: ed.degree.trim() || "Bachelor's Degree",
        field: ed.field.trim(),
        year: (ed.year || "").trim(),
      }));

    const nextPreferences = {
      ...(profile?.preferences || {}),
      bio: profileForm.bio.trim(),
      work_experience: cleanedWork,
    };

    const payload: Partial<CandidatePayload> = {
      full_name: cleanName,
      phone: profileForm.phone.trim(),
      location: profileForm.location.trim(),
      current_position: profileForm.current_position.trim(),
      current_company: profileForm.current_company.trim(),
      experience_years: Math.max(0, Number(profileForm.experience_years) || 0),
      notice_period_days: Math.max(0, Number(profileForm.notice_period_days) || 0),
      expected_salary: profileForm.expected_salary.trim()
        ? Math.max(0, Number(profileForm.expected_salary) || 0)
        : null,
      skills: mergedSkills,
      languages: cleanedLanguages,
      education: cleanedEducation,
      preferences: nextPreferences,
    };

    setSavingProfile(true);
    setProfileError(null);
    try {
      const updated = await updateCandidatePortalProfile(payload);
      setProfile(updated);
      setUser((prev) => (prev ? { ...prev, full_name: updated.full_name } : prev));
      setSkillDraft("");
      setProfileDrawerOpen(false);
      showToast("Candidate profile updated");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not update profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCvUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingCv(true);
    setError(null);
    setCvSuccess(null);
    try {
      const doc = await uploadCandidatePortalDocument(file, "cv");
      setDocuments((current) => [doc, ...current]);
      setCvSuccess(`Uploaded "${doc.filename}". It will automatically attach when you apply!`);
      showToast(`Uploaded ${doc.filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload CV");
    } finally {
      setUploadingCv(false);
    }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const res = await uploadUserAvatar(file);
      setProfile((curr) => (curr ? { ...curr, avatar_url: res.avatar_url } : curr));
      setUser(res.user);
      showToast("Profile photo updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload profile photo");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAvatarRemove = async () => {
    setUploadingAvatar(true);
    setError(null);
    try {
      const res = await removeUserAvatar();
      setProfile((curr) => (curr ? { ...curr, avatar_url: "" } : curr));
      setUser(res.user);
      showToast("Profile photo removed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove profile photo");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const latestCv = documents.find((doc) => doc.doc_type === "cv") ?? documents[0];
  const displayName = profile?.full_name || user.full_name;
  const displayEmail = profile?.email || user.email;
  const avatarUrl = profile?.avatar_url || user.avatar_url || "";
  const displaySkills = profile?.skills || [];
  const displayLanguages = Array.isArray(profile?.languages) ? profile.languages : [];
  const displayWork = Array.isArray(profile?.preferences?.work_experience)
    ? profile.preferences.work_experience
    : [];
  const displayEducation = Array.isArray(profile?.education) ? profile.education : [];
  const displayBio = typeof profile?.preferences?.bio === "string" ? profile.preferences.bio : "";

  return (
    <div className="pub-wrap">
      {/* Hero Candidate Identity & Live Metrics */}
      <section className="pub-hero">
        <div className="pub-hero__main">
          <div style={{ display: "grid", gap: 16 }}>
            <div className="pub-hero__eyebrow">
              <span className="pill pill--good">
                <UserCheck size={13} /> Candidate Portal
              </span>
              {profile?.code && <span className="pill pill--plain">{profile.code}</span>}
              {latestCv ? (
                <span className="pill pill--good">
                  <CheckCircle2 size={13} /> CV Ready
                </span>
              ) : (
                <span className="pill pill--warn">CV Needed</span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <label
                title={uploadingAvatar ? "Uploading photo..." : "Upload profile photo"}
                style={{
                  position: "relative",
                  width: 68,
                  height: 68,
                  borderRadius: 20,
                  cursor: uploadingAvatar ? "wait" : "pointer",
                  flexShrink: 0,
                  display: "block",
                }}
              >
                <span
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: 20,
                    display: "grid",
                    placeItems: "center",
                    background: "var(--accent)",
                    color: "var(--on-accent)",
                    font: "700 22px/1 var(--font-head)",
                    letterSpacing: "-0.02em",
                    overflow: "hidden",
                    boxShadow: "var(--shadow)",
                  }}
                >
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : (
                    initialsForName(displayName)
                  )}
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    right: -4,
                    bottom: -4,
                    width: 24,
                    height: 24,
                    borderRadius: 99,
                    display: "grid",
                    placeItems: "center",
                    background: "var(--ink)",
                    color: "var(--card)",
                    border: "2px solid var(--card)",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
                  }}
                >
                  <Camera size={12} />
                </span>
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

              <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                <h1
                  style={{
                    margin: 0,
                    font: "600 clamp(26px, 3vw, 38px)/1.08 var(--font-head)",
                    letterSpacing: "-0.025em",
                  }}
                >
                  {displayName}
                </h1>
                <p className="muted" style={{ margin: 0, fontSize: "var(--fs-md)" }}>
                  {profile?.current_position
                    ? `${profile.current_position}${profile.current_company ? ` · ${profile.current_company}` : ""}`
                    : "Complete your profile so recruiters match you faster to open roles."}
                </p>
              </div>
            </div>

            <div
              className="pub-job-card__meta"
              style={{ display: "flex", flexWrap: "wrap", gap: 14, paddingTop: 2 }}
            >
              <span>
                <Mail size={14} strokeWidth={1.8} /> {displayEmail}
              </span>
              {profile?.phone && (
                <span>
                  <Phone size={14} strokeWidth={1.8} /> {profile.phone}
                </span>
              )}
              {profile?.location && (
                <span>
                  <MapPin size={14} strokeWidth={1.8} /> {profile.location}
                </span>
              )}
              <span>
                <Briefcase size={14} strokeWidth={1.8} /> {profile?.experience_years ?? 0}+ yrs experience
              </span>
            </div>

            {(displaySkills.length > 0 || displayLanguages.length > 0) && (
              <div className="pub-skills">
                {displaySkills.slice(0, 6).map((skill) => (
                  <span key={skill} className="pub-skill">
                    {skill}
                  </span>
                ))}
                {displayLanguages.slice(0, 4).map((ls, idx) => (
                  <span
                    key={`${ls.language}-${idx}`}
                    className="pill pill--info"
                    style={{ fontSize: 12 }}
                  >
                    <Globe size={11} /> {ls.language} · {ls.level}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button type="button" className="btn btn--primary" onClick={() => openProfileEditor("basic")}>
              <Pencil size={14} /> Edit Profile
            </button>
            <button type="button" className="btn" onClick={() => openProfileEditor("skills")}>
              <Sparkles size={14} /> Skills &amp; Languages
            </button>
            <button type="button" className="btn" onClick={() => openProfileEditor("experience")}>
              <Briefcase size={14} /> Work Experience
            </button>
            <Link href="/jobs" className="btn">
              <JobIcon size={14} /> Browse Public Jobs
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => void loadPortal()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} />
              Refresh
            </button>
          </div>
        </div>

        <aside className="card pub-hero__aside" style={{ padding: 22 }}>
          <div style={{ display: "grid", gap: 6 }}>
            <span className="pill pill--info" style={{ width: "fit-content" }}>
              <Sparkles size={13} /> Career Pulse
            </span>
            <h2 style={{ margin: 0, font: "600 var(--fs-lg)/1.2 var(--font-head)" }}>
              Your Application Activity
            </h2>
            <p className="muted" style={{ margin: 0, fontSize: "var(--fs-xs)" }}>
              Live status synced with our recruitment pipeline and interviews.
            </p>
          </div>

          <div className="pub-pulse-grid">
            <div className="pub-pulse-tile">
              <b>{applications.length}</b>
              <small>Submitted applications</small>
            </div>
            <div className="pub-pulse-tile">
              <b>{interviews.length}</b>
              <small>Scheduled interviews</small>
            </div>
            <div className="pub-pulse-tile">
              <b>{jobs.length}</b>
              <small>Open public roles</small>
            </div>
            <div className="pub-pulse-tile">
              <b style={{ fontSize: "var(--fs-md)" }}>
                {latestCv ? "Attached" : "Missing"}
              </b>
              <small title={latestCv ? latestCv.filename : undefined}>
                {latestCv ? latestCv.filename : "Upload CV below"}
              </small>
            </div>
          </div>
        </aside>
      </section>

      {error && (
        <div
          role="alert"
          style={{
            color: "var(--bad)",
            background: "var(--bad-soft)",
            borderRadius: 14,
            padding: "12px 16px",
          }}
        >
          {error}
        </div>
      )}

      {/* 2-Column Main Portal Content */}
      <div className="pub-detail-grid">
        {/* Left Primary Column: Career Profile + Applications Tracker + Open Roles */}
        <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
          {/* Resume / Career Profile Card */}
          <section className="card" style={{ padding: 22, display: "grid", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ margin: 0, font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  Skills, Languages &amp; Experience
                </h2>
                <small className="muted">
                  Build your career profile so hiring teams immediately see your qualifications.
                </small>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => openProfileEditor("experience")}
              >
                <Pencil size={13} /> Edit All
              </button>
            </div>

            {displayBio && (
              <p
                style={{
                  margin: 0,
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "var(--well)",
                  fontSize: "var(--fs-sm)",
                  lineHeight: 1.55,
                }}
              >
                {displayBio}
              </p>
            )}

            {/* Skills & Languages Grid */}
            <div className="form-grid">
              <div
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  display: "grid",
                  gap: 10,
                  alignContent: "start",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <b style={{ fontSize: "var(--fs-sm)" }}>Core Skills</b>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => openProfileEditor("skills")}
                  >
                    <Plus size={12} /> {displaySkills.length ? "Edit" : "Add"}
                  </button>
                </div>
                {displaySkills.length === 0 ? (
                  <small className="muted">No technical or soft skills listed yet.</small>
                ) : (
                  <div className="pub-skills">
                    {displaySkills.map((skill) => (
                      <span key={skill} className="pub-skill">
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  display: "grid",
                  gap: 10,
                  alignContent: "start",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <b style={{ fontSize: "var(--fs-sm)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Globe size={14} /> Language Skills
                  </b>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => openProfileEditor("skills")}
                  >
                    <Plus size={12} /> {displayLanguages.length ? "Edit" : "Add"}
                  </button>
                </div>
                {displayLanguages.length === 0 ? (
                  <small className="muted">No languages added yet (e.g. Khmer, English).</small>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {displayLanguages.map((ls, idx) => (
                      <span key={`${ls.language}-${idx}`} className="pill pill--info">
                        <b>{ls.language}</b> · {ls.level}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Working Experience Timeline */}
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <b style={{ fontSize: "var(--fs-sm)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Briefcase size={14} /> Working Experience
                </b>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => openProfileEditor("experience")}
                >
                  <Plus size={12} /> Add Experience
                </button>
              </div>
              {displayWork.length === 0 ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "var(--well)",
                    fontSize: "var(--fs-xs)",
                  }}
                  className="muted"
                >
                  No work history added yet. Add your past roles, internships, or projects.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {displayWork.map((exp, idx) => (
                    <div
                      key={`${exp.company}-${idx}`}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 14,
                        border: "1px solid var(--line)",
                        display: "grid",
                        gap: 4,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <b>{exp.role || "Role"}</b>
                        {exp.period && <span className="pill pill--plain">{exp.period}</span>}
                      </div>
                      {exp.company && (
                        <small className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
                          <Building2 size={12} /> {exp.company}
                        </small>
                      )}
                      {exp.summary && (
                        <p className="muted" style={{ margin: "4px 0 0", fontSize: "var(--fs-xs)", lineHeight: 1.5, whiteSpace: "pre-line" }}>
                          {exp.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Education List */}
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <b style={{ fontSize: "var(--fs-sm)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <GraduationCap size={14} /> Education
                </b>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => openProfileEditor("experience")}
                >
                  <Plus size={12} /> Add Education
                </button>
              </div>
              {displayEducation.length === 0 ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "var(--well)",
                    fontSize: "var(--fs-xs)",
                  }}
                  className="muted"
                >
                  No education listed yet. Add your university degree or certifications.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {displayEducation.map((ed, idx) => (
                    <div
                      key={`${ed.school}-${idx}`}
                      style={{
                        padding: "10px 14px",
                        borderRadius: 12,
                        border: "1px solid var(--line)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "grid", gap: 2 }}>
                        <b style={{ fontSize: "var(--fs-sm)" }}>
                          {ed.degree}{ed.field ? ` in ${ed.field}` : ""}
                        </b>
                        <small className="muted">{ed.school}</small>
                      </div>
                      {ed.year && <span className="pill pill--plain">{ed.year}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Applications Tracker */}
          <section className="card" style={{ padding: 22, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  My Applications
                </h2>
                <small className="muted">
                  Track every stage update from initial submission to offer.
                </small>
              </div>
              <span className="badge">{applications.length}</span>
            </div>

            {applications.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  borderRadius: 14,
                  background: "var(--well)",
                  display: "grid",
                  justifyItems: "start",
                  gap: 10,
                }}
              >
                <span className="muted" style={{ fontSize: "var(--fs-sm)" }}>
                  You haven’t applied to any roles yet. Browse open roles below or visit the jobs board.
                </span>
                <Link href="/jobs" className="btn btn--primary btn--sm">
                  Explore Open Positions
                </Link>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {applications.map((application) => {
                  const latestHistory =
                    application.history?.[application.history.length - 1];
                  return (
                    <article
                      key={application.id}
                      style={{
                        border: "1px solid var(--line)",
                        borderRadius: 16,
                        padding: 16,
                        display: "grid",
                        gap: 8,
                        background: "var(--card)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "grid", gap: 2 }}>
                          <Link
                            href={`/jobs/${application.job_uuid || application.job_id}`}
                            style={{
                              font: "600 var(--fs-md)/1.25 var(--font-head)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            {application.job_title || `Job #${application.job_id}`}
                            <ArrowUpRight size={14} />
                          </Link>
                          <small className="muted">
                            Application #{application.id} · Applied{" "}
                            {new Date(application.created_at).toLocaleDateString()}
                          </small>
                        </div>

                        <span className={stagePillClass(application.stage)}>
                          {formatStageLabel(application.stage)}
                        </span>
                      </div>

                      {latestHistory && (
                        <small
                          className="muted"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <Clock3 size={12} />
                          {latestHistory.from_stage
                            ? `${formatStageLabel(latestHistory.from_stage)} → ${formatStageLabel(latestHistory.to_stage)}`
                            : `Submitted as ${formatStageLabel(latestHistory.to_stage)}`}{" "}
                          · {new Date(latestHistory.created_at).toLocaleDateString()}
                        </small>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card" style={{ padding: 22, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ margin: 0, font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  Open Roles for You
                </h2>
                <small className="muted">
                  Apply directly with your uploaded CV and optional cover note.
                </small>
              </div>
              <Link href="/jobs" className="btn btn--sm">
                View All <ArrowUpRight size={14} />
              </Link>
            </div>

            {loading && jobs.length === 0 ? (
              <p className="muted">Loading public jobs...</p>
            ) : jobs.length === 0 ? (
              <p className="muted">There are no public openings right now.</p>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {jobs.map((job) => {
                  const applied = appliedJobIds.has(job.id);
                  const jobContent = splitJdAndJr(job.description || "");
                  const deptTone = getDepartmentTone(job.department || "");
                  return (
                    <article
                      key={job.id}
                      style={{
                        border: "1px solid var(--line)",
                        borderRadius: 16,
                        padding: 16,
                        display: "grid",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "start",
                          justifyContent: "space-between",
                          gap: 14,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
                          <span
                            className="career-icon"
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 12,
                              background: deptTone.bg,
                              color: deptTone.fg,
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          >
                            <JobIcon size={17} />
                          </span>
                          <div style={{ display: "grid", gap: 4 }}>
                            <Link
                              href={`/jobs/${getJobRouteRef(job)}`}
                              style={{ font: "600 var(--fs-lg)/1.2 var(--font-head)" }}
                            >
                              {job.title}
                            </Link>
                            <div
                              className="muted"
                              style={{
                                display: "flex",
                                gap: 10,
                                flexWrap: "wrap",
                                fontSize: "var(--fs-xs)",
                              }}
                            >
                              <span>{job.department || "General"}</span>
                              <span>·</span>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <MapPin size={12} /> {formatPublicLocation(job)}
                              </span>
                              <span>·</span>
                              <span>{formatSalaryBand(job.salary_min, job.salary_max, job.currency)}</span>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <Link href={`/jobs/${getJobRouteRef(job)}`} className="btn btn--sm">
                            Details
                          </Link>
                          <button
                            type="button"
                            className={applied ? "btn btn--sm" : "btn btn--primary btn--sm"}
                            disabled={applied}
                            onClick={() => setApplyTarget(job)}
                          >
                            {applied ? (
                              <>
                                <CheckCircle2 size={14} /> Applied
                              </>
                            ) : (
                              <>
                                <Send size={13} /> Apply Now
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {jobContent.description && (
                        <p
                          className="muted"
                          style={{
                            margin: 0,
                            fontSize: "var(--fs-sm)",
                            lineHeight: 1.5,
                          }}
                        >
                          {jobContent.description}
                        </p>
                      )}

                      {job.required_skills?.length > 0 && (
                        <div className="pub-skills">
                          {job.required_skills.map((skill) => (
                            <span key={skill} className="pub-skill">
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Sidebar: Profile Details, CV Upload & Download, Interviews */}
        <aside className="pub-detail-sticky">
          {/* Candidate Details Card */}
          <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h2 style={{ margin: 0, font: "600 var(--fs-lg)/1.2 var(--font-head)" }}>
                Profile Snapshot
              </h2>
              <button type="button" className="btn btn--sm" onClick={() => openProfileEditor("basic")}>
                <Pencil size={12} /> Edit
              </button>
            </div>

            <div className="pub-pulse-grid">
              <div className="pub-pulse-tile">
                <b style={{ fontSize: "var(--fs-md)" }}>
                  {profile?.expected_salary != null
                    ? `$${profile.expected_salary.toLocaleString()}`
                    : "Flexible"}
                </b>
                <small style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <DollarSign size={11} /> Expected Salary
                </small>
              </div>
              <div className="pub-pulse-tile">
                <b style={{ fontSize: "var(--fs-md)" }}>
                  {profile?.notice_period_days ? `${profile.notice_period_days} days` : "Immediate"}
                </b>
                <small style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Clock3 size={11} /> Notice Period
                </small>
              </div>
              <div className="pub-pulse-tile">
                <b style={{ fontSize: "var(--fs-md)" }}>{displaySkills.length}</b>
                <small>Skills listed</small>
              </div>
              <div className="pub-pulse-tile">
                <b style={{ fontSize: "var(--fs-md)" }}>{displayLanguages.length}</b>
                <small>Languages</small>
              </div>
            </div>
          </section>

          {/* My CV / Resume Card */}
          <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0, font: "600 var(--fs-lg)/1.2 var(--font-head)" }}>
                My CV / Resume
              </h2>
              {latestCv && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() =>
                    void downloadCandidateDocument(
                      `/portal/candidate/documents/${latestCv.id}/download`,
                      latestCv.filename || "cv.pdf"
                    ).catch((err) => setError(err instanceof Error ? err.message : "Could not download CV"))
                  }
                >
                  <Download size={13} /> Download CV
                </button>
              )}
            </div>

            {latestCv && (
              <span
                className="pill pill--good"
                title={latestCv.filename}
                style={{
                  maxWidth: "100%",
                  overflow: "hidden",
                }}
              >
                <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {latestCv.filename}
                </span>
              </span>
            )}

            <label
              className={`client-upload-card${uploadingCv ? " is-uploading" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void handleCvUpload(event.dataTransfer.files?.[0]);
              }}
            >
              <input
                className="client-upload-card__input"
                type="file"
                accept=".pdf,.doc,.docx,application/pdf"
                disabled={uploadingCv}
                onChange={(event) => {
                  void handleCvUpload(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <span className="client-upload-card__icon">
                <FileText size={20} />
              </span>
              <span className="client-upload-card__copy">
                <b>
                  {uploadingCv
                    ? "Uploading CV..."
                    : latestCv
                      ? "Replace CV file"
                      : "Upload your CV (PDF, DOC, DOCX)"}
                </b>
                <small>
                  {latestCv ? "Click or drop new PDF/DOCX anytime" : "Max 15 MB · sent with applications"}
                </small>
              </span>
              {uploadingCv ? (
                <span className="client-upload-card__spinner" />
              ) : (
                <UploadCloud className="client-upload-card__action" size={20} />
              )}
            </label>

            {cvSuccess && (
              <div role="status" style={{ color: "var(--good)", fontSize: "var(--fs-xs)", fontWeight: 600 }}>
                {cvSuccess}
              </div>
            )}
          </section>

          {/* My Interviews Card */}
          <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h2 style={{ margin: 0, font: "600 var(--fs-lg)/1.2 var(--font-head)" }}>
                My Interviews
              </h2>
              <span className="badge">{interviews.length}</span>
            </div>

            {interviews.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: "var(--fs-sm)" }}>
                Scheduled interviews and your assigned contact person will appear here.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {interviews.map((iv) => (
                  <div
                    key={iv.id}
                    style={{
                      display: "grid",
                      gap: 6,
                      padding: "12px 14px",
                      borderRadius: 12,
                      background: "var(--well)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <b style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--fs-sm)" }}>
                        <Calendar size={14} /> {new Date(iv.scheduled_at).toLocaleString()}
                      </b>
                      <span className="pill pill--info">
                        {iv.round_name} · {iv.interview_type}
                      </span>
                    </div>
                    {iv.location_or_link && (
                      <small className="muted">{iv.location_or_link}</small>
                    )}
                    {iv.contact_name && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: "var(--fs-xs)", paddingTop: 4 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <UserRound size={12} />
                          <b>{iv.contact_name}</b>
                          {iv.contact_position ? ` (${iv.contact_position})` : ""}
                        </span>
                        {iv.contact_phone && (
                          <a href={`tel:${iv.contact_phone}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Phone size={12} /> {iv.contact_phone}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      <CandidateProfileDrawer
        open={profileDrawerOpen}
        profileTab={profileTab}
        savingProfile={savingProfile}
        profileError={profileError}
        profileForm={profileForm}
        skillDraft={skillDraft}
        avatarUrl={avatarUrl}
        displayName={displayName}
        initials={initialsForName(displayName)}
        uploadingAvatar={uploadingAvatar}
        setProfileTab={setProfileTab}
        setProfileForm={setProfileForm}
        setSkillDraft={setSkillDraft}
        addSkillTag={addSkillTag}
        handleAvatarUpload={handleAvatarUpload}
        handleAvatarRemove={handleAvatarRemove}
        handleSaveProfile={handleSaveProfile}
        onClose={() => setProfileDrawerOpen(false)}
      />

      {applyTarget && (
        <PublicApplyModal
          key={applyTarget.id}
          job={applyTarget}
          onClose={() => setApplyTarget(null)}
          onApplied={() => {
            void loadPortal();
          }}
        />
      )}
    </div>
  );
}
