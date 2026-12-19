"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { PublicJobItem } from "@/lib/api";
import { formatPublicLocation, getJobRouteRef } from "@/lib/jobHelpers";
import { usePublicLanguage } from "./usePublicLanguage";

function getWorkplacePhoto(department: string) {
  if (/finance|account/i.test(department)) return "finance";
  if (/operat|supply|logistics/i.test(department)) return "operations";
  if (/tech|engineer/i.test(department)) return "engineering";
  if (/market|design|product/i.test(department)) return "creative";
  if (/sales|business development/i.test(department)) return "sales";
  return "people";
}

export function HomeJobCarousel({ jobs }: { jobs: PublicJobItem[] }) {
  const { t } = usePublicLanguage();
  const [selectedIndex, setSelectedIndex] = useState(2);
  const count = jobs.length;

  if (count === 0) return null;

  const currentIndex = selectedIndex % count;
  const visibleCount = Math.min(count, 5);
  const firstOffset = -Math.floor((visibleCount - 1) / 2);
  const activeJob = jobs[currentIndex];

  function turn(direction: number) {
    setSelectedIndex((index) => (index + direction + count) % count);
  }

  return (
    <section className="home-job-carousel" aria-label={t("Featured open positions")}>
      <div className="home-job-carousel__line" aria-hidden="true" />
      <div className="home-job-carousel__cards">
        {Array.from({ length: visibleCount }, (_, index) => {
          const offset = firstOffset + index;
          const job = jobs[(currentIndex + offset + count) % count];

          return (
            <div className="home-job-carousel__slot" key={job.id} data-offset={offset}>
              <Link className="home-job-carousel__card" href={`/jobs/${getJobRouteRef(job)}`}>
                <Image
                  src={`/hero-jobs/${getWorkplacePhoto(job.department)}.webp`}
                  alt=""
                  width={512}
                  height={512}
                  unoptimized
                />
                <small>{job.job_code}</small>
                <span>{job.title}</span>
              </Link>
              <div className="home-job-carousel__caption">{formatPublicLocation(job, t)}</div>
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="home-job-carousel__controls">
          <button type="button" onClick={() => turn(-1)} aria-label={t("Previous")}>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <span aria-hidden="true">{currentIndex + 1} / {count}</span>
          <button type="button" onClick={() => turn(1)} aria-label={t("Next")}>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          <span className="sr-only" aria-live="polite">{activeJob.title}</span>
        </div>
      )}
    </section>
  );
}
