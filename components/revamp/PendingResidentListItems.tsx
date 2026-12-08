import { useRef, useEffect } from "react";
import { PendingResidentItem } from "./PendingResidentItem";

export function PendingResidentListItems({
  items,
  page,
  onTurnPage,
  onFitChange,
  selectedId,
  onSelect,
  onUpdateStatus,
}: {
  items: number[];
  page: number;
  onTurnPage: (direction: 1 | -1) => void;
  onFitChange: (count: number) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onUpdateStatus: (id: number, status: "Accepted" | "Rejected") => void;
}) {
  const listPendingResidentClass = `
            flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 overflow-y-scroll min-h-0 flex-1
        `;

  const listRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(0);

  const measure = () => {
    const el = listRef.current;
    if (!el || el.children.length === 0) return;

    const first = el.children[0] as HTMLElement;
    const second = el.children[1] as HTMLElement | undefined;
    const gap = parseFloat(getComputedStyle(el).rowGap) || 0;

    // distance from one row's top to the next (height + gap + divider)
    const pitch = second
      ? second.offsetTop - first.offsetTop
      : first.offsetHeight + gap;

    const fit = Math.max(1, Math.floor((el.clientHeight + gap) / pitch));
    onFitChange(fit);
  };

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [items.length]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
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
  return (
    <div
      ref={listRef}
      onWheel={handleWheel}
      className={`${listPendingResidentClass}`}
    >
      {items.map((item) => (
        <PendingResidentItem
          key={item}
          id={item}
          isSelected={selectedId === item}
          onSelect={onSelect}
          onUpdateStatus={onUpdateStatus}
        />
      ))}
    </div>
  );
}
