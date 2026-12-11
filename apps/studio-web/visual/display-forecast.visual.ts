import { expect, test } from "@playwright/test"

// Forecast (HA round-out, part 4), drawn by the real renderer at 4×2 and 4×4. Compared by eye with Haku DS
// "Catalog · Weather · HA proposal" (the 5-day 4×2), then held as baselines.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Forecast", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "solid-light"] as const) {
    test(`Forecast sizes and sources in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 600 })
      await page.goto(`${display}?forecast&theme=${theme}`)
      const board = page.locator(`[data-board="forecast-${theme}"]`)
      await expect(board.locator("[data-tile]")).toHaveCount(8)
      await expect(board.locator('[data-tile="4x2:Wet week"]')).toContainText("Today")
      await expect(board.locator('[data-tile="4x4:Wet week"]')).toContainText("Mon")
      await expect(board.locator('[data-tile="4x4:Wet week"]')).toContainText("90%")
      await expect(board.locator('[data-tile="4x4:Clear °F"]')).toContainText("72°")
      await expect(board.locator('[data-tile="4x2:No daily"]')).toContainText("No daily forecast")
      // Each day's bar runs from its low to its high on the week's span: Singapore's week is 24° to 33°.
      const bar = board.locator('[data-tile="4x4:Wet week"] .hd2-bar[data-span]').first()
      await expect(bar).toHaveAttribute("aria-valuetext", "25 to 31")
      await expect(board).toHaveScreenshot(`forecast-${theme}.png`, { scale: "css" })
    })
  }
})
