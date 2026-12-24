"use client";

import { useSyncExternalStore } from "react";

export type DashboardTheme = "light" | "dark";
type ThemeSnapshot = DashboardTheme | "unavailable";
const KEY = "konnectgrant.dashboardTheme";
const EVENT = "konnectgrant:dashboard-theme";

function snapshot(): ThemeSnapshot {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "unavailable";
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(EVENT, notify);
  };
}

export function useDashboardTheme() {
  return useSyncExternalStore(subscribe, snapshot, () => "light" as const);
}

export function saveDashboardTheme(theme: DashboardTheme) {
  localStorage.setItem(KEY, theme);
  window.dispatchEvent(new Event(EVENT));
}
