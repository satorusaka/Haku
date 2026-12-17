import { expect, test, type Locator, type Page } from "@playwright/test"

const appearance = (page: Page) => page.getByRole("button", { name: "Appearance" })

// Normalize CSS Color 4 serializations (oklch, color-mix and RGB) to actual sRGB pixels.
async function background(surface: Locator) {
  return surface.evaluate(el => {
    const ctx = document.createElement("canvas").getContext("2d")!
    ctx.fillStyle = getComputedStyle(el).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  })
}

for (const theme of ["Dark", "Light"] as const) {
  test(`gallery and overlays in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme.toLowerCase()), theme)
    await page.goto("__kit")
    const shell = page.locator("body")
    const cta = page.getByRole("button", { name: "Reset sample" })
    await expect(shell).toHaveAttribute("data-theme", theme.toLowerCase())
    await expect(shell).toHaveCSS("background-color", theme === "Dark" ? "rgb(11, 12, 14)" : "rgb(246, 247, 248)")
    await expect(cta).toHaveCSS("background-color", theme === "Dark" ? "rgb(76, 210, 171)" : "rgb(0, 134, 104)")
    expect(await background(page.getByRole("button", { name: "Show toast" }))).not.toEqual(await background(cta))
    await expect(page.getByRole("button", { name: "Disabled" })).toBeDisabled()
    await expect(page.getByRole("button", { name: "Loading" })).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page).toHaveScreenshot(`gallery-${theme.toLowerCase()}.png`)

    const card = page.locator("section").first()
    // Card and popover share the upstream Coss fill in both themes.
    const popoverColor = await background(card)
    expect(popoverColor[3]).toBe(255)
    await page.keyboard.press("Tab")
    await expect(appearance(page)).toBeFocused()
    await expect(appearance(page)).toHaveCSS("box-shadow", /0px 0px 0px 3px/)
    await page.keyboard.press("Enter")
    await expect(page.getByRole("menuitemradio", { name: theme })).toBeChecked()
    expect(await background(page.getByRole("menu"))).toEqual(popoverColor)
    await page.keyboard.press("Escape")
    await expect(appearance(page)).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(cta).toBeFocused()
    await page.keyboard.press("Enter")
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    expect(await background(dialog)).toEqual(popoverColor)
    await page.keyboard.press("Escape")
    await expect(cta).toBeFocused()
    await cta.click()
    await dialog.getByRole("button", { name: "Reset", exact: true }).click()
    const toast = page.locator('[data-slot="toast-viewport"] > [data-position]')
    await expect(toast).toContainText("Sample reset")
    expect(await background(toast)).toEqual(popoverColor)
  })
}
