import { useState } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { type SortKey, SORTS } from "./history-types";

export function SortMenu({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (v: SortKey) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Sort records"
        className="p-1.5 rounded-md text-gray-500 hover:bg-gray-200 hover:text-gray-700 cursor-pointer"
      >
        <DynamicIcon name="list-filter" size={18} strokeWidth={2.2} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-2 w-52 z-50 bg-white border border-gray-200 rounded-lg shadow-lg p-1">
            <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400">
              Sort by
            </p>
            {SORTS.map((s) => (
              <button
                key={s.key}
                onClick={() => {
                  onChange(s.key);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm text-left cursor-pointer ${
                  value === s.key
                    ? "bg-indigo-100 text-indigo-700 font-semibold"
                    : "text-gray-600 hover:bg-indigo-50"
                }`}
              >
                {s.label}
                {value === s.key && <DynamicIcon name="check" size={16} strokeWidth={2.2} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}