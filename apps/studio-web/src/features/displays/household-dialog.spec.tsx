import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { HouseholdDialog } from "./household-dialog"

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const draw = () => render(<QueryClientProvider client={new QueryClient()}><HouseholdDialog household={undefined} open onOpenChange={() => {}} /></QueryClientProvider>)

it("names a location Home when the name is left empty", async () => {
  const save = vi.spyOn(studioApi, "setHouseholdLocation").mockResolvedValue({} as never)
  draw()
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "1.3521" } })
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "103.8198" } })
  fireEvent.click(screen.getByRole("button", { name: "Save location" }))
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ label: "Home", latitude: 1.3521, longitude: 103.8198 })))
})

it("offers this browser’s location only over HTTPS, where browsers share it", () => {
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { geolocation: {} }))
  vi.stubGlobal("isSecureContext", true)
  draw()
  expect(screen.getByRole("button", { name: "Use this browser’s location" })).toBeInTheDocument()
  cleanup()
  vi.stubGlobal("isSecureContext", false)
  draw()
  expect(screen.queryByRole("button", { name: "Use this browser’s location" })).toBeNull()
  expect(screen.getByLabelText("Latitude")).toBeInTheDocument()
})
