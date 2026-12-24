import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// jsdom has no layout, so nothing ever resizes.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

afterEach(() => {
  cleanup()
  // The icon picker remembers recent picks; each test starts with none.
  if (typeof localStorage !== "undefined") localStorage.clear()
})
