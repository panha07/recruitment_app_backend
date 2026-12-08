"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BLOG_CATEGORIES, BLOG_PAGE_SIZE, fetchBlogPost, fetchBlogPosts,
  type BlogCategory, type BlogPost, type BlogPostSummary,
} from "@/lib/api";
import { PublicShell } from "./PublicShell";
import { usePublicLanguage } from "./usePublicLanguage";

function PostDetails({ post }: { post: BlogPostSummary }) {
  const { language, t } = usePublicLanguage();
  return (
    <p className="blog-post-details">
      <span className="pill pill--plain">{t(BLOG_CATEGORIES[post.category])}</span>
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

  function goToPage(nextPage: number) {
    setResult(undefined);
    setPage(nextPage);
  }

  return (
    <PublicShell>
      <main className="pub-wrap blog-public">
        <header>
          <h1>{t("Company Blog")}</h1>
          <p className="muted">{t("Company activities and corporate social responsibility")}</p>
        </header>
        <label className="blog-filter">{t("Category")}<select className="input" value={category} onChange={(event) => {
          setResult(undefined);
          setFailed(false);
          setPage(1);
          setCategory(event.target.value as BlogCategory | "");
        }}>
          <option value="">{t("All categories")}</option>
          {Object.entries(BLOG_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select></label>
        {failed ? <p role="alert">{t("Could not load posts.")} <button className="btn" type="button" onClick={() => {
          setFailed(false);
          setRevision((value) => value + 1);
        }}>{t("Retry")}</button></p>
          : !result ? <p role="status">{t("Loading posts…")}</p>
          : result.items.length === 0 ? <p className="card">{t("No posts in this view.")}</p>
          : <div className="blog-grid">
              {result.items.map((post) => (
                <article className="card blog-preview" key={post.id}>
                  <PostDetails post={post} />
                  <h2><Link href={`/blog/${post.id}`}>{post.title}</Link></h2>
                  <p>{post.summary}</p>
                </article>
              ))}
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
        <Link className="btn" href="/blog">{t("Back to blog")}</Link>
        {failed ? <p role="alert">{t("This post is unavailable.")}</p>
          : !post ? <p role="status">{t("Loading post…")}</p>
          : <article>
              <PostDetails post={post} />
              <h1>{post.title}</h1>
              <p className="blog-article-summary">{post.summary}</p>
              <div className="blog-article-body">{post.body}</div>
            </article>}
      </main>
    </PublicShell>
  );
}
