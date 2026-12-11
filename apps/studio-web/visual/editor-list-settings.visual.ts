// List settings in a real browser (ADR-035 as amended 6 December 2026, HAK-149): the Shown and Hidden cards, max and min,
// pointer drags within and between the cards, the arrow keys on the handle, what a screen reader hears, focus, and the
// offered / no longer offered / following states. jsdom can't show layout, focus rings or dnd-kit's pointer handling,
// so these run here.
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

/** The row labels in a card, top to bottom. */
const order = (list: Locator, card: "Shown" | "Hidden" = "Shown") => list.getByRole("list", { name: card }).locator("[data-row-label]").allTextContents()
const row = (list: Locator, label: string) => list.locator("li[data-row]", { has: list.page().locator("[data-row-label]", { hasText: new RegExp(`^${label}$`) }) })
const handle = (list: Locator, label: string) => row(list, label).locator("[data-drag-handle]")
const action = (list: Locator, verb: "Show" | "Hide", label: string) => list.getByRole("button", { name: `${verb} ${label}`, exact: true })
const count = (list: Locator, text: string) => list.getByText(text, { exact: true })

/** Drags a row by its handle to a point, in small steps so dnd-kit sees the movement. */
async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!
  const x = box.x + box.width / 2
  let y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  const step = to.y > y ? 4 : -4
  while (Math.abs(to.y - y) > 4) { y += step; await page.mouse.move(x, y) }
  await page.mouse.move(x, to.y)
  await page.mouse.up()
}
const centre = async (target: Locator) => { const box = (await target.boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2 } }

test("order and count", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  expect(await order(list)).toEqual(["Cool", "Auto"])
  expect(await order(list, "Hidden")).toEqual(["Heat", "Fan", "Heat/Cool", "Dry"])
  await expect(count(list, "2 of 4")).toBeVisible()
  await expect(row(list, "Dry").getByRole("button")).toHaveCount(0)
})

test("not offered is an icon with a tooltip", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  const dry = row(list, "Dry")
  const icon = dry.getByRole("img", { name: "Not offered by this unit" })
  await expect(icon).toBeVisible()
  await expect(dry.getByText("Not offered by this unit")).toHaveCount(0)
  await icon.hover()
  await expect(page.getByRole("tooltip")).toHaveText("Not offered by this unit")
  await page.mouse.move(0, 0)
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  // Keyboard users reach it too: after Fan's Show button, Tab passes Heat/Cool's icon and lands on Dry's, and the tooltip shows.
  await action(list, "Show", "Fan").focus()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(icon).toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveText("Not offered by this unit")
})

test("show and hide, keeping focus on the moved row", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await action(list, "Show", "Heat").focus()
  await page.keyboard.press("Enter")
  expect(await order(list)).toEqual(["Cool", "Auto", "Heat"])
  await expect(count(list, "3 of 4")).toBeVisible()
  await expect(list.locator("p[role=status]")).toHaveText("Heat shown.")
  // The row moved cards; focus follows it to its new action.
  await expect(action(list, "Hide", "Heat")).toBeFocused()
  await page.keyboard.press("Enter")
  expect(await order(list, "Hidden")).toEqual(["Heat", "Fan", "Heat/Cool", "Dry"])
  await expect(action(list, "Show", "Heat")).toBeFocused()
  await expect(list.locator("p[role=status]")).toHaveText("Heat hidden.")
})

test("max holds, and says why", async ({ page }) => {
  const { list } = await open(page, "Living room aircon", "&full")
  await expect(count(list, "4 of 4")).toBeVisible()
  // Show stays focusable at max so its tooltip can explain; pressing it changes nothing.
  const show = action(list, "Show", "Heat/Cool")
  await expect(show).toHaveAttribute("aria-disabled", "true")
  // Keyboard users reach it by Tab from the last shown row, and the tooltip shows.
  await action(list, "Hide", "Fan").focus()
  await page.keyboard.press("Tab")
  await expect(show).toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveText("Up to 4 modes. Hide one first.")
  await page.keyboard.press("Enter")
  await expect(count(list, "4 of 4")).toBeVisible()
  // Close the tooltip, which sits over the row above.
  await show.blur()
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  // A drop into the full Shown card is refused: the row snaps back.
  await drag(page, handle(list, "Heat/Cool"), await centre(row(list, "Auto")))
  expect(await order(list)).toEqual(["Cool", "Auto", "Heat", "Fan"])
  expect(await order(list, "Hidden")).toContain("Heat/Cool")
  // Hiding one frees the slot.
  await action(list, "Hide", "Fan").click()
  await action(list, "Show", "Heat/Cool").click()
  expect(await order(list)).toEqual(["Cool", "Auto", "Heat", "Heat/Cool"])
})

test("pointer drag within Shown", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  await drag(page, handle(list, "Auto"), { ...(await centre(handle(list, "Cool"))), y: (await centre(handle(list, "Cool"))).y - 6 })
  expect(await order(list)).toEqual(["Auto", "Cool"])
  await expect(list.locator("p[role=status]")).toHaveText("Auto moved to position 1 of 2.")
})

test("while a row crosses into the other card, that card makes room and the row stays in sight", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  const from = await centre(handle(list, "Heat"))
  const to = await centre(row(list, "Auto"))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let y = from.y; y > to.y; y -= 4) await page.mouse.move(from.x, y)
  // Before the drop: Shown already holds Heat's gap, the counts follow, and the lifted row is drawn above both cards.
  await expect(count(list, "3 of 4")).toBeVisible()
  expect(await order(list)).toEqual(["Cool", "Heat", "Auto"])
  const lifted = page.locator("body > * [data-row-label]", { hasText: /^Heat$/ }).last()
  await expect(lifted).toBeVisible()
  await page.mouse.up()
  expect(await order(list)).toEqual(["Cool", "Heat", "Auto"])
})

test("pointer drag between the cards", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  // Hidden → Shown, onto Auto: Heat takes Auto's place.
  await drag(page, handle(list, "Heat"), await centre(row(list, "Auto")))
  expect(await order(list)).toEqual(["Cool", "Heat", "Auto"])
  await expect(count(list, "3 of 4")).toBeVisible()
  // Shown → Hidden: Cool lands at its own place among the hidden.
  await drag(page, handle(list, "Cool"), await centre(list.getByRole("list", { name: "Hidden" })))
  expect(await order(list)).toEqual(["Heat", "Auto"])
  expect(await order(list, "Hidden")).toEqual(["Cool", "Fan", "Heat/Cool", "Dry"])
})

test("arrow keys on the handle move, announce and keep focus", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  const cool = list.getByRole("button", { name: "Reorder Cool" })
  await cool.focus()
  await page.keyboard.press("ArrowDown")
  expect(await order(list)).toEqual(["Auto", "Cool"])
  await expect(list.locator("p[role=status]")).toHaveText("Cool moved to position 2 of 2.")
  await expect(list.getByRole("button", { name: "Reorder Cool" })).toBeFocused()
  // At the end nothing moves.
  await page.keyboard.press("ArrowDown")
  expect(await order(list)).toEqual(["Auto", "Cool"])
  // The editor keeps the widget selected.
  await expect(page.getByRole("complementary", { name: "Widget inspector" })).toBeVisible()
  await page.keyboard.press("ArrowUp")
  expect(await order(list)).toEqual(["Cool", "Auto"])
})

test("focus is visible", async ({ page }) => {
  const { list } = await open(page, "Living room aircon")
  for (const target of [list.getByRole("button", { name: "Reorder Cool" }), action(list, "Hide", "Cool"), action(list, "Show", "Heat")]) {
    await target.focus()
    // Keyboard focus, so :focus-visible applies.
    await page.keyboard.press("Shift")
    const ring = await target.evaluate(el => { const s = getComputedStyle(el); return { outline: s.outlineStyle, shadow: s.boxShadow } })
    expect(ring.outline !== "none" || ring.shadow !== "none", JSON.stringify(ring)).toBe(true)
  }
})

test("collapses from its header", async ({ page }) => {
  const { inspector, list } = await open(page, "Living room aircon")
  const header = inspector.getByRole("button", { name: /^Modes/ })
  await expect(header).toHaveAttribute("aria-expanded", "true")
  await header.click()
  await expect(header).toHaveAttribute("aria-expanded", "false")
  await expect(list.getByRole("list", { name: "Shown" })).toHaveCount(0)
  await expect(count(list, "2 of 4")).toBeVisible()
  // Icon sections start closed and say what's in them.
  const icons = inspector.getByRole("button", { name: /^Fan icons/ })
  await expect(icons).toHaveAttribute("aria-expanded", "false")
})

test("no longer offered", async ({ page }) => {
  const { list } = await open(page, "Fan speed")
  const boost = row(list, "Boost")
  const gone = boost.getByRole("img", { name: "No longer offered" })
  await expect(gone).toBeVisible()
  await expect(boost.getByText("No longer offered")).toHaveCount(0)
  await gone.hover()
  await expect(page.getByRole("tooltip")).toHaveText("No longer offered")
  await boost.getByRole("button", { name: "Remove Boost" }).click()
  await expect(count(list, "1 of 16")).toBeVisible()
  expect((await order(list))[0]).toBe("Low")
  await expect(row(list, "Boost")).toHaveCount(0)
  await expect(list.locator("p[role=status]")).toHaveText("Boost removed.")
})

test("following the device", async ({ page }) => {
  const { list } = await open(page, "Fan speed", "&following")
  await expect(list.getByText("Following the device")).toBeVisible()
  expect(await order(list)).toEqual(["Auto", "Low", "Medium", "High", "Turbo", "Silent"])
  await expect(count(list, "6 of 16")).toBeVisible()
  // Everything is shown, so Hidden stays as an empty drop target.
  await expect(list.getByRole("list", { name: "Hidden" }).getByText("Drag here to hide")).toBeVisible()
  await list.getByRole("list", { name: "Hidden" }).scrollIntoViewIfNeeded()
  await drag(page, handle(list, "Silent"), await centre(list.getByRole("list", { name: "Hidden" })))
  expect(await order(list, "Hidden")).toEqual(["Silent"])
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
  const label = list.locator("[data-row-label]", { hasText: /^(Heat){30}$/ })
  await expect(label).toHaveCSS("text-overflow", "ellipsis")
  expect(await label.evaluate(el => el.scrollWidth > el.clientWidth && el.clientWidth > 0)).toBe(true)
  // A long label beside the not-offered icon: the label gives way, the icon stays whole and on screen.
  const heatCool = list.locator("li[data-row]", { has: page.locator("[data-row-label]", { hasText: /^(HeatCool){20}$/ }) })
  const crowded = heatCool.locator("[data-row-label]")
  expect(await crowded.evaluate(el => el.scrollWidth > el.clientWidth && el.clientWidth > 0)).toBe(true)
  // At 768 px tall the row sits below the fold: what matters is that the icon is whole across the inspector's width.
  const notOffered = heatCool.getByRole("img", { name: "Not offered by this unit" })
  await notOffered.scrollIntoViewIfNeeded()
  await expect(notOffered).toBeInViewport({ ratio: 1 })
  expect(await inspector.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
