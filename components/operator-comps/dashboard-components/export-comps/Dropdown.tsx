import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { inter } from "@/app/fonts";
import { DynamicIcon } from "lucide-react/dynamic";

export interface Option {
  id: string;
  label: string;
}

interface DropdownProps {
  options?: Option[];
  table?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}

export const DROPDOWN_STYLE = `
    flex w-full items-center justify-between border border-gray-300 bg-white px-3 py-2 text-left
    rounded-md border-indigo-900
  `;

export function Dropdown({
  options: staticOptions,
  table,
  value = "",
  onChange,
  placeholder = "Select an option",
}: DropdownProps) {
  const [options, setOptions] = useState<Option[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [supabase] = useState(createClient);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!table || staticOptions) return;
    supabase
      .from(table)
      .select("id, label")
      .then(({ data }) => data && setOptions(data));
  }, [table, staticOptions]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const items = staticOptions ?? options;
  const selected = items.find((opt) => opt.id === value);

  return (
    <div ref={ref} className={`${inter.className} relative text-sm w-full`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`${DROPDOWN_STYLE}`}
      >
        <span>{selected ? selected.label : placeholder}</span>
        <span>
          {isOpen ? (
            <DynamicIcon
              name="chevron-up"
              className="text-indigo-900"
              strokeWidth={2.2}
            />
          ) : (
            <DynamicIcon
              name="chevron-down"
              className="text-indigo-900"
              strokeWidth={2.2}
            />
          )}
        </span>
      </button>

      {isOpen && (
        <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto border bg-white rounded-md shadow-lg">
          {items.map((opt) => (
            <li
              key={opt.id}
              onClick={() => {
                onChange?.(opt.id);
                setIsOpen(false);
              }}
              className="cursor-pointer px-3 py-2 hover:bg-gray-100 transition-colors"
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
