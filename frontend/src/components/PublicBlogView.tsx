"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Newspaper } from "lucide-react";
import Link from "next/link";
import {
  ApiError, BLOG_CATEGORIES, BLOG_PAGE_SIZE, fetchBlogPost, fetchBlogPosts,
  type BlogCategory, type BlogPost, type BlogPostSummary,
} from "@/lib/api";
import { Pagination } from "./AdminPagination";
import { BlogCover } from "./BlogCover";
import { PublicNotFoundView } from "./PublicNotFoundView";
import { PublicShell } from "./PublicShell";
import { CardGridSkeleton } from "./Skeleton";
import { usePublicLanguage } from "./usePublicLanguage";

function PostDetails({ post }: { post: BlogPostSummary }) {
  const { language } = usePublicLanguage();
  return (
    <p className="blog-post-details">
      <span>{post.author_name || "First Solutions"}</span>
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
      <header className="career-hero career-hero--jobs">
        <div className="career-frame career-hero__inner">
          <h1>{t("Company Activities & CSR")}</h1>
          <p>{t("Updates from our team and the communities we work with.")}</p>
          <div className="blog-category-filters" role="group" aria-label={t("Category")}>
            <button className="chip" type="button" aria-pressed={category === ""} onClick={() => chooseCategory("")}>
              {t("All posts")}
            </button>
            {(Object.keys(BLOG_CATEGORIES) as BlogCategory[]).map((key) => (
              <button className="chip" key={key} type="button" aria-pressed={category === key} onClick={() => chooseCategory(key)}>
                {t(BLOG_CATEGORIES[key])}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="career-frame blog-public">
        {failed ? <p className="blog-status" role="alert">{t("Could not load posts.")} <button className="btn" type="button" onClick={() => {
          setFailed(false);
          setRevision((value) => value + 1);
        }}>{t("Retry")}</button></p>
          : !result ? <CardGridSkeleton count={3} label={t("Loading posts…")} />
          : result.items.length === 0 ? <p className="blog-status">{t("No posts in this view.")}</p>
          : <div className="career-featured">
              {result.items.map((post) => (
                <article className="card career-job blog-preview" key={post.id}>
                  <div className="career-job__top">
                    <span className="career-icon" aria-hidden="true"><Newspaper size={20} /></span>
                    <span className="pill pill--plain">{t(BLOG_CATEGORIES[post.category])}</span>
                  </div>
                  <h2><Link href={`/blog/${post.id}`}>{post.title}</Link></h2>
                  <p className="blog-excerpt">{post.summary}</p>
                  <div className="blog-preview-footer">
                    <PostDetails post={post} />
                    <span className="btn btn--sm" aria-hidden="true">
                      {t("Read article")} <ArrowRight size={14} />
                    </span>
                  </div>
                </article>
              ))}
            </div>}
        {result && (
          <Pagination
            variant="simple"
            hideWhenSinglePage
            currentPage={page}
            totalItems={result.total}
            pageSize={BLOG_PAGE_SIZE}
            onPageChange={goToPage}
            ariaLabel={t("Blog pagination")}
            previousLabel={t("Previous")}
            nextLabel={t("Next")}
          />
        )}
      </div>
    </PublicShell>
  );
}

const RELATED_POST_LIMIT = 3;

export function PublicBlogArticle({ id }: { id: string }) {
  const { t } = usePublicLanguage();
  const [post, setPost] = useState<BlogPost>();
  const [relatedPosts, setRelatedPosts] = useState<BlogPostSummary[]>([]);
  const [failure, setFailure] = useState<"not-found" | "unavailable">();

  useEffect(() => {
    const controller = new AbortController();
    fetchBlogPost(id, false, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setPost(data);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setFailure(error instanceof ApiError && error.status === 404 ? "not-found" : "unavailable");
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!post) return;
    const controller = new AbortController();

    async function loadRelatedPosts(currentPost: BlogPost) {
      const { signal } = controller;
      const { items } = await fetchBlogPosts(1, currentPost.category, false, signal);
      if (signal.aborted) return;

      const matches = items.filter((item) => item.id !== currentPost.id).slice(0, RELATED_POST_LIMIT);
      setRelatedPosts(matches);
      if (matches.length === RELATED_POST_LIMIT) return;

      const { items: recent } = await fetchBlogPosts(1, "", false, signal);
      if (signal.aborted) return;

      const otherPosts = recent.filter((item) => item.id !== currentPost.id && item.category !== currentPost.category);
      setRelatedPosts([...matches, ...otherPosts].slice(0, RELATED_POST_LIMIT));
    }

    // A failed sidebar request should leave the article and any loaded matches visible.
    void loadRelatedPosts(post).catch(() => {});
    return () => controller.abort();
  }, [post]);

  if (failure === "not-found") return <PublicNotFoundView missingPost />;

  return (
    <PublicShell>
      <div className="pub-wrap blog-article">
        <div className="blog-article-navigation">
          <nav className="daysum" aria-label={t("Breadcrumb")}>
            <Link href="/">{t("Home")}</Link>
            <i aria-hidden="true" />
            <Link href="/blog">{t("Blog")}</Link>
            {post && <>
              <i aria-hidden="true" />
              <span className="muted" aria-current="page">{post.title}</span>
            </>}
          </nav>
          <Link className="btn btn--sm" href="/blog">
            <ArrowLeft size={14} aria-hidden="true" /> {t("Back to blog")}
          </Link>
        </div>
        {failure ? <p className="card" role="alert">{t("This post is unavailable.")}</p>
          : !post ? <p className="card" role="status">{t("Loading post…")}</p>
          : <div className={relatedPosts.length ? "pub-detail-grid" : undefined}>
              <article className="card pub-job-detail__info" aria-labelledby="blog-article-title">
                <header className="blog-article-header">
                  <div className="blog-article-category">
                    <span className="career-icon" aria-hidden="true"><Newspaper size={16} /></span>
                    <span className="pill pill--plain">{t(BLOG_CATEGORIES[post.category])}</span>
                  </div>
                  <h1 id="blog-article-title">{post.title}</h1>
                  <p className="blog-article-summary">{post.summary}</p>
                  <PostDetails post={post} />
                </header>
                <hr className="blog-article-divider" />
                <BlogCover post={post} sizes="(max-width: 800px) 100vw, (max-width: 1120px) 58vw, (max-width: 1440px) 65vw, 900px" />
                <div className="pub-prose blog-article-body">{post.body}</div>
              </article>
              {relatedPosts.length > 0 && (
                <aside className="pub-detail-sticky">
                  <section className="card pub-job-detail__related" aria-labelledby="related-posts-title">
                    <div className="blog-related-heading">
                      <h2 id="related-posts-title">{t("Related posts")}</h2>
                      <Link href="/blog" className="btn btn--sm">{t("View all")}</Link>
                    </div>
                    <div className="pub-job-detail__related-list">
                      {relatedPosts.map((related) => (
                        <Link key={related.id} href={`/blog/${related.id}`} className="pub-job-detail__related-item blog-related-item">
                          <BlogCover post={related} sizes="72px" thumbnail />
                          <span className="blog-related-item__text">
                            <b>{related.title}</b>
                            <small className="muted">{t(BLOG_CATEGORIES[related.category])}</small>
                          </span>
                        </Link>
                      ))}
                    </div>
                  </section>
                </aside>
              )}
            </div>}
      </div>
    </PublicShell>
  );
}
