import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { builtins } from "./sample"
import { useWidgetCatalog } from "./use-widget-catalog"

afterEach(() => { vi.restoreAllMocks() })

it("keeps the same catalog when the page using it draws again", async () => {
  const [one, two] = [...builtins.values()]
  const packages = { a: one!, b: two! }
  vi.spyOn(studioApi, "widgets").mockResolvedValue(Object.entries(packages).map(([id, manifest]) => ({ id, key: manifest.key, title: manifest.title, activeVersionId: "1", extension: null })) as never)
  vi.spyOn(studioApi, "widgetVersion").mockImplementation(async id => ({ package: packages[id as "a" | "b"] }) as never)
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result, rerender } = renderHook(() => useWidgetCatalog(), { wrapper })
  await waitFor(() => expect(result.current.catalog?.size).toBe(2))
  const { catalog, complications } = result.current
  rerender()
  expect(result.current.catalog).toBe(catalog)
  expect(result.current.complications).toBe(complications)
})
