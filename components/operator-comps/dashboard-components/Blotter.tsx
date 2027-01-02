"use client";

import { useAppDialog } from "@/components/shared/app-dialog";
import * as React from "react";
import {
  CalendarClock,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  CalendarDays,
  CalendarX,
  List,
  FileText,
  AlertCircle,
  Trash2,
} from "lucide-react";
import {
  getBlottersAction,
  scheduleBlotterAction,
  rejectBlotterAction,
  completeBlotterAction,
  deleteBlotterAction,
} from "@/app/actions/blotter-actions";
import type { BlotterRow, BlotterStatus } from "@/app/actions/blotter-actions";
import { SLOT_TIMES } from "@/app/actions/blotter-constants";
import { BlotterCalendar } from "./BlotterCalendar";

type ActiveTab = "all" | BlotterStatus;
type ViewMode = "list" | "calendar";

const MANILA_TZ = "Asia/Manila";

const statusStyles: Record<
  BlotterStatus,
  { bg: string; text: string; border: string; icon: React.ReactNode; label: string }
> = {
  pending: {
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
    icon: <Clock size={12} />,
    label: "Pending",
  },
  scheduled: {
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
    icon: <CalendarClock size={12} />,
    label: "Scheduled",
  },
  rejected: {
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-200",
    icon: <XCircle size={12} />,
    label: "Rejected",
  },
  completed: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
    icon: <CheckCircle2 size={12} />,
    label: "Completed",
  },
  expired: {
    bg: "bg-gray-100",
    text: "text-gray-600",
    border: "border-gray-300",
    icon: <CalendarX size={12} />,
    label: "Expired",
  },
};

const TABS: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
  { id: "all", label: "All", icon: <FileText size={14} /> },
  { id: "pending", label: "Pending", icon: <Clock size={14} /> },
  { id: "scheduled", label: "Scheduled", icon: <CalendarClock size={14} /> },
  { id: "rejected", label: "Rejected", icon: <XCircle size={14} /> },
  { id: "completed", label: "Completed", icon: <CheckCircle2 size={14} /> },
  { id: "expired", label: "Expired", icon: <CalendarX size={14} /> },
];

/** Today's date and current minute of day, both in Manila time. */
function manilaNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/**
 * Pending or scheduled blotters whose day has passed show as expired,
 * even before the database status job runs.
 */
function effectiveStatus(blotter: BlotterRow, today: string): BlotterStatus {
  const s = blotter.blotter_status;
  if (
    (s === "pending" || s === "scheduled") &&
    blotter.appointment_date !== null &&
    blotter.appointment_date < today
  ) {
    return "expired";
  }
  return s;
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

/** "14:30" -> "2:30 PM". */
function formatTime(hhmm: string | null): string {
  if (!hhmm) return "";
  const [hour, minute] = hhmm.split(":").map(Number);
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
}

/** Full timestamp for created_at, shown in Manila time. */
function formatManilaDateTime(isoString: string | null): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    timeZone: MANILA_TZ,
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function residentDisplayName(blotter: BlotterRow): string {
  return blotter.resident
    ? `${blotter.resident.first_name} ${blotter.resident.last_name}`
    : `Resident ID: ${blotter.resident_id}`;
}

export function BlotterScreen() {
  const { confirm, notify, dialog } = useAppDialog("operator");

  const reportError = (context: string, err: unknown) => {
    const message = err instanceof Error ? err.message : "Unexpected error";
    notify(`${context}: ${message}`);
  };
  const [view, setView] = React.useState<ViewMode>("list");
  const [activeTab, setActiveTab] = React.useState<ActiveTab>("all");
  const [blotters, setBlotters] = React.useState<BlotterRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);

  // Scheduling state
  const [schedulingId, setSchedulingId] = React.useState<number | null>(null);
  const [scheduleDate, setScheduleDate] = React.useState("");
  const [scheduleTime, setScheduleTime] = React.useState("");
  const [isScheduling, setIsScheduling] = React.useState(false);

  // Rejection state
  const [rejectingId, setRejectingId] = React.useState<number | null>(null);
  const [rejectionReason, setRejectionReason] = React.useState("");
  const [isRejecting, setIsRejecting] = React.useState(false);

  // Completion state
  const [completingId, setCompletingId] = React.useState<number | null>(null);

  // Deletion state
  const [deletingId, setDeletingId] = React.useState<number | null>(null);

  const today = manilaNow().date;

  React.useEffect(() => {
    let cancelled = false;
    getBlottersAction()
      .then((rows) => {
        if (!cancelled) setBlotters(rows);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredBlotters = React.useMemo(
    () =>
      blotters.filter((blotter) =>
        activeTab === "all" ? true : effectiveStatus(blotter, today) === activeTab
      ),
    [blotters, activeTab, today]
  );

  const getTabCount = (tabId: ActiveTab) =>
    tabId === "all"
      ? blotters.length
      : blotters.filter((b) => effectiveStatus(b, today) === tabId).length;

  /** Merges server data into the existing row so the joined `resident` is kept. */
  const mergeUpdatedRow = (updated: BlotterRow) =>
    setBlotters((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );

  /**
   * Time slots still open on the report's date.
   * Hides slots taken by other scheduled appointments and, for today, slots already past.
   * The report's own current slot stays available so it can be kept or moved.
   * The server re-checks on submit, so this only keeps the dropdown clean.
   */
  const availableTimesFor = (date: string, excludeId: number): string[] => {
    if (!date) return [];

    const taken = new Set(
      blotters
        .filter(
          (b) =>
            b.id !== excludeId &&
            (b.blotter_status === "scheduled" || b.blotter_status === "completed") &&
            b.appointment_date === date &&
            b.appointment_time
        )
        .map((b) => b.appointment_time as string)
    );

    const now = manilaNow();

    return SLOT_TIMES.filter((slot) => {
      if (taken.has(slot)) return false;
      if (date === now.date) {
        const [h, m] = slot.split(":").map(Number);
        return h * 60 + m > now.minutes;
      }
      return true;
    });
  };

  // ---- Scheduling (accept, or reschedule the time) ----

  const handleScheduleOpen = (blotter: BlotterRow) => {
    setRejectingId(null);
    setSchedulingId(blotter.id);
    // The date is never edited here. It comes from the stored report.
    setScheduleDate(blotter.appointment_date ?? today);
    setScheduleTime(blotter.appointment_time ?? "");
  };

  const handleScheduleClose = () => {
    setSchedulingId(null);
    setScheduleDate("");
    setScheduleTime("");
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (schedulingId === null || !scheduleDate || !scheduleTime) return;

    setIsScheduling(true);
    try {
      const res = await scheduleBlotterAction({
        id: schedulingId,
        appointmentDate: scheduleDate,
        appointmentTime: scheduleTime,
      });
      if (!res.success) {
        notify(`Could not schedule appointment: ${res.error}`);
        return;
      }
      mergeUpdatedRow(res.data);
      handleScheduleClose();
    } catch (err: unknown) {
      reportError("Could not schedule appointment", err);
    } finally {
      setIsScheduling(false);
    }
  };

  // ---- Rejection (pending only) ----

  const handleRejectOpen = (blotter: BlotterRow) => {
    if (blotter.blotter_status !== "pending") return;
    setSchedulingId(null);
    setRejectingId(blotter.id);
    setRejectionReason(blotter.rejection_reason ?? "");
  };

  const handleRejectClose = () => {
    setRejectingId(null);
    setRejectionReason("");
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = rejectionReason.trim();
    if (rejectingId === null || !reason) return;

    setIsRejecting(true);
    try {
      const res = await rejectBlotterAction({
        id: rejectingId,
        rejectionReason: reason,
      });
      if (!res.success) {
        notify(`Could not reject blotter: ${res.error}`);
        return;
      }
      mergeUpdatedRow(res.data);
      handleRejectClose();
    } catch (err: unknown) {
      reportError("Could not reject blotter", err);
    } finally {
      setIsRejecting(false);
    }
  };

  // ---- Completion (scheduled only, including past-due ones the operator attended) ----

  const handleComplete = async (id: number) => {
    if (!(await confirm("Mark this blotter as completed?", { title: "Complete blotter", confirmLabel: "Mark completed" }))) return;

    setCompletingId(id);
    try {
      const res = await completeBlotterAction(id);
      if (!res.success) {
        notify(`Could not complete blotter: ${res.error}`);
        return;
      }
      mergeUpdatedRow(res.data);
    } catch (err: unknown) {
      reportError("Could not complete blotter", err);
    } finally {
      setCompletingId(null);
    }
  };

  // ---- Deletion (expired only, re-checked on the server) ----

  const handleDelete = async (id: number) => {
    if (!(await confirm("Delete this expired blotter? This can't be undone.", { title: "Delete blotter", confirmLabel: "Delete", danger: true }))) return;

    setDeletingId(id);
    try {
      const res = await deleteBlotterAction(id);
      if (!res.success) {
        notify(`Could not delete blotter: ${res.error}`);
        return;
      }
      setBlotters((prev) => prev.filter((item) => item.id !== id));
    } catch (err: unknown) {
      reportError("Could not delete blotter", err);
    } finally {
      setDeletingId(null);
    }
  };

  /** What the Appointment column shows for each status. */
  const renderAppointmentCell = (blotter: BlotterRow) => {
    const status = effectiveStatus(blotter, today);

    if (status === "pending" || (status === "expired" && !blotter.appointment_time)) {
      return (
        <div>
          <div className="text-gray-400 italic">Not scheduled</div>
          <div className="text-[11px] text-gray-500">
            Requested: {formatDay(blotter.appointment_date)}
          </div>
        </div>
      );
    }
    if (status === "rejected") {
      return <span className="text-gray-300">—</span>;
    }
    return (
      <div>
        <div>{formatDay(blotter.appointment_date)}</div>
        <div className="text-[11px] text-gray-500">{formatTime(blotter.appointment_time)}</div>
      </div>
    );
  };

  const scheduleTimes = schedulingId !== null ? availableTimesFor(scheduleDate, schedulingId) : [];

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-5 p-6">
      {dialog}
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-200">
            <CalendarClock size={24} className="text-amber-600" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Blotter Appointments</h2>
            <p className="text-xs text-gray-500">
              Schedule, review, and manage blotter appointments
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div
            role="group"
            aria-label="View mode"
            className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5"
          >
            {(["list", "calendar"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                aria-pressed={view === mode}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  view === mode
                    ? "bg-[rgb(35,35,184)] text-white"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                {mode === "list" ? <List size={14} /> : <CalendarDays size={14} />}
                {mode === "list" ? "List" : "Calendar"}
              </button>
            ))}
          </div>
          <div className="text-sm text-gray-500 whitespace-nowrap">
            {blotters.length} total blotter{blotters.length !== 1 ? "s" : ""}
          </div>
        </div>
      </div>

      {view === "calendar" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <BlotterCalendar />
        </div>
      ) : (
        <>
          {/* TABS */}
          <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-2">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={activeTab === tab.id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border-2 transition-colors ${
                  activeTab === tab.id
                    ? "bg-[rgb(35,35,184)]/10 border-[rgb(35,35,184)] text-[rgb(35,35,184)]"
                    : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-gray-100 text-gray-600">
                  {getTabCount(tab.id)}
                </span>
              </button>
            ))}
          </div>

          {/* TABLE HEADER — spans sum to 12 */}
          <div className="grid grid-cols-12 items-center bg-white rounded-lg border border-gray-200/80 px-5 py-2.5 text-xs font-semibold text-gray-500">
            <div className="col-span-1">ID</div>
            <div className="col-span-2">Resident</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-2">Appointment</div>
            <div className="col-span-3">Details</div>
            <div className="col-span-1">Created</div>
            <div className="col-span-1 text-right">Actions</div>
          </div>

          {/* TABLE BODY */}
          <div className="flex w-full min-w-0 flex-col gap-2">
            {isLoading ? (
              <div className="bg-white rounded-xl border border-gray-200/80 p-8 text-center text-sm text-gray-400">
                Loading blotter appointments...
              </div>
            ) : filteredBlotters.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200/80 p-8 text-center text-sm text-gray-400">
                No {activeTab === "all" ? "" : activeTab} blotter appointments found.
              </div>
            ) : (
              filteredBlotters.map((blotter) => {
                const status = effectiveStatus(blotter, today);
                const style = statusStyles[status];
                const isSchedulingThis = schedulingId === blotter.id;
                const isRejectingThis = rejectingId === blotter.id;
                const isCompletingThis = completingId === blotter.id;
                const isDeletingThis = deletingId === blotter.id;
                const canSchedule = status === "pending" || status === "scheduled";

                return (
                  <div
                    key={blotter.id}
                    className={`bg-white rounded-xl border px-5 py-3.5 text-sm transition-colors ${
                      isSchedulingThis || isRejectingThis
                        ? "border-amber-400 bg-amber-50/40"
                        : "border-gray-200/80 hover:border-gray-300"
                    }`}
                  >
                    <div className="grid grid-cols-12 items-center">
                      <div className="col-span-1 text-xs font-mono text-gray-500">#{blotter.id}</div>

                      <div className="col-span-2 min-w-0">
                        <div className="font-medium text-gray-800 truncate">
                          {residentDisplayName(blotter)}
                        </div>
                        {blotter.resident?.phone_number && (
                          <div className="text-xs text-gray-400">{blotter.resident.phone_number}</div>
                        )}
                      </div>

                      <div className="col-span-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${style.bg} ${style.text} ${style.border}`}
                        >
                          {style.icon}
                          {style.label}
                        </span>
                      </div>

                      <div className="col-span-2 text-xs font-medium text-gray-600">
                        {renderAppointmentCell(blotter)}
                      </div>

                      <div className="col-span-3 text-xs text-gray-500 truncate pr-4">
                        {status === "rejected" && blotter.rejection_reason
                          ? blotter.rejection_reason
                          : blotter.description || (
                              <span className="italic text-gray-300">No details provided</span>
                            )}
                      </div>

                      <div className="col-span-1 text-xs text-gray-400">
                        {formatManilaDateTime(blotter.created_at)}
                      </div>

                      <div className="col-span-1 flex justify-end gap-1.5">
                        {canSchedule && (
                          <button
                            type="button"
                            onClick={() => handleScheduleOpen(blotter)}
                            title={status === "pending" ? "Accept and set time" : "Reschedule time"}
                            className="p-2 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 cursor-pointer"
                          >
                            <Calendar size={14} />
                          </button>
                        )}
                        {status === "pending" && (
                          <button
                            type="button"
                            onClick={() => handleRejectOpen(blotter)}
                            title="Reject with reason"
                            className="p-2 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 cursor-pointer"
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                        {blotter.blotter_status === "scheduled" && (
                          <button
                            type="button"
                            onClick={() => handleComplete(blotter.id)}
                            disabled={isCompletingThis}
                            title="Mark as completed"
                            className="p-2 rounded-lg border border-emerald-200 text-emerald-600 hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        )}
                        {status === "expired" && (
                          <button
                            type="button"
                            onClick={() => handleDelete(blotter.id)}
                            disabled={isDeletingThis}
                            title="Delete expired blotter"
                            className="p-2 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        {status === "completed" && (
                          <span className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                            <CheckCircle2 size={14} />
                          </span>
                        )}
                      </div>
                    </div>

                    {/* SCHEDULE FORM — only the time is chosen; the date is shown as text */}
                    {isSchedulingThis && canSchedule && (
                      <form
                        onSubmit={handleScheduleSubmit}
                        className="mt-3 pt-3 border-t border-amber-200 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
                      >
                        <div className="md:col-span-2 text-xs text-gray-500">
                          <div className="font-semibold uppercase tracking-wider mb-1.5 text-gray-600">
                            Resident details
                          </div>
                          <p className="whitespace-pre-wrap">
                            {blotter.description || "No details provided"}
                          </p>
                          <p className="mt-2 text-[11px] text-gray-500">
                            {status === "pending" ? "Requested day: " : "Appointment day: "}
                            <span className="font-semibold text-gray-700">
                              {formatDay(scheduleDate)}
                            </span>
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor={`schedule-time-${blotter.id}`}
                            className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5"
                          >
                            Time (30 min)
                          </label>
                          <select
                            id={`schedule-time-${blotter.id}`}
                            required
                            value={scheduleTime}
                            onChange={(e) => setScheduleTime(e.target.value)}
                            disabled={scheduleTimes.length === 0}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-amber-500 focus:outline-none disabled:bg-gray-100 disabled:text-gray-400"
                          >
                            <option value="" disabled>
                              {scheduleTimes.length === 0 ? "No open slots" : "Select a time"}
                            </option>
                            {scheduleTimes.map((slot) => (
                              <option key={slot} value={slot}>
                                {formatTime(slot)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-3 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleScheduleClose}
                            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-100 text-sm font-medium"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isScheduling || !scheduleTime}
                            className="px-4 py-2 rounded-lg bg-amber-600 text-white font-medium text-sm hover:bg-amber-700 disabled:opacity-50"
                          >
                            {isScheduling
                              ? "Saving..."
                              : status === "pending"
                                ? "Accept and Set Time"
                                : "Save New Time"}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* REJECT FORM */}
                    {isRejectingThis && status === "pending" && (
                      <form
                        onSubmit={handleRejectSubmit}
                        className="mt-3 pt-3 border-t border-red-200 grid grid-cols-1 md:grid-cols-3 gap-4"
                      >
                        <div className="md:col-span-2">
                          <label
                            htmlFor={`reject-${blotter.id}`}
                            className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1.5"
                          >
                            Rejection Reason <span className="text-red-500">*</span>
                          </label>
                          <textarea
                            id={`reject-${blotter.id}`}
                            required
                            rows={2}
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="Enter reason for rejection..."
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-red-500 focus:outline-none resize-none"
                          />
                        </div>
                        <div className="md:col-span-3 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleRejectClose}
                            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-100 text-sm font-medium"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isRejecting}
                            className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium text-sm hover:bg-red-700 disabled:opacity-50"
                          >
                            {isRejecting ? "Rejecting..." : "Reject Blotter"}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* REJECTION REASON DISPLAY */}
                    {status === "rejected" && blotter.rejection_reason && !isRejectingThis && (
                      <div className="mt-2 pt-2 border-t border-red-100 rounded-lg p-3 bg-red-50/30">
                        <div className="flex items-center gap-1.5 text-xs text-red-700">
                          <AlertCircle size={12} />
                          <span className="font-semibold">Rejection Reason:</span>
                          <span>{blotter.rejection_reason}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}