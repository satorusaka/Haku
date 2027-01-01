// Icons picked per option in a real browser (HAK-151; card and compact picker, 6 December 2026): the section starts
// closed, the Mode tile follows the picks, search in the popup finds icons by name, a cleared pick goes back to the
// built-in icon or the label, and the rows fit the narrowest inspector.
import { expect, test, type Page } from "@playwright/test"

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
})

async function open(page: Page, flags = "") {
  await page.goto(`__editor/icons${flags}`)
  await page.locator(".editor-widget", { has: page.getByRole("article", { name: "Bedroom fan" }) }).first().click()
  const icons = page.getByRole("complementary", { name: "Widget inspector" }).getByRole("group", { name: "Icons" })
  await expect(icons).toBeVisible()
  const header = icons.getByRole("button", { name: /^Icons/ })
  await expect(header).toHaveAttribute("aria-expanded", "false")
  await header.click()
  return icons
}
/** Opens a picker and chooses Clear, which goes back to the default. */
async function clear(page: Page, icons: ReturnType<Page["locator"]>, option: string) {
  await icons.getByRole("combobox", { name: `Icons ${option}` }).click()
  await page.getByRole("button", { name: `Use the default icon for ${option}` }).click()
}
const segment = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Bedroom fan" }).getByRole("radio", { name })

test("rows, defaults and the tile", async ({ page }) => {
  const icons = await open(page)
  await expect(icons.getByRole("combobox")).toHaveCount(4)
  await expect(icons.getByRole("combobox", { name: "Icons Auto" })).toHaveAttribute("aria-description", /^Default icon: /)
  await expect(icons.getByRole("combobox", { name: "Icons Auto" })).toContainText("Default")
  await expect(icons.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("aria-description", "Icon: Bedtime")
  await expect(icons.getByRole("combobox", { name: "Icons Boost" })).toHaveAttribute("aria-description", "No icon")
  await expect(icons.getByText("1 of 4 set", { exact: true })).toBeVisible()
  await expect(segment(page, "Quiet")).toHaveAttribute("data-show", "both")
  await expect(segment(page, "Boost")).toHaveAttribute("data-show", "label")
  await icons.scrollIntoViewIfNeeded()
  await expect(icons).toHaveScreenshot("option-icons.png")
})

test("search picks an icon, and the tile draws it", async ({ page }) => {
  const icons = await open(page)
  const boost = icons.getByRole("combobox", { name: "Icons Boost" })
  await boost.click()
  const search = page.getByRole("combobox", { name: "Search icons" })
  await expect(search).toBeFocused()
  await search.fill("bolt")
  await page.getByRole("gridcell", { name: "Bolt", exact: true }).click()
  await expect(boost).toHaveAttribute("aria-description", "Icon: Bolt")
  await expect(segment(page, "Boost")).toHaveAttribute("data-show", "both")
  await expect(icons.getByText("2 of 4 set", { exact: true })).toBeVisible()
})

test("clearing goes back to the default", async ({ page }) => {
  const icons = await open(page)
  await clear(page, icons, "Quiet")
  await expect(icons.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("aria-description", "No icon")
  await expect(segment(page, "Quiet")).toHaveAttribute("data-show", "label")
  // A built-in icon: the pick replaces it, and clearing brings it back.
  const auto = icons.getByRole("combobox", { name: "Icons Auto" })
  await auto.click()
  await page.getByRole("combobox", { name: "Search icons" }).fill("bedtime")
  await page.getByRole("gridcell", { name: "Bedtime", exact: true }).click()
  await expect(auto).toHaveAttribute("aria-description", "Icon: Bedtime")
  await clear(page, icons, "Auto")
  await expect(auto).toContainText("Default")
  await expect(segment(page, "auto")).toHaveAttribute("data-show", "both")
})

test("the rows fit the narrowest inspector", async ({ page }) => {
  const icons = await open(page)
  const auto = icons.getByRole("combobox", { name: "Icons Auto" })
  // Settings sit below Size, Resource and Widget label, so the open card can start below the fold: the check is
  // that the row is whole across the inspector's width, not that it shows without scrolling.
  await auto.scrollIntoViewIfNeeded()
  await expect(auto).toBeInViewport({ ratio: 1 })
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  expect(await inspector.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

test("unbound asks for a resource", async ({ page }) => {
  const icons = await open(page, "?unbound")
  await expect(icons.getByText("Choose a resource first")).toBeVisible()
  await expect(icons.getByRole("combobox")).toHaveCount(0)
})

// Icons an installed extension adds (doc 34, HAK-337): a chip and a group of their own, found by their label, named
// with the extension they come from, and drawn on the tile like any other.
test("an extension's icons have their own chip, search by label and draw on the tile", async ({ page }, info) => {
  const extension = { id: "11111111-1111-4111-8111-111111111111", title: "SG Bus Arrivals" }
  const drawing = ["M7 2h10a3 3 0 0 1 3 3v15H4V5a3 3 0 0 1 3-3Zm0 2a1 1 0 0 0-1 1v3h12V5a1 1 0 0 0-1-1Z"]
  await page.route("**/api/v1/extensions/icons", route => route.fulfill({ json: { items: [
    { name: "satorusaka.sgbus:bus_double_deck", label: "Double-decker bus", keywords: ["sbs"], extension, regular: drawing, fill: drawing },
    { name: "satorusaka.sgbus:bus_stop", label: "Bus stop", keywords: [], extension, regular: ["M11 2h2v5h6l-2 3 2 3h-6v9h-2z"], fill: ["M11 2h2v5h6l-2 3 2 3h-6v9h-2z"] },
  ] } }))
  await page.route("**/api/v1/extensions/images", route => route.fulfill({ json: { images: {} } }))
  const icons = await open(page)
  await icons.getByRole("combobox", { name: "Icons Boost" }).click()
  await expect(page.getByText("From SG Bus Arrivals · 2", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "SG Bus Arrivals", exact: true }).click()
  await page.getByRole("combobox", { name: "Search icons" }).fill("sbs")
  await expect(page.getByText("1 icon", { exact: true })).toBeVisible()
  await page.locator('[aria-label="Double-decker bus"]').hover()
  await expect(page.getByText("From SG Bus Arrivals", { exact: true })).toBeVisible()
  if (info.project.name === "desktop-1440") await expect(page.locator(".w-88").last()).toHaveScreenshot("extension-icons.png")
  await page.locator('[aria-label="Double-decker bus"]').click()
  await expect(icons.getByRole("combobox", { name: "Icons Boost" })).toHaveAttribute("aria-description", "Icon: Double-decker bus")
})
