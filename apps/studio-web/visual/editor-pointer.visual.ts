import { expect, test, type Locator } from "@playwright/test"

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error("Expected a rendered canvas node.")
  return box
}

/** The outer guides sit half a gap outside the outer cells, evenly on all four edges, like the gutter guides. */
async function expectEvenGridPadding(pageFrame: Locator, displayWidth: number) {
  const screen = await bounds(pageFrame.getByRole("region"))
  const columns = pageFrame.locator(".editor-grid-column")
  const rows = pageFrame.locator(".editor-grid-row")
  const left = await bounds(columns.first())
  const right = await bounds(columns.last())
  const top = await bounds(rows.first())
  const bottom = await bounds(rows.last())
  const inset = (12 - 4) * screen.width / displayWidth
  expect(left.x + left.width / 2 - screen.x).toBeCloseTo(inset, 1)
  expect(screen.x + screen.width - (right.x + right.width / 2)).toBeCloseTo(inset, 1)
  expect(top.y + top.height / 2 - screen.y).toBeCloseTo(inset, 1)
  expect(screen.y + screen.height - (bottom.y + bottom.height / 2)).toBeCloseTo(inset, 1)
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
  // A corner widget sits half a gap inside the outer guides, the same as every gutter guide around it.
  const outerColumn = await bounds(home.locator(".editor-grid-column").first())
  const outerRow = await bounds(home.locator(".editor-grid-row").first())
  const placedTile = await bounds(tile)
  const halfGap = 4 * (await bounds(home.getByRole("region"))).width / 800
  expect(placedTile.x - (outerColumn.x + outerColumn.width / 2)).toBeCloseTo(halfGap, 1)
  expect(placedTile.y - (outerRow.y + outerRow.height / 2)).toBeCloseTo(halfGap, 1)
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
  await page.getByRole("radio", { name: "Portrait", exact: true }).click()
  const portrait = home.getByRole("region", { name: "Home", exact: true })
  await page.getByRole("button", { name: "Zoom to 100%" }).click()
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
  await expect(inspector.getByRole("radio", { name: "4×2" })).toHaveAttribute("aria-checked", "true")
  await expect.poll(async () => (await bounds(tile)).width).toBeGreaterThan(beforeWidth * 1.8)
})

test("a widget glides to its new size once the handle is released", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "This scenario exercises a desktop mouse.")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto("__editor")
  const tile = page.locator('[data-id="00000000-0000-4000-8000-000000000020"]')
  await tile.click()
  const before = await bounds(tile)
  const handle = await bounds(tile.getByRole("button", { name: "Resize widget" }))
  await page.mouse.move(handle.x - 3, handle.y - 3)
  await page.mouse.down()
  await page.mouse.move(handle.x - before.width / 2, handle.y - 3, { steps: 5 })
  // The outline shows the new size while the widget keeps its own, and the handle sits on the outline's corner.
  const outline = page.locator(".react-flow__node-drop")
  await expect(outline).toBeVisible()
  const grip = tile.getByRole("button", { name: "Resize widget" })
  const corner = await bounds(outline)
  await expect.poll(async () => (await bounds(grip)).x).toBeCloseTo(corner.x + corner.width, 0)
  await expect(page.locator(".hw-resize-shell")).toHaveCount(0)
  expect((await bounds(tile)).width).toBeCloseTo(before.width, 0)
  // Hold the glide as soon as it starts, so its first and last boxes can be read.
  await page.evaluate(() => new MutationObserver((_records, observer) => {
    if (!document.querySelector(".hw-resize-shell")) return
    observer.disconnect()
    for (const animation of document.getAnimations()) animation.pause()
  }).observe(document.body, { subtree: true, childList: true }))
  await page.mouse.up()
  const shell = tile.locator(".hw-resize-shell")
  const frame = tile.locator(".editor-frame")
  await expect(shell).toHaveCount(1)
  const seek = (time: number) => page.evaluate(time => { for (const animation of document.getAnimations()) animation.currentTime = time }, time)
  await seek(0)
  expect((await bounds(shell)).width).toBeCloseTo(before.width, 0)
  expect((await bounds(frame)).width).toBeCloseTo(before.width, 0)
  // The handle waits at the new corner while the widget glides to it.
  expect((await bounds(grip)).x).toBeCloseTo(corner.x + corner.width, 0)
  await seek(100)
  const middle = await bounds(shell)
  expect(middle.width).toBeLessThan(before.width - 5)
  expect(middle.width).toBeGreaterThan((await bounds(tile)).width + 5)
  expect((await bounds(frame)).width).toBeCloseTo(middle.width, 0)
  await page.evaluate(() => { for (const animation of document.getAnimations()) animation.play() })
  await expect(shell).toHaveCount(0)
  expect((await bounds(frame)).width).toBeCloseTo((await bounds(tile)).width, 0)
})
