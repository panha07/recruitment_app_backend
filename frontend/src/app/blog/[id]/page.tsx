import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PublicBlogArticle } from "@/components/PublicBlogView";

export default function BlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="pub-loading">Loading post…</div>}>
      <BlogPostContent params={params} />
    </Suspense>
  );
}

async function BlogPostContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  return <PublicBlogArticle key={id} id={id} />;
}
