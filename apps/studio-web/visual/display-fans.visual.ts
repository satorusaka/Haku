import { expect, test } from "@playwright/test"

// Fan (ADR-033 amendment, fans), drawn by the real renderer at every size and in its More drawer. Compared by eye with
// Haku DS "Catalog · Controls · HA proposal" and the Fan drawer on "Widget language v2 - reference", then held as baselines.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Fan", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "solid-light"] as const) {
    test(`Fan sizes and states in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 2040, height: 760 })
      await page.goto(`${display}?fans&theme=${theme}`)
      const board = page.locator(`[data-board="fans-${theme}"]`)
      await expect(board.locator("[data-tile]")).toHaveCount(24)
      await expect(board.locator('[data-tile="2x1:50% · Sleep"]')).toContainText("50% · Sleep")
      await expect(board.locator('[data-tile="2x1:No speeds"]')).toContainText("On")
      await expect(board.locator('[data-tile="2x1:2 of 4 on"]')).toContainText("2 of 4 on")
      await expect(board).toHaveScreenshot(`fans-${theme}.png`, { scale: "css" })
    })
  }

  test("a fan's glyph turns only while it is on, and holds still under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.goto(`${display}?fans&theme=solid-dark`)
    const spin = page.locator('[data-tile="2x2:50% · Sleep"] .hd2-spin')
    await expect(spin).toHaveCSS("animation-name", "hd2-spin")
    await expect(page.locator('[data-tile="2x2:Off"] .hd2-spin')).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await expect(spin).toHaveCSS("animation-name", "none")
  })

  test("the Fan drawer holds power, speed, oscillation, preset, direction and a group's fans", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 900 })
    await page.goto(`${display}?fans&theme=solid-dark`)
    const tile = page.locator('[data-tile="2x2:2 of 4 on"] .hd2').first()
    const box = (await tile.boundingBox())!
    await page.mouse.move(box.x + 40, box.y + 40)
    await page.mouse.down()
    await page.waitForTimeout(900)
    await page.mouse.up()
    const drawer = page.getByRole("dialog")
    await expect(drawer).toBeVisible()
    for (const label of ["Power", "Speed", "Oscillate", "Loft"]) await expect(drawer.getByText(label, { exact: true })).toBeVisible()
    await expect(drawer.getByRole("radio", { name: /Reverse/i })).toBeVisible()
    await drawer.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
    await expect(page).toHaveScreenshot("fans-drawer-solid-dark.png", { scale: "css" })
  })
})
