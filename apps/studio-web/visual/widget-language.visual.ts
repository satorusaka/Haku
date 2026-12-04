import { expect, test, type Locator } from "@playwright/test"

// Widget language v2 (ADR-032, HAK-141): the Display Runtime rebuilds the Haku DS boards with the real renderer. Each
// screenshot here is compared by eye with the Sketch export of the same board (see the PR) and then held as a baseline.
const display = "http://127.0.0.1:5177/display/fixture"
const themes = ["solid-dark", "solid-light", "glass-dark", "glass-light"] as const

test.describe("widget language v2", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-1440", "The boards are drawn at fixed sizes.") })

  for (const theme of themes) {
    test(`templates board in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1100 })
      await page.goto(`${display}?templates&theme=${theme}`)
      await expect(page.locator(`[data-board="${theme}"] .hd2`).first()).toBeVisible()
      await expect(page).toHaveScreenshot(`WL-templates-${theme}.png`, { scale: "css" })
    })

    test(`home board in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 480 })
      await page.goto(`${display}?home&theme=${theme}`)
      await expect(page.locator(".hd2-image img, .hd2-image").first()).toBeVisible()
      await expect(page).toHaveScreenshot(`WL-home-${theme}.png`, { scale: "css" })
    })

    test(`Media catalog in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 520 })
      await page.goto(`${display}?media&theme=${theme}`)
      const catalog = page.locator(`[data-board="home-${theme}"]`)
      const tiles = catalog.locator('[data-tile^="Media "] > .hd2')
      await expect(tiles).toHaveCount(6)
      const footprints = await tiles.evaluateAll(items => items.map(item => item.getAttribute("data-footprint")).sort())
      expect(footprints).toEqual(["2x2", "4x1", "4x2", "4x4", "4x6", "6x3"])
      await expect(tiles.and(catalog.locator('[data-on="custom"]'))).toHaveCount(5)
      await expect(catalog.locator('[data-footprint="4x4"] .hd2-artwork-backdrop img[data-loaded]')).toBeVisible()
      for (const footprint of ["4x6", "6x3"]) {
        await expect(catalog.locator(`[data-footprint="${footprint}"]`).getByRole("slider", { name: "HomePod Mini volume" })).toHaveAttribute("aria-valuenow", "35")
      }
      await expect(catalog).toHaveScreenshot(`WL-media-${theme}.png`, { scale: "css" })
    })
  }

  // Glyph rows take only their glyphs' height (HAK-162), but every target keeps 44 px, stays in its tile and never
  // overlaps another.
  test("Media targets keep 44 px without overlapping", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    await page.goto(`${display}?media`)
    const tiles = page.locator('[data-board="home-solid-dark"] [data-tile^="Media "] > .hd2')
    await expect(tiles).toHaveCount(6)
    const problems = await tiles.evaluateAll(items => items.flatMap(tile => {
      const name = tile.getAttribute("data-footprint")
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

  test("Media falls back for missing or failed artwork and loads the next cover", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    const catalog = page.locator('[data-board="home-solid-light"]')
    const tiles = catalog.locator('[data-tile^="Media "] > .hd2')
    const artwork = catalog.locator(".hd2-image[data-artwork] > svg")
    const photos = catalog.locator(".hd2-image[data-artwork] img, .hd2-artwork-backdrop img")
    const fullBleed = catalog.locator('[data-footprint="4x4"]')
    const pauseButtons = catalog.getByRole("button", { name: /pause$/ })
    const positions = async () => Promise.all((await pauseButtons.all()).map(button => button.boundingBox()))
    const expectFallback = async () => {
      await expect(tiles.getByText("Night Drive", { exact: false })).toHaveCount(6)
      await expect(pauseButtons).toHaveCount(6)
      await expect(artwork).toHaveCount(5)
      for (const placeholder of await artwork.all()) await expect(placeholder).toBeVisible()
    }

    await page.goto(`${display}?media&theme=solid-light&artwork=available`)
    await expect(catalog.locator("img[data-loaded]")).toHaveCount(6)
    const withArtwork = await positions()
    const coverTextColor = await fullBleed.evaluate(tile => getComputedStyle(tile).color)

    await page.goto(`${display}?media&theme=solid-light&artwork=missing`)
    await expectFallback()
    await expect(photos).toHaveCount(0)
    expect(await positions()).toEqual(withArtwork)
    const fallbackTextColor = await fullBleed.evaluate(tile => getComputedStyle(tile).color)
    expect(fallbackTextColor).not.toEqual(coverTextColor)

    let failArtwork!: () => void
    const pending = new Promise<void>(resolve => { failArtwork = resolve })
    await page.route("**/fixture-media-artwork.svg", async route => {
      await pending
      await route.fulfill({ status: 404 })
    })
    try {
      await page.goto(`${display}?media&theme=solid-light&artwork=failed`, { waitUntil: "domcontentloaded" })
      await expect(photos).toHaveCount(6)
      for (const photo of await photos.all()) await expect(photo).toBeHidden()
      await expectFallback()
    } finally {
      failArtwork()
    }
    await expect(photos).toHaveCount(0)
    await expectFallback()
    await expect(fullBleed).toHaveCSS("color", fallbackTextColor)
    expect(await positions()).toEqual(withArtwork)

    // The 2×2 only has play/pause. In this fixture, resuming it sends the next artwork URL.
    const compact = catalog.locator('[data-footprint="2x2"]')
    await compact.getByRole("button", { name: /pause$/ }).click()
    await compact.getByRole("button", { name: /play$/ }).click()
    for (const next of await catalog.getByRole("button", { name: /next$/ }).all()) await next.click()
    await expect(catalog.locator("img[data-loaded]")).toHaveCount(6)
    await expect(fullBleed).toHaveCSS("color", coverTextColor)
    expect(await positions()).toEqual(withArtwork)
  })

  test("Media fills more of the same transport icon box and tap target", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    for (const state of ["playing", "idle"]) {
      await page.goto(`${display}?media${state === "idle" ? "&idle" : ""}`)
      const tile = page.locator('[data-tile="Media 4x2"]')
      const controls = state === "playing" ? ["previous", "pause", "next"] : ["play"]
      for (const action of controls) {
        const button = tile.getByRole("button", { name: `HomePod Mini ${action}` })
        await expect(button).toBeVisible()
        const target = (await button.boundingBox())!
        expect(target.width).toBeCloseTo(46.56, 2)
        expect(target.height).toBe(44)
        const svg = button.locator("svg")
        const box = (await svg.boundingBox())!
        expect([box.width, box.height]).toEqual([24, 24])
        const visibleHeight = await svg.evaluate(element => {
          const svg = element as unknown as SVGSVGElement
          return svg.getBBox().height * svg.getBoundingClientRect().height / svg.viewBox.baseVal.height
        })
        expect(visibleHeight).toBeCloseTo(action === "play" ? 19.5 : 18, 1)
      }
    }
  })

  test("Media 4×2 uses the same centered transport spacing as the larger tiles", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    await page.goto(`${display}?media`)
    const footprints = ["4x2", "4x6", "6x3"]
    const tile = (footprint: string) => page.locator(`[data-tile="Media ${footprint}"]`)
    const center = async (locator: Locator) => {
      await expect(locator).toBeVisible()
      const { x, width } = (await locator.boundingBox())!
      return x + width / 2
    }
    const spacing: [number, number][] = []
    for (const footprint of footprints) {
      const media = tile(footprint)
      const pause = await center(media.getByRole("button", { name: /pause$/ }))
      const previous = await center(media.getByRole("button", { name: /previous$/ }))
      const next = await center(media.getByRole("button", { name: /next$/ }))
      expect(pause).toBeCloseTo(await center(media.locator(".hd2-progress")), 1)
      spacing.push([pause - previous, next - pause])
    }
    for (const [before, after] of spacing.slice(1)) {
      expect(spacing[0]![0]).toBeCloseTo(before, 1)
      expect(spacing[0]![1]).toBeCloseTo(after, 1)
    }

    const compact = tile("4x2")
    await compact.getByRole("button", { name: /pause$/ }).click()
    expect(await center(compact.getByRole("button", { name: /play$/ }))).toBeCloseTo(await center(compact.locator(".hd2-progress")), 1)
    await page.goto(`${display}?media&idle`)
    expect(await center(compact.getByRole("button", { name: /play$/ }))).toBeCloseTo(await center(compact.locator(".hd2-progress")), 1)
  })

  test("Media keeps supported skip controls visible and disabled while idle", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    await page.goto(`${display}?media&idle`)
    for (const footprint of ["4x1", "4x2", "4x4", "4x6", "6x3"]) {
      const tile = page.locator(`[data-tile="Media ${footprint}"]`)
      const actions = footprint === "4x1" ? ["next"] : ["previous", "next"]
      const skip = actions.map(action => tile.getByRole("button", { name: `HomePod Mini ${action}` }))
      const boxes = []
      for (const button of skip) {
        await expect(button).toBeVisible()
        await expect(button).toBeDisabled()
        boxes.push(await button.boundingBox())
      }
      await tile.getByRole("button", { name: /play$/ }).click()
      for (const [index, button] of skip.entries()) {
        await expect(button).toBeEnabled()
        expect(await button.boundingBox()).toEqual(boxes[index])
      }
      await tile.getByRole("button", { name: /pause$/ }).click()
      for (const button of skip) await expect(button).toBeEnabled()
    }
  })

  test("Media keeps playback timing in place while idle or paused", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    await page.goto(`${display}?media`)
    const tall = page.locator('[data-tile="Media 4x6"]')
    await tall.getByRole("button", { name: /pause$/ }).click()
    await expect(tall.getByRole("button", { name: /play$/ })).toBeVisible()
    // Media 4.3.0 and later seek, so the bar is a slider; paused, its times hold still.
    await expect(tall.getByRole("slider", { name: "Playback position" })).toHaveAttribute("aria-valuetext", "1:19 elapsed, 2:09 remaining")

    await page.goto(`${display}?media&idle`)
    const catalog = page.locator('[data-board="home-solid-dark"]')
    await expect(catalog.getByRole("img", { name: "Playback timing unavailable" })).toHaveCount(5)
    await expect(catalog.getByRole("progressbar")).toHaveCount(0)
    await expect(catalog.getByText("--:--", { exact: true })).toHaveCount(6)
    await expect(catalog).toHaveScreenshot("WL-media-idle-solid-dark.png", { scale: "css" })
  })

  test("Media scrolls overflowing metadata and commits volume from the keyboard", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.goto(`${display}?media&long`)
    const compact = page.locator('[data-tile="Media 2x2"]')
    const title = compact.locator('[data-role="title"] .hd2-marquee')
    await expect(title).toHaveAttribute("data-overflow", "true")
    const line = title.locator("span")
    await expect(line).toHaveCSS("animation-name", "hd2-marquee")
    const offsets = await line.evaluate(element => {
      const animation = element.getAnimations()[0]!
      const duration = Number(animation.effect!.getComputedTiming().duration)
      animation.pause()
      return [0.05, 0.55, 1.55].map(cycle => {
        animation.currentTime = cycle * duration
        return new DOMMatrix(getComputedStyle(element).transform).m41
      })
    })
    expect(offsets[0]).toBe(0)
    expect(offsets[1]).toBeLessThan(-20)
    expect(offsets[2]).toBeCloseTo(offsets[1]!, 0)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await expect(title.locator("span")).toHaveCSS("animation-name", "none")

    const tall = page.locator('[data-tile="Media 4x6"]')
    const volume = tall.getByRole("slider", { name: /volume$/ })
    const pause = tall.getByRole("button", { name: /pause$/ })
    expect((await volume.boundingBox())!.y).toBeGreaterThan((await pause.boundingBox())!.y)
    await volume.press("End")
    await expect(volume).toHaveAttribute("aria-valuenow", "100")
    await expect(volume.locator(".hd2-range-track")).toHaveAttribute("style", /--hd2-range-level: 100%/)
    await volume.press("Home")
    await expect(volume).toHaveAttribute("aria-valuenow", "0")

    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.goto(`${display}?media&long&lowPower`)
    await expect(title).toHaveAttribute("data-overflow", "true")
    await expect(title.locator("span")).toHaveCSS("animation-name", "none")
  })

  // Every key preset lights the same tiles with its own tint, text and edge.
  for (const [name, hex] of [["signal", "#ff2019"], ["amber", "#ffb330"], ["phosphor", "#59de65"], ["violet", "#9874ff"]] as const) {
    test(`templates lit with the ${name} key`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 640 })
      await page.goto(`${display}?templates&theme=solid-dark&key=${encodeURIComponent(hex)}`)
      await expect(page.locator(".hd2[data-lit]").first()).toBeVisible()
      await expect(page).toHaveScreenshot(`WL-key-${name}.png`, { scale: "css" })
    })
  }

  test("states, night tint and Low power", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.goto(`${display}?templates&theme=solid-dark&night`)
    await expect(page.locator('.hd2[data-state="stale"]')).toHaveAttribute("data-lit-outline", "true")
    await expect(page.getByRole("switch", { name: "Kitchen" }).first()).toHaveAttribute("aria-checked", "mixed")
    await expect(page.locator('.hd2[data-state="readonly"] .hd-light-status')).toHaveCount(0)
    await expect(page).toHaveScreenshot("WL-states-night.png", { scale: "css", clip: { x: 0, y: 860, width: 1440, height: 240 } })
    await page.goto(`${display}?templates&theme=glass-dark&lowPower`)
    await expect(page.locator(".hd2").first()).toHaveCSS("backdrop-filter", "none")
    await expect(page).toHaveScreenshot("WL-glass-low-power.png", { scale: "css" })
  })

  test("custom backgrounds keep their colour in every theme", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 720 })
    await page.goto(`${display}?custom`)
    const homelab = page.locator('[data-board="solid-light"] [data-tile="Brand · homelab 2×2"] .hd2')
    await expect(homelab).toHaveAttribute("data-on", "custom")
    await expect(page).toHaveScreenshot("WL-custom-backgrounds.png", { scale: "css" })
  })

  // A range swells while it's held, but keeps its resting footprint: nothing else in its tile moves (HAK-161).
  test("held ranges swell without moving their tile", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.goto(`${display}?ranges`)
    const ranges = page.locator('[data-board="range-0"] .hd2 [role="slider"]')
    await expect(ranges).not.toHaveCount(0)
    const count = await ranges.count()
    for (let index = 0; index < count; index++) {
      const range = ranges.nth(index)
      const track = range.locator(".hd2-range-track")
      const vertical = await track.getAttribute("data-axis") === "vertical"
      // Where everything else in the tile sits across the track: top edges for a horizontal one, left for a vertical.
      // A vertical groove shows its value in place of its high glyph while held, so the end slots count, not their contents.
      const layout = () => range.evaluate((element, vertical) => {
        const tile = element.closest(".hd2")!
        return [...tile.querySelectorAll("*")].filter(item => !item.closest(".hd2-range-track") && !item.parentElement?.closest(".hd2-range-end"))
          .map(item => { const box = item.getBoundingClientRect(); return Math.round((vertical ? box.left : box.top) * 10) / 10 })
      }, vertical)
      const thickness = async () => { const box = (await track.boundingBox())!; return vertical ? box.width : box.height }
      const before = await layout()
      const rest = await thickness()
      const hit = (await range.locator(".hd2-range-hit").first().boundingBox())!
      await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2)
      await page.mouse.down()
      await expect(track).toHaveAttribute("data-state", "active")
      expect(await thickness(), `range ${index} swells`).toBeGreaterThan(rest)
      expect(await layout(), `range ${index} moves nothing`).toEqual(before)
      await page.mouse.up()
    }
  })
})

// Studio's editor outlines follow the display shape (ADR-032): hover, selection, the resize arc and the drop target
// are capsules around a one-row control and rounded rects around a 2×2 tile.
test("editor outlines follow capsule and rounded-rect shapes", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "This scenario exercises a desktop mouse.")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("__editor")
  const tile = page.locator('[data-id="00000000-0000-4000-8000-000000000020"]')
  const frame = tile.locator(".editor-widget")
  const article = tile.locator("article.hd2")
  const ring = () => frame.evaluate(el => parseFloat(getComputedStyle(el, "::after").borderTopLeftRadius))
  const radius = () => frame.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue("--editor-widget-radius")))
  await expect(article).toHaveAttribute("data-shape", "standard")
  await tile.hover()
  const rounded = await radius()
  expect(rounded).toBeLessThan(40)
  await tile.click()
  await expect(frame).toHaveAttribute("data-selected", "true")

  // Step the resize handle to the nearest one-row or one-column footprint: the Light becomes a capsule.
  const resize = tile.getByRole("button", { name: "Resize widget" })
  for (let step = 0; step < 6 && await article.getAttribute("data-shape") !== "capsule"; step++) {
    await resize.focus()
    await page.keyboard.press("ArrowLeft")
  }
  await expect(article).toHaveAttribute("data-shape", "capsule")
  const box = (await frame.boundingBox())!
  // Outline radii are in canvas units; the viewport scales them with the zoom.
  const zoom = await page.locator(".react-flow__viewport").evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)
  const [short, long] = [Math.min(box.width, box.height), Math.max(box.width, box.height)]
  expect(long).toBeGreaterThan(short * 1.5)
  expect(await radius() * zoom).toBeCloseTo(short / 2, 0)
  expect(await ring()).toBeGreaterThan(await radius())
  await tile.screenshot({ path: info.outputPath("editor-capsule-selected.png"), animations: "disabled" })

  // While dragging, the drop target takes the same capsule corners.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 1.5, { steps: 20 })
  const drop = page.locator(".editor-drop")
  await expect(drop).toBeVisible()
  const dropBox = (await drop.boundingBox())!
  const dropRadius = await drop.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius))
  expect(dropRadius * zoom).toBeCloseTo(Math.min(dropBox.width, dropBox.height) / 2, 0)
  await page.screenshot({ path: info.outputPath("editor-capsule-drop.png"), animations: "disabled" })
  await page.mouse.up()
})
