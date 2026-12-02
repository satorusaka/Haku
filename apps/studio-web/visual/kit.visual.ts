import { expect, test, type Locator, type Page } from "@playwright/test"
import { PNG } from "pngjs"

const appearance = (page: Page) => page.getByRole("button", { name: "Appearance" })
const preview = (page: Page) => page.frameLocator('iframe[title="Kitchen light widget"]')

async function selectTheme(page: Page, theme: "Light" | "Dark") {
  await appearance(page).click()
  await page.getByRole("menuitemradio", { name: theme }).click()
  await expect(page.locator("body")).toHaveAttribute("data-theme", theme.toLowerCase())
}

// Normalize CSS Color 4 serializations (oklch, color-mix and RGB) to actual sRGB pixels.
async function background(surface: Locator) {
  return surface.evaluate(el => {
    const ctx = document.createElement("canvas").getContext("2d")!
    ctx.fillStyle = getComputedStyle(el).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  })
}

// A fractional Studio grid column can put the iframe between CSS pixels. Capture
// the same device-pixel rectangle as the standalone widget at the calibrated origin.
async function widgetPixels(page: Page, widget: Locator) {
  await expect(widget).toBeVisible()
  const box = await widget.boundingBox()
  if (!box) throw new Error("Widget has no layout")
  return page.screenshot({ clip: {
    x: Math.round(box.x), y: Math.round(box.y),
    width: Math.round(box.width), height: Math.round(box.height),
  } })
}

// The ADR-032 satin finish is a gradient, and Chromium dithers gradients by up to one level
// per channel depending on the page origin. Both captures are dithered, so they can differ by two.
// Geometry and colour must still match exactly otherwise.
function samePixels(a: Buffer, b: Buffer) {
  const [x, y] = [PNG.sync.read(a), PNG.sync.read(b)]
  if (x.width !== y.width || x.height !== y.height) return false
  return x.data.every((value, index) => Math.abs(value - y.data[index]!) <= 2)
}

for (const theme of ["Dark", "Light"] as const) {
  test(`gallery and overlays in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme.toLowerCase()), theme)
    await page.goto("__kit")
    const shell = page.locator("body")
    const cta = page.getByRole("button", { name: "Reset preview" })
    await expect(shell).toHaveAttribute("data-theme", theme.toLowerCase())
    await expect(shell).toHaveCSS("background-color", theme === "Dark" ? "rgb(11, 12, 14)" : "rgb(246, 247, 248)")
    await expect(cta).toHaveCSS("background-color", theme === "Dark" ? "rgb(76, 210, 171)" : "rgb(0, 134, 104)")
    expect(await background(page.getByRole("button", { name: "Show toast" }))).not.toEqual(await background(cta))
    await expect(page.getByRole("button", { name: "Disabled" })).toBeDisabled()
    await expect(page.getByRole("button", { name: "Loading" })).toBeDisabled()
    await expect(preview(page).getByRole("switch")).toBeVisible()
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
    await preview(page).getByRole("switch").click()
    await expect(preview(page).getByRole("switch")).toBeChecked()
    await cta.click()
    await dialog.getByRole("button", { name: "Reset", exact: true }).click()
    const toast = page.locator('[data-slot="toast-viewport"] > [data-position]')
    await expect(toast).toContainText("Preview reset")
    expect(await background(toast)).toEqual(popoverColor)
    await expect(preview(page).getByRole("switch")).not.toBeChecked()
  })
}

test("the calibrated widget matches Display Runtime through a Studio theme change", async ({ page, context }) => {
  const runtime = await context.newPage()
  await runtime.setViewportSize({ width: 800, height: 480 })
  await runtime.goto("http://127.0.0.1:5177/display/fixture")
  const reference = await widgetPixels(runtime, runtime.getByRole("article", { name: "Kitchen light" }))
  await page.goto("__kit")
  const widget = preview(page).getByRole("article", { name: "Kitchen light" })
  expect(samePixels(await widgetPixels(page, widget), reference)).toBe(true)
  await selectTheme(page, "Light")
  expect(samePixels(await widgetPixels(page, widget), reference)).toBe(true)

  // With the app entry blocked, the inline first-paint preference still applies.
  await page.route("**/assets/*.js", route => route.abort())
  await page.reload()
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light")
})
