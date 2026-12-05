import { expect, test, type Page } from "@playwright/test"

// The More drawer (HAK-143, ADR-039) in the four Haku DS themes, drawn by the real renderer over an 800 × 480 page. Each
// screenshot is compared by eye with the "More drawer · exploration" boards in Sketch and then held as a baseline.
const display = "http://127.0.0.1:5177/display/fixture"
const themes = ["solid-dark", "solid-light", "glass-dark", "glass-light"] as const
const pages = ["root", "list", "long", "one", "track"] as const
/** Which select row each page taps after More. */
const rows = { root: undefined, list: "Mode:", long: "Fan:", one: undefined, track: undefined } as const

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
    for (const drawerPage of pages.filter(each => each !== "track")) {
      test(`drawer ${drawerPage} in ${theme}`, async ({ page }) => {
        await openDrawer(page, theme, drawerPage)
        await expect(page).toHaveScreenshot(`drawer-${drawerPage}-${theme}.png`, { scale: "css" })
      })
    }
  }

  for (const theme of themes) {
    test(`drawer track in ${theme}`, async ({ page }) => {
      await openDrawer(page, theme, "track")
      await expect(page).toHaveScreenshot(`drawer-track-${theme}.png`, { scale: "css" })
    })
  }

  test.describe("motion", () => {
    // The suite runs with reduced motion; these check the motion itself.
    test.use({ reducedMotion: "no-preference" })
  test("opening fades the drawer in without sliding its content", async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 480 })
      await page.goto(`${display}?drawer&theme=solid-dark&page=root`)
      await page.getByRole("button", { name: /^More settings for / }).click()
      const names = await page.locator(".hd2-drawer-body").evaluate(body => body.getAnimations().map(animation => (animation as CSSAnimation).animationName))
      expect(names).toEqual([])
      expect(await page.locator(".hd2-drawer").evaluate(drawer => drawer.getAnimations().length)).toBeGreaterThan(0)
    })

    test("closing plays the drawer out before it goes", async ({ page }) => {
      const drawer = await openDrawer(page, "solid-dark", "root")
      await drawer.getByRole("button", { name: "Close" }).click()
      // Still there, on its way out, then gone.
      await expect(page.locator(".hd2-drawer[data-ending-style]")).toHaveCount(1)
      expect(await page.locator(".hd2-drawer").evaluate(element => element.getAnimations().length)).toBeGreaterThan(0)
      await expect(page.locator(".hd2-drawer")).toHaveCount(0)
    })

    test("the track's thumb slides to a tapped option and follows a drag", async ({ page }) => {
      const drawer = await openDrawer(page, "solid-dark", "track")
      const mode = drawer.getByRole("radiogroup", { name: "Mode" })
      const thumb = mode.locator(".hd2-segmented-thumb")
      const radio = (name: string) => mode.getByRole("radio", { name })
      await expect(radio("Cool")).toHaveAttribute("aria-checked", "true")
      // A tap slides the thumb (a transition, not a jump) under the tapped option.
      await radio("Heat").click()
      expect(await thumb.evaluate(element => element.getAnimations().length)).toBeGreaterThan(0)
      await thumb.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)))
      const heat = (await radio("Heat").boundingBox())!
      expect(Math.abs((await thumb.boundingBox())!.x - (heat.x)) ).toBeLessThan(1.5)
      // A drag carries the thumb with the finger and chooses the option it is dropped on.
      const from = (await thumb.boundingBox())!
      const to = (await radio("Fan").boundingBox())!
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2, { steps: 4 })
      expect((await thumb.boundingBox())!.x).toBeCloseTo(from.x + 30, 0)
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 })
      await page.mouse.up()
      await expect(radio("Fan")).toHaveAttribute("aria-checked", "true")
    })
  })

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
