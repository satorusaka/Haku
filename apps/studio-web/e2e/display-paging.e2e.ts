import { writeFile } from "node:fs/promises"
import { addScreen } from "./add-screen.ts"
import { expect, test, type Page } from "@playwright/test"
import sharp from "sharp"
import type { V1Configuration } from "@haku/contracts"
import { homeAssistant } from "./home-assistant"

// Paging on one published display, the same in every run (docs/superpowers/plans/2026-12-05-display-paging-parallax.md):
// Home holds a playing Media 4×4 with its cover, Photo has its own image background, Glow its own shader. Each viewport
// pairs a recorded kiosk, swipes to Photo and back, and checks that the cover is the same loaded element and that no
// snapshot was fetched. Then it runs the shared gesture script, for the before-and-after recordings.

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const insecure = process.env.HAKU_E2E_INSECURE_TLS === "1"
const endpoint = process.env.HAKU_E2E_MEDIA_HOME_ASSISTANT_ORIGIN
const credential = process.env.HAKU_E2E_MEDIA_HOME_ASSISTANT_TOKEN
const headers = { Origin: origin }
/** Where the recordings go, named by viewport: before-800x480.webp and so on. */
const recordings = process.env.HAKU_PAGING_RECORDINGS
const label = process.env.HAKU_PAGING_LABEL ?? "run"

test.skip(!origin || !session || !endpoint || !credential, "Use the disposable rehearsal on a machine with a private IPv4 interface.")

const viewports = [
  { width: 800, height: 480 },
  { width: 480, height: 800 },
  { width: 1440, height: 900 },
]

/** Logs widget and image mounts and unmounts, tagged with the phase the test is in, so a remount shows in the trace. */
function traceMounts() {
  const log: unknown[] = []
  ;(window as unknown as { __trace: unknown[]; __phase: string }).__trace = log
  ;(window as unknown as { __phase: string }).__phase = "load"
  const describe = (node: Node) => node instanceof HTMLImageElement ? `img ${node.src.split("/").slice(-2).join("/")}`
    : node instanceof HTMLElement && node.matches("article.hw") ? `widget ${node.getAttribute("aria-label")}` : null
  const walk = (node: Node, into: string[]) => {
    const name = describe(node)
    if (name) into.push(name)
    if (node instanceof Element) for (const child of node.querySelectorAll("img, article.hw")) into.push(describe(child)!)
  }
  new MutationObserver(records => {
    const added: string[] = [], removed: string[] = []
    for (const record of records) {
      record.addedNodes.forEach(node => walk(node, added))
      record.removedNodes.forEach(node => walk(node, removed))
    }
    if (added.length || removed.length) log.push({ t: Math.round(performance.now()), phase: (window as unknown as { __phase: string }).__phase, added, removed })
  }).observe(document, { childList: true, subtree: true })
}

/**
 * Records the screen from Chrome's screencast as an animated WebP, at 24 frames a second and 640 px wide at most, keeping
 * real timing. sharp does the encoding, so no video tool is needed.
 */
async function record(screen: Page) {
  const cdp = await screen.context().newCDPSession(screen)
  const frames: { data: Buffer; at: number }[] = []
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const at = metadata.timestamp ?? Date.now() / 1000
    // Keep a frame every 1/24 s; the screencast sends up to 60.
    if (!frames.length || at - frames.at(-1)!.at >= 1 / 24 - 0.002) frames.push({ data: Buffer.from(data, "base64"), at })
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {})
  })
  const { width } = screen.viewportSize()!
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1, maxWidth: Math.min(640, width), maxHeight: 640 })
  return async (output: string) => {
    await cdp.send("Page.stopScreencast").catch(() => {})
    if (frames.length < 2) return
    const delay = frames.map((frame, index) => Math.max(20, Math.round(((frames[index + 1]?.at ?? frame.at + 0.1) - frame.at) * 1000)))
    const raw = await Promise.all(frames.map(frame => sharp(frame.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))
    const { width: w, height: h } = raw[0]!.info
    await sharp(Buffer.concat(raw.map(item => item.data)), { raw: { width: w, height: h * raw.length, channels: 4, pageHeight: h } })
      .webp({ quality: 70, loop: 0, delay, effort: 2 }).toFile(output)
  }
}

async function phase(screen: Page, name: string) {
  await screen.evaluate(value => { (window as unknown as { __phase: string }).__phase = value }, name)
}

/** A horizontal drag from the middle of the screen: dx pixels over ms milliseconds in the given number of moves. */
async function drag(screen: Page, dx: number, ms: number, steps = Math.max(1, Math.round(ms / 16))) {
  const { width, height } = screen.viewportSize()!
  const x = width / 2, y = height / 2
  await screen.mouse.move(x, y)
  await phase(screen, `drag ${dx}px/${ms}ms`)
  await screen.mouse.down()
  for (let step = 1; step <= steps; step++) {
    await screen.mouse.move(x + (dx * step) / steps, y)
    await screen.waitForTimeout(ms / steps)
  }
  await phase(screen, `release ${dx}px/${ms}ms`)
  await screen.mouse.up()
  await phase(screen, `settle ${dx}px/${ms}ms`)
}

/** The gestures every recording shows, in this order. */
async function runGestures(screen: Page) {
  await drag(screen, -60, 600)                                // slow and short: snaps back
  await screen.waitForTimeout(600)
  await drag(screen, -40, 80, 2)                              // a quick flick: advances
  await screen.waitForTimeout(600)
  await drag(screen, 40, 80, 2)
  await screen.waitForTimeout(600)
  // Past the threshold, then flicked back: a reversal.
  const { width, height } = screen.viewportSize()!
  await phase(screen, "reversal")
  await screen.mouse.move(width / 2, height / 2)
  await screen.mouse.down()
  for (let step = 1; step <= 12; step++) { await screen.mouse.move(width / 2 - step * 16, height / 2); await screen.waitForTimeout(16) }
  for (let step = 1; step <= 3; step++) { await screen.mouse.move(width / 2 - 192 + step * 30, height / 2); await screen.waitForTimeout(16) }
  await screen.mouse.up()
  await screen.waitForTimeout(600)
  // Two swipes back to back, the second while the first still settles.
  await drag(screen, -260, 160)
  await drag(screen, -260, 160)
  await screen.waitForTimeout(800)
  await phase(screen, "keys")
  await screen.keyboard.press("ArrowLeft")
  await screen.waitForTimeout(500)
  await screen.keyboard.press("ArrowRight")
  await screen.waitForTimeout(500)
  await phase(screen, "home")
  await screen.keyboard.press("Home")
  await screen.waitForTimeout(800)
}

test("the Media cover stays the same loaded element and no snapshot is fetched through a swipe and return", async ({ page, browser }, info) => {
  test.setTimeout(240_000)
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  async function request(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }

  const { id: integration } = await request("POST", "/integrations", 201,
    { name: "Paging speaker", ...await homeAssistant(page.request, origin), endpoint, credential, allowDeviceControl: true })
  await expect.poll(async () => (await request("GET", `/integrations/${integration}`, 200)).status).toBe("ready")
  const { items: resources } = await request("GET", `/integrations/${integration}/resources`, 200)
  const speaker = resources.find((item: { label: string }) => item.label === "Paging speaker")
  const { items: catalog } = await request("GET", "/widgets?limit=1000", 200)
  const definition = (key: string) => catalog.find((item: { key: string }) => item.key === key).id
  const { items: spaces } = await request("GET", "/spaces", 200)
  const home = spaces.find((item: { name: string }) => item.name === "Home")

  // A photo with a clear focal point, so a changed crop or focus would show.
  const photo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000">
    <rect width="1600" height="1000" fill="#164e63"/><rect x="380" y="300" width="200" height="200" fill="#f59e0b"/>
    <rect x="0" y="0" width="1600" height="40" fill="#e11d48"/></svg>`)).png().toBuffer()
  const uploaded = await page.request.post(`${origin}/api/v1/background-images?label=Paging%20photo`, {
    headers: { ...headers, "content-type": "image/png" }, data: photo,
  })
  expect(uploaded.status(), await uploaded.text()).toBe(201)
  const { id: imageId } = await uploaded.json()

  for (const { width, height } of viewports) {
    const name = `${width}x${height}`
    const { id } = await request("POST", `/spaces/${home.id}/displays`, 201, { name: `Paging ${name}`, screen: { widthCssPx: width, heightCssPx: height } })
    const path = `/displays/${id}`
    const { version, configuration } = await request("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
    const orientation = configuration.defaultOrientation
    const base = configuration.pages[0]!
    const widget = (definitionId: string, bindings: Record<string, string> = {}) => ({ id: crypto.randomUUID(), definitionId, settings: {}, bindings })
    const media = widget(definition("haku.media"), { player: speaker.id })
    const clockA = widget(definition("haku.stacked")), clockB = widget(definition("haku.stacked"))
    const pages = [
      { ...base, name: "Home", widgets: [media], layouts: { [orientation]: { type: "grid" as const, placements: [{ instanceId: media.id, col: 0, row: 0, cols: 4, rows: 4 }] } } },
      { ...base, id: crypto.randomUUID(), name: "Photo", background: { type: "image" as const, imageId, fit: "fill" as const, focus: { x: 0.3, y: 0.4 }, dim: 30 },
        widgets: [clockA], layouts: { [orientation]: { type: "grid" as const, placements: [{ instanceId: clockA.id, col: 0, row: 0, cols: 2, rows: 2 }] } } },
      { ...base, id: crypto.randomUUID(), name: "Glow", background: { type: "shader" as const, preset: "meshGradient" as const, colors: null, speed: 1 },
        widgets: [clockB], layouts: { [orientation]: { type: "grid" as const, placements: [{ instanceId: clockB.id, col: 0, row: 0, cols: 2, rows: 2 }] } } },
    ]
    const saved = await request("PUT", path + "/draft", 200, { expectedVersion: version,
      configuration: { ...configuration, pages, pageOrder: pages.map(item => item.id), homePageId: pages[0]!.id } })
    // Event reactions stay off here: a plain page change is the case that must never fetch a snapshot.
    const settings = await request("GET", path + "/settings", 200)
    await request("PUT", path + "/settings", 200, { expectedVersion: settings.version, settings: { ...settings.settings, reactions: { "media.playing": "off", "calendar.starting": "off" } } })
    await request("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })

    const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width, height } })
    await kiosk.addInitScript(traceMounts)
    try {
      const screen = await kiosk.newPage()
      await addScreen(page, screen, id, origin)
      const homeRegion = screen.getByRole("region", { name: "Home", exact: true })
      const cover = homeRegion.locator(".hw-artwork img, .hw-image img").first()
      await expect.poll(() => cover.evaluate(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0), { timeout: 15_000 }).toBe(true)
      await screen.waitForTimeout(1000)
      const stop = await record(screen)

      let snapshots = 0
      screen.on("request", item => { if (item.url().includes("/api/v1/runtime/snapshot")) snapshots++ })
      await cover.evaluate(img => { (img as HTMLImageElement & { __probe?: number }).__probe = 1 })
      // While a released page slides, nothing is rendered for it: the window moves once the track rests (HAK-846).
      await screen.evaluate(() => {
        const track = document.querySelector<HTMLElement>(".react-display-track")!
        const probe = window as unknown as { __midSlide: number; __moved: number }
        probe.__midSlide = probe.__moved = 0
        new MutationObserver(records => {
          if (!records.some(record => record.attributeName === "data-slot")) return
          probe.__moved++
          if (track.dataset.motion !== undefined) probe.__midSlide++
        }).observe(track, { attributes: true, subtree: true, attributeFilter: ["data-slot"] })
      })
      await drag(screen, -Math.round(width * 0.4), 250)
      await expect(screen.getByRole("region", { name: "Photo", exact: true })).toBeInViewport({ ratio: 0.9 })
      await screen.waitForTimeout(600)
      await drag(screen, Math.round(width * 0.4), 250)
      await expect(homeRegion).toBeInViewport({ ratio: 0.9 })
      await screen.waitForTimeout(600)

      const after = await screen.evaluate(() => {
        const img = document.querySelector<HTMLImageElement & { __probe?: number }>(".hw-artwork img, .hw-image img")
        return { probe: img?.__probe, loaded: !!img?.complete && img.naturalWidth > 0 }
      })
      const slides = await screen.evaluate(() => {
        const { __midSlide, __moved } = window as unknown as { __midSlide: number; __moved: number }
        return { midSlide: __midSlide, moved: __moved }
      })
      expect.soft(slides, `${name}: the window moves once per swipe, after its slide`).toEqual({ midSlide: 0, moved: 2 })
      await runGestures(screen)
      await stop(recordings ? `${recordings}/${label}-${name}.webp` : info.outputPath(`${name}.webp`))
      const trace = await screen.evaluate(() => (window as unknown as { __trace: unknown[] }).__trace)
      await writeFile(info.outputPath(`trace-${name}.json`), JSON.stringify(trace, null, 1))
      expect.soft(after.loaded, `${name}: cover loaded after the return`).toBe(true)
      expect.soft(after.probe, `${name}: the cover is the same element after a swipe and return`).toBe(1)
      expect.soft(snapshots, `${name}: snapshot requests during a plain swipe and return`).toBe(0)
      // Home has no background of its own: its grid leaves the canvas to the display, so Photo's wallpaper fades in
      // place rather than being uncovered by Home's canvas sliding off.
      expect.soft(await homeRegion.evaluate(grid => getComputedStyle(grid).backgroundColor), `${name}: Home's grid paints no canvas of its own`)
        .toBe("rgba(0, 0, 0, 0)")
    } finally {
      await kiosk.close()
      // The speaker keeps playing, and a Space's displays share its media covers: retire this display so the later
      // scenarios' displays in Home aren't covered by it.
      expect((await page.request.delete(`${origin}/api/v1${path}`, { headers })).status()).toBe(204)
    }
  }
})
