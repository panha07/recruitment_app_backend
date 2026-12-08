"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  BLOG_CATEGORIES, BLOG_PAGE_SIZE, deleteBlogPost, fetchBlogPost, fetchBlogPosts, saveBlogPost,
  type BlogCategory, type BlogPostInput, type BlogPostSummary,
} from "@/lib/api";
import { AdminPagination } from "./AdminPagination";
import { ConfirmModal } from "./ConfirmModal";

const emptyPost: BlogPostInput = {
  title: "", category: "company_activity", summary: "", body: "", status: "draft",
  cover_url: null, author_name: null,
};

export function BlogManagementView({ onShowToast }: { onShowToast: (text: string) => void }) {
  const [result, setResult] = useState<{ items: BlogPostSummary[]; total: number }>();
  const [category, setCategory] = useState<BlogCategory | "">("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<{ id?: number; values: BlogPostInput }>();
  const [pendingDelete, setPendingDelete] = useState<BlogPostSummary>();
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchBlogPosts(page, category, true, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / BLOG_PAGE_SIZE));
        if (page > lastPage) setPage(lastPage);
        else setResult(data);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setListError(error.message);
      });
    return () => controller.abort();
  }, [page, category, revision]);

  function reload() {
    setResult(undefined);
    setListError("");
    setRevision((value) => value + 1);
  }

  async function edit(id: number) {
    setBusy(true);
    setActionError("");
    try {
      const { title, category, summary, body, status, cover_url, author_name } = await fetchBlogPost(id, true);
      setEditor({ id, values: { title, category, summary, body, status, cover_url, author_name } });
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const post = await saveBlogPost(editor.values, editor.id);
      setEditor(undefined);
      setCategory("");
      setPage(1);
      reload();
      onShowToast(post.status === "published" ? "Post published" : "Draft saved");
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!pendingDelete || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await deleteBlogPost(pendingDelete.id);
      reload();
      onShowToast("Post deleted");
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setPendingDelete(undefined);
      setBusy(false);
    }
  }

  function changeField<K extends keyof BlogPostInput>(key: K, value: BlogPostInput[K]) {
    setEditor((current) => current && { ...current, values: { ...current.values, [key]: value } });
  }

  return (
    <section className="blog-management">
      <header className="blog-toolbar">
        <h1>Blog Management</h1>
        <Link className="btn" href="/blog">View public blog</Link>
        <button className="btn btn--primary" type="button" disabled={busy || !!editor || !result} onClick={() => {
          setActionError("");
          setEditor({ values: emptyPost });
        }}>New post</button>
      </header>
      {editor ? (
        <form className="card blog-editor" onSubmit={save}>
          <h2>{editor.id ? "Edit post" : "New post"}</h2>
          <fieldset disabled={busy}>
            <label>Title<input className="input" required maxLength={180} value={editor.values.title}
              onChange={(event) => changeField("title", event.target.value)} /></label>
            <label>Category<select className="input" value={editor.values.category}
              onChange={(event) => changeField("category", event.target.value as BlogCategory)}>
              {Object.entries(BLOG_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Byline<input className="input" maxLength={120} placeholder="Kindro Talent"
              value={editor.values.author_name ?? ""}
              onChange={(event) => changeField("author_name", event.target.value)} /></label>
            <label>Cover image URL<input className="input" type="url" maxLength={1000} placeholder="https://"
              value={editor.values.cover_url ?? ""}
              onChange={(event) => changeField("cover_url", event.target.value)} /></label>
            <label>Summary<textarea className="input" required maxLength={500} rows={3} value={editor.values.summary}
              onChange={(event) => changeField("summary", event.target.value)} /></label>
            <label>Article<textarea className="input" required maxLength={40000} rows={10} value={editor.values.body}
              onChange={(event) => changeField("body", event.target.value)} /></label>
            <label>Visibility<select className="input" value={editor.values.status}
              onChange={(event) => changeField("status", event.target.value as BlogPostInput["status"])}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </select></label>
          </fieldset>
          {actionError && <p role="alert">{actionError}</p>}
          <div className="blog-toolbar">
            <button className="btn btn--primary" disabled={busy} type="submit">
              {busy ? "Saving…" : editor.values.status === "published" ? "Save and publish" : "Save draft"}
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => {
              setEditor(undefined);
              setActionError("");
            }}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <label className="blog-filter">Category<select className="input" value={category} onChange={(event) => {
            setResult(undefined);
            setListError("");
            setPage(1);
            setCategory(event.target.value as BlogCategory | "");
          }}>
            <option value="">All categories</option>
            {Object.entries(BLOG_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {actionError && <p role="alert">{actionError}</p>}
          {listError ? <p role="alert">{listError} <button className="btn" onClick={reload}>Retry</button></p>
            : !result ? <p role="status">Loading posts…</p>
            : result.items.length === 0 ? <p className="card">No posts in this view.</p>
            : result.items.map((post) => (
              <article className="card blog-admin-post" key={post.id}>
                <div>
                  <h2>{post.title}</h2>
                  <p className="muted">{BLOG_CATEGORIES[post.category]} · {post.status === "published" ? "Published" : "Draft"}</p>
                </div>
                <div className="blog-toolbar">
                  {post.status === "published" && <Link className="btn" href={`/blog/${post.id}`}>View post</Link>}
                  <button className="btn" disabled={busy} onClick={() => void edit(post.id)}>Edit</button>
                  <button className="btn" disabled={busy} onClick={() => setPendingDelete(post)}>Delete</button>
                </div>
              </article>
            ))}
          {result && <AdminPagination currentPage={page} totalItems={result.total} pageSize={BLOG_PAGE_SIZE}
            itemLabel="posts" compact onPageSizeChange={() => {}} onPageChange={(nextPage) => {
              setResult(undefined);
              setPage(nextPage);
            }} />}
        </>
      )}
      <ConfirmModal open={!!pendingDelete} title="Delete blog post?"
        description={`“${pendingDelete?.title ?? ""}” will be removed from the blog and workspace.`}
        confirmLabel="Delete post" tone="danger" loading={busy}
        onCancel={() => setPendingDelete(undefined)} onConfirm={() => void remove()} />
    </section>
  );
}
