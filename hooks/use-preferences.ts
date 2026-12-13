import { useEffect, useState } from "react";
import { applyThemePreference, PREFERENCES_KEY, resolvePreferences, type Preferences } from "@/lib/preferences";

export function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const locale = preferences?.locale ?? "en";
  const theme = preferences?.theme;

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(PREFERENCES_KEY); } catch { /* Browser storage is optional. */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydrate browser preferences after the server render.
    setPreferences(resolvePreferences(location.search, saved, navigator.language));
  }, []);

  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  useEffect(() => {
    if (theme) return applyThemePreference(theme);
  }, [theme]);

  function updatePreferences(nextLocale: Preferences["locale"], nextTheme: Preferences["theme"]) {
    setPreferences({ locale: nextLocale, theme: nextTheme });
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ locale: nextLocale, theme: nextTheme })); } catch { /* Switching works without storage. */ }
    try {
      const url = new URL(location.href);
      url.searchParams.set("lang", nextLocale);
      url.searchParams.set("theme", nextTheme);
      history.replaceState(history.state, "", url);
    } catch { /* Offline preview browsers can restrict history changes. */ }
  }

  return { locale, theme: theme ?? "system", updatePreferences };
}
