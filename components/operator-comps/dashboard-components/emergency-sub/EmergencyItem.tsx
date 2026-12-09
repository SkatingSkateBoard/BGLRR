import { CATEGORY_CONFIG, toCategoryKey } from "@/app/(Operator-Browser)/operator/call/[room-id]/call-configs";
import { EmergencyRow, formatAgo } from "./emergency-utils";

const FALLBACK_BADGE = "bg-slate-100 px-3 text-slate-600 border-2 border-slate-400 rounded-lg";

export function EmergencyItem({
  row,
  nowMs,
  isSelected,
  onSelect,
}: {
  row: EmergencyRow;
  nowMs: number;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) {
  const announcementListClass = `
    grid grid-cols-[0.8fr_1fr_1fr] items-center py-3 shrink-0 grow-0
    text-gray-600 w-full text-left hover:bg-gray-50 transition-colors
    `;

  const announcementListActiveClass = `
    relative isolate
    relative before:content-[''] before:absolute before:top-0 before:h-full
    before:w-[5px] before:-left-[19px] before:bg-indigo-700
    after:content-[''] after:absolute after:inset-y-0
    after:-left-[22px] after:-right-5 after:-z-10 after:bg-indigo-50
  `;

  const categoryBadgeClass = `
    w-fit truncate
    `;

  const config = CATEGORY_CONFIG[toCategoryKey(row.category ?? "")];
  const label = config?.label ?? (row.category || "Unknown");
  const badgeClass = config?.badgeClass ?? FALLBACK_BADGE;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      onClick={() => onSelect(row.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(row.id);
        }
      }}
      className={`${announcementListClass} ${isSelected ? announcementListActiveClass : ""}`}
    >
      <p>{formatAgo(row.createdAt, nowMs)}</p>
      <p className={`${categoryBadgeClass} ${badgeClass}`}>{label}</p>
      <p className="ml-auto">{row.residentName ?? `Emergency #${row.id}`}</p>
    </div>
  );
}