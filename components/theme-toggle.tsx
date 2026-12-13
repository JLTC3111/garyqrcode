import { Monitor, Moon, Sun } from "lucide-react";
import { translate, type Locale } from "@/lib/i18n";
import type { Theme } from "@/lib/preferences";

const modes = {
  system: { icon: Monitor, next: "light", label: "System theme. Switch to light mode." },
  light: { icon: Sun, next: "dark", label: "Light theme. Switch to dark mode." },
  dark: { icon: Moon, next: "system", label: "Dark theme. Switch to system mode." },
} as const;

export function ThemeToggle({ locale, theme, onChange }: { locale: Locale; theme: Theme; onChange: (theme: Theme) => void }) {
  const { icon: Icon, next, label } = modes[theme];
  const name = translate(locale, label);
  return <button type="button" className="theme-toggle" aria-label={name} title={name} onClick={() => onChange(next)}>
    <Icon size={17} aria-hidden="true" />
  </button>;
}
