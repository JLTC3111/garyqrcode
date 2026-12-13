import type { Locale } from "./i18n";

const themes = ["light", "dark", "system"] as const;
const systemThemeQuery = "(prefers-color-scheme: dark)";
export type Theme = (typeof themes)[number];
export type Preferences = { locale: Locale; theme: Theme };
export const PREFERENCES_KEY = "gary-customer-preferences-v1";

function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme === value);
}

export function resolvePreferences(search: string, saved: string | null, browserLanguage: string): Preferences {
  let stored: Partial<Preferences> = {};
  try { const value: unknown = JSON.parse(saved || "null"); if (value && typeof value === "object") stored = value as Partial<Preferences>; } catch { /* Ignore unavailable or malformed preferences. */ }
  const query = new URLSearchParams(search);
  const language = query.get("lang");
  const theme = query.get("theme");
  return {
    locale: language === "vi" || language === "en" ? language : stored.locale === "vi" || stored.locale === "en" ? stored.locale : browserLanguage.toLowerCase().startsWith("vi") ? "vi" : "en",
    theme: isTheme(theme) ? theme : isTheme(stored.theme) ? stored.theme : "system",
  };
}

export function applyThemePreference(theme: Theme) {
  const root = document.documentElement;
  if (theme !== "system") {
    root.dataset.theme = theme;
    return;
  }

  const system = matchMedia(systemThemeQuery);
  const update = () => { root.dataset.theme = system.matches ? "dark" : "light"; };
  update();
  system.addEventListener("change", update);
  return () => system.removeEventListener("change", update);
}

// Resolve the selected appearance before the first paint.
export const themeBootstrap = `(() => { try { const modes = ${JSON.stringify(themes)}; const q = new URLSearchParams(location.search).get('theme'); let s; try { s = JSON.parse(localStorage.getItem(${JSON.stringify(PREFERENCES_KEY)}) || 'null')?.theme; } catch {} const t = modes.includes(q) ? q : modes.includes(s) ? s : 'system'; document.documentElement.dataset.theme = t === 'system' ? (matchMedia(${JSON.stringify(systemThemeQuery)}).matches ? 'dark' : 'light') : t; } catch {} })();`;
