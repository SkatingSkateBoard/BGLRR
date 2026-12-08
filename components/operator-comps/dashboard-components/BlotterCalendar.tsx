"use client";

import * as React from "react";
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCw,
} from "lucide-react";
import {
  getBlotterCalendarAction,
  type BlotterRow,
  type BlotterStatus,
} from "@/app/actions/blotter-actions";
import {
  getBlockedDatesAction,
  setBlockedDateAction,
} from "@/app/actions/blotter-dates-actions";
import { DATE_RE } from "@/app/actions/blotter-constants";

const MANILA_TZ = "Asia/Manila";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_CHIPS_PER_CELL = 2;

type YearMonth = { year: number; month: number }; // month is 1-12
type CalendarStatus = Extract<BlotterStatus, "scheduled" | "completed">;

const statusStyle: Record<
  CalendarStatus,
  { chip: string; dot: string; pill: string; label: string }
> = {
  scheduled: {
    chip: "bg-blue-50 text-blue-800 hover:bg-blue-100",
    dot: "bg-blue-500",
    pill: "border-blue-200 bg-blue-50 text-blue-700",
    label: "Scheduled",
  },
  completed: {
    chip: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
    dot: "bg-emerald-500",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
    label: "Completed",
  },
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Manila, as YYYY-MM-DD. */
function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: MANILA_TZ }).format(new Date());
}

function currentYearMonth(): YearMonth {
  const [year, month] = manilaToday().split("-").map(Number);
  return { year, month };
}

function dayKey({ year, month }: YearMonth, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function daysInMonth({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Weekday (0 = Sunday) of the 1st. UTC avoids local-timezone shifts. */
function leadingBlanks({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

function shiftMonth(ym: YearMonth, delta: number): YearMonth {
  const d = new Date(Date.UTC(ym.year, ym.month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** [from, to) for the visible month, as YYYY-MM-DD. */
function monthRange(ym: YearMonth) {
  return { from: dayKey(ym, 1), to: dayKey(shiftMonth(ym, 1), 1) };
}

function monthLabel({ year, month }: YearMonth): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function longDateLabel(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "08:30" -> "8:30 AM". */
function formatTime(hhmm: string | null): string {
  if (!hhmm) return "";
  const [hour, minute] = hhmm.split(":").map(Number);
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${pad(minute)} ${period}`;
}

function residentName(item: BlotterRow): string {
  return item.resident
    ? `${item.resident.first_name} ${item.resident.last_name}`
    : `Resident ID: ${item.resident_id}`;
}

function statusOf(item: BlotterRow): CalendarStatus {
  return item.blotter_status === "completed" ? "completed" : "scheduled";
}

/** Sort key for an appointment: date, then time. */
function sortKey(item: BlotterRow): string {
  return `${item.appointment_date ?? ""} ${item.appointment_time ?? ""}`;
}

export function BlotterCalendar() {
  const [ym, setYm] = React.useState<YearMonth>(currentYearMonth);
  const [items, setItems] = React.useState<BlotterRow[]>([]);
  const [blocked, setBlocked] = React.useState<Set<string>>(new Set());
  const [loadState, setLoadState] = React.useState<{
    key: string;
    error: string | null;
  } | null>(null);
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null);
  const [togglingDay, setTogglingDay] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  const today = React.useMemo(() => manilaToday(), []);
  const requestKey = `${JSON.stringify(ym)}:${reloadKey}`;
  const isLoading = loadState?.key !== requestKey;
  const error = loadState?.key === requestKey ? loadState.error : null;

  // Load appointments and blocked dates for the visible month together.
  React.useEffect(() => {
    let cancelled = false;
    let requestError: string | null = null;
    const { from, to } = monthRange(ym);

    Promise.all([
      getBlotterCalendarAction({ from, to }),
      getBlockedDatesAction({ from, to }),
    ])
      .then(([calendarRes, blockedRes]) => {
        if (cancelled) return;

        if (!calendarRes.success) {
          setItems([]);
          requestError = calendarRes.error;
          return;
        }
        setItems(calendarRes.data);

        if (blockedRes.success) {
          setBlocked(new Set(blockedRes.data));
        } else {
          setBlocked(new Set());
          requestError = blockedRes.error;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          requestError = "Could not load the calendar.";
        }
      })
      .finally(() => {
        if (!cancelled) setLoadState({ key: requestKey, error: requestError });
      });

    return () => {
      cancelled = true;
    };
  }, [ym, reloadKey, requestKey]);

  const visibleItems = items;

  const byDay = React.useMemo(() => {
    const map = new Map<string, BlotterRow[]>();
    for (const item of visibleItems) {
      if (!item.appointment_date) continue;
      const list = map.get(item.appointment_date) ?? [];
      list.push(item);
      map.set(item.appointment_date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    }
    return map;
  }, [visibleItems]);

  /** Upcoming appointments in the visible month, shown when no day is selected. */
  const upcoming = React.useMemo(
    () =>
      visibleItems
        .filter((i) => i.appointment_date && i.appointment_date >= today)
        .sort((a, b) => sortKey(a).localeCompare(sortKey(b))),
    [visibleItems, today],
  );

  const cells = React.useMemo(() => {
    const result: (string | null)[] = [];
    for (let i = 0; i < leadingBlanks(ym); i++) result.push(null);
    for (let d = 1; d <= daysInMonth(ym); d++) result.push(dayKey(ym, d));
    while (result.length % 7 !== 0) result.push(null);
    return result;
  }, [ym]);

  const weekCount = cells.length / 7;

  const changeMonth = (delta: number) => {
    setSelectedDay(null);
    setYm((current) => shiftMonth(current, delta));
  };

  const goToToday = () => {
    setSelectedDay(null);
    setYm(currentYearMonth());
  };

  const toggleDaySelection = (key: string) =>
    setSelectedDay((current) => (current === key ? null : key));

  /** Adds or removes a date from the local blocked set. Used for optimistic updates and rollback. */
  const applyBlocked = (key: string, isBlocked: boolean) =>
    setBlocked((prev) => {
      const next = new Set(prev);
      if (isBlocked) next.add(key);
      else next.delete(key);
      return next;
    });

  const handleToggleBlock = async (key: string, nextBlocked: boolean) => {
    if (!DATE_RE.test(key) || key < today || togglingDay) return;

    const dayAppointments = byDay.get(key) ?? [];
    if (
      nextBlocked &&
      dayAppointments.length > 0 &&
      !confirm(
        `${dayAppointments.length} appointment${dayAppointments.length === 1 ? " is" : "s are"} already scheduled on this day. Blocking it will not cancel ${dayAppointments.length === 1 ? "it" : "them"}. Block anyway?`,
      )
    ) {
      return;
    }

    setTogglingDay(key);
    applyBlocked(key, nextBlocked); // optimistic

    try {
      const res = await setBlockedDateAction({ date: key, blocked: nextBlocked });
      if (!res.success) {
        applyBlocked(key, !nextBlocked); // roll back
        alert(res.error);
      }
    } catch {
      applyBlocked(key, !nextBlocked);
      alert("Could not update this date. Please try again.");
    } finally {
      setTogglingDay(null);
    }
  };

  const selectedItems = selectedDay ? byDay.get(selectedDay) ?? [] : [];
  const agendaItems = selectedDay ? selectedItems : upcoming;
  const selectedIsPast = selectedDay ? selectedDay < today : false;
  const selectedIsBlocked = selectedDay ? blocked.has(selectedDay) : false;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-sm lg:flex-row">
      {/* CALENDAR */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* TOOLBAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="inline-flex overflow-hidden rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-gray-50"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="h-4 w-px self-center bg-gray-200" />
              <button
                type="button"
                onClick={() => changeMonth(1)}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-gray-50"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <button
              type="button"
              onClick={goToToday}
              className="h-8 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
            >
              Today
            </button>
            <h3 className="text-base font-semibold text-gray-900" aria-live="polite">
              {monthLabel(ym)}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-gray-500">
            {isLoading && <span className="animate-pulse text-gray-400">Loading…</span>}
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Scheduled
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Completed
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-gray-400" />
              Blocked
            </span>
          </div>
        </div>

        {error && (
          <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-5 py-2.5 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              <RotateCw size={12} /> Retry
            </button>
          </div>
        )}

        {/* WEEKDAYS */}
        <div className="grid shrink-0 grid-cols-7 border-b border-gray-200/80">
          {WEEKDAYS.map((day) => (
            <div key={day} className="px-2 py-2 text-center text-xs font-semibold text-gray-500">
              {day}
            </div>
          ))}
        </div>

        {/* GRID */}
        <div
          aria-busy={isLoading}
          style={{ gridTemplateRows: `repeat(${weekCount}, minmax(0, 1fr))` }}
          className={`grid min-h-0 flex-1 grid-cols-7 transition-opacity ${
            isLoading ? "opacity-60" : ""
          }`}
        >
          {cells.map((key, idx) => {
            const isLastRow = idx >= cells.length - 7;
            const borderClasses = `${idx % 7 !== 6 ? "border-r" : ""} ${
              !isLastRow ? "border-b" : ""
            } border-gray-100`;

            if (!key) {
              return (
                <div key={`blank-${idx}`} className={`min-h-[88px] bg-gray-50/60 ${borderClasses}`} />
              );
            }

            const dayNumber = Number(key.slice(-2));
            const dayItems = byDay.get(key) ?? [];
            const isToday = key === today;
            const isSelected = key === selectedDay;
            const isPast = key < today;
            const isBlocked = blocked.has(key);
            const overflow = dayItems.length - MAX_CHIPS_PER_CELL;

            const background = isBlocked
              ? "bg-[repeating-linear-gradient(45deg,#f3f4f6_0,#f3f4f6_6px,#ffffff_6px,#ffffff_12px)]"
              : isSelected
                ? "bg-indigo-50/70"
                : "bg-white hover:bg-gray-50/70";

            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${longDateLabel(key)}, ${dayItems.length} appointment${
                  dayItems.length === 1 ? "" : "s"
                }${isBlocked ? ", blocked" : ""}`}
                onClick={() => toggleDaySelection(key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleDaySelection(key);
                  }
                }}
                className={`group flex min-h-[88px] min-w-0 cursor-pointer flex-col gap-1 overflow-hidden p-2 transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[rgb(35,35,184)] ${borderClasses} ${background} ${
                  isPast ? "opacity-60" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                      isToday
                        ? "bg-[rgb(35,35,184)] text-white"
                        : isSelected
                          ? "text-[rgb(35,35,184)]"
                          : "text-gray-700"
                    }`}
                  >
                    {dayNumber}
                  </span>
                  {isBlocked && (
                    <span className="rounded bg-white/80 px-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                      Blocked
                    </span>
                  )}
                </div>

                {dayItems.slice(0, MAX_CHIPS_PER_CELL).map((item) => {
                  const s = statusStyle[statusOf(item)];
                  return (
                    <span
                      key={item.id}
                      className={`flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs transition-colors ${s.chip}`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.dot}`} />
                      <span className="truncate">
                        <span className="font-semibold">{formatTime(item.appointment_time)}</span>
                        <span className="opacity-80"> {residentName(item)}</span>
                      </span>
                    </span>
                  );
                })}

                {overflow > 0 && (
                  <span className="px-1.5 text-xs font-medium text-[rgb(35,35,184)]">
                    +{overflow} more
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* AGENDA PANEL */}
      <aside className="flex w-full shrink-0 flex-col border-t border-gray-200/80 bg-gray-50/40 lg:w-80 lg:border-l lg:border-t-0">
        <div className="flex items-center justify-between border-b border-gray-200/80 px-5 py-4">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-semibold text-gray-900">
              {selectedDay ? longDateLabel(selectedDay) : "Upcoming"}
            </h4>
            <p className="text-xs text-gray-500">
              {selectedDay ? "Appointments for this day" : `Later in ${monthLabel(ym)}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-gray-600 ring-1 ring-gray-200">
              {agendaItems.length}
            </span>
            {selectedDay && (
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-xs font-semibold text-[rgb(35,35,184)] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* AVAILABILITY TOGGLE (selected day only) */}
        {selectedDay && (
          <div className="border-b border-gray-200/80 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">
                  {selectedIsBlocked ? "Day is blocked" : "Open for visits"}
                </p>
                <p className="text-xs text-gray-500">
                  {selectedIsPast
                    ? "Past dates can't be changed."
                    : selectedIsBlocked
                      ? "Residents can't request this date."
                      : "Residents can request this date."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={selectedIsBlocked}
                aria-label={`Block ${longDateLabel(selectedDay)}`}
                disabled={selectedIsPast || togglingDay === selectedDay}
                onClick={() => handleToggleBlock(selectedDay, !selectedIsBlocked)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(35,35,184)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  selectedIsBlocked ? "bg-gray-500" : "bg-emerald-500"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    selectedIsBlocked ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {agendaItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white ring-1 ring-gray-200">
                <CalendarDays size={18} className="text-gray-400" />
              </div>
              <p className="text-sm font-medium text-gray-700">
                {selectedDay ? "No appointments" : "No upcoming appointments"}
              </p>
              <p className="text-xs text-gray-400">
                {selectedDay ? "Pick another day to see its appointments." : "Nothing left this month."}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {agendaItems.map((item) => {
                const status = statusOf(item);
                const s = statusStyle[status];
                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-gray-200/80 bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold tabular-nums text-gray-700">
                        {formatTime(item.appointment_time)}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.pill}`}
                      >
                        {status === "completed" ? <CheckCircle2 size={11} /> : <CalendarClock size={11} />}
                        {s.label}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-sm font-semibold text-gray-900">
                      {residentName(item)}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">
                      {item.description || "No details provided"}
                    </p>
                    {!selectedDay && item.appointment_date && (
                      <p className="mt-2 text-[11px] font-medium text-gray-400">
                        {longDateLabel(item.appointment_date)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}