import { expect, test } from "@playwright/test"

// Media shuffle, repeat and "Playing from" (HA round-out, part 1), drawn by the real renderer at every size, with its More
// drawer. Compared by eye with Haku DS "Catalog · Media · HA proposal" and the Media drawer, then held as baselines.
const display = "http://127.0.0.1:5177/display/fixture"

test.describe("Media options", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The board is drawn at fixed sizes.") })

  for (const theme of ["solid-dark", "solid-light"] as const) {
    test(`Media sizes with shuffle, repeat and Playing from in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 2440, height: 1300 })
      await page.goto(`${display}?mediaOptions&theme=${theme}`)
      const board = page.locator(`[data-board="media-${theme}"]`)
      await expect(board.locator("[data-tile]")).toHaveCount(30)
      await expect(board).toHaveScreenshot(`media-options-${theme}.png`, { scale: "css" })
    })
  }

  test("Media options keep 44 px targets without overlapping", async ({ page }) => {
    await page.setViewportSize({ width: 2440, height: 1300 })
    await page.goto(`${display}?mediaOptions&theme=solid-dark`)
    const problems = await page.locator("[data-tile] > .hd2").evaluateAll(tiles => tiles.flatMap(tile => {
      const name = tile.parentElement!.getAttribute("data-tile")
      const box = tile.getBoundingClientRect()
      const targets = [...tile.querySelectorAll(".hd2-button, .hd2-range-hit")].map(item => item.getBoundingClientRect())
      const found: string[] = []
      targets.forEach((a, i) => {
        if (a.width < 43.5 || a.height < 43.5) found.push(`${name} target ${i} is ${a.width} × ${a.height}`)
        if (a.top < box.top - 0.5 || a.bottom > box.bottom + 0.5 || a.left < box.left - 0.5 || a.right > box.right + 0.5) found.push(`${name} target ${i} leaves the tile`)
        targets.slice(i + 1).forEach((b, j) => {
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (x > 0.5 && y > 0.5) found.push(`${name} targets ${i} and ${i + j + 1} overlap by ${x} × ${y}`)
        })
      })
      return found
    }))
    expect(problems).toEqual([])
  })

  test("Media's More drawer holds power, volume, source, shuffle and repeat, and the label setting hides Playing from", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 900 })
    await page.goto(`${display}?mediaOptions&theme=solid-dark&only=4x4`)
    await expect(page.locator('[data-tile="4x4:Shuffle on"]')).toContainText("Spotify")
    await expect(page.locator('[data-tile="4x4:Repeat all"]')).toContainText("HDMI 1")
    await expect(page.locator('[data-tile="4x4:Label off"]')).not.toContainText("Spotify")
    await page.locator('[data-tile="4x4:Shuffle on"]').getByRole("button", { name: /^More settings for / }).click()
    const drawer = page.getByRole("dialog")
    await expect(drawer).toBeVisible()
    for (const label of ["Power", "Volume", "Shuffle"]) await expect(drawer.getByText(label, { exact: true })).toBeVisible()
    await expect(drawer.getByRole("button", { name: /^Source: Line-in/ })).toBeVisible()
    await expect(drawer.getByRole("radio", { name: /One/ })).toBeVisible()
    await drawer.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
    await expect(page).toHaveScreenshot("media-options-drawer-solid-dark.png", { scale: "css" })
  })
})
