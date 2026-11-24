import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from "@/theme/theme"

function Probe() {
  const { theme, setTheme } = useTheme()
  return <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme}</button>
}

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

describe("theme", () => {
  it("defaults to dark with no data-theme on <html>", () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByRole("button")).toHaveTextContent("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")
  })

  it("sets data-theme=light on <html> and remembers it", () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    act(() => screen.getByRole("button").click())
    expect(document.documentElement).toHaveAttribute("data-theme", "light")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
  })
})
