"use client";

import { useSyncExternalStore } from "react";

function subscribe(onStoreChange: () => void) {
  window.addEventListener("bglrr-preview-change", onStoreChange);
  return () => window.removeEventListener("bglrr-preview-change", onStoreChange);
}

export function isPreviewRequest() {
  if (process.env.NODE_ENV === "production") return false;
  if (typeof window === "undefined") return false;

  const cookies = document.cookie.split("; ").filter(Boolean);
  const hasPreviewCookie = cookies.includes("bglrr_preview=1");
  const hasPreviewQuery =
    new URLSearchParams(window.location.search).get("preview") === "1";

  return hasPreviewCookie || hasPreviewQuery;
}

function getSnapshot() {
  return isPreviewRequest();
}

function getServerSnapshot() {
  return false;
}

export function usePreviewMode() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
