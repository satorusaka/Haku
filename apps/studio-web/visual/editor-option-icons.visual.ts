// Icons picked per option in a real browser (HAK-151): the Mode tile follows the picks, search finds icons by name, a
// cleared pick goes back to the built-in icon or the label, and long icon names fit the narrowest inspector.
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
  return icons
}
const segment = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Bedroom fan" }).getByRole("radio", { name })

test("rows, defaults and the tile", async ({ page }) => {
  const icons = await open(page)
  await expect(icons.getByRole("combobox")).toHaveCount(4)
  await expect(icons.getByRole("combobox", { name: "Icons auto" })).toHaveAttribute("placeholder", "Default")
  await expect(icons.getByRole("combobox", { name: "Icons Quiet" })).toHaveValue("Moon")
  await expect(icons.getByRole("combobox", { name: "Icons Boost" })).toHaveAttribute("placeholder", "No icon")
  await expect(segment(page, "Quiet")).toHaveAttribute("data-show", "both")
  await expect(segment(page, "Boost")).toHaveAttribute("data-show", "label")
  await icons.scrollIntoViewIfNeeded()
  await expect(icons).toHaveScreenshot("option-icons.png")
})

test("search picks an icon, and the tile draws it", async ({ page }) => {
  const icons = await open(page)
  const boost = icons.getByRole("combobox", { name: "Icons Boost" })
  await boost.click()
  await boost.fill("fla")
  await page.getByRole("option", { name: "Flash" }).click()
  await expect(boost).toHaveValue("Flash")
  await expect(segment(page, "Boost")).toHaveAttribute("data-show", "both")
})

test("clearing goes back to the default", async ({ page }) => {
  const icons = await open(page)
  await icons.getByRole("button", { name: "Use the default icon for Quiet" }).click()
  await expect(icons.getByRole("combobox", { name: "Icons Quiet" })).toHaveValue("")
  await expect(segment(page, "Quiet")).toHaveAttribute("data-show", "label")
  // A built-in icon: the pick replaces it, and clearing brings it back.
  const auto = icons.getByRole("combobox", { name: "Icons auto" })
  await auto.click()
  await auto.fill("moon")
  await page.getByRole("option", { name: "Moon" }).click()
  await icons.getByRole("button", { name: "Use the default icon for auto" }).click()
  await expect(auto).toHaveAttribute("placeholder", "Default")
  await expect(segment(page, "auto")).toHaveAttribute("data-show", "both")
})

test("the default fits the narrowest inspector", async ({ page }) => {
  const icons = await open(page)
  const auto = icons.getByRole("combobox", { name: "Icons auto" })
  // The placeholder can't report overflow, so measure its text against the field.
  const fits = await auto.evaluate((el: HTMLInputElement) => {
    const style = getComputedStyle(el)
    const context = document.createElement("canvas").getContext("2d")!
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    return context.measureText(el.placeholder).width <= el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  })
  expect(fits).toBe(true)
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  expect(await inspector.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

test("unbound asks for a resource", async ({ page }) => {
  const icons = await open(page, "?unbound")
  await expect(icons.getByText("Choose a resource first")).toBeVisible()
  await expect(icons.getByRole("combobox")).toHaveCount(0)
})
