"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Newspaper, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  BLOG_CATEGORIES, BLOG_PAGE_SIZE, deleteBlogPost, fetchBlogPost, fetchBlogPosts, saveBlogPost,
  type BlogCategory, type BlogPostInput, type BlogPostSummary,
} from "@/lib/api";
import {
  BulkActionBar,
  EmptyState,
  FilterTabs,
  FilterToolbar,
  PageHeader,
  SelectAllControl,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { AdminPagination } from "./AdminPagination";
import { DatePeriod, getDatePeriodIsoRange } from "@/lib/dateFilter";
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
  const [periodFilter, setPeriodFilter] = useState<DatePeriod>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(BLOG_PAGE_SIZE);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<{ id?: number; values: BlogPostInput }>();
  const [pendingDelete, setPendingDelete] = useState<BlogPostSummary>();
  const [pendingBulkDelete, setPendingBulkDelete] = useState<BlogPostSummary[]>();
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const editorDialogRef = useRef<HTMLDialogElement>(null);
  const editorOpen = Boolean(editor);
  const postSelection = useSelection(
    result?.items ?? [],
    (post) => post.id,
    `${status}|${category}|${periodFilter}|${search}|${page}|${pageSize}`
  );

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
    fetchBlogPosts(page, category, true, controller.signal, {
      pageSize,
      search,
      status,
      ...getDatePeriodIsoRange(periodFilter),
    })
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
  }, [page, category, periodFilter, revision, pageSize, search, status]);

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
    const targets = pendingBulkDelete ?? (pendingDelete ? [pendingDelete] : []);
    if (!targets.length || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await Promise.all(targets.map((post) => deleteBlogPost(post.id)));
      postSelection.clear();
      reload();
      onShowToast(targets.length === 1 ? "Post deleted" : `${targets.length} posts deleted`);
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setPendingDelete(undefined);
      setPendingBulkDelete(undefined);
      setBusy(false);
    }
  }

  function changeField<K extends keyof BlogPostInput>(key: K, value: BlogPostInput[K]) {
    setEditor((current) => current && { ...current, values: { ...current.values, [key]: value } });
  }

  return (
    <section className="blog-management admin-list-page">
      <PageHeader
        title="Blog Management"
        meta={
          statusCounts
            ? [
                `${statusCounts.published} published`,
                `${statusCounts.draft} ${statusCounts.draft === 1 ? "draft" : "drafts"}`,
              ]
            : undefined
        }
        onRefresh={reload}
        refreshing={!result && !listError}
        refreshDisabled={busy || !!editor}
        refreshLabel="Reload posts"
        actions={
          <>
            <Link className="btn" href="/blog">View public blog</Link>
            <button className="btn btn--primary" type="button" disabled={busy || !!editor || !result} onClick={() => {
              setActionError("");
              setEditor({ values: emptyPost });
            }}><Plus size={16} aria-hidden="true" /> New post</button>
          </>
        }
      />
      <FilterTabs
        className="blog-status-tabs"
        ariaLabel="Blog post status filter"
        value={status}
        onChange={(nextStatus) => {
          if (status === nextStatus) return;
          resetListPage();
          setStatus(nextStatus);
        }}
        tabs={STATUS_TABS.map(({ value, label }) => ({
          value,
          label,
          count: statusCounts ? (value ? statusCounts[value] : statusCounts.published + statusCounts.draft) : undefined,
        }))}
      />
      <FilterToolbar
        searchValue={search}
        onSearchChange={(val) => {
          resetListPage();
          setSearch(val);
        }}
        searchType="search"
        searchLabel="Search blog posts"
        searchPlaceholder="Search title, summary, or author…"
        filters={
          <>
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
            <SelectAllControl selection={postSelection} ariaLabel="Select all visible blog posts" />
          </>
        }
        periodFilter={periodFilter}
        onPeriodFilterChange={(nextPeriod) => {
          if (periodFilter === nextPeriod) return;
          resetListPage();
          setPeriodFilter(nextPeriod);
        }}
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          if (size === pageSize) return;
          resetListPage();
          setPageSize(size);
        }}
      />
      <BulkActionBar
        selectedCount={postSelection.selectedCount}
        itemLabel={postSelection.selectedCount === 1 ? "post" : "posts"}
        onClear={postSelection.clear}
        actions={
          <button
            type="button"
            className="btn btn--danger btn--sm"
            disabled={busy}
            onClick={() => setPendingBulkDelete(postSelection.selectedItems)}
          >
            <Trash2 size={13} aria-hidden="true" /> Delete selected ({postSelection.selectedCount})
          </button>
        }
      />
      {!editor && actionError && <p role="alert">{actionError}</p>}
      {listError ? <p role="alert">{listError} <button className="btn" onClick={reload}>Retry</button></p>
        : !result ? (
          <section className="admin-card-grid" aria-label="Blog posts" aria-busy="true">
            <EmptyState
              loading
              icon={<Newspaper size={20} strokeWidth={1.8} />}
              title="Loading blog posts…"
              description="Fetching articles and drafts from your workspace."
            />
          </section>
        ) : <section className="admin-card-grid" aria-label="Blog posts">
            {result.items.length === 0 ? (
              <EmptyState
                icon={<Newspaper size={20} strokeWidth={1.8} />}
                title={search || status || category ? "No posts match this view" : "No blog posts yet"}
                description="Clear active filters or publish a new story for your journal."
                actions={
                  <>
                    {(search || status || category) && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          resetListPage();
                          setSearch("");
                          setStatus("");
                          setCategory("");
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={busy || !!editor}
                      onClick={() => {
                        setActionError("");
                        setEditor({ values: emptyPost });
                      }}
                    >
                      <Plus size={15} /> New post
                    </button>
                  </>
                }
              />
            ) : result.items.map((post) => (
              <article
                className={`card admin-record-card blog-admin-card${postSelection.isSelected(post.id) ? " is-selected" : ""}`}
                key={post.id}
              >
                <BlogCover post={post} sizes="(max-width: 600px) 100vw, 340px" thumbnail />
                <div className="admin-record-card__top">
                  <div className="admin-record-card__select">
                    <SelectCheckbox
                      checked={postSelection.isSelected(post.id)}
                      onChange={() => postSelection.toggleItem(post.id)}
                      ariaLabel={`Select ${post.title}`}
                    />
                    <span className="muted">{BLOG_CATEGORIES[post.category]}</span>
                  </div>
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
        <AdminPagination
          footer
          currentPage={page}
          totalItems={result.total}
          pageSize={pageSize}
          itemLabel="posts"
          onPageChange={(nextPage) => {
            if (page === nextPage) return;
            setResult(undefined);
            setPage(nextPage);
          }}
        />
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
                    <input className="input" maxLength={120} placeholder="First Solutions" value={editor.values.author_name ?? ""}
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
      <ConfirmModal
        open={!!pendingDelete || Boolean(pendingBulkDelete?.length)}
        title={
          pendingBulkDelete?.length
            ? `Delete ${pendingBulkDelete.length} selected ${pendingBulkDelete.length === 1 ? "post" : "posts"}?`
            : "Delete blog post?"
        }
        description={
          pendingBulkDelete?.length
            ? "Selected posts will be permanently removed from the blog and workspace."
            : `“${pendingDelete?.title ?? ""}” will be removed from the blog and workspace.`
        }
        confirmLabel={
          pendingBulkDelete?.length
            ? `Delete (${pendingBulkDelete.length})`
            : "Delete post"
        }
        tone="danger"
        loading={busy}
        onCancel={() => {
          setPendingDelete(undefined);
          setPendingBulkDelete(undefined);
        }}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
