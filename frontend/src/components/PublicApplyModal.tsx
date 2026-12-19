"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  MapPin,
  Send,
  UploadCloud,
  UserCheck,
  X,
} from "lucide-react";
import {
  CandidateDocumentItem,
  PublicJobItem,
  applyToCandidateJob,
  fetchCandidatePortalDocuments,
  submitPublicJobApplication,
  uploadCandidatePortalDocument,
} from "@/lib/api";
import { formatPublicLocation, formatSalaryBand } from "@/lib/jobHelpers";
import { useModalA11y } from "@/lib/useModalA11y";
import { useSession } from "./SessionContext";
import { usePublicLanguage } from "./usePublicLanguage";

type ApplyMode = "new" | "returning";

export function PublicApplyModal({
  job,
  onClose,
  onApplied,
}: {
  job: PublicJobItem | null;
  onClose: () => void;
  onApplied: (jobId: number, appliedUserId?: number) => void;
}) {
  const { user, setUser, showToast } = useSession();
  const { t } = usePublicLanguage();
  const isCandidateSignedIn = user?.portal_type === "candidate";

  const [mode, setMode] = useState<ApplyMode>("new");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [location, setLocation] = useState("");
  const [currentPosition, setCurrentPosition] = useState("");
  const [experienceYears, setExperienceYears] = useState("0");
  const [skillsText, setSkillsText] = useState("");
  const [notes, setNotes] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);

  const [savedCv, setSavedCv] = useState<CandidateDocumentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    applicationId: number;
    cvFilename?: string | null;
  } | null>(null);

  const drawerRef = useModalA11y(Boolean(job), onClose, { escapeDisabled: submitting });

  useEffect(() => {
    if (!job || !isCandidateSignedIn) return;
    let active = true;
    fetchCandidatePortalDocuments()
      .then((res) => {
        if (!active) return;
        const docs = res.items || [];
        const cv = docs.find((d) => d.doc_type === "cv") ?? docs[0] ?? null;
        setSavedCv(cv);
      })
      .catch(() => {
        if (active) setSavedCv(null);
      });
    return () => {
      active = false;
    };
  }, [isCandidateSignedIn, job]);

  if (!job) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (isCandidateSignedIn) {
      if (!cvFile && !savedCv) {
        setError(t("Please attach your CV (PDF, DOC, or DOCX) before submitting."));
        return;
      }
      setSubmitting(true);
      try {
        let attachedName = savedCv?.filename ?? null;
        if (cvFile) {
          const doc = await uploadCandidatePortalDocument(cvFile, "cv");
          setSavedCv(doc);
          attachedName = doc.filename;
        }
        const app = await applyToCandidateJob(job.uuid || job.id, notes);
        onApplied(job.id);
        setSubmittedInfo({ applicationId: app.id, cvFilename: attachedName });
        showToast(t("Application submitted for {title}", { title: job.title }));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("Could not submit application."));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError(t("Please enter a valid email address."));
      return;
    }
    if (mode === "new" && fullName.trim().length < 2) {
      setError(t("Please enter your full name."));
      return;
    }
    if (password.length < 6) {
      setError(t("Password must be at least 6 characters."));
      return;
    }
    if (!cvFile) {
      setError(t("Please attach your CV (PDF, DOC, or DOCX) so the hiring team receives it."));
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPublicJobApplication(job.uuid || job.id, {
        full_name: mode === "new" ? fullName.trim() : undefined,
        email: cleanEmail,
        password,
        phone: mode === "new" ? phone.trim() : undefined,
        location: mode === "new" ? location.trim() : undefined,
        current_position: mode === "new" ? currentPosition.trim() : undefined,
        experience_years:
          mode === "new" ? Math.max(0, Number(experienceYears) || 0) : undefined,
        skills: mode === "new" ? skillsText.trim() : undefined,
        notes: notes.trim(),
        cvFile,
      });
      setUser(res.user);
      onApplied(job.id, res.user.id);
      setSubmittedInfo({
        applicationId: res.application.id,
        cvFilename: res.cv_document?.filename ?? cvFile.name,
      });
      showToast(t("Application submitted for {title}", { title: job.title }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not submit application."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="layer"
      role="dialog"
      aria-modal="true"
      aria-label={`Apply for ${job.title}`}
    >
      <div className="scrim" onClick={() => !submitting && onClose()} />
      <aside ref={drawerRef} tabIndex={-1} className="drawer drawer--wide">
        <div className="drawer__head">
          <div>
            <h2>{t("Apply for this Position")}</h2>
            <p>
              {job.job_code} · {job.title}
            </p>
          </div>
          <button
            type="button"
            className="ibtn ibtn--line"
            onClick={() => !submitting && onClose()}
            aria-label={t("Close application form")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer__body">
          {/* Job context summary banner */}
          <section
            className="card"
            style={{
              padding: 14,
              display: "grid",
              gap: 6,
              background: "var(--well)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <b style={{ fontSize: "var(--fs-md)" }}>{job.title}</b>
              <span className="pill pill--plain">{job.department || t("General")}</span>
            </div>
            <div className="muted" style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: "var(--fs-xs)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <MapPin size={13} /> {formatPublicLocation(job, t)}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Briefcase size={13} /> {formatSalaryBand(job.salary_min, job.salary_max, job.currency, t)}
              </span>
            </div>
          </section>

          {submittedInfo ? (
            <section
              className="card"
              style={{
                padding: 24,
                display: "grid",
                justifyItems: "start",
                gap: 14,
              }}
            >
              <span
                className="pill pill--good"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <CheckCircle2 size={15} /> {t("Application Submitted")}
              </span>
              <h3 style={{ margin: 0, font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                {t("Thank you for applying for {title}", { title: job.title })}
              </h3>
              <p className="muted" style={{ margin: 0, fontSize: "var(--fs-sm)" }}>
                {submittedInfo.cvFilename
                  ? t("Your CV ({filename}) and application (#{id}) have been sent to our recruitment team.", {
                      filename: submittedInfo.cvFilename,
                      id: submittedInfo.applicationId,
                    })
                  : t("Your application (#{id}) has been sent to our recruitment team.", {
                      id: submittedInfo.applicationId,
                    })}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, width: "100%" }}>
                <Link href="/portal" className="btn btn--primary" onClick={onClose}>
                  <UserCheck size={15} /> {t("Track Application in Portal")}
                </Link>
                <button type="button" className="btn" onClick={onClose}>
                  {t("Done")}
                </button>
              </div>
            </section>
          ) : (
            <form
              style={{ display: "grid", gap: 14 }}
              onSubmit={(event) => void handleSubmit(event)}
              noValidate
            >
              {isCandidateSignedIn ? (
                <section className="card" style={{ padding: 14, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "grid", gap: 2 }}>
                    <small className="muted">{t("Applying as signed-in candidate")}</small>
                    <b>{user?.full_name}</b>
                    <small className="muted">{user?.email}</small>
                  </div>
                  <span className="pill pill--good">
                    <UserCheck size={13} /> {t("Verified Candidate")}
                  </span>
                </section>
              ) : (
                <>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={mode === "new" ? "btn btn--primary btn--sm" : "btn btn--sm"}
                      onClick={() => {
                        setMode("new");
                        setError(null);
                      }}
                    >
                      {t("New Applicant")}
                    </button>
                    <button
                      type="button"
                      className={mode === "returning" ? "btn btn--primary btn--sm" : "btn btn--sm"}
                      onClick={() => {
                        setMode("returning");
                        setError(null);
                      }}
                    >
                      {t("Already Registered? Sign in & Apply")}
                    </button>
                  </div>

                  <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                    <div className="form-grid">
                      {mode === "new" && (
                        <label className="field">
                          <span>{t("Full Name *")}</span>
                          <input
                            className="input"
                            required
                            autoFocus
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Sokha Chan"
                          />
                        </label>
                      )}

                      <label className="field">
                        <span>{t("Email Address *")}</span>
                        <input
                          type="email"
                          className="input"
                          required
                          autoFocus={mode === "returning"}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="sokha@example.com"
                        />
                      </label>

                      {mode === "new" && (
                        <label className="field">
                          <span>{t("Phone Number *")}</span>
                          <input
                            type="tel"
                            className="input"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+855 12 345 678"
                          />
                        </label>
                      )}

                      <label className="field">
                        <span>
                          {mode === "new"
                            ? t("Create Password (to track status) *")
                            : t("Account Password *")}
                        </span>
                        <div className="inwrap">
                          <input
                            type={showPassword ? "text" : "password"}
                            className="input"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Min 6 characters"
                          />
                          <button
                            type="button"
                            className="ibtn"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            style={{
                              position: "absolute",
                              right: 6,
                              top: "50%",
                              transform: "translateY(-50%)",
                              width: 30,
                              height: 30,
                            }}
                          >
                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </label>

                      {mode === "new" && (
                        <>
                          <label className="field">
                            <span>{t("Current Position / Title")}</span>
                            <input
                              className="input"
                              value={currentPosition}
                              onChange={(e) => setCurrentPosition(e.target.value)}
                              placeholder="e.g. Software Engineer"
                            />
                          </label>

                          <label className="field">
                            <span>{t("Experience (years)")}</span>
                            <input
                              type="number"
                              min={0}
                              className="input"
                              value={experienceYears}
                              onChange={(e) => setExperienceYears(e.target.value)}
                            />
                          </label>

                          <label className="field">
                            <span>{t("City / Province")}</span>
                            <input
                              className="input"
                              value={location}
                              onChange={(e) => setLocation(e.target.value)}
                              placeholder="Phnom Penh"
                            />
                          </label>

                          <label className="field">
                            <span>{t("Key Skills (comma separated)")}</span>
                            <input
                              className="input"
                              value={skillsText}
                              onChange={(e) => setSkillsText(e.target.value)}
                              placeholder="Accounting, Excel, English"
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </section>
                </>
              )}

              {/* CV Upload + Cover Note */}
              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div className="field">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <span>
                      {isCandidateSignedIn && savedCv
                        ? t("CV / Resume (Replace optional)")
                        : t("Upload CV / Resume (PDF, DOC, DOCX) *")}
                    </span>
                    {isCandidateSignedIn && savedCv && (
                      <span className="pill pill--good">
                        <CheckCircle2 size={12} /> {savedCv.filename}
                      </span>
                    )}
                  </div>
                  <label
                    className="client-upload-card"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.files?.[0];
                      if (dropped) setCvFile(dropped);
                    }}
                  >
                    <input
                      className="client-upload-card__input"
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf"
                      onChange={(e) => setCvFile(e.target.files?.[0] ?? null)}
                    />
                    <span className="client-upload-card__icon">
                      <FileText size={20} />
                    </span>
                    <span className="client-upload-card__copy">
                      <b>
                        {cvFile
                          ? cvFile.name
                          : isCandidateSignedIn && savedCv
                            ? t("Using saved CV: {name} (click to upload a new one)", {
                                name: savedCv.filename,
                              })
                            : t("Click or drop your CV file here")}
                      </b>
                      <small>{t("PDF, DOC, or DOCX · max 15 MB · delivered directly to the hiring team")}</small>
                    </span>
                    <UploadCloud className="client-upload-card__action" size={20} />
                  </label>
                </div>

                <label className="field">
                  <span>{t("Cover Note / Why are you a great fit? (optional)")}</span>
                  <textarea
                    className="textarea textarea--lg"
                    rows={7}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t("Briefly share your availability or relevant highlights...")}
                  />
                </label>
              </section>

              {error && (
                <div
                  role="alert"
                  style={{
                    color: "var(--bad)",
                    background: "var(--bad-soft)",
                    borderRadius: 12,
                    padding: "10px 14px",
                  }}
                >
                  {error}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={onClose}
                  disabled={submitting}
                >
                  {t("Cancel")}
                </button>
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={submitting}
                >
                  <Send size={14} />{" "}
                  {submitting ? t("Submitting Application...") : t("Submit Application")}
                </button>
              </div>
            </form>
          )}
        </div>
      </aside>
    </div>
  );
}
