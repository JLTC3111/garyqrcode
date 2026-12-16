import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { translate, type Locale } from "@/lib/i18n";
import type { Theme } from "@/lib/preferences";

const systemThemeQuery = "(prefers-color-scheme: dark)";
const modes = {
  light: { icon: Sun, next: "dark", label: "Light theme. Switch to dark mode." },
  dark: { icon: Moon, next: "light", label: "Dark theme. Switch to light mode." },
} as const;

function subscribeToSystemTheme(onChange: () => void) {
  const system = matchMedia(systemThemeQuery);
  system.addEventListener("change", onChange);
  return () => system.removeEventListener("change", onChange);
}

export function ThemeToggle({ locale, theme, onChange }: { locale: Locale; theme: Theme; onChange: (theme: Theme) => void }) {
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, () => matchMedia(systemThemeQuery).matches, () => false);
  const resolved = theme === "dark" || (theme === "system" && systemDark) ? "dark" : "light";
  const { icon: Icon, next, label } = modes[resolved];
  const name = translate(locale, label);
  return <button type="button" className="theme-toggle" aria-label={name} title={name} onClick={() => onChange(next)}>
    <Icon size={17} aria-hidden="true" />
  </button>;
}
