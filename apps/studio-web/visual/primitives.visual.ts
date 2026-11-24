import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

async function openKit(page: Page, theme: "dark" | "light") {
  await page.goto(`__kit?theme=${theme}`)
  await expect(page.getByRole("heading", { name: "Haku Studio kit" })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

for (const theme of ["dark", "light"] as const) {
  test(`kit passes axe, including colour contrast, in ${theme}`, async ({ page }) => {
    await openKit(page, theme)
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      // Disabled controls are exempt from contrast under WCAG 1.4.3.
      .exclude("[disabled], [aria-disabled='true'], [data-disabled], [data-kit-disabled-sample]")
      .analyze()
    const summary = results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).slice(0, 5).join(" | ")}`)
    expect(summary).toEqual([])
  })
}

// Each overlay: open from its trigger, press Esc, and focus is back on the trigger.
const overlays: Array<{ name: string; trigger: RegExp; surface: "dialog" | "alertdialog" | "menu" }> = [
  { name: "Dialog", trigger: /^New display$/, surface: "dialog" },
  { name: "Alert dialog", trigger: /^Revoke pairing$/, surface: "alertdialog" },
  { name: "Sheet", trigger: /^Edit binding$/, surface: "dialog" },
  { name: "Bottom sheet", trigger: /^Pair on phone$/, surface: "dialog" },
  { name: "Popover", trigger: /^Learn more$/, surface: "dialog" },
  { name: "Menu", trigger: /^Actions for Kitchen panel$/, surface: "menu" },
]

for (const overlay of overlays) {
  test(`${overlay.name} closes on Esc and returns focus to its trigger`, async ({ page }) => {
    await openKit(page, "dark")
    const trigger = page.locator("#kit-overlays").getByRole("button", { name: overlay.trigger })
    await trigger.focus()
    await page.keyboard.press("Enter")
    const surface = page.getByRole(overlay.surface).last()
    await expect(surface).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(surface).toBeHidden()
    await expect(trigger).toBeFocused()
  })
}

test("tooltip names the icon button and shows its shortcut", async ({ page }) => {
  await openKit(page, "dark")
  const trigger = page.locator("#kit-overlays").getByRole("button", { name: "Pair display" })
  // Keyboard focus (not programmatic focus) opens the tooltip.
  await page.locator("#kit-overlays").getByRole("button", { name: "Learn more" }).focus()
  await page.keyboard.press("Tab")
  await expect(trigger).toBeFocused()
  // Base UI tooltips are visual only (no role="tooltip"); the trigger's aria-label carries the name.
  await expect(trigger).toHaveAccessibleName("Pair display")
  const tooltip = page.locator("[data-slot=tooltip-content]")
  await expect(tooltip).toContainText("Pair display")
  await page.keyboard.press("Escape")
  await expect(tooltip).toBeHidden()
})

test("loading button keeps its accessible name and width", async ({ page }) => {
  await openKit(page, "dark")
  const loading = page.locator("[data-loading]").first()
  await expect(loading).toHaveAccessibleName("New display")
  const idle = page.getByRole("button", { name: "New display" }).first()
  const [a, b] = await Promise.all([idle.boundingBox(), loading.boundingBox()])
  expect(Math.round(a!.width)).toBe(Math.round(b!.width))
})

for (const theme of ["dark", "light"] as const) {
  test(`dialog matches the Haku DS template in ${theme}`, async ({ page }) => {
    await openKit(page, theme)
    await page.locator("#kit-overlays").getByRole("button", { name: /^New display$/ }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveScreenshot(`dialog-${theme}.png`)
  })
}
