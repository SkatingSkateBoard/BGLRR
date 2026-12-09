import { DynamicIcon } from "lucide-react/dynamic";
import { useRef, useState } from "react";

export type ReleaseMode = "immediate" | "scheduled";

const rowScreenClass = `
    grid grid-cols-[1.5fr_1fr] items-start w-full h-full gap-8
  `;

const screenContentWindowClass = `
    flex flex-col bg-white h-full
  `;

const textBoxClass = `
    w-full resize-none text-gray-900 font-normal
    bg-gray-100 p-3 rounded-lg ring-0 outline-none border-2 border-gray-200
  `;

const buttonColClass = `
    grid grid-cols-[1fr_1fr] w-full gap-3
  `;

const selectionButtonClass = `
    w-full rounded-xl bg-white-300 py-2 text-gray-700 cursor-pointer
    border border-gray-300 transition-colors
    hover:bg-gray-100
  `;

const selectionButtonActiveClass = `
    w-full rounded-xl bg-indigo-800 py-2 text-white cursor-pointer
    hover:bg-indigo-900
  `;

const submitButtonClass = `
    w-full rounded-xl bg-indigo-800 py-3 text-white cursor-pointer
    hover:bg-indigo-900 transition-colors
  `;

const calendarBarClass = `
  flex flex-row w-full rounded-xl py-2 justify-between px-4
  border border-gray-300 text-indigo-900
  `;

const confirmTextClass = `
    font-bold flex flex-row w-full gap-2 items-center
  `;

const confirmButtonsRowClass = `
    grid grid-cols-[1fr_1fr] w-full py-1 gap-4
  `;

const confirmCancelButtonClass = `
    bg-gray-200 py-2 rounded-md text-gray-600
    hover:bg-gray-300 cursor-pointer
  `;

const confirmationFloatingWindowClass = `
    absolute left-1/2 -translate-x-1/2 bottom-0 mb-2 w-120 bg-white border
    flex flex-col text-indigo-700
    border-gray-200 rounded-lg shadow-xl z-110 p-4 gap-3
  `;

const confirmSubmitButtonClass = `
    bg-indigo-800 py-2 rounded-md text-white
    hover:bg-indigo-900 cursor-pointer
  `;

const releaseThemes = {
  create: {
    selection:
      "bg-white-300 text-gray-700 border border-gray-300 hover:bg-gray-100",
    selectionActive:
      "bg-indigo-800! text-white! border-indigo-800 hover:bg-indigo-900!",
    calendarBar: "border border-gray-300 text-indigo-900",
    calendarIcon: "text-indigo-800",
    timeInput: "border border-gray-300 text-indigo-900",
  },
  edit: {
    selection:
      "bg-white text-gray-700 border border-orange-200 hover:bg-orange-100",
    selectionActive:
      "bg-amber-600! text-white! border-amber-600 hover:bg-amber-700!",
    calendarBar: "border border-orange-200 text-amber-800",
    calendarIcon: "text-amber-600",
    timeInput: "border border-orange-200 text-amber-800",
  },
};

// Shared by the create and edit panels. Controlled: the parent owns the values.
export function ReleaseScheduleFields({
  releaseMode,
  onReleaseModeChange,
  scheduledDateTime,
  onScheduledDateTimeChange,
  variant = "create",
}: {
  releaseMode: ReleaseMode;
  onReleaseModeChange: (mode: ReleaseMode) => void;
  scheduledDateTime: string;
  onScheduledDateTimeChange: (value: string) => void;
  variant?: "create" | "edit";
}) {
  const theme = releaseThemes[variant];
  const dateInputRef = useRef<HTMLInputElement>(null);

  const datePart = scheduledDateTime.slice(0, 10);
  const timePart = scheduledDateTime.slice(11, 16);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Manila",
  });

  const formattedDate = datePart
    ? new Date(`${datePart}T00:00:00`).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "Select a release date...";

  const setDate = (d: string) => {
    onScheduledDateTimeChange(d ? `${d}T${timePart || "08:00"}` : "");
  };

  const setTime = (t: string) => {
    if (!datePart) return;
    onScheduledDateTimeChange(`${datePart}T${t || "08:00"}`);
  };

  return (
    <>
      <div className={buttonColClass}>
        {(["immediate", "scheduled"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={releaseMode === mode}
            onClick={() => onReleaseModeChange(mode)}
            className={`w-full rounded-xl py-2 cursor-pointer transition-colors ${
              releaseMode === mode ? theme.selectionActive : theme.selection
            }`}
          >
            {mode === "immediate" ? "Instant" : "Scheduled"}
          </button>
        ))}
      </div>

      {releaseMode === "scheduled" && (
        <div className="flex w-full items-center gap-3">
          <div className="relative flex-1">
            <button
              type="button"
              onClick={() => dateInputRef.current?.showPicker()}
              aria-label="Select a date."
              className={`flex flex-row w-full rounded-xl py-2 justify-between px-4 ${theme.calendarBar}`}
            >
              <span className={datePart ? "font-medium" : "text-gray-400"}>
                {formattedDate}
              </span>
              <DynamicIcon
                name="calendar"
                className={theme.calendarIcon}
                strokeWidth={2.0}
              />
            </button>
            <input
              ref={dateInputRef}
              type="date"
              min={today}
              value={datePart}
              onChange={(e) => setDate(e.target.value)}
              className="sr-only"
            />
          </div>
          <input
            type="time"
            aria-label="Select a time."
            value={timePart}
            disabled={!datePart}
            onChange={(e) => setTime(e.target.value)}
            className={`rounded-xl px-3 py-2 disabled:opacity-50 ${theme.timeInput}`}
          />
        </div>
      )}
    </>
  );
}

export function AnnouncementCreateDetails({
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  releaseMode,
  onReleaseModeChange,
  scheduledDateTime,
  onScheduledDateTimeChange,
  isSubmitting,
  onSubmit,
}: {
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  releaseMode: ReleaseMode;
  onReleaseModeChange: (mode: ReleaseMode) => void;
  scheduledDateTime: string;
  onScheduledDateTimeChange: (value: string) => void;
  isSubmitting: boolean;
  onSubmit: () => void;
}) {
  const [isConfirming, setIsConfirming] = useState(false);

  const hasValidSchedule = !Number.isNaN(new Date(scheduledDateTime).getTime());
  const releaseLabel =
    releaseMode === "scheduled" && hasValidSchedule
      ? new Date(scheduledDateTime).toLocaleString("en-US", {
          dateStyle: "long",
          timeStyle: "short",
        })
      : "( select a date and time )";

  return (
    <div className={`${rowScreenClass} flex flex-col gap-3 h-full`}>
      <div className="flex flex-col gap-3 h-full">
        <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
          <DynamicIcon name="bell-plus" strokeWidth={2.3} />
          <p>Create Announcement</p>
        </div>
        <div className="flex flex-col h-full text-indigo-800 font-semibold gap-2">
          <p>Announcement Title</p>
          <textarea
            rows={1}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className={textBoxClass}
            placeholder="e.g. Heavy Rainfall Warning / Road Closure Advisory"
          />
          <p>Description</p>
          <textarea
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            className={`${textBoxClass} flex-1`}
            placeholder="Write the full details residents will receive..."
          />
        </div>
      </div>

      <div className={`${screenContentWindowClass} gap-3`}>
        <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
          <DynamicIcon name="clock-fading" strokeWidth={2.3} />
          <p>Release Schedule</p>
        </div>

        <ReleaseScheduleFields
          releaseMode={releaseMode}
          onReleaseModeChange={onReleaseModeChange}
          scheduledDateTime={scheduledDateTime}
          onScheduledDateTimeChange={onScheduledDateTimeChange}
        />

        <div className="relative">
          <button
            type="button"
            className={submitButtonClass}
            disabled={isSubmitting}
            onClick={() => setIsConfirming(true)}
          >
            {isSubmitting ? "Saving..." : "Push Announcement"}
          </button>

          {isConfirming && (
            <>
              <div
                className="fixed inset-0 z-100"
                onClick={() => setIsConfirming(false)}
              />
              <div className={confirmationFloatingWindowClass}>
                <p className={confirmTextClass}>
                  <DynamicIcon
                    name="circle-question-mark"
                    className="p-0.5"
                    strokeWidth={2.6}
                  />
                  Push announcement?
                </p>
                <div className={confirmButtonsRowClass}>
                  <button
                    type="button"
                    className={confirmCancelButtonClass}
                    onClick={() => setIsConfirming(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={confirmSubmitButtonClass}
                    disabled={isSubmitting}
                    onClick={() => {
                      setIsConfirming(false);
                      onSubmit();
                    }}
                  >
                    Confirm
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {releaseMode === "immediate" ? (
          <div className="flex flex-row items-top text-gray-500 gap-2">
            <DynamicIcon
              name="info"
              className="shrink-0 p-1"
              strokeWidth={2.3}
            />
            <p>
              Your announcement will be published to residents{" "}
              <span className="font-bold">immediately upon push.</span>
            </p>
          </div>
        ) : (
          <div className="flex flex-row items-top text-gray-500 gap-3">
            <DynamicIcon
              name="info"
              className="shrink-0 p-1"
              strokeWidth={2.3}
            />
            <p>
              Your announcement will be published to residents on{" "}
              <span className="font-bold">{releaseLabel}</span>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
