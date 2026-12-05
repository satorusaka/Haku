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
})
