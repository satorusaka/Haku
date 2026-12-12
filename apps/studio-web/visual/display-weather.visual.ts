import { expect, test } from "@playwright/test"

// The weather widgets (ADR-033 amendment, December 2026), drawn by the real renderer at every size: Weather (now),
// Hourly, Daily and Forecast. Compared by eye with the approved rework mocks (round 16), then held as baselines.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Weather widgets", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "solid-light"] as const) {
    test(`weather widgets at every size in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1840, height: 900 })
      await page.goto(`${display}?weather&theme=${theme}`)
      const board = page.locator(`[data-board="weather-${theme}"]`)
      const tile = (key: string, footprint: string, place: string) => board.locator(`[data-tile="haku.${key}:${footprint}:${place}"]`)
      // 12 sizes across the four widgets, each for seven places.
      await expect(board.locator("[data-tile]")).toHaveCount(84)
      // Hours read 08:00 on a 24-hour clock and 8 AM on a 12-hour one in lists; bare hours in rows.
      await expect(tile("hourly", "2x2", "Singapore")).toContainText("08:00")
      await expect(tile("hourly", "2x2", "Singapore 12h")).toContainText(/8\sAM/)
      await expect(tile("hourly", "4x2", "Singapore 12h")).toContainText(/Rain at\s?1\sPM/)
      await expect(tile("weather", "4x1", "Singapore")).toContainText(/Rain at\s?13:00/)
      // Day lists start tomorrow: the fixture's today is a Saturday.
      await expect(tile("daily", "2x2", "Singapore")).not.toContainText("Sat")
      await expect(tile("daily", "2x2", "Singapore")).toContainText("Sun")
      await expect(tile("daily", "6x3", "Singapore").locator(".hd2-stack[data-repeat] > *")).toHaveCount(8)
      await expect(tile("forecast", "4x6", "Singapore").locator(".hd2-stack[data-repeat][data-axis='vertical'] > *")).toHaveCount(8)
      await expect(tile("daily", "4x2", "No daily")).toContainText("No daily forecast")
      await expect(tile("forecast", "4x4", "No daily")).toContainText("No daily forecast")
      await expect(tile("hourly", "2x4", "No hourly")).toContainText("No hourly forecast")
      await expect(tile("forecast", "4x4", "No hourly").locator(".hd2-shape")).toHaveCount(1)
      // A one-digit hour is padded with a hidden digit, so 8 AM and 10 AM are the same width.
      const hours = tile("hourly", "2x4", "Singapore 12h").locator(".hd2-text[data-tabular]").filter({ hasText: /AM/ })
      const widths = await hours.evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().width)))
      expect(new Set(widths).size).toBe(1)
      await expect(board).toHaveScreenshot(`weather-${theme}.png`, { scale: "css" })
    })
  }
})
