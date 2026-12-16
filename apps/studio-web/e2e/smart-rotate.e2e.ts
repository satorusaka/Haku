import { expect, test, type Page, type TestInfo } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"

// Display events set to Rotate (HAK-326, replacing ADR-026 Smart rotate) end to end: the media and calendar fixture
// (examples/media-calendar) starts playback and an event, a paired display rotates to the Music and Agenda pages and
// labels why (R11), and the Studio Reactions row turns media off.

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const insecure = process.env.HAKU_E2E_INSECURE_TLS === "1"
const endpoint = process.env.HAKU_E2E_MEDIA_FIXTURE_ENDPOINT
const controls = process.env.HAKU_E2E_MEDIA_FIXTURE_CONTROLS
const token = process.env.HAKU_E2E_MEDIA_FIXTURE_TOKEN
const headers = { Origin: origin }

test.skip(!origin || !session || !endpoint || !controls || !token, "Use the disposable rehearsal on a machine with a private IPv4 interface.")

async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled", scale: "css" })
}

async function fixture(page: Page, path: string) {
  const response = await page.request.put(`${controls}/${path}`, { headers: { authorization: "Bearer " + token } })
  expect(response.status()).toBe(204)
}

test("Rotate reactions show the Music and Agenda pages while the fixture plays and an event starts", async ({ page, browser }, info) => {
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  const api = (path: string) => `${origin}/api/v1${path}`

  // Connect the fixture adapter and find its player and calendar.
  const connected = await page.request.post(api("/integrations"), {
    headers, data: { name: "Media and calendar fixture", kind: "external", endpoint, credential: token },
  })
  expect(connected.status(), await connected.text()).toBe(201)
  const integration = await connected.json()
  let resources: Array<{ id: string; label: string; availability: string }> = []
  await expect.poll(async () => {
    resources = (await (await page.request.get(api(`/integrations/${integration.id}/resources`))).json()).items
    return resources.filter(item => item.availability === "ready").length
  }).toBe(2)
  const speaker = resources.find(item => item.label === "Living room speaker")!
  const family = resources.find(item => item.label === "Family")!
  const widgets = (await (await page.request.get(api("/widgets"))).json()).items as Array<{ id: string; key: string }>
  const media = widgets.find(item => item.key === "haku.media")!
  const calendar = widgets.find(item => item.key === "haku.calendar")!

  // A display with Home, Music and Agenda pages: placing a widget is how a page opts in.
  const spaces = await (await page.request.get(api("/spaces"))).json()
  const space = spaces.items.find((item: { name: string }) => item.name === "Home")
  const created = await page.request.post(api(`/spaces/${space.id}/displays`), {
    headers, data: { name: "Living room", screen: { widthCssPx: 800, heightCssPx: 480 } },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const display = (path = "") => api(`/displays/${id}${path}`)
  const draft = (await (await page.request.get(display("/draft"))).json()) as { version: number; configuration: V1Configuration }
  const home = draft.configuration.pages[0]!
  const page4x4 = (pageId: string, name: string, definitionId: string, input: string, resourceId: string) => {
    const instanceId = crypto.randomUUID()
    return {
      ...structuredClone(home), id: pageId, name,
      widgets: [{ id: instanceId, definitionId, bindings: { [input]: resourceId }, settings: {} }],
      layouts: { landscape: { type: "grid" as const, placements: [{ instanceId, col: 0, row: 0, cols: 4, rows: 4 }] } },
    }
  }
  draft.configuration.pages.push(page4x4("music", "Music", media.id, "media", speaker.id), page4x4("agenda", "Agenda", calendar.id, "calendar", family.id))
  draft.configuration.pageOrder.push("music", "agenda")
  const saved = await page.request.put(display("/draft"), { headers, data: { expectedVersion: draft.version, configuration: draft.configuration } })
  expect(saved.status(), await saved.text()).toBe(200)
  const published = await page.request.post(display("/publications"), {
    headers, data: { expectedVersion: (await saved.json()).version, expectedRevisionId: null },
  })
  expect(published.status(), await published.text()).toBe(201)

  // Studio's Reactions rows: media playing shows a cover by default; this display rotates instead.
  await page.goto(`displays/${id}`)
  await page.getByRole("button", { name: "Display settings" }).click()
  const sheet = page.getByRole("dialog", { name: "Display settings" })
  const mediaRow = sheet.getByRole("radiogroup", { name: "Media playing" })
  await expect(mediaRow.getByRole("radio", { name: "Cover" })).toBeChecked()
  await mediaRow.getByRole("radio", { name: "Rotate" }).click()
  await expect.poll(async () => (await (await page.request.get(display("/settings"))).json()).settings.reactions["media.playing"]).toBe("rotate")
  await mediaRow.scrollIntoViewIfNeeded()
  await capture(page, info, "smart-rotate-studio-switch")

  const issued = await page.request.post(display("/pairing-links"), { headers })
  expect(issued.status()).toBe(201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const screen = await kiosk.newPage()
    await screen.goto((await issued.json()).pairingUrl)
    await screen.getByRole("button", { name: "Confirm pairing" }).click()
    await expect(screen.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    // A first pairing offers calibration; the profile already matches this screen.
    const calibration = screen.getByRole("dialog", { name: "Check the edges" })
    if (await calibration.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
      await calibration.getByRole("button", { name: "Keep current size" }).click()
      await expect(calibration).toHaveCount(0)
    }

    // Playing for 3 seconds rotates to Music, with the R11 label.
    await fixture(screen, "media/play")
    await expect(screen.getByRole("region", { name: "Music", exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(screen.getByRole("status")).toHaveText("Smart rotate · Media playing")
    await capture(screen, info, "smart-rotate-media-playing")

    // An event starting outranks the music.
    await fixture(screen, "calendar/event?title=Dinner&inSeconds=0&minutes=60")
    await expect(screen.getByRole("region", { name: "Agenda", exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(screen.getByRole("status")).toHaveText("Smart rotate · Event starting")
    await capture(screen, info, "smart-rotate-event-starting")

    // Going back to Home by hand wins: neither signal rotates the display again while it lasts.
    await screen.keyboard.press("Home")
    await expect(screen.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect(screen.getByRole("status").filter({ hasText: "Smart rotate" })).toHaveCount(0)
    await screen.waitForTimeout(5000)
    await expect(screen.getByRole("region", { name: "Home", exact: true })).toBeVisible()

    // With media set to Off, new playback leaves the display alone.
    await fixture(screen, "calendar/clear")
    await mediaRow.getByRole("radio", { name: "Off" }).click()
    await expect.poll(async () => (await (await page.request.get(display("/settings"))).json()).settings.reactions["media.playing"]).toBe("off")
    await fixture(screen, "media/stop")
    await fixture(screen, "media/play")
    await screen.waitForTimeout(5000)
    await expect(screen.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await capture(screen, info, "smart-rotate-off")
  } finally {
    await fixture(page, "media/stop").catch(() => {})
    await kiosk.close()
  }
})
