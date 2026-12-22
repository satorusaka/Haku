import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { HouseholdDialog } from "./household-dialog"

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it("names a location Home when the name is left empty", async () => {
  const save = vi.spyOn(studioApi, "setHouseholdLocation").mockResolvedValue({} as never)
  render(<QueryClientProvider client={new QueryClient()}><HouseholdDialog household={undefined} open onOpenChange={() => {}} /></QueryClientProvider>)
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "1.3521" } })
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "103.8198" } })
  fireEvent.click(screen.getByRole("button", { name: "Save location" }))
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ label: "Home", latitude: 1.3521, longitude: 103.8198 })))
})
