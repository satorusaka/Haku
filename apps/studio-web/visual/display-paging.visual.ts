import { expect, test, type Page } from "@playwright/test"
import sharp from "sharp"

// Paging on /display/fixture?paging, the real pager and gestures (docs/superpowers/plans/2026-12-05-display-paging-parallax.md).
// The test serves the Media covers and the photo, so it can count every request for them.

const fixture = "http://127.0.0.1:5177/display/fixture?paging"
const svg = (fill: string, accent: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <rect width="512" height="512" fill="${fill}"/><circle cx="256" cy="256" r="150" fill="${accent}"/></svg>`)

type Served = { requests: Map<string, number>; hold: Set<string>; fail: Set<string> }

async function open(page: Page, { width = 800, height = 480, query = "" } = {}): Promise<Served> {
  const served: Served = { requests: new Map(), hold: new Set(), fail: new Set() }
  const images: Record<string, Buffer> = {
    "cover-a.png": await sharp(svg("#1d3fae", "#fde68a")).png().toBuffer(),
    "cover-b.png": await sharp(svg("#7c2d12", "#a7f3d0")).png().toBuffer(),
    "photo.png": await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#164e63"/>
      <rect x="380" y="300" width="200" height="200" fill="#f59e0b"/></svg>`)).png().toBuffer(),
  }
  await page.route("**/display/__paging/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop()!
    served.requests.set(name, (served.requests.get(name) ?? 0) + 1)
    while (served.hold.has(name)) await new Promise(resolve => setTimeout(resolve, 20))
    if (served.fail.has(name)) return route.fulfill({ status: 404 })
    await route.fulfill({ status: 200, contentType: "image/png", body: images[name]! })
  })
  await page.setViewportSize({ width, height })
  await page.goto(fixture + query)
  await expect(cover(page)).toHaveAttribute("data-loaded", { timeout: 10_000 })
  return served
}

/** The largest difference in any colour channel between two same-sized screenshots. */
async function largestDifference(a: Buffer, b: Buffer) {
  const [left, right] = await Promise.all([a, b].map(image => sharp(image).removeAlpha().raw().toBuffer()))
  let largest = 0
  for (let index = 0; index < left!.length; index++) largest = Math.max(largest, Math.abs(left![index]! - right![index]!))
  return largest
}

const cover = (page: Page) => page.locator('[data-page="home"] .hd2-artwork-backdrop img, [data-page="home"] .hd2-image[data-artwork] img').first()
const shownPage = (page: Page) => page.evaluate(() => (window as unknown as { __position: () => number }).__position())

/** A horizontal drag from the middle of the screen: dx pixels over ms milliseconds in the given number of moves. */
async function drag(page: Page, dx: number, ms: number, steps = Math.max(1, Math.round(ms / 16))) {
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.down()
  for (let step = 1; step <= steps; step++) {
    await page.mouse.move(width / 2 + (dx * step) / steps, height / 2)
    if (ms) await page.waitForTimeout(ms / steps)
  }
  await page.mouse.up()
}

async function settle(page: Page) {
  await expect.poll(() => page.locator(".react-display-track").evaluate(track => !track.hasAttribute("data-motion")
    && new DOMMatrixReadOnly(getComputedStyle(track).transform).m41 === 0)).toBe(true)
}

/** Tags the cover element; `probe` reads it back, so a remounted cover reads undefined. */
const tag = (page: Page) => cover(page).evaluate(img => { (img as HTMLImageElement & { __probe?: number }).__probe = 1 })
const probe = (page: Page) => page.evaluate(() => document.querySelector<HTMLImageElement & { __probe?: number }>(
  '[data-page="home"] .hd2-artwork-backdrop img, [data-page="home"] .hd2-image[data-artwork] img')?.__probe)

test.describe("display paging", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "One viewport project drives its own sizes.") })
  test.use({ reducedMotion: "no-preference" })

  for (const size of [{ width: 800, height: 480 }, { width: 480, height: 800 }, { width: 1440, height: 900 }]) {
    test(`the Media cover stays the same loaded element through a swipe and return at ${size.width}×${size.height}`, async ({ page }) => {
      const served = await open(page, size)
      await tag(page)
      const before = served.requests.get("cover-a.png")
      // The cover's tile keeps its sampled tint on every frame of the swipe.
      await page.evaluate(() => {
        const frames: boolean[] = []
        ;(window as unknown as { __tint: boolean[] }).__tint = frames
        const tile = document.querySelector('[data-page="home"] [data-tile="Media 4x2"] article.hd2') as HTMLElement
        const sample = () => { frames.push(!!tile.isConnected && tile.style.getPropertyValue("--hd2-custom") !== ""); requestAnimationFrame(sample) }
        requestAnimationFrame(sample)
      })
      await drag(page, -Math.round(size.width * 0.4), 250)
      await settle(page)
      expect(await shownPage(page)).toBe(1)
      await drag(page, Math.round(size.width * 0.4), 250)
      await settle(page)
      expect(await shownPage(page)).toBe(0)
      expect(await probe(page)).toBe(1)
      await expect(cover(page)).toHaveAttribute("data-loaded")
      expect(served.requests.get("cover-a.png")).toBe(before)
      const tint = await page.evaluate(() => (window as unknown as { __tint: boolean[] }).__tint)
      expect(tint.length).toBeGreaterThan(10)
      expect(tint.every(Boolean)).toBe(true)
    })
  }

  test("the photo background loads once and keeps its rendition as its page becomes current", async ({ page }) => {
    const served = await open(page)
    await drag(page, -320, 250)
    await settle(page)
    await drag(page, 320, 250)
    await settle(page)
    await drag(page, -320, 250)
    await settle(page)
    expect(served.requests.get("photo.png")).toBe(1)
  })

  test("Home jumps back without remounting the cover, from two pages away", async ({ page }) => {
    await open(page)
    await tag(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    await page.keyboard.press("Home")
    await settle(page)
    expect(await shownPage(page)).toBe(0)
    expect(await probe(page)).toBe(1)
  })

  test("a page change from outside the pager shows at once", async ({ page }) => {
    await open(page)
    await page.evaluate(() => (window as unknown as { __rotate: (index: number) => void }).__rotate(2))
    await expect(page.locator('[data-page="glow"]')).toBeInViewport({ ratio: 0.9 })
    expect(await page.locator(".react-display-track").evaluate(track => track.hasAttribute("data-motion"))).toBe(false)
  })

  test("a quick flick advances a page; a slow, short drag snaps back", async ({ page }) => {
    await open(page)
    await drag(page, -60, 600)
    await settle(page)
    expect(await shownPage(page)).toBe(0)
    // Past the distance threshold, so the page changes however slowly a busy browser delivers the moves.
    await drag(page, -200, 80, 2)
    await settle(page)
    expect(await shownPage(page)).toBe(1)
  })

  test("fast flicks page however few pointer events arrive", async ({ page }) => {
    await open(page)
    const { width, height } = page.viewportSize()!
    // One move between press and release, no waits.
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    await page.mouse.move(width / 2 - 80, height / 2)
    await page.mouse.up()
    await settle(page)
    expect(await shownPage(page)).toBe(1)
    // A press and a release 60 px away, with no move between.
    await page.locator("main.react-display").evaluate((main, at) => {
      const init = { bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientY: at.y }
      main.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: at.x }))
      main.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: at.x - 60 }))
    }, { x: width / 2, y: height / 2 })
    await settle(page)
    expect(await shownPage(page)).toBe(2)
  })

  test("a released swipe slides at once, before the new page renders, and lands without a jump", async ({ page }) => {
    await open(page)
    const { width, height } = page.viewportSize()!
    const run = await page.locator("main.react-display").evaluate(async (main, at) => {
      const track = document.querySelector<HTMLElement>(".react-display-track")!
      const photo = () => document.querySelector('[data-page="photo"]')!.closest<HTMLElement>(".react-display-pane")!.getBoundingClientRect().left
      const current = () => track.querySelector('.react-display-pane[data-slot="0"] [data-page]')?.getAttribute("data-page")
      const init = { bubbles: true, pointerId: 9, pointerType: "touch", isPrimary: true, clientY: at.y }
      main.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: at.x }))
      for (let step = 1; step <= 8; step++) main.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: at.x - step * 30 }))
      main.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: at.x - 240 }))
      // React has handled the release; the slide has started while Home is still the current page.
      await Promise.resolve()
      const released = { motion: track.dataset.motion, current: current() }
      const lefts: number[] = []
      const start = performance.now()
      while (performance.now() - start < 600) {
        lefts.push(photo())
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      return { released, lefts, landed: current(), translate: track.style.translate }
    }, { x: width / 2 + 120, y: height / 2 })
    expect(run.released).toEqual({ motion: "slide", current: "home" })
    // Photo moves left every frame until it rests, including the frame the new page lands in.
    for (let frame = 1; frame < run.lefts.length; frame++) expect(run.lefts[frame]!).toBeLessThanOrEqual(run.lefts[frame - 1]! + 0.5)
    expect(Math.abs(run.lefts.at(-1)!)).toBeLessThan(1)
    expect(run.landed).toBe("photo")
    expect(run.translate).toBe("")
  })

  test("five fast flicks in a row page five times, as far as the last page", async ({ page }) => {
    await open(page)
    for (let flick = 0; flick < 2; flick++) await drag(page, -70, 30, 2)
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    for (let flick = 0; flick < 3; flick++) await drag(page, 70, 30, 2)
    await settle(page)
    expect(await shownPage(page)).toBe(0)
  })

  test("a flick back after a long drag snaps back", async ({ page }) => {
    await open(page)
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 12; step++) { await page.mouse.move(width / 2 - step * 16, height / 2); await page.waitForTimeout(16) }
    for (let step = 1; step <= 3; step++) { await page.mouse.move(width / 2 - 192 + step * 30, height / 2); await page.waitForTimeout(16) }
    await page.mouse.up()
    await settle(page)
    expect(await shownPage(page)).toBe(0)
  })

  test("a second swipe while the first still settles lands two pages over, covers intact", async ({ page }) => {
    await open(page)
    await tag(page)
    await drag(page, -260, 160)
    await page.waitForTimeout(60)
    await drag(page, -260, 160)
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    await drag(page, 300, 160)
    await page.waitForTimeout(60)
    await drag(page, 300, 160)
    await settle(page)
    expect(await shownPage(page)).toBe(0)
    expect(await probe(page)).toBe(1)
  })

  test("two quick flicks in a row never uncover the screen", async ({ page }) => { // final review: Important 1
    await open(page, { width: 1440, height: 900 })
    // Every frame, how much of the screen's width no mounted page covers.
    await page.evaluate(() => {
      const w = window as unknown as { __gap: number; __watch: boolean }
      w.__gap = 0
      w.__watch = true
      const frame = () => {
        const spans = [...document.querySelectorAll(".react-display-pane:not([data-slot=parked])")]
          .map(pane => pane.getBoundingClientRect()).map(rect => [Math.max(0, rect.left), Math.min(innerWidth, rect.right)] as [number, number])
          .filter(([left, right]) => right > left).sort((a, b) => a[0] - b[0])
        let reached = 0
        let gap = 0
        for (const [left, right] of spans) { if (left > reached) gap += left - reached; reached = Math.max(reached, right) }
        gap += Math.max(0, innerWidth - reached)
        w.__gap = Math.max(w.__gap, gap)
        if (w.__watch) requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await drag(page, -260, 48, 3)
    await page.waitForTimeout(60)
    await drag(page, -260, 48, 3)
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    const gap = await page.evaluate(() => { const w = window as unknown as { __gap: number; __watch: boolean }; w.__watch = false; return w.__gap })
    expect(gap).toBeLessThan(1)
  })

  test("dragging a slider changes it and never pages; a tap toggles a switch; a drag from the switch pages instead", async ({ page }) => {
    await open(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    const light = page.locator('[data-page="photo"]').getByRole("switch", { name: "Kitchen" })
    await light.click()
    await expect(light).toBeChecked()
    const box = (await light.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 8; step++) { await page.mouse.move(box.x + box.width / 2 - step * 30, box.y + box.height / 2); await page.waitForTimeout(16) }
    await page.mouse.up()
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    // Off-screen now, so out of the accessibility tree: the switch itself still says it is on.
    await expect(page.locator('[data-page="photo"] [role="switch"]')).toHaveAttribute("aria-checked", "true")
    const slider = page.locator('[data-page="glow"]').getByRole("slider").first()
    const before = await slider.getAttribute("aria-valuenow")
    const track = (await slider.boundingBox())!
    await page.mouse.move(track.x + track.width * 0.3, track.y + track.height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) { await page.mouse.move(track.x + track.width * 0.3 + step * 20, track.y + track.height / 2); await page.waitForTimeout(16) }
    await page.mouse.up()
    await settle(page)
    expect(await shownPage(page)).toBe(2)
    expect(await slider.getAttribute("aria-valuenow")).not.toBe(before)
  })

  test("a two-finger trackpad swipe pages once and keeps the cover; a vertical scroll does not page", async ({ page }) => {
    await open(page)
    await tag(page)
    await page.mouse.move(600, 300)
    for (let i = 0; i < 10; i++) { await page.mouse.wheel(30, 0); await page.waitForTimeout(10) }
    // The fingers lift: the momentum tail must not page a second time.
    for (let i = 0; i < 10; i++) { await page.mouse.wheel(12 - i, 0); await page.waitForTimeout(16) }
    await page.waitForTimeout(300)
    await settle(page)
    expect(await shownPage(page)).toBe(1)
    await page.keyboard.press("ArrowLeft")
    await settle(page)
    expect(await probe(page)).toBe(1)
    const prevented = await page.evaluate(() => {
      const event = new WheelEvent("wheel", { deltaY: 40, deltaMode: 0, bubbles: true, cancelable: true })
      document.querySelector("main")!.dispatchEvent(event)
      return event.defaultPrevented
    })
    expect(prevented).toBe(false)
    await page.waitForTimeout(200)
    expect(await shownPage(page)).toBe(0)
  })

  test("arrow keys page and Home returns", async ({ page }) => {
    await open(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    expect(await shownPage(page)).toBe(1)
    await page.keyboard.press("ArrowLeft")
    await settle(page)
    expect(await shownPage(page)).toBe(0)
  })

  test("a Smart rotate page change mid-drag ends the drag and shows the page at rest", async ({ page }) => { // Review Focus 1
    await open(page)
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 6; step++) { await page.mouse.move(width / 2 - step * 20, height / 2); await page.waitForTimeout(16) }
    await page.evaluate(() => (window as unknown as { __rotate: (index: number) => void }).__rotate(2))
    await page.mouse.move(width / 2 - 200, height / 2)
    const offset = await page.locator(".react-display-track").evaluate(track => new DOMMatrixReadOnly(getComputedStyle(track).transform).m41)
    await page.mouse.up()
    expect(offset).toBe(0)
    await settle(page)
    expect(await shownPage(page)).toBe(2)
  })

  test("a resize mid-slide settles on the target page at the new size", async ({ page }) => { // Review Focus 3
    await open(page)
    await page.keyboard.press("ArrowRight")
    await page.setViewportSize({ width: 480, height: 800 })
    await settle(page)
    expect(await shownPage(page)).toBe(1)
    await expect(page.locator('[data-page="photo"]')).toBeInViewport({ ratio: 0.5 })
  })
})

test.describe("display paging background fades", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "One viewport project drives its own sizes.") })
  test.use({ reducedMotion: "no-preference" })

  const layer = (page: Page, view: string) => page.locator(`.react-display-page-background[data-view="${view}"]`)
  const place = (page: Page, view: string) => layer(page, view).evaluate(element => {
    const style = getComputedStyle(element)
    return { x: new DOMMatrixReadOnly(style.transform).m41, opacity: Number(style.opacity) }
  })

  test("a page background stays in place and fades with the swipe", async ({ page }) => {
    await open(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 1 })
    expect(await place(page, "glow")).toMatchObject({ opacity: 0 })
    // Hold a drag 40 px left, then 200 px left.
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    await page.mouse.move(width / 2 - 20, height / 2)
    await page.mouse.move(width / 2 - 40, height / 2)
    // Glow's own background fades in over Photo's, which stays opaque beneath it, so the two crossfade without the
    // canvas showing through (final review: Important 1).
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 1 })
    expect(await place(page, "glow")).toMatchObject({ opacity: 0.05 })
    for (let step = 1; step <= 8; step++) await page.mouse.move(width / 2 - 40 - step * 20, height / 2)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 1 })
    expect(await place(page, "glow")).toEqual({ x: 0, opacity: 0.25 })
    // Home has no background of its own: nothing of it in the stack.
    await expect(layer(page, "home")).toHaveCount(0)
    await page.mouse.up()
    await settle(page)
    expect(await place(page, "glow")).toEqual({ x: 0, opacity: 1 })
    expect(await place(page, "photo")).toMatchObject({ opacity: 0 })
  })

  test("a page background beside a page without one fades over what is beneath", async ({ page }) => {
    await open(page)
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(width / 2 - step * 20, height / 2)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 0.25 })
    await page.mouse.up()
  })

  test("Settings' see-through scrim fades in without holding the page behind it opaque", async ({ page }) => {
    await open(page, { query: "&withSettings" })
    for (let step = 0; step < 2; step++) {
      await page.keyboard.press("ArrowRight")
      await settle(page)
    }
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(width / 2 - step * 20, height / 2)
    // A quarter of the way: the scrim fades in while Glow fades out, rather than Glow staying opaque under it.
    expect(await place(page, "settings")).toEqual({ x: 0, opacity: 0.25 })
    expect(await place(page, "glow")).toEqual({ x: 0, opacity: 0.75 })
    await page.mouse.up()
    await settle(page)
    expect(await place(page, "settings")).toMatchObject({ opacity: 1 })
    expect(await place(page, "glow")).toMatchObject({ opacity: 0 })
  })

  test("a slide whose transition is cancelled still settles", async ({ page }) => { // final review: Minor 3
    await open(page)
    await page.keyboard.press("ArrowRight")
    await page.locator(".react-display-track").evaluate(track => { (track as HTMLElement).style.transition = "none" })
    await expect.poll(() => page.locator(".react-display-track").evaluate(track => track.hasAttribute("data-motion")), { timeout: 1000 }).toBe(false)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 1 })
  })

  test("at rest a page background keeps its crop, focus and dim, and looks as it did in its pane", async ({ page }) => {
    await open(page)
    await page.keyboard.press("ArrowRight")
    await settle(page)
    const img = layer(page, "photo").locator(".hd-background img")
    await expect(img).toHaveCSS("object-position", "30% 40%")
    await expect(img).toHaveCSS("object-fit", "cover")
    await expect(layer(page, "photo").locator(".hd-background-dim")).toHaveCSS("opacity", "0.3")
    await expect.poll(() => img.evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
    const withFades = await page.screenshot()
    await open(page, { query: "&inPane" })
    await page.keyboard.press("ArrowRight")
    await settle(page)
    await expect.poll(() => page.locator('[data-page="photo"] .hd-background img').evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
    // The same pixels, but for compositing rounding under translucent tiles (at most 2 of 255 per channel).
    expect(await largestDifference(withFades, await page.screenshot())).toBeLessThanOrEqual(2)
  })

  test("Low power fades the same way", async ({ page }) => {
    await open(page, { query: "&lowPower" })
    await expect(page.locator('[data-page="photo"] .hd-background')).toHaveCount(0)
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(width / 2 - step * 20, height / 2)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 0.25 })
    await page.mouse.up()
    await settle(page)
    expect(await shownPage(page)).toBe(1)
    expect(await place(page, "photo")).toEqual({ x: 0, opacity: 1 })
  })
})

test.describe("display paging with reduced motion", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "One viewport project drives its own sizes.") })
  test.use({ reducedMotion: "reduce" })

  test("pages change at once, with no transition", async ({ page }) => {
    await open(page)
    await page.keyboard.press("ArrowRight")
    const track = page.locator(".react-display-track")
    expect(await track.evaluate(element => element.hasAttribute("data-motion"))).toBe(false)
    expect(await shownPage(page)).toBe(1)
    // Past the distance threshold, so the page changes however slowly a busy browser delivers the moves.
    await drag(page, -200, 80, 2)
    expect(await track.evaluate(element => getComputedStyle(element).transitionDuration)).toBe("0s")
    await expect.poll(() => shownPage(page), { timeout: 1000 }).toBe(2)
    // The new page's background is shown at once: none is caught half faded.
    expect(await page.locator('.react-display-page-background[data-view="glow"]').evaluate(element => getComputedStyle(element).opacity)).toBe("1")
  })
})
