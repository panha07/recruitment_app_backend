"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PublicShell } from "./PublicShell";
import { usePublicLanguage } from "./usePublicLanguage";

export function PublicNotFoundView({ missingPost = false }: { missingPost?: boolean }) {
  const { t } = usePublicLanguage();

  const pathname = usePathname();
  const isWorkspace = pathname === "/admin" || pathname?.startsWith("/admin/") ||
    pathname === "/workspace" || pathname?.startsWith("/workspace/");
  const backLink = missingPost
    ? { href: "/blog", label: "Back to blog" }
    : isWorkspace
      ? { href: "/admin/dashboard", label: "Back to dashboard" }
      : { href: "/", label: "Back to home" };

  return (
    <PublicShell>
      {missingPost && <meta name="robots" content="noindex" />}
      <div className="public-not-found">
        <section className="career-frame public-not-found__panel" aria-labelledby="not-found-title">
          <div className="public-not-found__code">404</div>
          <div className="public-not-found__content">
            <h1 id="not-found-title">{t(missingPost ? "Post not found" : "Page not found")}</h1>
            <p>{t(missingPost
              ? "This blog post may have moved or been removed."
              : "The page you’re looking for may have moved or been removed.")}</p>
            <div className="public-not-found__actions">
              <Link className="btn btn--primary" href={backLink.href}>
                <ArrowLeft size={16} aria-hidden="true" />
                {t(backLink.label)}
              </Link>
              <Link className="btn" href={isWorkspace ? "/" : "/jobs"}>
                {t(isWorkspace ? "Home" : "Browse open jobs")}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
