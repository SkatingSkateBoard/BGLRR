import { useCallback, useEffect, useRef } from "react";
import type { WheelEvent } from "react";
import { EmergencyItem } from "./EmergencyItem";
import { EmergencyRow } from "./emergency-utils";

export function EmergencyListItems({
  items,
  page,
  onTurnPage,
  onFitChange,
  selectedId,
  onSelect,
  nowMs,
}: {
  items: EmergencyRow[];
  page: number;
  onTurnPage: (direction: 1 | -1) => void;
  onFitChange: (count: number) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  nowMs: number;
}) {
  const listEmergencyClass = `
                flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 min-h-0 flex-1
            `;

  const listRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(0);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [page]);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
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

  // Re-measure when the number of rows changes, not only when rows appear.
  const rowCount = items.length;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;

    const measure = () => {
      const first = el.children[0] as HTMLElement | undefined;
      if (!first) return;
      const rowHeight = first.offsetHeight;
      const divider = 1;
      const fit = Math.max(1, Math.floor(el.clientHeight / (rowHeight + divider)));
      onFitChange(fit);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [rowCount, onFitChange]);

  return (
    <div ref={listRef} onWheel={handleWheel} className={listEmergencyClass}>
      {items.map((row) => (
        <EmergencyItem
          key={row.id}
          row={row}
          nowMs={nowMs}
          isSelected={selectedId === row.id}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}