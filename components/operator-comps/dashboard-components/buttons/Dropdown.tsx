import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { stat } from "fs";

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

export function Dropdown({
  options: staticOptions,
  table,
  value = "",
  onChange,
  placeholder = "Select an option",
}: DropdownProps) {
  const [options, setOptions] = useState<Option[]>([]);
  const [supabase] = useState(createClient);

  useEffect(() => {
    if (!table || staticOptions) return;

    supabase
      .from(table)
      .select("id, label")
      .then(({ data }) => {
        if (data) setOptions(data);
      });
  }, [table, staticOptions]);

  const items = staticOptions ?? options;

  return (
    <select
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      className="w-64 border border-gray-300 bg-white px-3 py-2 text-sm"
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {items.map((opt) => (
        <option key={opt.id} value={opt.id}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
