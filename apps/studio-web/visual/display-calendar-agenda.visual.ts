import { expect, test } from "@playwright/test"

// Calendar (HA round-out, part 3) over several calendars' combined report, drawn by the real renderer at every size. Compared
// by eye with Haku DS "Catalog · Calendar · HA proposal" (the 4×4 agenda), then held as baselines.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Calendar agenda", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "solid-light"] as const) {
    test(`Calendar sizes and settings in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 2040, height: 1100 })
      await page.goto(`${display}?agenda&theme=${theme}`)
      const board = page.locator(`[data-board="agenda-${theme}"]`)
      await expect(board.locator("[data-tile]")).toHaveCount(24)
      // One day keeps today's events; three days head tomorrow's; only the bound calendars show.
      await expect(board.locator('[data-tile="4x4:Today"]')).not.toContainText("Sprint planning")
      await expect(board.locator('[data-tile="4x4:3 days"]')).toContainText("Tomorrow")
      await expect(board.locator('[data-tile="4x4:3 days"]')).toContainText("Sprint planning")
      await expect(board.locator('[data-tile="4x4:Two calendars"]')).not.toContainText("Design review")
      await expect(board.locator('[data-tile="2x2:Two calendars"]')).toContainText("Swim class")
      await expect(board.locator('[data-tile="4x4:Nothing on"]')).toContainText("No upcoming events")
      await expect(board).toHaveScreenshot(`agenda-${theme}.png`, { scale: "css" })
    })
  }
})
