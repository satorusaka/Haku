// List settings in a real browser (ADR-035, HAK-149): order, max, pointer and keyboard reordering, the Move menu, what a
// screen reader hears, focus, and the offered / no longer offered / following states. jsdom can't show layout, focus
// rings or the keys dnd-kit and the menu both listen for, so these run here.
import { expect, test, type Locator, type Page } from "@playwright/test"

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
})

async function open(page: Page, widget: "Living room aircon" | "Fan speed", flags = "") {
  await page.goto(`__editor?lists${flags}`)
  // The editor wraps each tile in a selectable frame that takes the pointer.
  await page.locator(".editor-widget", { has: page.getByRole("article", { name: widget }) }).first().click()
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  const list = inspector.getByRole("group", { name: widget === "Fan speed" ? "Options" : "Modes" })
  await expect(list).toBeVisible()
  return { inspector, list }
}

/** The row labels, top to bottom. */
const order = (list: Locator) => list.locator("li span.truncate").allTextContents()
const checkbox = (list: Locator, label: string) => list.locator("li", { has: list.page().locator("span.truncate", { hasText: new RegExp(`^${label}$`) }) }).getByRole("checkbox")
const handle = (list: Locator, label: string) => list.getByRole("button", { name: `Reorder ${label}`, exact: true })
const focusedName = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "")

test("order and count", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  expect(await order(list)).toEqual(["Cool", "Auto", "Heat", "Heat/Cool", "Dry", "Fan"])
  await expect(list.getByText("2 of 4", { exact: true })).toBeVisible()
  const dry = list.locator("li", { hasText: "Dry" })
  await expect(dry.getByRole("checkbox")).toHaveAttribute("aria-disabled", "true")
})

test("not offered is an icon with a tooltip", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  const dry = list.locator("li", { hasText: "Dry" })
  const icon = dry.getByRole("img", { name: "Not offered by this unit" })
  await expect(icon).toBeVisible()
  await expect(dry.getByText("Not offered by this unit")).toHaveCount(0)
  await icon.hover()
  await expect(page.getByRole("tooltip")).toHaveText("Not offered by this unit")
  await page.mouse.move(0, 0)
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  // Keyboard users reach it too: Shift+Tab back from Fan's checkbox lands on Dry's icon and the tooltip shows.
  await checkbox(list, "Fan").focus()
  await page.keyboard.press("Shift+Tab")
  await expect(icon).toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveText("Not offered by this unit")
})

test("tick and untick", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await checkbox(list, "Heat").click()
  expect((await order(list)).slice(0, 3)).toEqual(["Cool", "Auto", "Heat"])
  await expect(list.getByText("3 of 4", { exact: true })).toBeVisible()
  await checkbox(list, "Cool").click()
  expect((await order(list)).slice(0, 2)).toEqual(["Auto", "Heat"])
  await expect(list.getByText("2 of 4", { exact: true })).toBeVisible()
})

test("max holds with keyboard", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await checkbox(list, "Heat").click()
  await checkbox(list, "Fan").click()
  await expect(list.getByText("4 of 4", { exact: true })).toBeVisible()
  // Every unticked, offered row is greyed out at max; Space on it changes nothing.
  const heatCool = checkbox(list, "Heat/Cool")
  await expect(heatCool).toHaveAttribute("aria-disabled", "true")
  await heatCool.focus()
  await page.keyboard.press("Space")
  await expect(list.getByText("4 of 4", { exact: true })).toBeVisible()
  await expect(heatCool).not.toBeChecked()
})

test("pointer drag", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  const from = (await handle(list, "Auto").boundingBox())!
  const to = (await handle(list, "Cool").boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  // Pressing and holding the handle starts a drag, not the Move menu.
  await page.waitForTimeout(300)
  await expect(page.getByRole("menu")).toHaveCount(0)
  for (let y = from.y + from.height / 2; y >= to.y + 2; y -= 4) await page.mouse.move(from.x + from.width / 2, y)
  await page.mouse.up()
  expect((await order(list)).slice(0, 2)).toEqual(["Auto", "Cool"])
  await expect(page.getByRole("menu")).toHaveCount(0)
  // A click without a drag still opens the Move menu.
  await handle(list, "Cool").click()
  await expect(page.getByRole("menu")).toBeVisible()
})

test("arrow keys move", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await handle(list, "Cool").focus()
  await page.keyboard.press("ArrowDown")
  expect((await order(list)).slice(0, 2)).toEqual(["Auto", "Cool"])
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(list.locator("p[role=status]")).toHaveText("Cool moved to position 2 of 2.")
  expect(await focusedName(page)).toBe("Reorder Cool")
  // The editor keeps the widget selected: the arrow moved the item, not the tile.
  await expect(page.getByRole("complementary", { name: "Widget inspector" })).toBeVisible()
  await page.keyboard.press("ArrowDown")
  expect((await order(list)).slice(0, 2)).toEqual(["Auto", "Cool"])
})

test("Space opens the Move menu", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await handle(list, "Cool").focus()
  await page.keyboard.press("Space")
  await expect(page.getByRole("menu")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(list).toBeVisible()
})

test("menu moves, announces and keeps focus", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await handle(list, "Cool").focus()
  await page.keyboard.press("Enter")
  const menu = page.getByRole("menu")
  await expect(menu).toBeVisible()
  await expect(menu.getByRole("menuitem", { name: "Move up" })).toHaveAttribute("aria-disabled", "true")
  await menu.getByRole("menuitem", { name: "Move down" }).focus()
  await page.keyboard.press("Enter")
  expect((await order(list)).slice(0, 2)).toEqual(["Auto", "Cool"])
  await expect(list.locator("p[role=status]")).toHaveText("Cool moved to position 2 of 2.")
  await expect.poll(() => focusedName(page)).toBe("Reorder Cool")
})

test("focus is visible", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  for (const target of [handle(list, "Cool"), checkbox(list, "Heat")]) {
    await target.focus()
    // Keyboard focus, so :focus-visible applies.
    await page.keyboard.press("Shift")
    const ring = await target.evaluate(el => { const s = getComputedStyle(el); return { outline: s.outlineStyle, shadow: s.boxShadow } })
    expect(ring.outline !== "none" || ring.shadow !== "none", JSON.stringify(ring)).toBe(true)
  }
})

test("no longer offered", async ({ page }) => {
  const { list } = await open(page, "Fan speed")
  const boost = list.locator("li", { hasText: "Boost" })
  const gone = boost.getByRole("img", { name: "No longer offered" })
  await expect(gone).toBeVisible()
  await expect(boost.getByText("No longer offered")).toHaveCount(0)
  await gone.hover()
  await expect(page.getByRole("tooltip")).toHaveText("No longer offered")
  await boost.getByRole("button", { name: "Remove" }).click()
  await expect(list.getByText("1 of 5", { exact: true })).toBeVisible()
  expect((await order(list))[0]).toBe("Low")
  await expect(list.getByText("Boost")).toHaveCount(0)
})

test("following the device", async ({ page }) => {
  const { list } = await open(page, "Fan speed", "&following")
  await expect(list.getByText("Following the device")).toBeVisible()
  expect((await order(list)).slice(0, 5)).toEqual(["Auto", "Low", "Medium", "High", "Turbo"])
  await expect(list.getByText("5 of 5", { exact: true })).toBeVisible()
  await checkbox(list, "Auto").click()
  await expect(list.getByText("Following the device")).toHaveCount(0)
  const follow = list.getByRole("button", { name: "Follow the device" })
  await expect(follow).toBeVisible()
  await follow.click()
  await expect(list.getByText("Following the device")).toBeVisible()
})

test("unbound", async ({ page }) => {
  const { list } = await open(page, "Fan speed", "&unbound")
  await expect(list.getByText("Choose a resource first")).toBeVisible()
})

test("long rows fit", async ({ page }) => {
  const { inspector, list } = await open(page, "Living room aircon", "&long")
  const label = list.locator("span.truncate", { hasText: /^(Heat){30}$/ })
  await expect(label).toHaveCSS("text-overflow", "ellipsis")
  expect(await label.evaluate(el => el.scrollWidth > el.clientWidth && el.clientWidth > 0)).toBe(true)
  // A long label beside the not-offered icon: the label gives way, the icon stays whole and on screen.
  const heatCool = list.locator("li", { has: page.locator("span.truncate", { hasText: /^(HeatCool){20}$/ }) })
  const crowded = heatCool.locator("span.truncate")
  expect(await crowded.evaluate(el => el.scrollWidth > el.clientWidth && el.clientWidth > 0)).toBe(true)
  await expect(heatCool.getByRole("img", { name: "Not offered by this unit" })).toBeInViewport({ ratio: 1 })
  expect(await inspector.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
