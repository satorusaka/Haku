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

test("responsive dialog is a dialog at 1440 and a bottom sheet at 390", async ({ page }, info) => {
  await openKit(page, "dark")
  const trigger = page.getByRole("button", { name: "Open responsive dialog" })
  await trigger.click()
  const surface = page.getByRole("dialog", { name: "New display" })
  await expect(surface).toBeVisible()
  const box = (await surface.boundingBox())!
  const viewport = page.viewportSize()!
  if (info.project.name.startsWith("phone")) {
    expect(Math.round(box.width)).toBe(viewport.width)
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(viewport.height - 1)
  } else {
    expect(box.width).toBeLessThanOrEqual(520)
  }
  await page.keyboard.press("Escape")
  await expect(surface).toBeHidden()
  await expect(trigger).toBeFocused()
})

test("composites: the QR code decodes to the full pairing link in both themes", async ({ page }) => {
  const { PNG } = await import("pngjs")
  const jsQR = (await import("jsqr")).default
  for (const theme of ["dark", "light"] as const) {
    await openKit(page, theme)
    const qr = page.getByRole("img", { name: "QR code for the pairing link" })
    const png = PNG.sync.read(await qr.screenshot())
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
    expect(decoded?.data).toBe("https://haku.example/display/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10#pair=7Q4M-NV2K-81XD-QF6T")
  }
})
