// Category configuration for the operator call page.
// Keys must match the category values saved in tbl_emergency_req.category.

export type CategoryKey = "fire" | "disaster" | "medical" | "missing" | "crime";

export type CategoryStyle = {
  label: string;
  badgeClass: string;
};

export const CATEGORY_CONFIG: Record<CategoryKey, CategoryStyle> = {
  fire: {
    label: "Fire",
    badgeClass: "border-red-200 bg-red-50 text-red-600",
  },
  disaster: {
    label: "Disaster",
    badgeClass: "border-orange-200 bg-orange-50 text-orange-700",
  },
  medical: {
    label: "Medical",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  missing: {
    label: "Missing person",
    badgeClass: "border-violet-200 bg-violet-50 text-violet-700",
  },
  crime: {
    label: "Crime",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
  },
};

export const DEFAULT_CATEGORY: CategoryKey = "fire";

// Turns a raw category value from the database into a known key. Unknown values fall back to the default.
export function toCategoryKey(value?: string | null): CategoryKey {
  if (value && Object.prototype.hasOwnProperty.call(CATEGORY_CONFIG, value)) {
    return value as CategoryKey;
  }
  return DEFAULT_CATEGORY;
}