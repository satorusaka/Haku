import { expect, test, type Locator } from "@playwright/test"

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error("Expected a rendered canvas node.")
  return box
}

test("a widget dragged over a page with its own zoom takes that page's size", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "This scenario exercises a desktop mouse.")
  await page.goto("__editor")
  const tile = page.locator('[data-id="00000000-0000-4000-8000-000000000020"]')
  const lightsPage = page.locator('[data-id="page:lights"]')
  const lights = page.getByRole("region", { name: "Lights", exact: true })
  await lightsPage.locator(".editor-page-label").getByRole("textbox", { name: "Page name" }).click()
  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  await inspector.getByRole("combobox", { name: "Zoom" }).click()
  await page.getByRole("option", { name: "150%", exact: true }).click()
  const confirm = page.getByRole("alertdialog")
  if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button").last().click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Fit pages" }).click()
  await expect(lights).toBeInViewport({ ratio: 0.9 })
  await page.waitForTimeout(400)

  const start = await bounds(tile)
  const destination = await bounds(lights)
  const grab = { x: start.x + start.width / 2, y: start.y + start.height / 2 }
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  // Over the Lights page, near its bottom right: the held widget grows to that page's cells.
  const over = { x: destination.x + destination.width * 0.72, y: destination.y + destination.height * 0.7 }
  await page.mouse.move(over.x, over.y, { steps: 20 })
  const drop = page.locator(".react-flow__node-drop")
  await expect(drop).toBeVisible()
  const held = await bounds(tile)
  const outline = await bounds(drop)
  expect(held.width).toBeCloseTo(outline.width, 0)
  expect(held.height).toBeCloseTo(outline.height, 0)
  expect(held.width).toBeGreaterThan(start.width * 1.3)
  // The pointer keeps its spot on the widget.
  expect((over.x - held.x) / held.width).toBeCloseTo((grab.x - start.x) / start.width, 1)
  await page.screenshot({ path: info.outputPath("editor-drag-zoomed-page.png"), scale: "css", animations: "disabled" })

  // Back over its own page, it returns to its own size.
  await page.mouse.move(grab.x + 4, grab.y + 4, { steps: 20 })
  await expect.poll(async () => (await bounds(tile)).width).toBeCloseTo(start.width, 0)
  await page.mouse.up()
})
