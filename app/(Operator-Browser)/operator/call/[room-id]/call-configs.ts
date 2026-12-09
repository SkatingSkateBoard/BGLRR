// Category and responder configuration for the operator call page.
// Add a new category by adding an entry to CATEGORY_CONFIG and a key to CategoryKey.

export type CategoryKey = "fire" | "medical" | "police";

export type CategoryStyle = {
  label: string;
  badgeClass: string;
};

export const CATEGORY_CONFIG: Record<CategoryKey, CategoryStyle> = {
  fire: {
    label: "Fire",
    badgeClass: "border-red-200 bg-red-50 text-red-600",
  },
  medical: {
    label: "Medical",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  police: {
    label: "Police",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700",
  },
};

export const DEFAULT_CATEGORY: CategoryKey = "fire";

export type ResponderInfo = {
  name: string;
  tag: string;
  tagClass: string;
};

// Placeholder until the backend provides the claiming responder.
export const DEFAULT_RESPONDER: ResponderInfo | null = {
  name: "Adam Jeremiah",
  tag: "BFP",
  tagClass: "border-red-200 bg-red-50 text-red-600",
};

export type CallerInfo = {
  name: string;
  age: number;
  phone: string;
  permanentAddress: boolean;
  currentAddress: string;
};

// Placeholder until the backend provides the caller record.
export const DEFAULT_CALLER: CallerInfo = {
  name: "Emmette Jared Agoncillo",
  age: 20,
  phone: "0987 654 3210",
  permanentAddress: true,
  currentAddress: "B17 L40 Tres Marias St.",
};