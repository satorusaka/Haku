import { expect, test } from "@playwright/test"

// The cover widgets (ADR-033 amendment) in the picker's Controls section, drawn with their sample covers.
for (const theme of ["light", "dark"] as const) {
  test(`Studio shows Blind, Cover and Garage door previews in the ${theme} picker`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), theme)
    await page.goto("__editor")
    await page.getByRole("button", { name: "Add widget", exact: true }).click()
    const picker = page.getByRole("dialog", { name: "Add widgets" })
    await picker.getByRole("button", { name: /^Controls/ }).click()
    const controls = picker.getByRole("region", { name: "Controls" })
    const sizes = { Blind: [[2, 2], [2, 4]], Cover: [[2, 2], [4, 1]], "Garage door": [[2, 2], [4, 1]] }
    for (const [title, footprints] of Object.entries(sizes)) {
      for (const [cols, rows] of footprints) await expect(controls.getByRole("checkbox", { name: `${title} ${cols}×${rows}` })).toBeVisible()
    }
    await expect(controls.getByRole("group", { name: "Blind" }).locator('[data-footprint="2x2"]')).toContainText("60%")
    await expect(controls.getByRole("group", { name: "Cover" }).locator('[data-footprint="4x1"]')).toContainText("60% open")
    await expect(controls.getByRole("group", { name: "Garage door" }).locator('[data-footprint="2x2"]')).toContainText("Closed")
    await controls.getByRole("group", { name: "Blind" }).scrollIntoViewIfNeeded()
    await expect(picker).toHaveScreenshot(`cover-picker-${theme}.png`, { scale: "css" })
  })
}
