import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicBlogArticle } from "@/components/PublicBlogView";
import { PublicNotFoundView } from "@/components/PublicNotFoundView";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:5000";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (/^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))) {
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v1/public/blog/posts/${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(1200), next: { revalidate: 60 } }
      );
      if (res.ok) {
        const post = (await res.json()) as { title?: string; summary?: string };
        if (post.title) {
          return {
            title: `${post.title} — First Solutions Blog`,
            description: post.summary || "Stories, CSR updates, and company activities from First Solutions.",
          };
        }
      }
    } catch {
      // Fallback cleanly if backend is unreachable.
    }
  }
  return {
    title: "Blog & Activities — First Solutions",
    description: "Company activities, community outreach, and hiring insights from First Solutions.",
  };
}

export default function BlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="pub-loading">Loading post…</div>}>
      <BlogPostContent params={params} />
    </Suspense>
  );
}

async function BlogPostContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return <PublicNotFoundView missingPost />;
  return <PublicBlogArticle key={id} id={id} />;
}
