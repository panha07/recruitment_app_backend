"use client";

import { JobIcon } from "./JobIcon";
import { PublicLanguagePicker } from "./PublicLanguagePicker";
import { usePublicLanguage } from "./usePublicLanguage";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Home,
  LogOut,
  Mail,
  Moon,
  Newspaper,
  Palette,
  Sun,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useAppearance } from "./AppearanceContext";
import { useSession } from "./SessionContext";

export function PublicShell({
  openJobsCount,
  children,
}: {
  openJobsCount?: number;
  children: React.ReactNode;
}) {
  const { language, t } = usePublicLanguage();
  const pathname = usePathname();
  const { appearance, toggleTheme } = useAppearance();
  const { user, openAuth, openAppearance, requestSignOut } = useSession();

  const [stuck, setStuck] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 5,
    width: 90,
    ready: false,
  });

  const isJobs = pathname.startsWith("/jobs");
  const isAbout = pathname.startsWith("/about");
  const isBlog = pathname === "/blog" || pathname.startsWith("/blog/");
  const isContact = pathname === "/contact";
  const isPortal = pathname.startsWith("/portal");
  const isHome = pathname === "/";

  const navItems = [
    { id: "home", href: "/", label: t("Home"), current: isHome, icon: <Home size={16} strokeWidth={1.8} /> },
    {
      id: t("jobs"),
      href: "/jobs",
      label: t("Jobs"),
      current: isJobs,
      count: openJobsCount,
      icon: <JobIcon size={16} />,
    },
    {
      id: "about",
      href: "/about",
      label: t("About Us"),
      current: isAbout,
      icon: <Building2 size={16} strokeWidth={1.8} />,
    },
    {
      id: "blog",
      href: "/blog",
      label: t("Blog"),
      current: isBlog,
      icon: <Newspaper size={16} strokeWidth={1.8} />,
    },
    {
      id: "contact",
      href: "/contact",
      label: t("Contact Us"),
      current: isContact,
      icon: <Mail size={16} strokeWidth={1.8} />,
    },
    ...(user?.portal_type === "candidate"
      ? [
          {
            id: "portal",
            href: "/portal",
            label: t("My Portal"),
            current: isPortal,
            icon: <UserCheck size={16} strokeWidth={1.8} />,
          },
        ]
      : []),
  ];

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const measurePill = () => {
    const navEl = navRef.current;
    if (!navEl) return;
    const activeLink = navEl.querySelector<HTMLElement>('[data-current="true"]');
    if (!activeLink) {
      setPillStyle((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    setPillStyle({
      left: activeLink.offsetLeft,
      width: activeLink.offsetWidth,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measurePill();
  }, [pathname, user?.portal_type, openJobsCount, language]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    const ro = new ResizeObserver(measurePill);
    ro.observe(navEl);
    document.fonts?.ready.then(measurePill).catch(() => {});
    return () => ro.disconnect();
  }, [pathname, user?.portal_type]);

  const initials = user?.full_name
    ? user.full_name
        .split(" ")
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase()
    : "KT";

  return (
    <div className="app public-app" lang={language}>
      <header className={`top${stuck ? " is-stuck" : ""}`}>
        <div className="top__in">
          <Link href="/" className="brand">
            <span className="mark" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="12" cy="7" r="2.7" />
                <circle cx="17.5" cy="11.2" r="2.7" />
                <circle cx="15.4" cy="17.2" r="2.7" />
                <circle cx="8.6" cy="17.2" r="2.7" />
                <circle cx="6.5" cy="11.2" r="2.7" />
                <circle cx="12" cy="12.5" r="1.4" fill="currentColor" />
              </svg>
            </span>
            <span className="brand__text">Kindro Talent</span>
          </Link>

          <nav className="nav" ref={navRef} aria-label={t("Public navigation")}>
            <span
              className="nav__pill"
              style={{
                width: pillStyle.width,
                transform: `translateX(${pillStyle.left}px)`,
                opacity: pillStyle.ready ? 1 : 0,
              }}
            />
            {navItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="nav__item"
                data-current={item.current ? "true" : undefined}
                style={
                  item.current && !pillStyle.ready
                    ? { background: "var(--act)" }
                    : undefined
                }
              >
                {item.current && item.icon}
                <span>{item.label}</span>
                {typeof item.count === "number" && item.count > 0 ? (
                  <span className="nav__count">{item.count}</span>
                ) : null}
              </Link>
            ))}
          </nav>

          <div className="tools">
            <PublicLanguagePicker />
            <div className="toolgroup">
              <button
                type="button"
                className="ibtn"
                onClick={toggleTheme}
                title={t("Toggle theme")}
                aria-label={t("Toggle light and dark theme")}
              >
                {appearance.theme === "dark" ? (
                  <Sun size={18} strokeWidth={1.7} />
                ) : (
                  <Moon size={18} strokeWidth={1.7} />
                )}
              </button>

              <button
                type="button"
                className="ibtn"
                onClick={openAppearance}
                title={t("Customize appearance")}
                aria-label={t("Open appearance drawer")}
              >
                <Palette size={18} strokeWidth={1.7} />
              </button>
            </div>

            {user ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Link
                  href={user.portal_type === "candidate" ? "/portal" : "/"}
                  className="mebtn"
                  title={t("Signed in as {email}", { email: user.email })}
                >
                  <span
                    className="av"
                    style={{
                      background: "var(--accent-2)",
                      color: "var(--on-accent-2)",
                    }}
                  >
                    {user.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.avatar_url} alt={user.full_name} />
                    ) : (
                      initials
                    )}
                  </span>
                  <span className="mebtn__name">
                    {user.full_name.split(" ")[0]}
                  </span>
                </Link>
                <button
                  type="button"
                  className="ibtn ibtn--line mebtn__out"
                  onClick={requestSignOut}
                  title={t("Sign out")}
                  aria-label={t("Sign out")}
                >
                  <LogOut size={15} strokeWidth={1.8} />
                </button>
              </div>
            ) : (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--sm pub-hide-xs"
                  onClick={() => openAuth("register")}
                >
                  <UserPlus size={14} strokeWidth={1.8} /> {t("Register")}
                </button>
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() => openAuth("login")}
                >
                  {t("Sign in")}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="pub-main">{children}</main>

      <footer className="pub-footer">
        <div className="pub-footer__in">
          <div className="pub-footer__brand">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="mark" aria-hidden="true">
                <JobIcon size={15} />
              </span>
              <b style={{ fontSize: "var(--fs-lg)" }}>Kindro Talent</b>
            </div>
            <p className="muted" style={{ fontSize: "var(--fs-sm)", maxWidth: 420 }}>
              {t("Permanent-placement recruitment agency operations across Cambodia — connecting vetted professionals with high-trust hiring teams.")}
            </p>
            <a href="https://app.iconsax.io/" className="muted">
              <small lang="en">Briefcase icon by Iconsax</small>
            </a>
          </div>
          <div className="pub-footer__links">
            <div>
              <small className="pub-footer__head">{t("Explore")}</small>
              <Link href="/">{t("Home")}</Link>
              <Link href="/jobs">{t("Open Jobs")}</Link>
              <Link href="/about">{t("About Us")}</Link>
              <Link href="/blog">{t("Blog")}</Link>
              <Link href="/contact">{t("Contact Us")}</Link>
              <Link href="/portal">{t("Candidate Portal")}</Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Pill Navigation */}
      <nav className="tabbar pub-tabbar" aria-label={t("Mobile public navigation")}>
        <Link href="/" aria-current={isHome ? "page" : undefined}>
          <Home size={18} strokeWidth={1.8} />
          <span>{t("Home")}</span>
        </Link>
        <Link href="/jobs" aria-current={isJobs ? "page" : undefined}>
          <JobIcon size={18} />
          <span>{t("Jobs")}</span>
        </Link>
        <Link href="/about" aria-current={isAbout ? "page" : undefined}>
          <Building2 size={18} strokeWidth={1.8} />
          <span>{t("About")}</span>
        </Link>
        <Link href="/blog" aria-current={isBlog ? "page" : undefined}>
          <Newspaper size={18} strokeWidth={1.8} />
          <span>{t("Blog")}</span>
        </Link>
        <Link href="/contact" aria-current={isContact ? "page" : undefined}>
          <Mail size={18} strokeWidth={1.8} />
          <span>{t("Contact")}</span>
        </Link>
      </nav>
    </div>
  );
}
