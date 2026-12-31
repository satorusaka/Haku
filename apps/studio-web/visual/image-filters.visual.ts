import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"

// Image filters (HAK-838): the picker draws each filter over the chosen image, and the canvas shows the one picked.
const image = { id: "00000000-0000-4000-8000-0000000000a1", label: "Bay", width: 1280, height: 853, bytes: 300_000, uploadedAt: "2026-12-20T00:00:00Z", renditions: [640, 1280] }

test("the filter choice shows the image through each filter, and the page takes the one picked", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  const photo = await readFile(new URL("../../../packages/browser/src/photos/blossom.webp", import.meta.url))
  await page.route(url => url.pathname.includes("/background-images"), route => {
    const path = new URL(route.request().url()).pathname
    if (path.includes("/renditions/")) return route.fulfill({ body: photo, contentType: "image/webp" })
    if (path.endsWith("/usage")) return route.fulfill({ json: { usedBytes: 300_000, capBytes: 1024 ** 3, count: 1 } })
    return route.fulfill({ json: { items: [image], nextCursor: null } })
  })
  await page.goto("__editor")
  const home = page.getByRole("region", { name: "Home", exact: true })
  await home.click({ position: { x: 5, y: 5 } })
  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  await inspector.getByRole("combobox", { name: "Background" }).click()
  await page.getByRole("option", { name: "Image" }).click()
  await inspector.getByRole("radio", { name: "Bay" }).click()

  const filters = inspector.getByRole("radiogroup", { name: "Filter", exact: true })
  await expect(filters.getByRole("radio")).toHaveText(["None", "Paper", "Fluted glass", "Halftone", "Dither"])
  await expect(filters.locator("[data-image-filter=drawn]")).toHaveCount(4, { timeout: 20_000 })
  await expect(home.locator("[data-image-filter]")).toHaveCount(0)

  await filters.getByRole("radio", { name: "Fluted glass" }).click()
  await expect(home.locator("[data-image-filter=drawn]")).toHaveCount(1, { timeout: 20_000 })
  await expect(inspector.getByRole("slider", { name: "Size" })).toHaveValue("70")
  await expect(inspector.getByRole("radiogroup", { name: "Filter colours" })).toHaveCount(0)

  await filters.getByRole("radio", { name: "Dither" }).click()
  await inspector.getByRole("radiogroup", { name: "Filter colours" }).getByText("Key colour").click()
  await expect(inspector.getByRole("slider", { name: "Size" })).toHaveValue("20")
  // Every filter is a picture by now: none holds a WebGL canvas.
  await expect(page.locator("[data-image-filter=drawn] canvas")).toHaveCount(0, { timeout: 20_000 })

  await filters.getByRole("radio", { name: "None" }).click()
  await expect(home.locator("[data-image-filter]")).toHaveCount(0)
})
