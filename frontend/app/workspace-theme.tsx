"use client";

import { useSyncExternalStore } from "react";

import { themeEvent, themeKey } from "./workspace-theme-bootstrap";

const modes = ["light", "dark", "system"] as const;
type ThemeMode = (typeof modes)[number];

function subscribe(listener: () => void) {
  window.addEventListener(themeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(themeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}

function currentMode(): ThemeMode {
  const mode = document.documentElement.dataset.workspaceThemeMode;
  return mode === "dark" || mode === "system" ? mode : "light";
}

export function WorkspaceTheme() {
  const mode = useSyncExternalStore(subscribe, currentMode, () => "light");

  function selectMode(next: ThemeMode) {
    try {
      localStorage.setItem(themeKey, next);
    } catch {
      // The switch still applies for this visit.
    }
    window.dispatchEvent(new CustomEvent(themeEvent, { detail: next }));
  }

  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      Theme
      <select
        className="workspace-secondary"
        value={mode}
        onChange={(event) => selectMode(event.target.value as ThemeMode)}
      >
        {modes.map((option) => (
          <option key={option} value={option}>
            {option.charAt(0).toUpperCase() + option.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}
