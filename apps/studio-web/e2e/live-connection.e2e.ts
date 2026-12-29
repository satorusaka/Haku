import { expect, test, type Browser, type Page } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"
import { addScreen } from "./add-screen"
import { homeAssistant } from "./home-assistant"

// Studio's live connection end to end (HAK-427, doc 01 in P-HAK-16): a change made in one browser shows up in another
// without a reload or a poll, the editor's preview follows Home Assistant, and Studio rides out a server outage.
// Every wait below is shorter than the 60 s fallback poll, so only the live connection can pass them.

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const insecure = process.env.HAKU_E2E_INSECURE_TLS === "1"
const headers = { Origin: origin }
/** Well inside the fallback poll, with room for a slow machine. */
const live = { timeout: 5_000 }

test.skip(!origin || !session, "Use the disposable rehearsal (npm run rehearse --workspace @haku/studio-web).")

/** A second browser signed in as the same Owner: another tab, as far as the server can tell. */
async function ownerTab(browser: Browser) {
  const context = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 1280, height: 860 } })
  await context.addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  return context.newPage()
}

async function request(page: Page, method: string, path: string, status: number, data?: unknown) {
  const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
  expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
  return response.status() === 204 ? undefined : response.json()
}

async function homeSpace(page: Page) {
  const { items } = await request(page, "GET", "/spaces", 200)
  return items.find((item: { name: string }) => item.name === "Home") as { id: string }
}

test("Activity, a waiting screen and its presence reach another tab as they happen", async ({ browser }) => {
  const watcher = await ownerTab(browser)
  const actor = await ownerTab(browser)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const home = await homeSpace(actor)
    const { id } = await request(actor, "POST", `/spaces/${home.id}/displays`, 201,
      { name: "Live kitchen", screen: { widthCssPx: 800, heightCssPx: 480 } })

    // Activity: a rename in one tab is listed in the other.
    await watcher.goto("activity")
    // Newest first: the display was just created, so a rename is the next entry on top.
    const newest = watcher.getByRole("list", { name: "Audit events" }).getByRole("listitem").first()
    await expect(newest).toBeVisible()
    await expect(newest).not.toContainText("Display renamed")
    await request(actor, "PATCH", `/displays/${id}`, 200, { name: "Live kitchen panel" })
    await expect(newest).toContainText("Display renamed", live)

    // A new screen asks to be added: the other tab's tray says so.
    await watcher.goto(`displays/${id}`)
    await expect(watcher.getByRole("heading", { name: "Live kitchen panel", level: 1 })).toBeVisible()
    await expect(watcher.getByRole("status").filter({ hasText: "No screen yet" })).toBeVisible()
    await watcher.getByRole("button", { name: /^Notifications/ }).click()
    const waiting = watcher.getByRole("list", { name: "Notifications" }).getByText("A new screen wants to be added")
    const before = await waiting.count()
    const screen = await kiosk.newPage()
    await screen.goto(origin + "/display")
    await expect(screen.locator(".pairing-code")).toBeVisible()
    await expect(waiting).toHaveCount(before + 1, live)
    await watcher.keyboard.press("Escape")

    // Adding it from the actor's tab: the watcher's display page goes Online without a reload.
    await screen.close()
    await addScreen(actor, await kiosk.newPage(), id, origin)
    await expect(watcher.getByRole("status").filter({ hasText: /^Online/ })).toBeVisible(live)
  } finally {
    await kiosk.close()
    await watcher.context().close()
    await actor.context().close()
  }
})

test("the editor preview follows Home Assistant, and says when the display was published elsewhere", async ({ browser }) => {
  const endpoint = process.env.HAKU_E2E_SENSOR_HOME_ASSISTANT_ORIGIN
  const credential = process.env.HAKU_E2E_SENSOR_HOME_ASSISTANT_TOKEN
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  const editor = await ownerTab(browser)
  const other = await ownerTab(browser)
  try {
    const { id: integration } = await request(other, "POST", "/integrations", 201,
      { name: "Live sensors", ...await homeAssistant(other.request, origin), endpoint, credential, allowDeviceControl: false })
    await expect.poll(async () => (await request(other, "GET", `/integrations/${integration}`, 200)).status).toBe("ready")
    const home = await homeSpace(other)
    const { items: resources } = await request(other, "GET", `/spaces/${home.id}/resources`, 200)
    const temperature = resources.find((item: { label: string; integrationId: string }) =>
      item.label === "Fixture temperature" && item.integrationId === integration)
    const { items: widgets } = await request(other, "GET", "/widgets?limit=1000", 200)
    const readout = widgets.find((item: { key: string }) => item.key === "haku.readout")
    const { id } = await request(other, "POST", `/spaces/${home.id}/displays`, 201,
      { name: "Live readout", screen: { widthCssPx: 800, heightCssPx: 480 } })
    const draft = await request(other, "GET", `/displays/${id}/draft`, 200) as { version: number; configuration: V1Configuration }
    const instance = crypto.randomUUID()
    const page = draft.configuration.pages[0]!
    page.widgets.push({ id: instance, definitionId: readout.id, bindings: { sensor: temperature.id }, settings: { label: temperature.label } })
    page.layouts.landscape!.placements.push({ instanceId: instance, col: 0, row: 0, cols: 2, rows: 2 })
    const saved = await request(other, "PUT", `/displays/${id}/draft`, 200, { expectedVersion: draft.version, configuration: draft.configuration })
    await request(other, "POST", `/displays/${id}/publications`, 201, { expectedVersion: saved.version, expectedRevisionId: null })

    // The preview shows the sensor, then its next report, without the old 5 s poll.
    await editor.goto(`displays/${id}/editor`)
    const value = editor.getByRole("article", { name: "Fixture temperature" })
    await expect(value).toContainText("°C")
    const next = (await value.textContent())!.includes("31.3") ? "18.42" : "31.27"
    const response = await other.request.put(`${origin}/__rehearsal/sensors`, { data: { entity: "sensor.temperature", state: next } })
    expect(response.status()).toBe(204)
    await expect(value).toContainText(next === "31.27" ? "31.3" : "18.4", live)

    // Another tab publishes the same display: the editor, with nothing unsaved, reloads and says so.
    const current = await request(other, "GET", `/displays/${id}/draft`, 200) as { version: number; configuration: V1Configuration; activeRevisionId: string }
    current.configuration.pages[0]!.name = "Published elsewhere"
    const again = await request(other, "PUT", `/displays/${id}/draft`, 200, { expectedVersion: current.version, configuration: current.configuration })
    await request(other, "POST", `/displays/${id}/publications`, 201, { expectedVersion: again.version, expectedRevisionId: current.activeRevisionId })
    await expect(editor.getByText("Published elsewhere", { exact: true }).first()).toBeVisible(live)
    await expect(editor.getByText("Draft reloaded.").first()).toBeVisible()
  } finally {
    await editor.context().close()
    await other.context().close()
  }
})

test("Studio shows Server offline during an outage and catches up when it ends", async ({ browser }) => {
  const watcher = await ownerTab(browser)
  const actor = await ownerTab(browser)
  try {
    const home = await homeSpace(actor)
    await watcher.goto("displays")
    await expect(watcher.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
    const tray = watcher.getByRole("button", { name: /^Notifications/ })
    await expect(tray).not.toHaveAccessibleName(/server offline/)

    // The server stops answering: Studio's connection drops and the health check fails.
    const outage = await actor.request.put(`${origin}/__rehearsal/outage`, { data: { ms: 8_000 } })
    expect(outage.status()).toBe(204)
    await expect(tray).toHaveAccessibleName("Notifications, server offline", live)

    // A change made while Studio couldn't hear it shows once it's back: Studio rereads what's on screen.
    await expect.poll(async () => (await actor.request.get(`${origin}/health/ready`).catch(() => null))?.status(), { timeout: 15_000 }).toBe(200)
    await request(actor, "POST", `/spaces/${home.id}/displays`, 201, { name: "Made during the outage", screen: { widthCssPx: 800, heightCssPx: 480 } })
    await expect(watcher.getByRole("link", { name: "Made during the outage", exact: true })).toBeVisible({ timeout: 40_000 })
    await expect(tray).not.toHaveAccessibleName(/server offline/, { timeout: 40_000 })
  } finally {
    await watcher.context().close()
    await actor.context().close()
  }
})
