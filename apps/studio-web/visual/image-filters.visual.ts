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
  await expect(filters.getByRole("radio")).toHaveText(["None", "Paper", "Fluted glass", "Halftone", "Dither", "CMYK print"])
  await expect(filters.locator("[data-image-filter=drawn]")).toHaveCount(5, { timeout: 20_000 })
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

test("a Photos background has the same filters, over the photo Studio shows for it", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  const photo = await readFile(new URL("../../../packages/browser/src/photos/blossom.webp", import.meta.url))
  const source = "00000000-0000-4000-8000-0000000000a2", preview = `/api/v1/photo-sources/${source}/previews/${"k".repeat(43)}`
  const blurs: string[] = []
  await page.route(url => url.pathname.includes("/photo-sources"), route => {
    const url = new URL(route.request().url())
    if (url.pathname === preview) { blurs.push(url.search); return route.fulfill({ body: photo, contentType: "image/webp" }) }
    if (url.pathname.endsWith("/preview")) return route.fulfill({ json: { photos: [{ width: 1280, height: 853, image: preview }], missing: [], chosen: [] } })
    if (url.pathname.endsWith("/browse")) return route.fulfill({ json: { collections: [{ kind: "favourites", label: "Favourites", group: "Library", path: "favourites", count: 12 }], photos: [], next: null } })
    return route.fulfill({ json: { items: [{ integrationId: source, name: "Immich", title: "Immich", icon: null, ready: true, picks: ["favourites"], search: false }] } })
  })
  await page.goto("__editor")
  const home = page.getByRole("region", { name: "Home", exact: true })
  await home.click({ position: { x: 5, y: 5 } })
  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  await inspector.getByRole("combobox", { name: "Background" }).click()
  await page.getByRole("option", { name: "Photos" }).click()
  await inspector.getByRole("button", { name: /^Collections/ }).click()
  const dialog = page.getByRole("dialog", { name: "Choose collections" })
  await dialog.getByRole("checkbox", { name: "Favourites" }).click()
  await dialog.getByRole("button", { name: "Done" }).click()

  const filters = inspector.getByRole("radiogroup", { name: "Filter", exact: true })
  await expect(filters.locator("[data-image-filter=drawn]")).toHaveCount(5, { timeout: 20_000 })
  await filters.getByRole("radio", { name: "Halftone" }).click()
  await expect(home.locator("[data-background=photos] [data-image-filter=drawn]")).toHaveCount(1, { timeout: 20_000 })
  // The filter goes over the blur, so both the preview and the canvas load the blurred photo.
  expect(blurs.every(search => search === "")).toBe(true)
  await inspector.getByRole("slider", { name: "Blur" }).fill("40")
  await expect.poll(() => blurs.includes("?blur=40"), { timeout: 20_000 }).toBe(true)
  await filters.getByRole("radio", { name: "None" }).click()
  await expect(home.locator("[data-image-filter]")).toHaveCount(0)
})

test("a display draws the next photo through the filter before it fades in", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "One size is enough.")
  await page.goto("http://127.0.0.1:5177/display/fixture?backgrounds")
  const photos = page.locator("[data-background=photos]")
  const shown = photos.locator("img")
  await expect(shown).toHaveAttribute("src", /^blob:/, { timeout: 20_000 })
  const first = await shown.getAttribute("src")
  // Every picture the slideshow shows, from the click to the end of the fade.
  await photos.evaluate(box => {
    const seen = (window as unknown as { seen: string[] }).seen = [] as string[]
    const look = () => { for (const image of box.querySelectorAll("img")) if (!seen.includes(image.src)) seen.push(image.src) }
    new MutationObserver(look).observe(box, { subtree: true, childList: true, attributes: true })
    look()
  })
  await page.getByRole("button", { name: "Photos, halftone: next" }).click()
  await expect(shown).toHaveCount(2, { timeout: 20_000 })
  await expect(shown).toHaveCount(1, { timeout: 20_000 })
  expect(await shown.getAttribute("src")).not.toBe(first)
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  expect(seen).toHaveLength(2)
  expect(seen.every(src => src.startsWith("blob:"))).toBe(true)
  await expect(photos.locator("canvas")).toHaveCount(0, { timeout: 20_000 })
})
