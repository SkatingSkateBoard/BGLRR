export type EmergencyCategory =
  | "fire"
  | "disaster"
  | "crime"
  | "medical"
  | "missing";

export type EmergencyTheme = {
  key: EmergencyCategory;
  label: string;
  accent: string;
  dark: string;
  light: string;
  gradient: string;
  waitingGradient: string;
};

const THEMES: Record<EmergencyCategory, EmergencyTheme> = {
  fire: {
    key: "fire",
    label: "Sunog",
    accent: "#d33a3a",
    dark: "#b52626",
    light: "#fff1f1",
    gradient: "linear-gradient(160deg, #f26a6a 0%, #d33a3a 50%, #b52626 100%)",
    waitingGradient: "linear-gradient(160deg, #f26a6a 0%, #d33a3a 50%, #b52626 100%)",
  },
  disaster: {
    key: "disaster",
    label: "Aksidente",
    accent: "#ef7f17",
    dark: "#9c4700",
    light: "#fff4e8",
    gradient: "linear-gradient(160deg, #ffa24a 0%, #ef7f17 50%, #d46505 100%)",
    waitingGradient: "linear-gradient(160deg, #ffa24a 0%, #ef7f17 50%, #d46505 100%)",
  },
  crime: {
    key: "crime",
    label: "Krimen",
    accent: "#3558d6",
    dark: "#1f347f",
    light: "#eef2ff",
    gradient: "linear-gradient(160deg, #5a7cf0 0%, #3558d6 50%, #2540b4 100%)",
    waitingGradient: "linear-gradient(160deg, #5a7cf0 0%, #3558d6 50%, #2540b4 100%)",
  },
  medical: {
    key: "medical",
    label: "Medikal",
    accent: "#14a186",
    dark: "#0a5e4b",
    light: "#ecf8f5",
    gradient: "linear-gradient(160deg, #25c0a2 0%, #14a186 50%, #0d8369 100%)",
    waitingGradient: "linear-gradient(160deg, #25c0a2 0%, #14a186 50%, #0d8369 100%)",
  },
  missing: {
    key: "missing",
    label: "Nawawalang Tao",
    accent: "#9650c0",
    dark: "#563071",
    light: "#f6effa",
    gradient: "linear-gradient(160deg, #b574da 0%, #9650c0 50%, #7a39a4 100%)",
    waitingGradient: "linear-gradient(160deg, #b574da 0%, #9650c0 50%, #7a39a4 100%)",
  },
};

export function normalizeEmergencyCategory(category?: string | null): EmergencyCategory {
  const value = (category ?? "").trim().toLowerCase();
  if (value.includes("sunog") || value === "fire") return "fire";
  if (value.includes("aksidente") || value === "disaster") return "disaster";
  if (value.includes("krimen") || value === "crime") return "crime";
  if (value.includes("medikal") || value === "medical") return "medical";
  if (value.includes("nawawala") || value.includes("missing")) return "missing";
  return "fire";
}

export function getEmergencyTheme(category?: string | null) {
  return THEMES[normalizeEmergencyCategory(category)];
}
