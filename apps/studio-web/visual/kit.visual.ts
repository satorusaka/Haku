import { expect, test } from "@playwright/test"

const themeAttribute = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.getAttribute("data-theme"))

for (const theme of ["dark", "light"] as const) {
  test(`kit renders in ${theme}`, async ({ page }) => {
    await page.goto(`__kit?theme=${theme}`)
    await expect(page.getByRole("heading", { name: "Haku Studio kit" })).toBeVisible()
    await expect.poll(() => themeAttribute(page)).toBe(theme === "light" ? "light" : null)
    await page.evaluate(() => document.fonts.ready)
    await expect(page).toHaveScreenshot(`kit-${theme}.png`, { fullPage: true })
  })

  test(`kit has no horizontal scroll in ${theme}`, async ({ page }) => {
    await page.goto(`__kit?theme=${theme}`)
    await expect(page.getByRole("heading", { name: "Haku Studio kit" })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test("keyboard focus shows the Haku focus recipe; pointer focus does not", async ({ page }) => {
  await page.goto("__kit?theme=dark")
  const toggle = page.getByRole("button", { name: /Switch to/ })

  await toggle.click()
  expect(await toggle.evaluate(el => getComputedStyle(el).boxShadow)).toBe("none")

  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  await expect(toggle).toBeFocused()
  const shadow = await toggle.evaluate(el => getComputedStyle(el).boxShadow)
  expect(shadow).toContain("0px 0px 0px 2px")
  expect(shadow).toContain("0px 0px 0px 4px")
})

test("the saved theme applies before the app mounts", async ({ page }) => {
  await page.goto("__kit?theme=dark")
  await page.getByRole("button", { name: /Switch to light theme/ }).click()
  await expect.poll(() => themeAttribute(page)).toBe("light")

  await page.goto("__kit", { waitUntil: "commit" })
  await page.waitForFunction(() => document.readyState !== "loading")
  expect(await themeAttribute(page)).toBe("light")
})
