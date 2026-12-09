import { useEffect, useRef } from "react";
import { type AnnouncementRow } from "@/app/actions/announcement-actions";
import { AnnouncementItem } from "./AnnouncementItem";

export function AnnouncementListItems({
  items,
  page,
  onTurnPage,
  onFitChange,
  selectedId,
  onSelect,
  editingId,
  onEdit,
  isEditing,
  onDelete,
}: {
  items: AnnouncementRow[];
  page: number;
  onTurnPage: (direction: 1 | -1) => void;
  onFitChange: (count: number) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  editingId: number | null;
  onEdit: (id: number) => void;
  isEditing: boolean;
  onDelete: (id: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Reports how many rows fit in the visible area. The parent uses this as the page size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ROW_HEIGHT = 56; // approximate row height in px, adjust to match the design
    const observer = new ResizeObserver(() => {
      onFitChange(Math.max(1, Math.floor(el.clientHeight / ROW_HEIGHT)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onFitChange]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 overflow-y-scroll overflow-x-hidden min-h-0 flex-1`}
    >
      {items.map((item) => (
        <AnnouncementItem
          key={item.id}
          announcement={item}
          isSelected={selectedId === item.id}
          isEditing={isEditing}
          isBeingEdited={editingId === item.id}
          onSelect={onSelect}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}
