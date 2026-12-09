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
  const listRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(0);

  // Reports how many rows fit in the visible area. The parent uses this as the page size.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [page]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isEditing) return;

    const el = e.currentTarget;
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;

    const now = Date.now();
    if (now - lastTurn.current < 400) return;

    if (e.deltaY > 0 && atBottom) {
      lastTurn.current = now;
      onTurnPage(1);
    } else if (e.deltaY < 0 && atTop) {
      lastTurn.current = now;
      onTurnPage(-1);
    }
  };

  const hasRows = items.length > 0;

  useEffect(() => {
    const el = listRef.current;
    if (!el || !hasRows) return;

    const measure = () => {
      const rowHeight = (el.children[0] as HTMLElement).offsetHeight;
      const divider = 1;
      const fit = Math.max(
        1,
        Math.floor(el.clientHeight / (rowHeight + divider)),
      );
      onFitChange(fit);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasRows]);

  const listAnnouncementClass = `
    flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 ${isEditing ? "overflow-hidden" : "overflow-y-scroll"} min-h-0 flex-1
  `;

  return (
    <div ref={listRef} onWheel={handleWheel} className={listAnnouncementClass}>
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
