"use client";

import { useCallback, useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  submitBlotterReport,
  getMyBlottersAction,
  type MyBlotterRow,
} from "@/app/pwa/(Resident-PWA)/resident/blotter/actions";
import { getBlockedDatesAction } from "@/app/actions/blotter-dates-actions";

const TZ = "Asia/Manila";

type Screen = "requests" | "new";
type DisplayStatus = MyBlotterRow["blotter_status"] | "expired";

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Manila, as YYYY-MM-DD. */
function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/**
 * Pending or scheduled requests whose day has passed show as expired,
 * even before the database status job runs.
 */
function effectiveStatus(row: MyBlotterRow, today: string): DisplayStatus {
  const s = row.blotter_status;
  if (
    (s === "pending" || s === "scheduled") &&
    row.appointment_date !== null &&
    row.appointment_date < today
  ) {
    return "expired";
  }
  return s;
}

/** Year and month (1-12) of a YYYY-MM-DD key. */
function ymOf(key: string) {
  const [year, month] = key.split("-").map(Number);
  return { year, month };
}

function dayKey(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Number of days in a month, computed in UTC so the viewer's timezone doesn't matter. */
function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Weekday (0 = Sunday) of the 1st of a month, in UTC. */
function leadingBlanks(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

/** Moves a year/month pair forward or back by whole months. */
function shiftMonth(year: number, month: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** "December 2026" for a year and month. */
function monthLabel(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-12-01" -> "Dec 01, 2026". UTC is used because plain dates have no timezone. */
function formatDay(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-12-01" -> "Tuesday, December 1". */
function longDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "14:30" -> "2:30 PM". */
function formatTime(hhmm: string | null): string {
  if (!hhmm) return "";
  const [hour, minute] = hhmm.split(":").map(Number);
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${pad(minute)} ${period}`;
}

/** Filing time for a request, in Manila time. */
function formatFiled(isoString: string): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    timeZone: TZ,
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

const BLOTTER_TYPES = [
  "Community concern",
  "Neighbor dispute",
  "Noise complaint",
  "Safety issue",
  "Property issue",
  "Other",
];

/* Gold "Blotter" tile palette, lifted from the dashboard */
const GOLD_BTN =
  "bg-linear-to-b from-[#f2bd3d] to-[#c98a0e] " +
  "shadow-[0_8px_16px_rgba(201,138,14,0.35),inset_0_2px_0_rgba(255,255,255,0.45),inset_0_-3px_0_rgba(0,0,0,0.12)] " +
  "active:translate-y-0.5 active:shadow-[0_3px_8px_rgba(201,138,14,0.35),inset_0_2px_0_rgba(255,255,255,0.35)]";

/* Pressed-in field look so inputs match the raised tiles */
const FIELD =
  "w-full rounded-2xl border border-amber-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 " +
  "shadow-[inset_0_2px_4px_rgba(0,0,0,0.08)] placeholder:font-medium placeholder:text-slate-400 " +
  "focus:border-amber-500 focus:outline-none focus:ring-4 focus:ring-amber-300/50";

const STATUS_STYLE: Record<DisplayStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  scheduled: "border-blue-200 bg-blue-50 text-blue-700",
  rejected: "border-red-200 bg-red-50 text-red-700",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-700",
  expired: "border-slate-300 bg-slate-100 text-slate-600",
};

const STATUS_LABEL: Record<DisplayStatus, string> = {
  pending: "Waiting for time",
  scheduled: "Scheduled",
  rejected: "Not approved",
  completed: "Completed",
  expired: "Expired",
};

const DOT_STYLE: Record<DisplayStatus, string> = {
  pending: "bg-amber-500",
  scheduled: "bg-blue-500",
  rejected: "bg-red-400",
  completed: "bg-emerald-500",
  expired: "bg-slate-400",
};

function requestDetail(row: MyBlotterRow, status: DisplayStatus): string {
  if (status === "pending") {
    return `Requested for ${formatDay(row.appointment_date)}. The barangay will confirm your time.`;
  }
  if (status === "expired") {
    const date = formatDay(row.appointment_date);
    return row.blotter_status === "pending"
      ? `Requested for ${date}. This date has passed without a confirmed time.`
      : `${date}${row.appointment_time ? ` at ${formatTime(row.appointment_time)}` : ""}. This request/visit has passed by a week.`;
  }
  if (status === "rejected") {
    return row.rejection_reason
      ? `Reason: ${row.rejection_reason}`
      : "Your request was not approved.";
  }
  const date = formatDay(row.appointment_date);
  if (!row.appointment_time) {
    return status === "scheduled" ? `${date}. Time not set yet.` : date;
  }
  return `${date} at ${formatTime(row.appointment_time)}`;
}

function DocIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="#fff" aria-hidden="true">
      <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm7 1.5V8h4.5L13 3.5ZM7 12h10v1.6H7V12Zm0 3.4h10V17H7v-1.6Zm0-6.8h4v1.6H7V8.6Z" />
    </svg>
  );
}

export default function BlotterReportingForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [screen, setScreen] = useState<Screen>("requests");
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const [requestedDate, setRequestedDate] = useState("");
  const [blockedDates, setBlockedDates] = useState<Set<string>>(new Set());
  const [blockedError, setBlockedError] = useState("");

  const today = manilaToday();

  // Visible month in the New report calendar.
  const [view, setView] = useState(() => ymOf(today));

  // Visible month and selected day in the My requests calendar.
  const [requestView, setRequestView] = useState(() => ymOf(today));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // The resident's own requests.
  const [requests, setRequests] = useState<MyBlotterRow[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState("");

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    const res = await getMyBlottersAction();
    if (res.success) {
      setRequests(res.data);
      setRequestsError("");
    } else {
      setRequestsError(res.error);
    }
    setRequestsLoading(false);
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  // Requests grouped by their date. Pending = requested day, scheduled/completed = confirmed day.
  const requestsByDay = useMemo(() => {
    const map = new Map<string, MyBlotterRow[]>();
    for (const row of requests) {
      if (!row.appointment_date) continue;
      const list = map.get(row.appointment_date) ?? [];
      list.push(row);
      map.set(row.appointment_date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.appointment_time ?? "").localeCompare(b.appointment_time ?? ""));
    }
    return map;
  }, [requests]);

  const visibleRequests = selectedDay
    ? requestsByDay.get(selectedDay) ?? []
    : requests;

  // Load blocked dates whenever the New report calendar's month changes.
  useEffect(() => {
    let cancelled = false;
    const from = dayKey(view.year, view.month, 1);
    const next = shiftMonth(view.year, view.month, 1);
    const to = dayKey(next.year, next.month, 1);

    setBlockedError("");

    getBlockedDatesAction({ from, to })
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setBlockedDates(new Set(res.data));
        } else {
          setBlockedDates(new Set());
          setBlockedError("Could not load unavailable dates. Please try again later.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBlockedDates(new Set());
          setBlockedError("Could not load unavailable dates. Please try again later.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [view.year, view.month]);

  const firstWeekday = leadingBlanks(view.year, view.month);
  const monthDays = daysInMonth(view.year, view.month);

  const requestFirstWeekday = leadingBlanks(requestView.year, requestView.month);
  const requestMonthDays = daysInMonth(requestView.year, requestView.month);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const readField = (name: string) => {
      const value = formData.get(name);
      return typeof value === "string" ? value.trim() : "";
    };

    if (!requestedDate || requestedDate < today) {
      setSubmissionMessage("");
      setSubmissionError("Please select an available visit date.");
      return;
    }
    if (blockedDates.has(requestedDate)) {
      setSubmissionMessage("");
      setSubmissionError("That date is not available. Please pick another day.");
      return;
    }

    setSubmissionError("");
    setSubmissionMessage("");

    const submittedDate = requestedDate;

    startTransition(async () => {
      const result = await submitBlotterReport({
        concernType: readField("concernType"),
        concern: readField("concern"),
        location: readField("location"),
        requestedHelp: readField("requestedHelp"),
        requestedDate: submittedDate,
      });

      if (!result.ok) {
        setSubmissionError(result.error);
        return;
      }

      setSubmissionMessage(`Report submitted. Reference #${result.id}.`);
      form.reset();
      setRequestedDate("");
      setRequestView(ymOf(submittedDate));
      setSelectedDay(submittedDate);
      void loadRequests();
      setScreen("requests");
    });
  }

  const toggleClass = (active: boolean) =>
    `flex-1 rounded-xl py-2.5 text-sm font-extrabold transition ${
      active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
    }`;

  return (
    <main className="h-dvh overflow-y-auto overscroll-contain bg-white px-5 pb-10 pt-5 text-slate-900">
      <section className="mx-auto w-full max-w-md">
        {/* Back button */}
        <button
          type="button"
          onClick={() => router.push("/pwa/resident/dashboard")}
          className="mb-5 inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-extrabold text-slate-700 shadow-[0_3px_8px_rgba(0,0,0,0.1)] active:translate-y-px"
        >
          <span aria-hidden="true">←</span> Back
        </button>

        {/* Gold logo and title */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div
            className={`mb-3 flex h-20 w-20 items-center justify-center rounded-3xl ${GOLD_BTN}`}
            aria-hidden="true"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-700/25 shadow-[inset_0_2px_4px_rgba(0,0,0,0.25)]">
              <DocIcon />
            </span>
          </div>
          <h1 className="text-2xl font-extrabold leading-tight">Blotter</h1>
          <p className="mt-1 max-w-xs text-sm font-bold leading-snug text-slate-700">
            Describe your concern and the barangay will respond.
          </p>
        </div>

        {/* Toggle between the two screens */}
        <div
          role="tablist"
          aria-label="Blotter sections"
          className="mb-6 flex gap-1 rounded-2xl bg-amber-100/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={screen === "requests"}
            onClick={() => setScreen("requests")}
            className={toggleClass(screen === "requests")}
          >
            My requests
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={screen === "new"}
            onClick={() => setScreen("new")}
            className={toggleClass(screen === "new")}
          >
            File a blotter report
          </button>
        </div>

        {/* MY REQUESTS: calendar + list */}
        {screen === "requests" && (
          <div className="space-y-5">
            {requestsLoading ? (
              <p className="text-sm font-semibold text-slate-500">Loading your requests...</p>
            ) : requestsError ? (
              <p role="alert" className="text-sm font-bold text-red-800">
                {requestsError}
              </p>
            ) : (
              <>
                {/* Calendar of the resident's own requests */}
                <div className="rounded-3xl border border-amber-100 bg-linear-to-b from-amber-50 to-white p-5 shadow-[0_10px_24px_rgba(201,138,14,0.15)]">
                  <div className="mb-3 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => setRequestView((v) => shiftMonth(v.year, v.month, -1))}
                      className="rounded-lg px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      ‹
                    </button>
                    <h3 aria-live="polite" className="text-sm font-extrabold text-slate-800">
                      {monthLabel(requestView.year, requestView.month)}
                    </h3>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => setRequestView((v) => shiftMonth(v.year, v.month, 1))}
                      className="rounded-lg px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      ›
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => (
                      <span key={weekday} className="py-1 text-xs font-bold text-slate-500">
                        {weekday}
                      </span>
                    ))}

                    {Array.from({ length: requestFirstWeekday }, (_, index) => (
                      <div key={`req-empty-${index}`} aria-hidden="true" />
                    ))}

                    {Array.from({ length: requestMonthDays }, (_, index) => {
                      const day = index + 1;
                      const key = dayKey(requestView.year, requestView.month, day);
                      const dayRows = requestsByDay.get(key) ?? [];
                      const isSelected = key === selectedDay;
                      const isToday = key === today;
                      const dots = dayRows.slice(0, 3);

                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={`${longDay(key)}, ${dayRows.length} request${
                            dayRows.length === 1 ? "" : "s"
                          }`}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedDay((current) => (current === key ? null : key))}
                          className={`flex aspect-square w-full flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-bold transition focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                            isSelected
                              ? "bg-amber-600 text-white"
                              : "text-slate-700 hover:bg-amber-100"
                          } ${isToday && !isSelected ? "ring-1 ring-amber-400" : ""}`}
                        >
                          <span>{day}</span>
                          {dots.length > 0 && (
                            <span className="flex gap-0.5">
                              {dots.map((row) => {
                                const dotStatus = effectiveStatus(row, today);
                                return (
                                  <span
                                    key={row.id}
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isSelected ? "bg-white" : DOT_STYLE[dotStatus]
                                    }`}
                                  />
                                );
                              })}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[11px] font-semibold text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-500" /> Requested
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-blue-500" /> Scheduled
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" /> Completed
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-400" /> Not approved
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-slate-400" /> Expired
                    </span>
                  </div>
                </div>

                {/* Selected day header, or all requests */}
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold">
                    {selectedDay ? longDay(selectedDay) : "All my requests"}
                  </h2>
                  {selectedDay && (
                    <button
                      type="button"
                      onClick={() => setSelectedDay(null)}
                      className="text-xs font-bold text-amber-800 underline"
                    >
                      Show all
                    </button>
                  )}
                </div>

                {/* List */}
                {visibleRequests.length === 0 ? (
                  <div className="rounded-3xl border border-amber-100 bg-linear-to-b from-amber-50 to-white p-5 text-center shadow-[0_10px_24px_rgba(201,138,14,0.15)]">
                    <p className="text-sm font-semibold text-slate-500">
                      {selectedDay
                        ? "No requests on this day."
                        : "You have no blotter reports yet."}
                    </p>
                    {!selectedDay && (
                      <button
                        type="button"
                        onClick={() => setScreen("new")}
                        className={`mt-4 rounded-2xl px-5 py-3 text-sm font-extrabold text-white transition ${GOLD_BTN}`}
                      >
                        File a report
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {visibleRequests.map((row) => {
                      const status = effectiveStatus(row, today);
                      return (
                        <li
                          key={row.id}
                          className="rounded-2xl border border-amber-200 bg-white p-4 shadow-[inset_0_2px_4px_rgba(0,0,0,0.04)]"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="font-extrabold text-slate-900">{row.blotter_type}</p>
                            <span
                              className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[status]}`}
                            >
                              {STATUS_LABEL[status]}
                            </span>
                          </div>
                          <p className="mt-2 text-sm font-bold text-slate-700">
                            {requestDetail(row, status)}
                          </p>
                          {status === "scheduled" && row.appointment_time && (
                            <p className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-slate-800">
                              Please arrive by {formatTime(row.appointment_time)} for your scheduled visit.
                            </p>
                          )}
                          <p className="mt-1 text-[11px] font-medium text-slate-500">
                            Reference #{row.id} • Filed {formatFiled(row.created_at)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {/* NEW REPORT */}
        {screen === "new" && (
          <div className="rounded-3xl border border-amber-100 bg-linear-to-b from-amber-50 to-white p-5 shadow-[0_10px_24px_rgba(201,138,14,0.15)]">
            <form onSubmit={handleSubmit} className="space-y-5">
              <label className="block">
                <span className="mb-1.5 block text-sm font-extrabold">Blotter type</span>
                <select name="concernType" required defaultValue="" className={FIELD}>
                  <option value="" disabled>
                    Select a type
                  </option>
                  {BLOTTER_TYPES.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-extrabold">What is your main concern?</span>
                <textarea
                  name="concern"
                  required
                  rows={4}
                  placeholder="Describe what happened and who or what is affected."
                  className={`${FIELD} resize-y`}
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-extrabold">Where did this happen? (optional)</span>
                <input
                  name="location"
                  type="text"
                  placeholder="Street, landmark, or location"
                  className={FIELD}
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-extrabold">How can the barangay help you?</span>
                <textarea
                  name="requestedHelp"
                  required
                  rows={3}
                  placeholder="Describe the help or outcome you are requesting."
                  className={`${FIELD} resize-y`}
                />
              </label>

              <fieldset>
                <legend className="mb-1.5 text-sm font-extrabold">Choose a visit date</legend>
                <p className="mb-3 text-xs font-medium text-slate-600">
                  The barangay will confirm your time. Gray dates are unavailable.
                </p>

                <div className="rounded-2xl border border-amber-200 bg-white p-3 shadow-[inset_0_2px_4px_rgba(0,0,0,0.05)]">
                  <div className="mb-3 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}
                      className="rounded-lg px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      ‹
                    </button>
                    <h3 aria-live="polite" className="text-sm font-extrabold text-slate-800">
                      {monthLabel(view.year, view.month)}
                    </h3>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}
                      className="rounded-lg px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      ›
                    </button>
                  </div>

                  <div
                    role="grid"
                    aria-label={monthLabel(view.year, view.month)}
                    className="grid grid-cols-7 gap-1 text-center"
                  >
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => (
                      <span key={weekday} role="columnheader" className="py-1 text-xs font-bold text-slate-500">
                        {weekday}
                      </span>
                    ))}

                    {Array.from({ length: firstWeekday }, (_, index) => (
                      <div key={`empty-${index}`} role="gridcell" aria-hidden="true" />
                    ))}

                    {Array.from({ length: monthDays }, (_, index) => {
                      const day = index + 1;
                      const key = dayKey(view.year, view.month, day);
                      const isPast = key < today;
                      const isBlocked = blockedDates.has(key);
                      const isDisabled = isPast || isBlocked;
                      const isSelected = key === requestedDate;

                      const stateClass = isSelected
                        ? "bg-amber-600 text-white"
                        : isBlocked
                          ? "cursor-not-allowed bg-slate-100 text-slate-400 line-through"
                          : isPast
                            ? "cursor-not-allowed text-slate-300"
                            : "text-slate-700 hover:bg-amber-100";

                      return (
                        <div key={key} role="gridcell">
                          <button
                            type="button"
                            aria-label={`${key}${isBlocked ? ", unavailable" : ""}`}
                            aria-pressed={isSelected}
                            disabled={isDisabled}
                            onClick={() => {
                              setRequestedDate(key);
                              setSubmissionError("");
                            }}
                            className={`aspect-square w-full rounded-full text-sm font-bold transition focus:outline-none focus:ring-2 focus:ring-amber-500 ${stateClass}`}
                          >
                            {day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {blockedError && (
                  <p className="mt-2 text-xs font-bold text-red-700" role="alert">
                    {blockedError}
                  </p>
                )}

                <p className="mt-2 text-sm font-bold text-slate-700" aria-live="polite">
                  {requestedDate
                    ? `Selected: ${longDay(requestedDate)}`
                    : "No visit date selected."}
                </p>
              </fieldset>

              <button
                type="submit"
                disabled={isPending}
                className={`w-full rounded-2xl px-4 py-4 text-base font-extrabold text-white transition disabled:opacity-60 ${GOLD_BTN}`}
              >
                {isPending ? "Submitting..." : "Submit report"}
              </button>
            </form>

            {submissionError && (
              <p
                role="alert"
                className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800"
              >
                {submissionError}
              </p>
            )}
          </div>
        )}

        {submissionMessage && screen === "requests" && (
          <p
            role="status"
            className="mt-5 rounded-2xl bg-linear-to-b from-emerald-400 to-emerald-600 p-4 text-sm font-bold text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.35)]"
          >
            {submissionMessage}
          </p>
        )}

        <p className="mt-8 text-center text-xs font-bold italic text-slate-500">Pindot mo, Rescue ko</p>
      </section>
    </main>
  );
}