import { DynamicIcon } from "lucide-react/dynamic";
// Adjust this path to where AnnouncementCreateDetails.tsx lives.
import { ReleaseScheduleFields, type ReleaseMode } from "./AnnouncementCreate";

const rowScreenClass = `
    grid grid-cols-[1.5fr_1fr] items-start w-full h-full gap-8
  `;

const textBoxClass = `
    w-full resize-none text-gray-900 font-normal
    bg-gray-50 p-3 rounded-lg ring-0 outline-none border-2 border-orange-200
  `;

const cancelButtonClass = `
    w-full rounded-xl bg-amber-800 py-3 text-white cursor-pointer
    hover:bg-amber-900 transition-colors
  `;

const submitButtonClass = `
    w-full rounded-xl bg-amber-600 py-3 text-white cursor-pointer
    hover:bg-amber-700 transition-colors
  `;

export function AnnouncementEditDetails({
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  isLocked,
  lockedSentLabel,
  releaseMode,
  onReleaseModeChange,
  scheduledDateTime,
  onScheduledDateTimeChange,
  isSubmitting,
  onSubmit,
  onCancel,
}: {
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  isLocked: boolean;
  lockedSentLabel: string;
  releaseMode: ReleaseMode;
  onReleaseModeChange: (mode: ReleaseMode) => void;
  scheduledDateTime: string;
  onScheduledDateTimeChange: (value: string) => void;
  isSubmitting: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={`${rowScreenClass} flex flex-col gap-3 h-full`}>
      <div className="flex flex-col gap-3 h-full">
        <div className="flex flex-row items-center text-amber-600 font-bold gap-3">
          <DynamicIcon name="pen-line" strokeWidth={2.3} />
          <p>Edit Announcement</p>
        </div>

        <div className="flex flex-col h-full text-amber-800 font-semibold gap-2">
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
      <div className="flex flex-col gap-4 text-amber-800 font-semibold">
        <div className="flex flex-row items-center text-amber-600 font-bold gap-3">
          <DynamicIcon name="clock-fading" strokeWidth={2.3} />
          <p>Release Schedule</p>
        </div>
        {isLocked ? (
          <p className="font-normal text-amber-800">
            Sent on {lockedSentLabel}. The release schedule can't be changed.
          </p>
        ) : (
          <ReleaseScheduleFields
            variant="edit"
            releaseMode={releaseMode}
            onReleaseModeChange={onReleaseModeChange}
            scheduledDateTime={scheduledDateTime}
            onScheduledDateTimeChange={onScheduledDateTimeChange}
          />
        )}
        <div className="flex flex-row gap-4">
          <button
            type="button"
            className={cancelButtonClass}
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className={submitButtonClass}
            onClick={onSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving..." : "Submit Edit"}
          </button>
        </div>
      </div>
    </div>
  );
}
