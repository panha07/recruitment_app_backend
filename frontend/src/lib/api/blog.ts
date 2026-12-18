import { apiFetch } from "./client";

export const BLOG_CATEGORIES = {
  company_activity: "Company Activity",
  csr: "CSR",
} as const;

export type BlogCategory = keyof typeof BLOG_CATEGORIES;
export type BlogPostInput = {
  title: string;
  category: BlogCategory;
  summary: string;
  body: string;
  cover_url: string | null;
  author_name: string | null;
  status: "draft" | "published";
};
export type BlogPostSummary = Omit<BlogPostInput, "body"> & {
  id: number;
  published_at: string | null;
};
export type BlogPost = BlogPostSummary & Pick<BlogPostInput, "body">;

const ADMIN_BLOG = "/admin/blog/posts";
const PUBLIC_BLOG = "/public/blog/posts";
export const BLOG_PAGE_SIZE = 10;

export function fetchBlogPosts(
  page: number,
  category: BlogCategory | "",
  admin = false,
  signal?: AbortSignal,
  options?: {
    pageSize?: number;
    search?: string;
    status?: BlogPostInput["status"] | "";
    date_from?: string;
    date_to?: string;
  }
) {
  const params = new URLSearchParams({ page: String(page) });
  if (category) params.set("category", category);
  if (admin && options) {
    if (options.pageSize !== undefined) params.set("per_page", String(options.pageSize));
    if (options.search?.trim()) params.set("q", options.search.trim());
    if (options.status) params.set("status", options.status);
    if (options.date_from) params.set("date_from", options.date_from);
    if (options.date_to) params.set("date_to", options.date_to);
  }
  return apiFetch<{
    items: BlogPostSummary[];
    total: number;
    status_counts?: Record<BlogPostInput["status"], number>;
  }>(`${admin ? ADMIN_BLOG : PUBLIC_BLOG}?${params}`, { signal, cache: "no-store" });
}

export function fetchBlogPost(id: number | string, admin = false, signal?: AbortSignal) {
  return apiFetch<BlogPost>(`${admin ? ADMIN_BLOG : PUBLIC_BLOG}/${encodeURIComponent(id)}`, {
    signal,
    cache: "no-store",
  });
}

export function saveBlogPost(payload: BlogPostInput, id?: number) {
  return apiFetch<BlogPost>(id === undefined ? ADMIN_BLOG : `${ADMIN_BLOG}/${id}`, {
    method: id === undefined ? "POST" : "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteBlogPost(id: number) {
  return apiFetch<void>(`${ADMIN_BLOG}/${id}`, { method: "DELETE" });
}
