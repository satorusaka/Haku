import { expect, test, type Locator } from "@playwright/test"

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error("Expected a rendered canvas node.")
  return box
}

test("canvas drop moves the same widget, while overlap keeps its position", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "This scenario exercises a desktop mouse.")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("__editor")
  const tile = page.locator('[data-id="00000000-0000-4000-8000-000000000020"]')
  const lights = page.getByRole("region", { name: "Lights", exact: true })
  const destination = await bounds(lights)
  const initial = await bounds(tile)
  const scale = destination.width / 800
  const drag = async (x: number, y: number, inspect?: () => Promise<void>) => {
    const box = await bounds(tile)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x + box.width / 2, y + box.height / 2, { steps: 20 })
    await inspect?.()
    await page.mouse.up()
  }
  await drag(destination.x + 12 * scale, destination.y + (12 + 3 * ((480 - 24 + 8) / 6)) * scale, async () => {
    await expect(page.getByRole("status", { exact: true }).filter({ hasText: "Lights · column 1, row 4" })).toBeVisible()
    await page.screenshot({ path: info.outputPath("editor-drag-destination.png"), scale: "css", animations: "disabled" })
  })
  await expect.poll(async () => (await bounds(tile)).x).toBeGreaterThan(initial.x + 200)
  await drag(destination.x + 12 * scale, destination.y + 12 * scale)
  await expect(page.getByRole("status").filter({ hasText: "Overlaps" })).toBeVisible()
  await expect.poll(async () => (await bounds(tile)).y).toBeGreaterThan(destination.y + 100)
})
