"use client";

import { JobIcon } from "./JobIcon";
import { usePublicLanguage } from "./usePublicLanguage";
import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Building2,
  Compass,
  Globe,
  HeartHandshake,
  Mail,
  Quote,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { PublicShell } from "./PublicShell";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

const SERVICES = [
  {
    title: "Executive Search & Talent Acquisition",
    desc: "We help organizations identify and attract high-caliber candidates across industries, from middle management to executive-level roles.",
    icon: <Users size={21} strokeWidth={1.9} />,
    bg: "var(--sky)",
    fg: "var(--sky-ink)",
  },
  {
    title: "HR Consulting & Advisory",
    desc: "Our consulting services guide clients in building sustainable HR strategies that align with both international standards and local market dynamics.",
    icon: <JobIcon size={21} />,
    bg: "var(--leaf)",
    fg: "var(--leaf-ink)",
  },
  {
    title: "Business Strategy & Workforce Planning",
    desc: "We advise on organizational structures, workforce efficiency, leadership models, and business transformation strategies tailored to Cambodia’s evolving economic environment.",
    icon: <TrendingUp size={21} strokeWidth={1.9} />,
    bg: "var(--sage)",
    fg: "var(--sage-ink)",
  },
  {
    title: "Payroll & Outsourcing Solutions",
    desc: "Reduce operational burdens and improve efficiency with our customized HR outsourcing and payroll management services.",
    icon: <ShieldCheck size={21} strokeWidth={1.9} />,
    bg: "var(--clay)",
    fg: "var(--clay-ink)",
  },
];

const WHY_CHOOSE = [
  {
    num: "01",
    title: "Leadership with Integrity",
    desc: "Guided by H.E. Lim Houng (Sakura), our team brings unparalleled insight, vision, and leadership, rooted in both public and private sector excellence.",
    icon: <Award size={19} strokeWidth={1.9} />,
  },
  {
    num: "02",
    title: "Deep Market Understanding",
    desc: "With years of experience and strong networks, we understand Cambodia’s labor market dynamics and offer solutions that are locally grounded and globally informed.",
    icon: <Globe size={19} strokeWidth={1.9} />,
  },
  {
    num: "03",
    title: "Client-Centric Approach",
    desc: "We work closely with clients to understand their unique needs and deliver tailored solutions that reduce HR costs and enhance productivity.",
    icon: <HeartHandshake size={19} strokeWidth={1.9} />,
  },
  {
    num: "04",
    title: "Proven Track Record",
    desc: "Since 2015, we have successfully placed thousands of professionals and supported the HR development of numerous enterprises across multiple sectors.",
    icon: <Sparkles size={19} strokeWidth={1.9} />,
  },
];

export function AboutView() {
  const { t } = usePublicLanguage();
  const { jobs } = usePublicJobsFeed();

  return (
    <PublicShell openJobsCount={jobs.length}>
      {/* Hero */}
      <section className="career-hero" aria-labelledby="about-title">
        <div className="career-frame career-hero__inner">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            <span className="pill pill--accent">
              <Building2 size={13} strokeWidth={2} /> First Solutions (Cambodia) Co., Ltd.
            </span>
            <span className="pill pill--good">{t("Est. 2015 · Phnom Penh")}</span>
          </div>

          <h1 id="about-title">
            {t("Connecting great companies with")}{" "}
            <em className="career-highlight">{t("exceptional talent.")}</em>
          </h1>

          <p style={{ maxWidth: 680 }}>
            {t("An HR recruitment and consulting agency based in Phnom Penh, Cambodia—combining deep local market expertise with integrity, trust, and innovation.")}
          </p>

          <div className="career-job__actions" style={{ justifyContent: "center", marginTop: 4 }}>
            <Link href="/jobs" className="btn btn--primary">
              {t("Browse Open Jobs (")}{jobs.length}) <ArrowRight size={16} strokeWidth={2} />
            </Link>
            <Link href="/contact" className="btn">
              {t("Contact Head Office")}
            </Link>
          </div>

          <div className="career-stats" aria-label={t("Company milestones")}>
            <div className="career-stat">
              <b>{t("Since 2015")}</b>
              <small>{t("Serving Cambodia")}</small>
            </div>
            <div className="career-stat">
              <b>1,000s+</b>
              <small>{t("Professionals placed")}</small>
            </div>
            <div className="career-stat">
              <b>{t("4 Pillars")}</b>
              <small>{t("HR & advisory services")}</small>
            </div>
            <div className="career-stat">
              <b>{t("3 Core Values")}</b>
              <small>{t("Integrity · Trust · Innovation")}</small>
            </div>
          </div>
        </div>
      </section>

      <div className="career-frame career-home">
        {/* CEO & Founder Message */}
        <section className="pub-section" aria-labelledby="ceo-title">
          <div className="about-ceo-grid">
            <aside className="card about-ceo-card">
              <div className="about-ceo-portrait">
                <Image
                  src="/ceo.png"
                  alt="H.E. Lim Houng (Sakura) — CEO & Founder of First Solutions (Cambodia) Co., Ltd."
                  width={680}
                  height={920}
                  className="about-ceo-portrait__img"
                  priority
                />
              </div>

              <div style={{ display: "grid", gap: 4 }}>
                <div>
                  <span className="pill pill--accent" style={{ marginBottom: 6 }}>
                    {t("CEO & Founder")}
                  </span>
                </div>
                <h2 style={{ font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  H.E. Lim Houng (Sakura)
                </h2>
                <small className="muted" style={{ fontWeight: 600 }}>
                  First Solutions (Cambodia) Co., Ltd.
                </small>
              </div>

              <blockquote className="about-quote">
                <Quote size={18} strokeWidth={2} aria-hidden="true" />
                <p>
                  {t("“Successful recruitment goes beyond just matching qualifications — it's about understanding the culture, values, and aspirations of both employers and candidates.”")}
                </p>
              </blockquote>

              <div style={{ display: "grid", gap: 8 }}>
                <small className="career-filter-label">{t("Core Values")}</small>
                <div className="pub-skills">
                  <span className="pill pill--good">{t("Integrity")}</span>
                  <span className="pill pill--info">{t("Trust")}</span>
                  <span className="pill pill--accent">{t("Innovation")}</span>
                </div>
              </div>
            </aside>

            <article className="card about-message-card">
              <div className="pub-section__head" style={{ marginBottom: 4 }}>
                <div>
                  <small className="career-filter-label">{t("Leadership Message")}</small>
                  <h2 id="ceo-title" style={{ marginTop: 4 }}>
                    {t("A Message From Our CEO & Founder")}
                  </h2>
                </div>
              </div>

              <div className="about-prose">
                <p>
                  {t("At First Solutions – Cambodia, we understand that people are the heart of any successful organization. Our mission is simple — to connect businesses with the right talent and empower individuals to find opportunities where they can thrive. In today's ever-evolving global economy, having the right team in place is more crucial than ever, and it's our privilege to be part of that journey for both our clients and candidates.")}
                </p>
                <p>
                  {t("As an HR Recruitment Agency based in Cambodia, we pride ourselves on our deep understanding of the local market and the diverse industries that make up our dynamic economy. Whether it's for a multinational corporation or a local startup, we work tirelessly to ensure that every candidate we place is the perfect fit, and every business we serve is equipped with the talent needed to achieve their goals.")}
                </p>
                <p>
                  {t("Our team is driven by a shared vision to provide personalized, professional recruitment services that meet the unique needs of our clients and candidates. With years of experience, a strong network of talent, and a commitment to excellence, we're here to make the hiring process as seamless, efficient, and rewarding as possible for everyone involved.")}
                </p>
                <p>
                  {t("As we continue to grow and adapt to the changing needs of the workforce, we remain focused on our core values of integrity, trust, and innovation. We are excited about the future and the opportunity to play a part in shaping the success of businesses and individuals throughout Cambodia. Thank you for trusting us to be your recruitment partner.")}
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* Mission & Vision */}
        <section className="pub-portals-grid" aria-label={t("Mission and Vision")}>
          <div className="card about-mv-card">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                className="career-icon"
                style={{ background: "var(--accent-2)", color: "var(--on-accent-2)" }}
                aria-hidden="true"
              >
                <Target size={21} strokeWidth={1.9} />
              </span>
              <h2 style={{ font: "600 var(--fs-2xl)/1.15 var(--font-head)" }}>{t("Our Mission")}</h2>
            </div>
            <p className="muted" style={{ fontSize: "var(--fs-base)", lineHeight: 1.65 }}>
              {t("To connect great companies with exceptional talent, while providing expert HR consulting services that empower organizations to optimize their workforce strategies, reduce human capital costs, and achieve long-term business success.")}
            </p>
          </div>

          <div className="card about-mv-card">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                className="career-icon"
                style={{ background: "var(--sky)", color: "var(--sky-ink)" }}
                aria-hidden="true"
              >
                <Compass size={21} strokeWidth={1.9} />
              </span>
              <h2 style={{ font: "600 var(--fs-2xl)/1.15 var(--font-head)" }}>{t("Our Vision")}</h2>
            </div>
            <p className="muted" style={{ fontSize: "var(--fs-base)", lineHeight: 1.65 }}>
              {t("To be the most trusted and respected HR consulting and recruitment agency in Cambodia, known for our professionalism, innovation, and impact on national workforce development.")}
            </p>
          </div>
        </section>

        {/* Our Services */}
        <section className="pub-section" aria-labelledby="services-title">
          <div className="pub-section__head">
            <div>
              <h2 id="services-title">{t("Our Services")}</h2>
              <p className="muted">
                {t("Tailored recruitment, HR advisory, and workforce solutions for businesses in Cambodia.")}
              </p>
            </div>
          </div>

          <div className="career-featured">
            {SERVICES.map((service) => (
              <article key={service.title} className="card about-service-card">
                <span
                  className="career-icon"
                  style={{ background: service.bg, color: service.fg, width: 48, height: 48, borderRadius: 14 }}
                  aria-hidden="true"
                >
                  {service.icon}
                </span>
                <div style={{ display: "grid", gap: 6 }}>
                  <h3 style={{ font: "600 var(--fs-xl)/1.25 var(--font-head)" }}>
                    {t(service.title)}
                  </h3>
                  <p className="muted" style={{ fontSize: "var(--fs-base)", lineHeight: 1.6 }}>
                    {t(service.desc)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Why Choose First Solutions */}
        <section className="pub-section" aria-labelledby="why-title">
          <div className="pub-section__head">
            <div>
              <h2 id="why-title">{t("Why Choose First Solutions?")}</h2>
              <p className="muted">
                {t("Four pillars behind our partnerships with local startups and multinational enterprises.")}
              </p>
            </div>
          </div>

          <div className="pub-flow-grid">
            {WHY_CHOOSE.map((item) => (
              <div key={item.num} className="pub-flow-step">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="pub-flow-step__num">{item.num}</span>
                  <span className="muted" aria-hidden="true">{item.icon}</span>
                </div>
                <b style={{ fontSize: "var(--fs-lg)" }}>{t(item.title)}</b>
                <p className="muted" style={{ fontSize: "var(--fs-sm)", lineHeight: 1.55 }}>
                  {t(item.desc)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Contact Us */}
        <section className="pub-section" id="contact" aria-labelledby="contact-title">
          <div className="pub-section__head">
            <div>
              <h2 id="contact-title">{t("Contact First Solutions Cambodia")}</h2>
              <p className="muted">
                {t("Reach our Phnom Penh head office for hiring inquiries, HR consulting, or candidate support.")}
              </p>
            </div>
          </div>

          <div>
            <Link href="/contact" className="btn">
              <Mail size={16} aria-hidden="true" /> {t("Contact Us")}
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
