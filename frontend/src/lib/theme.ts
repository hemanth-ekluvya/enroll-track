import { useSyncExternalStore } from "react";

// The theme is the `dark` class on <html>: index.html sets it before first paint, setTheme flips it.
// Same source of truth the Toaster already watches.
export type Theme = "light" | "dark";
export const THEME_KEY = "admitpulse-theme";

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};
const current = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => "light");
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // private mode: theme still applies for this page view
  }
}
