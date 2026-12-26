import { expect, test } from "@playwright/test"

// HAK-700: the zoom reaches only the parts that keep their screen size. On the canvas itself it would restyle every tile.
test("zooming tells the labels and rings the new zoom, and no tile", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440")
  await page.goto("__editor")
  const zoomOf = (selector: string) => page.locator(selector).first().evaluate(element => Number(getComputedStyle(element).getPropertyValue("--editor-zoom") || 0))
  await expect(page.locator(".editor-widget .hw").first()).toBeVisible()
  await page.getByRole("button", { name: "Zoom in", exact: true }).click()
  await expect(page.getByRole("button", { name: "Zoom to 100%" })).toHaveText("120%")
  await expect.poll(() => zoomOf(".editor-page-label")).toBeCloseTo(1.2, 3)
  await expect.poll(() => zoomOf(".editor-dots")).toBeCloseTo(1.2, 3)
  await expect.poll(() => zoomOf(".editor-rings")).toBeCloseTo(1.2, 3)
  expect(await zoomOf(".editor-widget .hw")).toBe(0)
  const label = page.locator(".editor-page-label").first()
  expect((await label.boundingBox())!.height).toBeCloseTo(28, 0)
})
