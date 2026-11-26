import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

/** The Studio colour scheme in effect. Display previews keep their own Display theme. */
export type Theme = "dark" | "light"
/** What the person chose: a fixed scheme, or follow the browser's preference. */
export type ThemePreference = Theme | "system"

export const THEME_STORAGE_KEY = "haku.studio.theme"
const systemDark = "(prefers-color-scheme: dark)"

export function readStoredPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY)
    return value === "light" || value === "system" ? value : "dark"
  } catch {
    return "dark"
  }
}

function prefersDark() {
  return typeof window.matchMedia !== "function" || window.matchMedia(systemDark).matches
}

export function resolveTheme(preference: ThemePreference): Theme {
  if (preference !== "system") return preference
  return prefersDark() ? "dark" : "light"
}

/** The scheme the page should use now, from the saved preference. */
export function readStoredTheme(): Theme {
  return resolveTheme(readStoredPreference())
}

type ThemeContextValue = { theme: Theme; preference: ThemePreference; setTheme: (preference: ThemePreference) => void }

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(() => readStoredPreference())
  const [system, setSystem] = useState<Theme>(() => prefersDark() ? "dark" : "light")
  const theme = preference === "system" ? system : preference

  useEffect(() => {
    if (preference !== "system" || typeof window.matchMedia !== "function") return
    const query = window.matchMedia(systemDark)
    const follow = () => setSystem(query.matches ? "dark" : "light")
    follow()
    query.addEventListener("change", follow)
    return () => query.removeEventListener("change", follow)
  }, [preference])

  useEffect(() => {
    document.body.dataset.theme = theme
  }, [theme])

  const setTheme = useCallback((next: ThemePreference) => {
    document.body.dataset.theme = resolveTheme(next)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Private windows and blocked storage still switch theme for this visit.
    }
    setPreference(next)
  }, [])

  const value = useMemo(() => ({ theme, preference, setTheme }), [theme, preference, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useTheme must be used inside ThemeProvider.")
  return value
}
