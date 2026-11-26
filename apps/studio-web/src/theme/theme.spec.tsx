import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from "@/theme/theme"

function Toggle() {
  const { theme, setTheme } = useTheme()
  return <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme}</button>
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  delete document.body.dataset.theme
})

it("uses dark for absent or unknown preferences", () => {
  localStorage.setItem(THEME_STORAGE_KEY, "invalid")
  render(<ThemeProvider><Toggle /></ThemeProvider>)
  expect(screen.getByRole("button")).toHaveTextContent("dark")
})

it("restores a saved theme and persists the next choice", () => {
  localStorage.setItem(THEME_STORAGE_KEY, "light")
  render(<ThemeProvider><Toggle /></ThemeProvider>)
  fireEvent.click(screen.getByRole("button", { name: "light" }))
  expect(document.body).toHaveAttribute("data-theme", "dark")
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
})

it("still switches themes when storage is unavailable", () => {
  const blocked = () => { throw new DOMException("Storage is blocked", "SecurityError") }
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked)
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked)
  render(<ThemeProvider><Toggle /></ThemeProvider>)
  fireEvent.click(screen.getByRole("button", { name: "dark" }))
  expect(document.body).toHaveAttribute("data-theme", "light")
})

it("follows the browser when the preference is System", () => {
  let dark = false
  const listeners: (() => void)[] = []
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return dark }, media: query, onchange: null,
    addEventListener: (_type: string, listener: () => void) => { listeners.push(listener) },
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }) as unknown as MediaQueryList)
  localStorage.setItem(THEME_STORAGE_KEY, "system")
  render(<ThemeProvider><Toggle /></ThemeProvider>)
  expect(screen.getByRole("button")).toHaveTextContent("light")
  expect(document.body).toHaveAttribute("data-theme", "light")
  dark = true
  act(() => listeners.forEach(listener => listener()))
  expect(document.body).toHaveAttribute("data-theme", "dark")
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("system")
})
