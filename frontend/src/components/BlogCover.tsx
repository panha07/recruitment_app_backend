"use client";

import { useState } from "react";
import Image from "next/image";
import type { BlogPostSummary } from "@/lib/api";

const fallbackPhotos = {
  company_activity: ["/hero-jobs/people.webp", "/hero-jobs/operations.webp"],
  csr: ["/hero-jobs/creative.webp", "/hero-jobs/sales.webp"],
};

export function BlogCover({ post, sizes, thumbnail = false }: { post: BlogPostSummary; sizes: string; thumbnail?: boolean }) {
  const [failed, setFailed] = useState(false);
  const photos = fallbackPhotos[post.category];
  const src = !failed && post.cover_url ? post.cover_url : photos[post.id % photos.length];
  return (
    <div className={thumbnail ? "blog-cover blog-cover--thumbnail" : "blog-cover"}>
      <Image src={src} alt="" fill sizes={sizes} unoptimized
        referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    </div>
  );
}
