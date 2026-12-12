import { expect, test } from "@playwright/test"

// Bare tiles (ADR-032 amendment, 11 December 2026): Clock and Date with their background off on a light colour, a dark colour, a
// bright photo, the photo under a 50% dim and the key shader, beside ones that keep their background.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Bare tiles", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "glass-light"] as const) {
    test(`Clock and Date without their background in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1700, height: 1600 })
      await page.goto(`${display}?bare&theme=${theme}`)
      const board = page.locator(`[data-board="bare-${theme}"]`)
      await expect(board.locator("[data-page]")).toHaveCount(5)
      // Text follows what is behind it, whatever the appearance: dark on the light colour and the bright photo.
      const primary = (name: string) => board.locator(`[data-page="${name}"] .hd2[data-bare] .hd2-value`).first()
      for (const name of ["Light colour", "Bright photo"]) await expect(primary(name)).toHaveCSS("color", "rgb(16, 18, 20)")
      for (const name of ["Dark colour", "Photo, 50% dim"]) await expect(primary(name)).toHaveCSS("color", "rgba(255, 255, 255, 0.96)")
      await expect(board.locator(".hd2[data-bare]").first()).toHaveCSS("box-shadow", "none")
      await expect(board).toHaveScreenshot(`bare-tiles-${theme}.png`, { scale: "css" })
    })
  }
})
