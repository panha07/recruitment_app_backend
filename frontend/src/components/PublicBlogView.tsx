"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  BLOG_CATEGORIES, BLOG_PAGE_SIZE, fetchBlogPost, fetchBlogPosts,
  type BlogCategory, type BlogPost, type BlogPostSummary,
} from "@/lib/api";
import { PublicShell } from "./PublicShell";
import { usePublicLanguage } from "./usePublicLanguage";

const fallbackPhotos = {
  company_activity: ["/hero-jobs/people.webp", "/hero-jobs/operations.webp"],
  csr: ["/hero-jobs/creative.webp", "/hero-jobs/sales.webp"],
};

function BlogCover({ post, sizes }: { post: BlogPostSummary; sizes: string }) {
  const [failed, setFailed] = useState(false);
  const photos = fallbackPhotos[post.category];
  const src = !failed && post.cover_url ? post.cover_url : photos[post.id % photos.length];
  return (
    <div className="blog-cover">
      <Image src={src} alt="" fill sizes={sizes} unoptimized
        referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    </div>
  );
}

function PostDetails({ post }: { post: BlogPostSummary }) {
  const { language } = usePublicLanguage();
  return (
    <p className="blog-post-details">
      <span>{post.author_name || "Kindro Talent"}</span>
      {post.published_at && <time dateTime={post.published_at}>
        {new Intl.DateTimeFormat(language === "km" ? "km-KH" : "en", { dateStyle: "long" })
          .format(new Date(post.published_at))}
      </time>}
    </p>
  );
}

export function PublicBlogList() {
  const { t } = usePublicLanguage();
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<BlogCategory | "">("");
  const [result, setResult] = useState<{ items: BlogPostSummary[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchBlogPosts(page, category, false, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / BLOG_PAGE_SIZE));
        if (page > lastPage) setPage(lastPage);
        else setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [page, category, revision]);

  function chooseCategory(nextCategory: BlogCategory | "") {
    if (category === nextCategory) return;
    setResult(undefined);
    setFailed(false);
    setPage(1);
    setCategory(nextCategory);
  }

  function goToPage(nextPage: number) {
    setResult(undefined);
    setPage(nextPage);
  }

  return (
    <PublicShell>
      <main className="pub-wrap blog-public">
        <header className="blog-index-header">
          <h1>{t("Company Activities & CSR")}</h1>
          <p>{t("Updates from our team and the communities we work with.")}</p>
        </header>
        <div className="blog-category-filters" role="group" aria-label={t("Category")}>
          <button type="button" aria-pressed={category === ""} onClick={() => chooseCategory("")}>
            {t("All posts")}
          </button>
          {(Object.keys(BLOG_CATEGORIES) as BlogCategory[]).map((key) => (
            <button key={key} type="button" aria-pressed={category === key} onClick={() => chooseCategory(key)}>
              {t(BLOG_CATEGORIES[key])}
            </button>
          ))}
        </div>
        {failed ? <p role="alert">{t("Could not load posts.")} <button className="btn" type="button" onClick={() => {
          setFailed(false);
          setRevision((value) => value + 1);
        }}>{t("Retry")}</button></p>
          : !result ? <p role="status">{t("Loading posts…")}</p>
          : result.items.length === 0 ? <p className="card">{t("No posts in this view.")}</p>
          : <div className="blog-grid">
              {result.items.map((post, index) => {
                const featured = page === 1 && index === 0;
                return (
                  <article className={`blog-preview${featured ? " blog-preview--featured" : ""}`} key={post.id}>
                    <BlogCover post={post} sizes={featured ? "(max-width: 700px) 100vw, 55vw" : "(max-width: 600px) 100vw, (max-width: 900px) 50vw, 33vw"} />
                    <div className="blog-preview-content">
                      <span className="blog-category">{t(BLOG_CATEGORIES[post.category])}</span>
                      <h2><Link href={`/blog/${post.id}`}>{post.title}</Link></h2>
                      <p className="blog-excerpt">{post.summary}</p>
                      <PostDetails post={post} />
                      <span className="blog-read-link" aria-hidden="true">
                        {t("Read article")} <ArrowRight size={16} />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>}
        {result && result.total > BLOG_PAGE_SIZE && (
          <nav className="blog-toolbar" aria-label={t("Blog pagination")}>
            <button type="button" className="btn" disabled={page === 1} onClick={() => goToPage(page - 1)}>{t("Previous")}</button>
            <button type="button" className="btn" disabled={page * BLOG_PAGE_SIZE >= result.total} onClick={() => goToPage(page + 1)}>{t("Next")}</button>
          </nav>
        )}
      </main>
    </PublicShell>
  );
}

export function PublicBlogArticle({ id }: { id: string }) {
  const { t } = usePublicLanguage();
  const [post, setPost] = useState<BlogPost>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchBlogPost(id, false, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setPost(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id]);

  return (
    <PublicShell>
      <main className="pub-wrap blog-public blog-article">
        <Link className="btn" href="/blog"><ArrowLeft size={16} aria-hidden="true" />{t("Back to blog")}</Link>
        {failed ? <p role="alert">{t("This post is unavailable.")}</p>
          : !post ? <p role="status">{t("Loading post…")}</p>
          : <article>
              <span className="blog-category">{t(BLOG_CATEGORIES[post.category])}</span>
              <h1>{post.title}</h1>
              <p className="blog-article-summary">{post.summary}</p>
              <PostDetails post={post} />
              <BlogCover post={post} sizes="(max-width: 850px) 100vw, 800px" />
              <div className="blog-article-body">{post.body}</div>
            </article>}
      </main>
    </PublicShell>
  );
}
