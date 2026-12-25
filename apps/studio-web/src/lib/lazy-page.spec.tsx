import { act, render, screen } from "@testing-library/react"
import { Suspense } from "react"
import { expect, it, vi } from "vitest"
import { lazyPage } from "./lazy-page"

const Hello = () => <p>Hello</p>

it("shows the fallback only while the code is on its way", async () => {
  const load = vi.fn(async () => Hello)
  const Page = lazyPage(load)
  const first = render(<Suspense fallback="Waiting"><Page /></Suspense>)
  expect(first.container.textContent).toBe("Waiting")
  await act(async () => { await Page.preload() })
  expect(await screen.findByText("Hello")).toBeDefined()
  first.unmount()

  const second = render(<Suspense fallback="Waiting"><Page /></Suspense>)
  expect(second.container.textContent).toBe("Hello")
  expect(load).toHaveBeenCalledTimes(1)
})

it("asks again after a failed download", async () => {
  const load = vi.fn<() => Promise<typeof Hello>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(Hello)
  const Page = lazyPage(load)
  await expect(Page.preload()).rejects.toThrow("offline")
  await Page.preload()
  expect(render(<Page />).container.textContent).toBe("Hello")
})
