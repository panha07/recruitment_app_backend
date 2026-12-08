import { Suspense } from "react";
import { PublicBlogArticle } from "@/components/PublicBlogView";
import { PublicNotFoundView } from "@/components/PublicNotFoundView";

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
