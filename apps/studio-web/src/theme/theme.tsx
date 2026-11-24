import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"

export type Theme = "dark" | "light"

export const THEME_STORAGE_KEY = "haku.studio.theme"

/** Dark is the default; light is data-theme="light" on <html> so the shadcn role variables resolve. */
export function readStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark"
  } catch {
    return "dark"
  }
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === "light") root.setAttribute("data-theme", "light")
  else root.removeAttribute("data-theme")
}

type ThemeContextValue = { theme: Theme; setTheme: (theme: Theme) => void }

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme())

  const setTheme = useCallback((next: Theme) => {
    applyTheme(next)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Private windows and blocked storage still switch theme for this visit.
    }
    setThemeState(next)
  }, [])

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useTheme must be used inside ThemeProvider.")
  return value
}
