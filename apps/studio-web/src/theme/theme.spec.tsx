import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from "@/theme/theme"

function Toggle() {
  const { theme, setTheme } = useTheme()
  return <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme}</button>
}

afterEach(() => {
  vi.restoreAllMocks()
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
