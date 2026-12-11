import { expect, test, type Page } from "@playwright/test"

// Touch floors never change layout (ADR-032): at every zoom a tile lays out at its scaled sizes, and a glyph target
// under 44 px only widens its hit area. These checks load the widget boards at the smallest and the reference zoom
// and fail where targets collide, a row is squeezed narrower than its own target, or a control leaves its tile. They
// hold no baselines; Media at 75% also keeps a screenshot so its centred transport is seen.
const display = "http://127.0.0.1:5177/display/fixture"
const boards = ["builtins", "mediaOptions", "covers", "lights"] as const
// Known and not caused by zoom: the blind's Stop chip sits on its slider on purpose; Climate 4×4's mode row runs
// 3.8 px narrower than its four segments at every zoom.
const allowed = [/^haku\.blind:.*Bedroom blinds × Stop/, /^haku\.climate:4x4 squeezed/]

type Finding = string

async function fit(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const found: string[] = []
    const label = (element: Element) => element.getAttribute("aria-label") ?? element.className.toString()
    for (const tile of document.querySelectorAll<HTMLElement>("[data-tile]")) {
      const name = tile.dataset.tile!
      const edge = tile.getBoundingClientRect()
      const targets = [...tile.querySelectorAll("button, [role=slider], [role=switch]")].filter(target => target.getBoundingClientRect().width > 0)
      for (const [i, a] of targets.entries()) {
        for (const b of targets.slice(i + 1)) {
          if (a.contains(b) || b.contains(a)) continue
          const r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect()
          const x = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left)
          const y = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top)
          if (x > 1 && y > 1) found.push(`${name} ${label(a)} × ${label(b)} overlap ${Math.min(x, y).toFixed(1)} px`)
        }
        const box = a.getBoundingClientRect()
        const parent = a.parentElement!
        if (parent.matches(".hd2-stack")) {
          const style = getComputedStyle(a)
          const needed = box.width + Math.min(0, parseFloat(style.marginLeft)) + Math.min(0, parseFloat(style.marginRight))
          const room = parent.getBoundingClientRect().width
          if (needed > room + 1) found.push(`${name} squeezed: ${label(a)} needs ${needed.toFixed(1)} px of ${room.toFixed(1)}`)
        }
        const out = Math.max(edge.left - box.left, box.right - edge.right, edge.top - box.top, box.bottom - edge.bottom)
        if (out > 2) found.push(`${name} ${label(a)} leaves the tile by ${out.toFixed(1)} px`)
      }
    }
    return found
  })
}

test.describe("Widgets fit at every zoom", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The boards are drawn at fixed sizes.") })

  for (const board of boards) {
    for (const zoom of [75, 100]) {
      test(`${board} at ${zoom}%`, async ({ page }) => {
        await page.setViewportSize({ width: 2600, height: 1400 })
        await page.goto(`${display}?${board}&zoom=${zoom}`)
        await expect(page.locator("[data-tile]").first()).toBeVisible()
        const findings = (await fit(page)).filter(finding => !allowed.some(rule => rule.test(finding)))
        expect(findings).toEqual([])
      })
    }
  }

  test("Media's transport stays centred at 75% and keeps 44 px hit areas", async ({ page }) => {
    await page.setViewportSize({ width: 2600, height: 1400 })
    await page.goto(`${display}?mediaOptions&only=4x6&zoom=75`)
    const tile = page.locator('[data-tile="4x6:Shuffle on"]')
    const box = async (name: string) => (await tile.getByRole("button", { name }).boundingBox())!
    const [previous, pause, next] = [await box("Kitchen speaker previous"), await box("Kitchen speaker pause"), await box("Kitchen speaker next")]
    const centre = (r: { x: number, width: number }) => r.x + r.width / 2
    expect(Math.abs((centre(pause) - centre(previous)) - (centre(next) - centre(pause)))).toBeLessThan(1)
    // The box is two thirds of a 52 px cell; the hit area still reaches 22 px from the glyph's centre.
    expect(pause.width).toBeLessThan(44)
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute("aria-label"),
      [centre(pause), pause.y + pause.height / 2 - 21] as const)
    expect(hit).toBe("Kitchen speaker pause")
    await expect(tile).toHaveScreenshot("media-4x6-zoom-75.png", { scale: "css" })
  })
})
