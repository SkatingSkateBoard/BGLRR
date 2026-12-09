import { type EmergencyResultRow, COLS, formatDate, recordDate, residentName, resolverName } from "./history-types";

export function HistoryItem({
  row,
  isSelected,
  onSelect,
}: {
  row: EmergencyResultRow;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) {
  const firstLine = row.summary?.split("\n")[0].replace("INCIDENT:", "").trim() || "Pending summary";

  return (
    <button
      onClick={() => onSelect(row.id)}
      className={`${COLS} w-full px-5 py-4 shrink-0 text-left text-gray-600 cursor-pointer hover:bg-gray-50 ${
        isSelected ? "bg-indigo-50/70 shadow-[inset_4px_0_0_0_var(--color-indigo-600)]" : ""
      }`}
    >
      <p className="whitespace-nowrap text-gray-600">{formatDate(recordDate(row))}</p>
      <div className="flex flex-col min-w-0">
        <p className="truncate">Log #{row.id}</p>
        <p className="truncate text-gray-400">Req #{row.emergency_req_id}</p>
      </div>
      <div className="flex flex-col min-w-0">
        <p className="truncate font-semibold text-gray-700">{firstLine}</p>
        <p className="truncate text-gray-400">{row.operator_notes || residentName(row)}</p>
      </div>
      <div className="flex flex-col items-end text-right min-w-0">
        <p className="truncate max-w-full">{resolverName(row)}</p>
        <p className="truncate text-gray-400">Ref #{row.id}</p>
      </div>
    </button>
  );
}