import { inter } from "@/app/fonts";

interface CheckboxProps {
  label: string;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  labelStyle?: string;
}

export function Checkbox({
  label,
  checked = false,
  onChange,
  disabled = false,
  id,
  labelStyle,
}: CheckboxProps) {
  const CHECKBOX_STYLE = `
    flex h-4 w-4 items-center justify-center rounded border border-gray-300 bg-white 
    transition-colors peer-checked:border-indigo-700 peer-checked:bg-indigo-700 peer-focus-visible:ring-2 
    peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-1
    `;

  return (
    <label
      htmlFor={id}
      className={`${inter.className} inline-flex cursor-pointer items-center gap-2 text-sm select-none ${
        disabled ? "cursor-not-allowed opacity-50" : ""
      }`}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
        className="peer sr-only"
      />

      <span className={`${CHECKBOX_STYLE}`}>
        <svg
          className={`h-3 w-3 text-white transition-opacity ${
            checked ? "opacity-100" : "opacity-0"
          }`}
          viewBox="0 0 12 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="1.5 5 4.5 8 10.5 1.5" />
        </svg>
      </span>

      <span className={`${labelStyle}`}>{label}</span>
    </label>
  );
}
