import { expect, test, type Page } from "@playwright/test"

// The More drawer (HAK-143, ADR-039) in the four Haku DS themes, drawn by the real renderer over an 800 × 480 page. Each
// screenshot is compared by eye with the "More drawer · exploration" boards in Sketch and then held as a baseline.
const display = "http://127.0.0.1:5177/display/fixture"
const themes = ["solid-dark", "solid-light", "glass-dark", "glass-light"] as const
const pages = ["root", "list", "long", "one"] as const
/** Which select row each page taps after More. */
const rows = { root: undefined, list: "Mode:", long: "Fan:", one: undefined } as const

/** Opens the drawer the way a person does, with taps, and waits for the slides to finish. */
async function openDrawer(page: Page, theme: string, drawerPage: (typeof pages)[number]) {
  await page.setViewportSize({ width: 800, height: 480 })
  await page.goto(`${display}?drawer&theme=${theme}&page=${drawerPage}`)
  await page.getByRole("button", { name: /^More settings for / }).click()
  const drawer = page.getByRole("dialog")
  await expect(drawer).toBeVisible()
  const row = rows[drawerPage]
  if (row) await drawer.getByRole("button", { name: new RegExp(`^${row}`) }).click()
  if (row || drawerPage === "one") await expect(drawer.getByRole("radiogroup")).toBeVisible()
  await drawer.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
  return drawer
}

test.describe("More drawer", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The drawer fixture is drawn at 800 × 480.") })

  for (const theme of themes) {
    for (const drawerPage of pages) {
      test(`drawer ${drawerPage} in ${theme}`, async ({ page }) => {
        await openDrawer(page, theme, drawerPage)
        await expect(page).toHaveScreenshot(`drawer-${drawerPage}-${theme}.png`, { scale: "css" })
      })
    }
  }

  test("drawer rows are 44 px touch targets", async ({ page }) => {
    await openDrawer(page, "solid-dark", "root")
    for (const target of await page.getByRole("dialog").locator(".hd2-segment, .hd2-drawer-select, .hd2-drawer-key").all()) {
      const box = await target.boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(36)
    }
    for (const select of await page.locator(".hd2-drawer-select").all()) expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await openDrawer(page, "solid-dark", "list")
    const options = await page.getByRole("radio").all()
    expect(options.length).toBeGreaterThan(5)
    const tops = await Promise.all(options.map(async option => (await option.boundingBox())!))
    for (const box of tops) expect(box.height).toBe(44)
    for (let i = 1; i < tops.length; i++) expect(tops[i]!.y - tops[i - 1]!.y).toBe(44)
  })
})
