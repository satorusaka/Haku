import { expect, test } from "@playwright/test"

for (const theme of ["light", "dark"] as const) {
  test(`Studio shows Readout and Status previews in the ${theme} picker`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), theme)
    await page.goto("__editor")
    await page.getByRole("button", { name: "Add widget", exact: true }).click()
    const picker = page.getByRole("dialog", { name: "Add widgets" })
    await picker.getByRole("button", { name: /^Sensors/ }).click()
    const sensors = picker.getByRole("region", { name: "Sensors" })
    const readout = sensors.getByRole("group", { name: "Readout", exact: true })
    const status = sensors.getByRole("group", { name: "Status", exact: true })
    // The chart built-ins and their presets come first; cards draw as they near view.
    await status.scrollIntoViewIfNeeded()
    for (const [cols, rows] of [[1, 1], [2, 1], [2, 2]]) {
      const footprint = `[data-footprint="${cols}x${rows}"]`
      await expect(readout.locator(footprint)).toContainText("22.8")
      await expect(readout.locator(footprint)).toContainText("°C")
      await expect(status.locator(footprint)).toHaveAttribute("data-lit", "on")
      await expect(sensors.getByRole("checkbox", { name: `Readout ${cols}×${rows}` })).toBeVisible()
      await expect(sensors.getByRole("checkbox", { name: `Status ${cols}×${rows}` })).toBeVisible()
    }
    await expect(status.locator('[data-footprint="2x2"]')).toContainText("Running")
    await expect(picker).toHaveScreenshot(`sensor-picker-${theme}.png`, { scale: "css" })
  })
}
