import { expect, test, type Locator } from "@playwright/test"

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error("Expected a rendered canvas node.")
  return box
}

/** The grid cells fill the screen inside an even padding. */
async function expectEvenGridPadding(pageFrame: Locator, displayWidth: number) {
  const screen = await bounds(pageFrame.getByRole("region"))
  const cells = pageFrame.locator(".editor-grid-cell")
  const first = await bounds(cells.first())
  const last = await bounds(cells.last())
  const padding = 12 * screen.width / displayWidth
  expect(first.x - screen.x).toBeCloseTo(padding, 1)
  expect(first.y - screen.y).toBeCloseTo(padding, 1)
  expect(screen.x + screen.width - (last.x + last.width)).toBeCloseTo(padding, 1)
  expect(screen.y + screen.height - (last.y + last.height)).toBeCloseTo(padding, 1)
}

/** Waits for a viewport animation to finish, so measurements are taken from the final position. */
async function expectSettled(target: Locator) {
  let previous = ""
  await expect.poll(async () => {
    const box = JSON.stringify(await target.boundingBox())
    const same = box === previous
    previous = box
    return same
  }, { intervals: [100] }).toBe(true)
}

test("canvas drop moves the same widget, while overlap keeps its position", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "This scenario exercises a desktop mouse.")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("__editor")
  const tile = page.locator('[data-id="00000000-0000-4000-8000-000000000020"]')
  const home = page.locator('[data-id="page:home"]')
  const lightsPage = page.locator('[data-id="page:lights"]')
  const lights = page.getByRole("region", { name: "Lights", exact: true })
  await page.getByRole("button", { name: "Fit pages" }).click()
  await expect(lights).toBeInViewport({ ratio: 0.9 })
  await expectSettled(lights)
  const destination = await bounds(lights)
  const initial = await bounds(tile)
  const scale = destination.width / 800
  const drag = async (x: number, y: number, inspect?: () => Promise<void>, source = tile) => {
    const box = await bounds(source)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x + box.width / 2, y + box.height / 2, { steps: 20 })
    await inspect?.()
    await page.mouse.up()
  }
  await tile.click()
  await expect(home.locator(".editor-grid-guides")).toBeVisible()
  await expect(lightsPage.locator(".editor-grid-guides")).toHaveCount(0)
  await expectEvenGridPadding(home, 800)
  // A widget at column 1, row 1 covers exactly the cells under it, so its edges sit on the guides.
  const firstCell = await bounds(home.locator(".editor-grid-cell").first())
  const placedTile = await bounds(tile)
  expect(placedTile.x).toBeCloseTo(firstCell.x, 1)
  expect(placedTile.y).toBeCloseTo(firstCell.y, 1)
  await page.screenshot({ path: info.outputPath("editor-selected-grid.png"), scale: "css", animations: "disabled" })
  await drag(destination.x + 12 * scale, destination.y + (12 + 3 * ((480 - 24 + 8) / 6)) * scale, async () => {
    await expect(page.getByRole("status", { exact: true }).filter({ hasText: "Lights · column 1, row 4" })).toBeVisible()
    await expect(home.locator(".editor-grid-guides")).toHaveCount(0)
    await expect(lightsPage.locator(".editor-grid-guides")).toBeVisible()
    await page.screenshot({ path: info.outputPath("editor-drag-destination.png"), scale: "css", animations: "disabled" })
  })
  await expect.poll(async () => (await bounds(tile)).x).toBeGreaterThan(initial.x + 200)
  const placed = await bounds(tile)
  await drag(destination.x + 12 * scale, destination.y + 12 * scale, async () => {
    await expect(page.locator('.editor-drop[data-invalid="true"]')).toBeVisible()
  })
  await expect(page.getByRole("region", { name: /notifications/i }).getByText(/Overlaps/)).toBeVisible()
  await expect.poll(async () => (await bounds(tile)).y).toBeCloseTo(placed.y, 1)

  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await page.getByRole("button", { name: "Portrait", exact: true }).click()
  const portrait = home.getByRole("region", { name: "Home", exact: true })
  await expect.poll(async () => (await bounds(portrait)).width).toBeCloseTo(480, 1)
  await expectEvenGridPadding(home, 480)
  const portraitBounds = await bounds(portrait)
  const portraitScale = portraitBounds.width / 480
  await drag(portraitBounds.x + 12 * portraitScale, portraitBounds.y + (12 + 3 * ((800 - 24 + 8) / 10)) * portraitScale, async () => {
    await expect(page.getByRole("status", { exact: true }).filter({ hasText: "Home · column 1, row 4" })).toBeVisible()
  })
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  await expect(inspector.getByText(/col 1, row 4/)).toBeVisible()
  const resize = tile.getByRole("button", { name: "Resize widget" })
  const handle = await bounds(resize)
  const beforeWidth = (await bounds(tile)).width
  await drag(handle.x + 2 * ((480 - 24 + 8) / 6) * portraitScale, handle.y, async () => {
    await expect(home.locator(".editor-grid-guides")).toBeVisible()
  }, resize)
  await expect(inspector.getByRole("button", { name: "4×2" })).toHaveAttribute("aria-pressed", "true")
  await expect.poll(async () => (await bounds(tile)).width).toBeGreaterThan(beforeWidth * 1.8)
})
