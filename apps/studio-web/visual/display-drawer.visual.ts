import { expect, test, type Locator, type Page } from "@playwright/test"

// The More drawer (HAK-143, ADR-039) in the four Haku DS themes, drawn by the real renderer over an 800 × 480 page. Each
// screenshot is compared by eye with the "More drawer · exploration" boards in Sketch and then held as a baseline.
const display = "http://127.0.0.1:5177/display/fixture"
const themes = ["solid-dark", "solid-light", "glass-dark", "glass-light"] as const
const pages = ["root", "list", "long", "one", "track"] as const
/** Which select row each page taps after More. */
const rows = { root: undefined, list: "Mode:", long: "Fan:", one: undefined, track: undefined } as const

/** Opens the drawer the way a person does, with taps, and waits for the slides to finish. */
async function openDrawer(page: Page, theme: string, drawerPage: (typeof pages)[number], { paged = false, height = 480 } = {}) {
  await page.setViewportSize({ width: 800, height })
  await page.goto(`${display}?drawer&theme=${theme}&page=${drawerPage}${paged ? "&paged" : ""}`)
  await page.getByRole("button", { name: /^More settings for / }).click()
  const drawer = page.getByRole("dialog")
  await expect(drawer).toBeVisible()
  const row = rows[drawerPage]
  if (row) await drawer.getByRole("button", { name: new RegExp(`^${row}`) }).click()
  if (row || drawerPage === "one") await expect(drawer.getByRole("radiogroup")).toBeVisible()
  await drawer.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
  return drawer
}

async function centre(target: Locator) {
  const rect = (await target.boundingBox())!
  return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) }
}

const pageOffset = (page: Page) => page.locator(".react-display-track").evaluate(element =>
  new DOMMatrixReadOnly(getComputedStyle(element).transform).m41)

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

  test("dragging a drawer segment with a mouse stays on the current page", async ({ page }) => {
    const drawer = await openDrawer(page, "solid-dark", "track", { paged: true })
    const mode = drawer.getByRole("radiogroup", { name: "Mode" })
    const cool = mode.getByRole("radio", { name: "Cool", exact: true })
    const auto = mode.getByRole("radio", { name: "Auto", exact: true })
    const from = await centre(cool)
    const to = await centre(auto)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 })
    expect(await pageOffset(page)).toBe(0)
    await expect(mode.locator(".hd2-segmented-thumb")).toHaveAttribute("data-dragging", "true")
    await page.mouse.up()
    await expect(mode.locator(".hd2-segmented-thumb")).not.toHaveAttribute("data-dragging")
    await expect(auto).toHaveAttribute("aria-checked", "true")

    await auto.focus()
    await page.keyboard.press("ArrowRight")
    const heat = mode.getByRole("radio", { name: "Heat", exact: true })
    await expect(heat).toBeFocused()
    await page.keyboard.press("Space")
    await expect(heat).toHaveAttribute("aria-checked", "true")

    await page.keyboard.press("Escape")
    await expect(drawer).toBeHidden()
    await page.mouse.move(650, 240)
    await page.mouse.down()
    await page.mouse.move(390, 240, { steps: 12 })
    expect(await pageOffset(page)).toBeLessThan(0)
    await page.mouse.up()
    await expect(page.getByRole("region", { name: "Next page" })).toBeVisible()
  })

  test("a long-press that opens More gives up the page gesture", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 480 })
    await page.goto(`${display}?drawer&page=track&paged`)
    const from = await centre(page.getByRole("button", { name: /^More settings for / }))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    const drawer = page.getByRole("dialog")
    await expect(drawer).toBeVisible()
    await page.mouse.move(from.x - 150, from.y, { steps: 10 })
    expect(await pageOffset(page)).toBe(0)
    await page.mouse.up()
    await expect(drawer.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Cool" })).toHaveAttribute("aria-checked", "true")
  })

  test.describe("touch", () => {
    test.use({ hasTouch: true })

    test("the drawer track takes horizontal touch drags and its body scrolls vertically", async ({ page }) => {
      const drawer = await openDrawer(page, "solid-dark", "track", { paged: true, height: 320 })
      const mode = drawer.getByRole("radiogroup", { name: "Mode" })
      const cool = mode.getByRole("radio", { name: "Cool", exact: true })
      const auto = mode.getByRole("radio", { name: "Auto", exact: true })
      await cool.scrollIntoViewIfNeeded()
      const from = await centre(cool)
      const to = await centre(auto)
      const touch = await page.context().newCDPSession(page)
      const start = (at: { x: number; y: number }) => touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] })
      const end = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
      async function move(origin: { x: number; y: number }, x: number, y: number) {
        for (let step = 1; step <= 8; step++) await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: origin.x + x * step / 8, y: origin.y + y * step / 8 }],
        })
      }

      await start(from)
      await move(from, to.x - from.x, 0)
      expect(await pageOffset(page)).toBe(0)
      await end()
      await expect(mode.locator(".hd2-segmented-thumb")).not.toHaveAttribute("data-dragging")
      await expect(auto).toHaveAttribute("aria-checked", "true")

      const body = drawer.locator(".hd2-drawer-body")
      await body.evaluate(node => { node.scrollTop = 0 })
      const vertical = await centre(auto)
      await start(vertical)
      await move(vertical, 0, -86)
      await end()
      await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
      await expect(auto).toHaveAttribute("aria-checked", "true")
      expect(await pageOffset(page)).toBe(0)
    })
  })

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
