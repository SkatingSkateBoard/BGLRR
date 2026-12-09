import { DynamicIcon } from "lucide-react/dynamic";
import { type AnnouncementRow } from "@/app/actions/announcement-actions";

const formatDate = (isoString: string) =>
  new Date(isoString).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const announcementListClass = `
    grid grid-cols-[0.8fr_0.8fr_1fr_2fr_1fr] items-center py-3 shrink-0 grow-0
    text-gray-600 w-full text-left hover:bg-gray-50 transition-colors
    `;

const announcementListActiveClass = `
    relative isolate
    relative before:content-[''] before:absolute before:top-0 before:h-full
    before:w-[5px] before:-left-[19px] before:bg-indigo-700
    after:content-[''] after:absolute after:inset-y-0
    after:-left-[22px] after:-right-5 after:-z-10 after:bg-indigo-50
  `;

const judgementButtonClass = `
   grid grid-cols-[1fr_1fr] gap-2 text-white ml-auto w-30 h-full
  `;

const editButtonClass = `
    flex justify-center bg-indigo-200 items-center rounded-md border-2 border-indigo-700
    cursor-pointer hover:bg-indigo-300
  `;

const deleteButtonClass = `
    flex justify-center bg-red-400 items-center rounded-md border-2 border-red-600
    cursor-pointer hover:bg-red-500
  `;

export function AnnouncementItem({
  announcement,
  isSelected,
  isEditing,
  isBeingEdited,
  onSelect,
  onEdit,
  onDelete,
}: {
  announcement: AnnouncementRow;
  isSelected: boolean;
  isEditing: boolean;
  isBeingEdited: boolean;
  onSelect: (id: number) => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const { id } = announcement;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => {
        if (!isEditing) onSelect(id);
      }}
      onKeyDown={(e) => {
        if (!isEditing && (e.key === "Enter" || e.key === " ")) onSelect(id);
      }}
      className={`${announcementListClass} ${isSelected ? announcementListActiveClass : ""} ${
        isEditing && !isBeingEdited
          ? "opacity-50 pointer-events-none select-none"
          : ""
      }`}
    >
      <p>{formatDate(announcement.created_at)}</p>
      <p>{formatDate(announcement.scheduled_at)}</p>
      <p className="truncate">{announcement.title}</p>
      <p className="truncate text-gray-400">{announcement.description}</p>
      <div
        className={`${judgementButtonClass} ${isSelected ? "" : "invisible"}`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(id);
          }}
          className={editButtonClass}
        >
          <DynamicIcon
            name="pencil-line"
            className="text-indigo-700 py-1"
            strokeWidth={2.2}
          />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(id);
          }}
          className={deleteButtonClass}
        >
          <DynamicIcon
            name="trash"
            className="text-red-50 py-1"
            strokeWidth={2.2}
          />
        </button>
      </div>
    </div>
  );
}
