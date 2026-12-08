// ThemeToggle — switches between the light and dark themes.
//
// The active theme is expressed by the `.dark` class on <html>, which drives
// both the CSS variables (main app) and Tailwind's `dark:` utilities (login,
// dialogs, etc.). The pre-paint script in the root layout applies the theme
// before first paint; this component just toggles the class and persists the
// choice to localStorage so it survives reloads.
"use client";

import { useEffect, useState } from "react";

// Sun icon (lucide-style). Shown while the dark theme is active, i.e. the button
// invites the user to switch to light.
function SunIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m5 5 1.41 1.41" />
      <path d="M18.59 18.59 20 20" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m5 19-1.41 1.41" />
      <path d="M18.59 5.41 20 4" />
    </svg>
  );
}

// Moon icon (lucide-style). Shown while the light theme is active, i.e. the
// button invites the user to switch to dark.
function MoonIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 7.5 7.5 0 1 1-9-9Z" />
    </svg>
  );
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [isDark, setIsDark] = useState(false);

  // Sync with the class the pre-paint script already set. Starting from `false`
  // and reading the real value in an effect (rather than in the initializer)
  // keeps the server and first client render identical, so there's no hydration
  // mismatch.
  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // localStorage may be unavailable (e.g. private mode); the toggle still
      // works for the current session.
    }
    setIsDark(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
      aria-label={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
      className={`rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${className}`}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

export default ThemeToggle;
