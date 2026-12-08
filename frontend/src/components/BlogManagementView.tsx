"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Pencil, Plus, RefreshCw, Search, X } from "lucide-react";
import {
  BLOG_CATEGORIES, BLOG_PAGE_SIZE, deleteBlogPost, fetchBlogPost, fetchBlogPosts, saveBlogPost,
  type BlogCategory, type BlogPostInput, type BlogPostSummary,
} from "@/lib/api";
import { AdminPageSizeSelect, AdminPagination } from "./AdminPagination";
import { BlogCover } from "./BlogCover";
import { SearchableSelect } from "./SearchableSelect";
import { ConfirmModal } from "./ConfirmModal";

const emptyPost: BlogPostInput = {
  title: "", category: "company_activity", summary: "", body: "", status: "draft",
  cover_url: null, author_name: null,
};

const STATUS_TABS = [
  { value: "", label: "All posts" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
] as const;

export function BlogManagementView({ onShowToast }: { onShowToast: (text: string) => void }) {
  const [result, setResult] = useState<{ items: BlogPostSummary[]; total: number }>();
  const [statusCounts, setStatusCounts] = useState<Record<BlogPostInput["status"], number>>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<BlogPostInput["status"] | "">("");
  const [category, setCategory] = useState<BlogCategory | "">("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(BLOG_PAGE_SIZE);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<{ id?: number; values: BlogPostInput }>();
  const [pendingDelete, setPendingDelete] = useState<BlogPostSummary>();
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const editorDialogRef = useRef<HTMLDialogElement>(null);
  const editorOpen = Boolean(editor);

  useEffect(() => {
    if (!editorOpen) return;
    const dialog = editorDialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [editorOpen]);

  function closeEditor() {
    if (busy) return;
    setEditor(undefined);
    setActionError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchBlogPosts(page, category, true, controller.signal, { pageSize, search, status })
      .then((data) => {
        if (controller.signal.aborted) return;
        setStatusCounts(data.status_counts);
        const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
        if (page > lastPage) setPage(lastPage);
        else setResult(data);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setListError(error.message);
      });
    return () => controller.abort();
  }, [page, category, revision, pageSize, search, status]);

  function reload() {
    setResult(undefined);
    setListError("");
    setRevision((value) => value + 1);
  }

  function resetListPage() {
    setResult(undefined);
    setListError("");
    setPage(1);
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
      setStatus("");
      setSearch("");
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
    <section className="blog-management admin-list-page">
      <header className="phead">
        <div className="phead__text">
          <h1>Blog Management</h1>
          {statusCounts && (
            <p className="daysum">
              <span>{statusCounts.published} published</span>
              <i aria-hidden="true" />
              <span>{statusCounts.draft} {statusCounts.draft === 1 ? "draft" : "drafts"}</span>
            </p>
          )}
        </div>
        <div className="phead__actions">
          <Link className="btn" href="/blog">View public blog</Link>
          <button type="button" className="ibtn admin-list-refresh" onClick={reload} disabled={busy || !!editor}
            title="Reload posts" aria-label="Reload posts">
            <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" className={!result && !listError ? "animate-spin" : undefined} />
          </button>
          <button className="btn btn--primary" type="button" disabled={busy || !!editor || !result} onClick={() => {
            setActionError("");
            setEditor({ values: emptyPost });
          }}><Plus size={16} aria-hidden="true" /> New post</button>
        </div>
      </header>
      <div className="tabs blog-status-tabs" role="group" aria-label="Blog post status filter">
        {STATUS_TABS.map(({ value, label }) => (
          <button type="button" key={value} aria-pressed={status === value} onClick={() => {
            if (status === value) return;
            resetListPage();
            setStatus(value);
          }}>
            <span>{label}</span>
            {statusCounts && <span className="badge">{value ? statusCounts[value] : statusCounts.published + statusCounts.draft}</span>}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <div className="toolbar__search inwrap">
          <Search size={16} strokeWidth={1.8} aria-hidden="true" />
          <input
            className="input"
            type="search"
            value={search}
            onChange={(event) => {
              resetListPage();
              setSearch(event.target.value);
            }}
            aria-label="Search blog posts"
            placeholder="Search title, summary, or author…"
          />
        </div>
        <SearchableSelect
          autoWidth
          pill
          ariaLabel="Filter posts by category"
          placeholder="All categories"
          searchPlaceholder="Search categories…"
          value={category || "all"}
          onChange={(value) => {
            const nextCategory = value === "all" ? "" : value as BlogCategory;
            if (category === nextCategory) return;
            resetListPage();
            setCategory(nextCategory);
          }}
          options={[{ value: "all", label: "All categories" }, ...Object.entries(BLOG_CATEGORIES).map(([value, label]) => ({ value, label }))]}
        />
        <div className="admin-list-page-size">
          <AdminPageSizeSelect pageSize={pageSize} onPageSizeChange={(size) => {
            if (size === pageSize) return;
            resetListPage();
            setPageSize(size);
          }} />
        </div>
      </div>
      {!editor && actionError && <p role="alert">{actionError}</p>}
      {listError ? <p role="alert">{listError} <button className="btn" onClick={reload}>Retry</button></p>
        : !result ? <p role="status">Loading posts…</p>
        : <section className="admin-card-grid" aria-label="Blog posts">
            {result.items.length === 0 ? (
              <p className="card muted admin-card-grid__empty">No posts in this view.</p>
            ) : result.items.map((post) => (
              <article className="card admin-record-card blog-admin-card" key={post.id}>
                <BlogCover post={post} sizes="(max-width: 600px) 100vw, 340px" thumbnail />
                <div className="admin-record-card__top">
                  <span className="muted">{BLOG_CATEGORIES[post.category]}</span>
                  <span className={`pill ${post.status === "published" ? "pill--good" : "pill--warn"}`}>
                    {post.status === "published" ? "Published" : "Draft"}
                  </span>
                </div>
                <h2>{post.title}</h2>
                <div className="admin-record-card__footer">
                  <div className="admin-record-card__actions">
                    {post.status === "published" && <Link className="btn btn--sm" href={`/blog/${post.id}`} aria-label={`View ${post.title}`}>View post</Link>}
                    <button className="btn btn--sm" type="button" disabled={busy} onClick={() => void edit(post.id)} aria-label={`Edit ${post.title}`}><Pencil size={14} aria-hidden="true" /> Edit</button>
                    <button className="btn btn--sm" type="button" disabled={busy} onClick={() => setPendingDelete(post)} aria-label={`Delete ${post.title}`}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </section>}
      {result && (
        <div className="admin-list-pagination">
          <AdminPagination currentPage={page} totalItems={result.total} pageSize={pageSize}
            itemLabel="posts" onPageChange={(nextPage) => {
              if (page === nextPage) return;
              setResult(undefined);
              setPage(nextPage);
            }} />
        </div>
      )}
      {editor && (
        <dialog
          ref={editorDialogRef}
          className="layer blog-editor-dialog"
          aria-labelledby="blog-editor-title"
          onCancel={(event) => {
            event.preventDefault();
            closeEditor();
          }}
        >
          <div className="scrim" onClick={closeEditor} />
          <div className="drawer drawer--wide">
            <div className="drawer__head">
              <div>
                <h2 id="blog-editor-title">{editor.id ? "Edit Blog Post" : "Create Blog Post"}</h2>
                <p>Set the post details and choose whether to publish it.</p>
              </div>
              <button className="ibtn ibtn--line" type="button" disabled={busy} onClick={closeEditor} aria-label="Close blog editor">
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>

            <form className="drawer__body blog-editor" onSubmit={save}>
              <fieldset className="card blog-editor__section" disabled={busy}>
                <div className="formgrid">
                  <label className="field span2">
                    <span>Title *</span>
                    <input className="input" autoFocus required maxLength={180} value={editor.values.title}
                      onChange={(event) => changeField("title", event.target.value)} />
                  </label>
                  <div className="field">
                    <span>Category</span>
                    <SearchableSelect
                      ariaLabel="Select blog category"
                      searchPlaceholder="Search category..."
                      value={editor.values.category}
                      onChange={(val) => changeField("category", val as BlogCategory)}
                      options={Object.entries(BLOG_CATEGORIES).map(([key, label]) => ({
                        value: key,
                        label,
                      }))}
                    />
                  </div>
                  <label className="field">
                    <span>Byline</span>
                    <input className="input" maxLength={120} placeholder="Kindro Talent" value={editor.values.author_name ?? ""}
                      onChange={(event) => changeField("author_name", event.target.value)} />
                  </label>
                  <label className="field span2">
                    <span>Cover image URL</span>
                    <input className="input" type="url" maxLength={1000} placeholder="https://" value={editor.values.cover_url ?? ""}
                      onChange={(event) => changeField("cover_url", event.target.value)} />
                  </label>
                </div>
              </fieldset>
              <fieldset className="card blog-editor__section" disabled={busy}>
                <label className="field">
                  <span>Summary *</span>
                  <textarea className="input textarea" required maxLength={500} rows={3} value={editor.values.summary}
                    onChange={(event) => changeField("summary", event.target.value)} />
                </label>
                <label className="field">
                  <span>Article *</span>
                  <textarea className="input textarea" required maxLength={40000} rows={10} value={editor.values.body}
                    onChange={(event) => changeField("body", event.target.value)} />
                </label>
              </fieldset>
              {actionError && <p className="blog-editor__error" role="alert">{actionError}</p>}
              <div className="blog-editor__footer">
                <div className="field">
                  <span>Visibility</span>
                  <SearchableSelect
                    ariaLabel="Select visibility"
                    disabled={busy}
                    searchPlaceholder="Search visibility..."
                    value={editor.values.status}
                    onChange={(val) => changeField("status", val as BlogPostInput["status"])}
                    options={[
                      { value: "draft", label: "Draft", sub: "Hidden from public journal" },
                      { value: "published", label: "Published", sub: "Visible to visitors" },
                    ]}
                  />
                </div>
                <div className="blog-toolbar">
                  <button className="btn" type="button" disabled={busy} onClick={closeEditor}>Cancel</button>
                  <button className="btn btn--primary" disabled={busy} type="submit">
                    {busy ? "Saving…" : editor.values.status === "published" ? "Save and publish" : "Save draft"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </dialog>
      )}
      <ConfirmModal open={!!pendingDelete} title="Delete blog post?"
        description={`“${pendingDelete?.title ?? ""}” will be removed from the blog and workspace.`}
        confirmLabel="Delete post" tone="danger" loading={busy}
        onCancel={() => setPendingDelete(undefined)} onConfirm={() => void remove()} />
    </section>
  );
}
