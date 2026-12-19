"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  Ban,
  Building2,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  Plus,
  Users,
  Video,
} from "lucide-react";
import type { ClientItem, InterviewItem, KanbanApplication } from "@/lib/api";
import { EmptyState } from "../AdminListControls";
import { Skeleton } from "../Skeleton";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface CalendarDayCell {
  date: Date;
  key: string;
  inMonth: boolean;
  isToday: boolean;
}

function isExternalUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export interface InterviewCalendarProps {
  currentMonth: Date;
  setCurrentMonth: Dispatch<SetStateAction<Date>>;
  calendarDays: CalendarDayCell[];
  eventsByDay: Map<string, InterviewItem[]>;
  selectedDayKey: string;
  setSelectedDayKey: (key: string) => void;
  selectedDayLabel: string;
  selectedDayEvents: InterviewItem[];
  loading: boolean;
  interviewsCount: number;
  appMap: Map<number, KanbanApplication>;
  clientMap: Map<number, ClientItem>;
  roundLabels: Record<string, string>;
  typeLabels: Record<string, string>;
  formatTimeShort: (iso: string) => string;
  statusPillClass: (status: string) => string;
  resultPillClass: (result: string) => string;
  onJumpToday: () => void;
  onOpenScheduleDrawer: (dateKey?: string) => void;
  onOpenEditDrawer: (item: InterviewItem) => void;
  onOpenFeedbackDrawer: (item: InterviewItem) => void;
  onCancelInterview: (item: InterviewItem) => void;
}

export function InterviewCalendar({
  currentMonth,
  setCurrentMonth,
  calendarDays,
  eventsByDay,
  selectedDayKey,
  setSelectedDayKey,
  selectedDayLabel,
  selectedDayEvents,
  loading,
  interviewsCount,
  appMap,
  clientMap,
  roundLabels,
  typeLabels,
  formatTimeShort,
  statusPillClass,
  resultPillClass,
  onJumpToday,
  onOpenScheduleDrawer,
  onOpenEditDrawer,
  onOpenFeedbackDrawer,
  onCancelInterview,
}: InterviewCalendarProps) {
  return (
    <div className="ical-layout">
      <section className="card ical-board" aria-label="Monthly interview calendar">
        <header className="ical-board__head">
          <div className="ical-board__title">
            <Calendar size={18} strokeWidth={1.9} aria-hidden="true" />
            <h2>
              {currentMonth.toLocaleDateString([], { month: "long", year: "numeric" })}
            </h2>
          </div>
          <div className="ical-board__nav">
            <button type="button" className="btn btn--sm" onClick={onJumpToday}>
              Today
            </button>
            <button
              type="button"
              className="ibtn ibtn--line"
              aria-label="Previous month"
              onClick={() =>
                setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
              }
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="ibtn ibtn--line"
              aria-label="Next month"
              onClick={() =>
                setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
              }
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </header>

        <div className="ical-weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="ical-grid" role="grid" aria-label="Calendar days">
          {calendarDays.map((cell) => {
            const dayEvents = eventsByDay.get(cell.key) ?? [];
            const isSelected = cell.key === selectedDayKey;
            return (
              <div
                key={cell.key}
                role="gridcell"
                aria-selected={isSelected}
                tabIndex={0}
                className={`ical-cell${cell.inMonth ? "" : " is-outside"}${cell.isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                onClick={() => {
                  setSelectedDayKey(cell.key);
                  if (!cell.inMonth) {
                    setCurrentMonth(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedDayKey(cell.key);
                  }
                }}
              >
                <div className="ical-cell__top">
                  <span className="ical-cell__num">{cell.date.getDate()}</span>
                  {dayEvents.length > 0 && (
                    <span className="ical-cell__count">{dayEvents.length}</span>
                  )}
                </div>
                <div className="ical-cell__events">
                  {dayEvents.slice(0, 3).map((ev) => {
                    const app = appMap.get(ev.application_id);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        className={`ical-chip ical-chip--${ev.status}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDayKey(cell.key);
                          onOpenEditDrawer(ev);
                        }}
                        title={`${formatTimeShort(ev.scheduled_at)} · ${app?.candidate_name || "Candidate"}`}
                      >
                        <span className="ical-chip__time">{formatTimeShort(ev.scheduled_at)}</span>
                        <span className="ical-chip__name">
                          {app?.candidate_name || `#${ev.application_id}`}
                        </span>
                      </button>
                    );
                  })}
                  {dayEvents.length > 3 && (
                    <span className="ical-cell__more">+{dayEvents.length - 3} more</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="card ical-agenda" aria-label="Selected day agenda">
        <header className="ical-agenda__head">
          <div>
            <span className="ical-agenda__eyebrow">Selected day</span>
            <h3>{selectedDayLabel}</h3>
          </div>
          <button
            type="button"
            className="btn btn--sm btn--lime"
            onClick={() => onOpenScheduleDrawer(selectedDayKey)}
          >
            <Plus size={13} /> Add
          </button>
        </header>

        {loading && interviewsCount === 0 ? (
          <div role="status" aria-label="Loading schedule" style={{ display: "grid", gap: 10 }}>
            <Skeleton style={{ width: "100%", height: 56 }} />
            <Skeleton style={{ width: "100%", height: 56 }} />
            <Skeleton style={{ width: "85%", height: 56 }} />
          </div>
        ) : selectedDayEvents.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={<CalendarPlus size={18} strokeWidth={1.8} />}
            title="No interviews scheduled"
            description="Pick another date on the calendar or schedule a round for this day."
            actions={
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => onOpenScheduleDrawer(selectedDayKey)}
              >
                <Plus size={13} /> Schedule on this day
              </button>
            }
          />
        ) : (
          <div className="ical-agenda__list">
            {selectedDayEvents.map((ev) => {
              const app = appMap.get(ev.application_id);
              const company = app?.client_id ? clientMap.get(app.client_id) : undefined;
              const canModify = ev.status === "scheduled" || ev.status === "rescheduled";
              return (
                <article key={ev.id} className="ical-event-card">
                  <div className="ical-event-card__top">
                    <span className="ical-event-card__time">
                      <Clock size={13} aria-hidden="true" />
                      {formatTimeShort(ev.scheduled_at)}
                    </span>
                    <div style={{ display: "inline-flex", gap: 4 }}>
                      <span className={statusPillClass(ev.status)}>
                        {ev.status.replace("_", " ")}
                      </span>
                      {ev.result && ev.result !== "pending" && (
                        <span className={resultPillClass(ev.result)}>
                          {ev.result.replace("_", " ")}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4>{app?.candidate_name || `Application #${ev.application_id}`}</h4>
                    <p className="muted">
                      {app?.job_title || "Recruitment application"} ·{" "}
                      {roundLabels[ev.round_name] || ev.round_name}
                    </p>
                  </div>

                  <div className="ical-event-card__meta">
                    {(company || app?.client_name) && (() => {
                      const assignedName = ev.contact_name || company?.contact_person;
                      const assignedPos = ev.contact_name ? ev.contact_position : company?.contact_position;
                      const assignedPhone = ev.contact_name ? ev.contact_phone : company?.contact_phone;
                      return (
                        <span>
                          <Building2 size={13} aria-hidden="true" />
                          <span>
                            <b>{company?.name || app?.client_name}</b>
                            {assignedName && (
                              <>
                                {" · "}
                                {assignedName}
                                {assignedPos ? ` (${assignedPos})` : ""}
                                {assignedPhone ? ` · ${assignedPhone}` : ""}
                              </>
                            )}
                          </span>
                        </span>
                      );
                    })()}
                    <span>
                      {ev.interview_type === "online" ? (
                        <Video size={13} aria-hidden="true" />
                      ) : ev.interview_type === "phone" ? (
                        <Phone size={13} aria-hidden="true" />
                      ) : (
                        <MapPin size={13} aria-hidden="true" />
                      )}
                      {ev.location_or_link ? (
                        isExternalUrl(ev.location_or_link) ? (
                          <a
                            href={ev.location_or_link}
                            target="_blank"
                            rel="noreferrer"
                            className="ical-link"
                          >
                            Join meeting <ExternalLink size={11} />
                          </a>
                        ) : (
                          ev.location_or_link
                        )
                      ) : (
                        typeLabels[ev.interview_type] || ev.interview_type
                      )}
                    </span>
                    {ev.interviewer_names?.length > 0 && (
                      <span>
                        <Users size={13} aria-hidden="true" />
                        {ev.interviewer_names.join(", ")}
                      </span>
                    )}
                  </div>

                  <div className="ical-event-card__actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => onOpenFeedbackDrawer(ev)}
                    >
                      <MessageSquarePlus size={13} /> Feedback
                    </button>
                    {canModify && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => onOpenEditDrawer(ev)}
                      >
                        <Pencil size={13} /> Reschedule
                      </button>
                    )}
                    {canModify && (
                      <button
                        type="button"
                        className="ibtn"
                        title="Cancel interview"
                        aria-label="Cancel interview"
                        style={{ color: "var(--bad)" }}
                        onClick={() => onCancelInterview(ev)}
                      >
                        <Ban size={14} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
