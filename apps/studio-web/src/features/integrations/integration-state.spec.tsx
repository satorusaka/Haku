import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { expect, it } from "vitest"
import { integrationKeys } from "./data"
import { useKindLabel } from "./integration-state"

it("calls an integration that comes with Haku built-in, and one the Owner installed an extension", () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(integrationKeys.providers, [{ kind: "extension", extensionId: "weather", builtIn: true }, { kind: "extension", extensionId: "buses", builtIn: false }])
  const { result } = renderHook(() => useKindLabel(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  expect(result.current({ kind: "home-assistant" })).toBe("Built-in")
  expect(result.current({ kind: "extension", extensionId: "weather" })).toBe("Built-in")
  expect(result.current({ kind: "extension", extensionId: "buses" })).toBe("Extension")
})
