import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { referenceProfile, type DisplayZoom, type V1Configuration } from "@haku/contracts"
import { addScreen } from "./add-screen.ts"
import { homeAssistant } from "./home-assistant"

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const insecure = process.env.HAKU_E2E_INSECURE_TLS === "1"
const headers = { Origin: origin }

test.skip(!origin || !session, "Use the disposable rehearsal.")

async function openOwnerStudio(page: Page) {
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
}


async function activePairings(page: Page, id: string) {
  const response = await page.request.get(`${origin}/api/v1/displays/${id}/pairings`)
  expect(response.ok()).toBe(true)
  const { items } = await response.json()
  return items.filter((item: { revokedAt: string | null }) => item.revokedAt === null).map((item: { id: string }) => item.id)
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled", scale: "css" })
}

test("Home Assistant sensor tiles stay live on the paired display at every footprint", async ({ page, browser }, info) => {
  const endpoint = process.env.HAKU_E2E_SENSOR_HOME_ASSISTANT_ORIGIN
  const credential = process.env.HAKU_E2E_SENSOR_HOME_ASSISTANT_TOKEN
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  await openOwnerStudio(page)
  async function request(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }
  async function state(entity: string, state: string) {
    const response = await page.request.put(`${origin}/__rehearsal/sensors`, { data: { entity, state } })
    expect(response.status()).toBe(204)
  }
  // The sensor fixture is shared, and the live connection scenario moves its temperature: start from the seeded states.
  await state("sensor.temperature", "22.83")
  await state("binary_sensor.front_door", "off")

  const { id: integration } = await request("POST", "/integrations", 201,
    { name: "Sensor fixture", ...await homeAssistant(page.request, origin), endpoint, credential, allowDeviceControl: false })
  const provider = `/integrations/${integration}`
  await expect.poll(async () => (await request("GET", provider, 200)).status).toBe("ready")
  const { items: catalog } = await request("GET", "/widgets?limit=1000", 200)
  const widget = (key: string) => catalog.find((item: { key: string }) => item.key === key)
  const { items: spaces } = await request("GET", "/spaces", 200)
  const home = spaces.find((item: { name: string }) => item.name === "Home")
  const { items: resources } = await request("GET", "/spaces/" + home.id + "/resources", 200)
  const resource = (label: string) => resources.find((item: { label: string }) => item.label === label)
  expect(resource("Fixture temperature")?.icon).toBe("device_thermostat")
  expect(resource("Fixture front door")?.icon).toBe("door_front")
  const { id } = await request("POST", `/spaces/${home.id}/displays`, 201,
    { name: "Home Assistant sensor tiles", screen: { widthCssPx: 800, heightCssPx: 480 } })
  const path = `/displays/${id}`
  const draft = await request("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const homePage = draft.configuration.pages[0]!
  const tiles = [
    { name: "Fixture temperature", key: "haku.readout", footprints: [[1, 1, 0, 0], [2, 1, 1, 0], [2, 2, 3, 0]] },
    { name: "Fixture front door", key: "haku.status", footprints: [[1, 1, 5, 0], [2, 1, 6, 0], [2, 2, 8, 0]] },
    { name: "Fixture washer", key: "haku.status", footprints: [[1, 1, 5, 1], [2, 2, 6, 1]] },
  ]
  for (const { name, key, footprints } of tiles) for (const [cols, rows, col, row] of footprints) {
    const id = crypto.randomUUID()
    const bound = resource(name)
    homePage.widgets.push({ id, definitionId: widget(key).id, bindings: { sensor: bound.id }, settings: { label: bound.label, icon: bound.icon } })
    homePage.layouts.landscape!.placements.push({ instanceId: id, col: col!, row: row!, cols: cols!, rows: rows! })
  }
  const saved = await request("PUT", path + "/draft", 200, { expectedVersion: draft.version, configuration: draft.configuration })
  await request("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const screen = await kiosk.newPage()
    await addScreen(page, screen, id, origin)
    const temperature = screen.getByRole("article", { name: "Fixture temperature" })
    const doors = screen.getByRole("article", { name: "Fixture front door" })
    const compact = doors.and(screen.locator('[data-footprint="1x1"]'))
    const larger = doors.and(screen.locator('[data-footprint="2x1"], [data-footprint="2x2"]'))
    await expect(temperature.locator(".hw-value")).toHaveText(["22.8°C", "22.8°C", "22.8°C"])
    // 1×1 shows the door as its icon only, lit when open.
    await expect(compact.locator("svg")).toBeVisible()
    await expect(larger.locator(".hw-text[data-role=title]")).toHaveText(["Closed", "Closed"])
    await expect(doors.and(screen.locator("[data-lit]"))).toHaveCount(0)
    await expect(screen.getByRole("article", { name: "Fixture washer" }).first()).toContainText("Ready to start")

    await state("sensor.temperature", "23.92")
    await state("binary_sensor.front_door", "on")
    await expect(temperature.locator(".hw-value")).toHaveText(["23.9°C", "23.9°C", "23.9°C"])
    await expect(larger.locator(".hw-text[data-role=title]")).toHaveText(["Open", "Open"])
    await expect(doors.and(screen.locator("[data-lit]"))).toHaveCount(3)
    await capture(screen, info, "home-assistant-sensors-dark")

    const display = await request("GET", path + "/settings", 200)
    await request("PUT", path + "/settings", 200, {
      expectedVersion: display.version, settings: { ...display.settings, appearance: { ...display.settings.appearance, mode: "light" } },
    })
    await expect(doors.and(screen.locator('[data-theme="light"]'))).toHaveCount(3)
    await capture(screen, info, "home-assistant-sensors-light")
    await state("binary_sensor.front_door", "unavailable")
    // Unavailable, the host fades the tile and says so (doc 27); it is never lit.
    await expect(doors.and(screen.locator('[data-faded="true"]'))).toHaveCount(3)
    await expect(doors.and(screen.locator("[data-lit]"))).toHaveCount(0)
    await expect(doors.getByRole("status")).toHaveText([/^Unavailable/, /^Unavailable/, /^Unavailable/])
  } finally {
    await kiosk.close()
  }
})

async function expectNameLines(tile: Locator, label: string, lines: 1 | 2) {
  await expect(tile).toHaveAccessibleName(label)
  await expect(tile.locator('.hw-text[data-role="label"]')).toHaveText(/^(On|Off)$/)
  await tile.page().evaluate(() => document.fonts.ready.then(() => undefined))
  const measured = await tile.locator(".hw-control").evaluate(element => {
    const surface = element as HTMLElement
    const name = surface.querySelector<HTMLElement>('.hw-text[data-role="title"]')!
    const state = surface.querySelector<HTMLElement>('.hw-text[data-role="label"]')!
    const block = getComputedStyle(name)
    return {
      height: name.offsetHeight, lineHeight: parseFloat(block.lineHeight),
      stateBelowName: state.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 0.1,
      target: [surface.offsetWidth, surface.offsetHeight],
    }
  })
  expect(Math.abs(measured.height - lines * measured.lineHeight), `${label}: ${JSON.stringify(measured)}`).toBeLessThan(1)
  expect(measured.stateBelowName).toBe(true)
  expect(Math.min(...measured.target)).toBeGreaterThanOrEqual(44)
}

test("Studio and the paired display fit two-line switch names at the calibrated page zoom", async ({ page, browser }) => {
  const endpoint = process.env.HAKU_E2E_HOME_ASSISTANT_ORIGIN
  const credential = process.env.HAKU_E2E_HOME_ASSISTANT_TOKEN
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  await openOwnerStudio(page)
  async function request(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }

  const { id: integration } = await request("POST", "/integrations", 201,
    { name: "Two-line names fixture", ...await homeAssistant(page.request, origin), endpoint, credential, allowDeviceControl: true })
  const provider = `/integrations/${integration}`
  await expect.poll(async () => (await request("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await request("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture desk light")
  const { items: catalog } = await request("GET", "/widgets?limit=1000", 200)
  const switchId = catalog.find((item: { key: string }) => item.key === "haku.switch").id
  const iconSwitchId = catalog.find((item: { key: string }) => item.key === "haku.icon-switch").id
  const { items: spaces } = await request("GET", "/spaces", 200)
  const home = spaces.find((item: { name: string }) => item.name === "Home")

  const scenarios: { width: number; height: number; zooms: DisplayZoom[] }[] = [
    { width: 800, height: 480, zooms: [75, 100, 200] },
    { width: 240, height: 320, zooms: [75] },
    { width: 320, height: 236, zooms: [75] },
  ]
  const labels = ["Kitchen ceiling lights", "Front entrance pendant lights"]
  for (const { width, height, zooms } of scenarios) {
    const { id } = await request("POST", `/spaces/${home.id}/displays`, 201,
      { name: `Widget names ${width}×${height}`, screen: { widthCssPx: width, heightCssPx: height } })
    const path = `/displays/${id}`
    const { version, configuration } = await request("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
    const orientation = configuration.defaultOrientation
    const pages = zooms.map((zoom, index) => {
      const id = index === 0 ? configuration.pages[0]!.id : crypto.randomUUID()
      const widgets = [switchId, iconSwitchId].map((definitionId, position) => ({
        id: crypto.randomUUID(), definitionId, settings: { label: labels[position]! }, bindings: { control: resource.id },
      }))
      const placements = widgets.map((widget, position) => ({ instanceId: widget.id, col: position * 2, row: 0, cols: 2, rows: position + 1 }))
      return { ...configuration.pages[0]!, id, name: `Names at ${zoom}%`, zoom, widgets, layouts: { [orientation]: { type: "grid" as const, placements } } }
    })
    const saved = await request("PUT", path + "/draft", 200, { expectedVersion: version,
      configuration: { ...configuration, pages, pageOrder: pages.map(item => item.id) } })
    await page.goto(`displays/${id}/editor`)
    for (const item of pages) for (const widget of item.widgets) {
      const tile = page.locator(`.react-flow__node-widget[data-id="${widget.id}"]`).getByRole("article", { name: widget.settings.label })
      await expectNameLines(tile, widget.settings.label, 2)
    }

    await request("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
    const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width, height } })
    try {
      const screen = await kiosk.newPage()
      await addScreen(page, screen, id, origin)
      for (const [index, item] of pages.entries()) {
        if (index > 0) await screen.keyboard.press("ArrowRight")
        const region = screen.getByRole("region", { name: item.name, exact: true })
        for (const label of labels) {
          const tile = region.getByRole("article", { name: label })
          await expect(tile.getByRole("switch")).toBeVisible()
          await expectNameLines(tile, label, 2)
        }
      }
    } finally {
      await kiosk.close()
    }
  }
})

test("React display switches revisions, restores an offline page and clears it after revocation", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  const spaces = await (await page.request.get(`${origin}/api/v1/spaces`)).json()
  const space = spaces.items.find((item: { name: string }) => item.name === "Home")
  const created = await page.request.post(`${origin}/api/v1/spaces/${space.id}/displays`, {
    headers, data: { name: "React display rehearsal" },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const api = `${origin}/api/v1/displays/${id}`
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    await expect(display.getByRole("heading", { name: "Waiting for a publication" })).toBeVisible()
    // A newly registered display has no calibrated draft profile yet.
    const unconfigured = (await (await page.request.get(api + "/draft")).json()) as { version: number; configuration: V1Configuration }
    unconfigured.configuration.profiles.landscape = referenceProfile
    unconfigured.configuration.pages[0]!.layouts.landscape = { type: "grid", placements: [] }
    const calibrated = await page.request.put(api + "/draft", { headers, data: { expectedVersion: unconfigured.version, configuration: unconfigured.configuration } })
    expect(calibrated.status(), await calibrated.text()).toBe(200)
    const initial = await page.request.post(api + "/publications", {
      headers, data: { expectedVersion: (await calibrated.json()).version, expectedRevisionId: null },
    })
    expect(initial.status(), await initial.text()).toBe(201)
    const { id: previous } = await initial.json()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    const draft = (await (await page.request.get(api + "/draft")).json()) as { version: number; configuration: V1Configuration }
    const home = draft.configuration.pages[0]!
    const nextPage = { ...structuredClone(home), id: crypto.randomUUID(), name: "Status" }
    draft.configuration.pages.push(nextPage)
    draft.configuration.pageOrder.push(nextPage.id)
    const saved = await page.request.put(api + "/draft", { headers, data: { expectedVersion: draft.version, configuration: draft.configuration } })
    expect(saved.status()).toBe(200)
    const next = await page.request.post(api + "/publications", {
      headers, data: { expectedVersion: (await saved.json()).version, expectedRevisionId: previous },
    })
    expect(next.status()).toBe(201)
    await expect(display.getByRole("button", { name: "Next page" })).toBeAttached()
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Status", exact: true })).toBeVisible()
    await display.keyboard.press("Home")
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect.poll(() => display.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
    await kiosk.setOffline(true)
    await display.reload()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    // Tiles can also say they are stale by now, so look for the connection status itself.
    await expect(display.getByRole("status").filter({ hasText: /^Offline$/ })).toBeVisible()
    await expect(display.getByRole("button", { name: "Home" }).locator("svg")).toHaveAttribute("viewBox", "0 0 24 24")
    await capture(display, info, "react-display-offline")
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Status", exact: true })).toBeVisible()
    await display.keyboard.press("s")
    await expect(display.getByRole("region", { name: "Display settings" })).toBeVisible()
    await expect(display.getByRole("button", { name: "Settings" }).locator("svg")).toHaveAttribute("viewBox", "0 0 24 24")
    await capture(display, info, "display-material-settings-offline")
    await kiosk.setOffline(false)
    await expect(display.getByRole("status").filter({ hasText: "Offline" })).toHaveCount(0)
    const [pairingId] = await activePairings(page, id)
    expect((await page.request.delete(api + "/pairings/" + pairingId, { headers })).status()).toBe(204)
    // Unpaired, the browser goes back to the pairing screen with a new code (HAK-406).
    await expect(display.getByRole("heading", { name: "Add this screen in Studio" })).toBeVisible()
    await expect(display.getByText("This screen was unpaired in Studio.")).toBeVisible()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toHaveCount(0)
    await kiosk.setOffline(true)
    await display.reload()
    // Its saved pages went with the pairing, so offline it has nothing to show.
    await expect(display.getByRole("heading", { name: "Can’t reach Haku" })).toBeVisible()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toHaveCount(0)
  } finally {
    await kiosk.close()
  }
})

test("React Display renders a published Light and reports device state without republishing", async ({ page, browser }, info) => {
  const endpoint = process.env.HAKU_E2E_HOME_ASSISTANT_ORIGIN
  const credential = process.env.HAKU_E2E_HOME_ASSISTANT_TOKEN
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id: connection } = await send("POST", "/integrations", 201, { name: "React fixture", ...await homeAssistant(page.request, origin), endpoint, credential, allowDeviceControl: false })
  const provider = `/integrations/${connection}`
  await expect.poll(async () => (await send("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await send("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture front light")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "React Light", screen: { widthCssPx: 800, heightCssPx: 480 } })
  const path = `/displays/${id}`
  const { items: catalog } = await send("GET", "/widgets?limit=1000", 200)
  const light = catalog.find((item: { key: string }) => item.key === "haku.light")
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const instanceId = crypto.randomUUID()
  home.widgets.push({ id: instanceId, definitionId: light.id, settings: { label: "Kitchen light" }, bindings: { device: resource.id } })
  home.layouts.landscape!.placements.push({ instanceId, col: 0, row: 0, cols: 2, rows: 2 })
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  const revision = await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    const tile = display.getByRole("article", { name: "Kitchen light" })
    // Read-only, the control stays in place but blocked: tapping it says why rather than acting.
    const control = tile.locator(".hw-control")
    await expect(control).toHaveAttribute("aria-disabled", "true")
    await expect(control).toHaveAttribute("data-blocked", "true")
    await send("PUT", provider + "/write-policy", 200, { allowDeviceControl: true })
    // Allowed, the Light takes its brightness slider; a tap turns it on even while it reports no level.
    await expect(tile.getByRole("slider")).toHaveAttribute("aria-disabled", "false")
    await tile.getByRole("slider").click()
    await expect.poll(async () => {
      const snapshot = await kiosk.request.get(`${origin}/api/v1/runtime/snapshot?revisionId=${revision.id}`)
      return (await snapshot.json()).widgets[0]?.inputs.device.value?.isOn
    }).toBe(true)
    // Turned on, the dimmable light shows its brightness (ADR-024): 164 of 255 is 64%.
    // A lit slider draws its words twice, once in the ink of each side of its level: the first is the content itself.
    await expect(tile.locator(".hw-value").first()).toHaveText("64%")
    await capture(display, info, "react-display-light")
    await send("PUT", provider + "/write-policy", 200, { allowDeviceControl: false })
    await expect(control).toHaveAttribute("aria-disabled", "true")
    expect((await send("GET", path, 200)).activeRevisionId).toBe(revision.id)
  } finally {
    await kiosk.close()
  }
})

test("Owner installs an extension, connects it, and its read-only widget goes live, stale and recovered on a display", async ({ page, browser }, info) => {
  const endpoint = process.env.HAKU_E2E_TEMPERATURE_ENDPOINT
  test.skip(!endpoint, "The disposable thermometer needs a private IPv4 interface.")
  // The extension's code refreshes every 15 s, and a reading goes stale a minute after the thermometer stops answering.
  test.setTimeout(240_000)
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const rehearsal = (target: "temperature" | "github", state: Record<string, unknown>) =>
    page.request.put(`${origin}/__rehearsal/${target}`, { data: state })
  const studio = (path: string) => `${origin}/studio/${path}`
  const detail = studio("extensions/example-public/haku-sample-temperature")

  try {
    // Discover (K1) and inspect a release whose files fail their checks (K10) or that needs another server (K11).
    await page.goto(studio("extensions"))
    const card = page.getByRole("list", { name: "Extensions" }).getByRole("link", { name: "Sample temperature readout", exact: true })
    await expect(card).toBeVisible()
    await capture(page, info, "extensions-browse")
    await page.goto(detail + "?version=1.0.1")
    const failed = page.getByRole("alert").filter({ hasText: "This release failed Haku’s checks" })
    await expect(failed).toContainText(/temperature\.widget\.json doesn’t match the digest in its manifest: expected sha256:\w{4}…\w{4}, received sha256:\w{4}…\w{4}/)
    await expect(page.getByRole("button", { name: "Install 1.0.1" })).toBeDisabled()
    // The release list checks each manifest (K11): 2.0.0 needs Haku 99.0.0, and 1.1.0 is the newest that runs here.
    await page.goto(detail + "?version=2.0.0")
    await expect(page.getByRole("alert").filter({ hasText: "Version 2.0.0 needs Haku 99.0.0 or newer." }))
      .toContainText("1.1.0 is the newest release that works on this server.")
    await expect(page.getByRole("button", { name: "Install 2.0.0" })).toBeDisabled()
    await expect(page.getByRole("button", { name: "Install 1.1.0 instead" })).toBeVisible()
    await page.getByRole("tab", { name: "Releases · 4" }).click()
    const releaseRows = page.getByRole("list", { name: "Releases" }).getByRole("listitem")
    await expect(releaseRows.filter({ hasText: "2.0.0" })).toContainText("Needs Haku 99.0.0")
    await expect(releaseRows.filter({ hasText: "1.1.0" })).toContainText("Newest compatible")
    await page.getByRole("tab", { name: "Overview" }).click()

    // Install the recommended release (K7–K9). Its widget previews in the shared renderer.
    await page.getByRole("link", { name: "View the recommended release" }).click()
    await expect(page.getByRole("list", { name: "Widget previews" }).getByRole("article", { name: "Temperature" }).first()).toBeVisible()
    await capture(page, info, "extension-detail")
    await page.getByRole("button", { name: "Install 1.0.0" }).click()
    // Its code runs on the server (ADR-041): the one-time notice first, then what it may reach.
    await page.getByRole("dialog", { name: "Extensions can run code on your Haku server" }).getByRole("button", { name: "Continue" }).click()
    const install = page.getByRole("dialog", { name: "Install Sample temperature readout 1.0.0?" })
    await expect(install).toContainText("1 integration · 1 widget")
    await expect(install.getByRole("region", { name: "Runs on your Haku server" })).toContainText("Thermometer address")
    await install.getByRole("button", { name: "Install and allow" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Sample temperature readout 1.0.0 is installed." })).toBeVisible()

    // Connect (K12): the extension asks for the thermometer's address, and Test reads it under the module's rules.
    await page.getByRole("link", { name: "Set up connection" }).click()
    const connect = page.getByRole("dialog", { name: "Connect Sample temperature readout" })
    await connect.getByRole("textbox", { name: "Name (optional)" }).fill("Living room thermometer")
    await connect.getByRole("textbox", { name: "Thermometer address" }).fill(endpoint!)
    await connect.getByRole("button", { name: "Test Thermometer address" }).click()
    await expect(connect.getByText(/Something answered at/)).toBeVisible()
    await capture(page, info, "extension-connect-tested")
    await connect.getByRole("button", { name: "Connect", exact: true }).click()
    await page.getByRole("dialog", { name: "Integration added" }).getByRole("link", { name: "Open integration" }).click()
    await expect(page).toHaveURL(/\/integrations\/[0-9a-f-]{36}$/)
    const connection = new URL(page.url()).pathname.split("/").at(-1)!

    // While GitHub is unreachable the cached catalog stays browsable and installed extensions keep working (K2);
    // only checking a new release needs GitHub.
    await rehearsal("github", { available: false })
    await page.goto(studio("extensions"))
    await expect(card).toBeVisible()
    await page.goto(detail + "?version=1.0.1")
    await expect(page.getByRole("alert").filter({ hasText: "Haku can’t reach GitHub right now." })).toBeVisible()
    await page.goto(studio("extensions/installed"))
    await expect(page.getByRole("table", { name: "Installed extensions" })).toContainText("Sample temperature readout")
    await rehearsal("github", { available: true })

    // The integration reads as its extension and runs its code on the server.
    await page.goto(studio(`integrations/${connection}`))
    await expect(page.getByRole("region", { name: "About" }).getByText("Extension", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Edit connection" }).click()
    const edit = page.getByRole("dialog", { name: "Edit connection" })
    await edit.getByRole("textbox", { name: "Name", exact: true }).fill("Living room sensor")
    await edit.getByRole("button", { name: /^(Test and save|Save)$/ }).click()
    await expect(edit).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Living room sensor", level: 1 })).toBeVisible()

    // The reading is available to Home without a share step (ADR-025).
    await expect.poll(async () => (await send("GET", `/integrations/${connection}/resources`, 200)).items
      .some((item: { label: string; availability: string }) => item.label === "Living room temperature" && item.availability === "ready"),
    { timeout: 30_000 }).toBe(true)
    const { items: spaces } = await send("GET", "/spaces", 200)
    const space = spaces.find((item: { name: string }) => item.name === "Home")
    expect((await send("GET", `/spaces/${space.id}/resources?capability=sensor.number.v1`, 200)).items
      .some((item: { label: string }) => item.label === "Living room temperature")).toBe(true)
    const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Climate panel" })

    const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
    try {
      const display = await kiosk.newPage()
      await addScreen(page, display, id, origin)

      // Add, bind and publish it in the editor.
      await page.goto(studio(`displays/${id}`))
      await page.getByRole("link", { name: "Open editor" }).first().click()
      await page.getByRole("button", { name: "Add widget", exact: true }).first().click()
      const picker = page.getByRole("dialog", { name: "Add widgets" })
      await picker.getByRole("button", { name: /^Sample temperature readout/ }).click()
      await expect(picker.getByRole("region", { name: "Sample temperature readout · Extension 1.0.0" })).toBeVisible()
      await picker.getByRole("checkbox", { name: /^Temperature / }).first().click()
      await picker.getByRole("button", { name: "Add widget", exact: true }).click()
      await page.locator(".react-flow__node-widget").filter({ hasText: "Temperature" }).first().click()
      const inspector = page.getByRole("complementary", { name: "Widget inspector" })
      // The picker searches every enabled resource and groups it by integration.
      await inspector.getByRole("combobox", { name: "Resource" }).fill("living")
      await expect(page.getByRole("group", { name: "Living room sensor" })).toBeVisible()
      await page.getByRole("option", { name: "Living room temperature" }).click()
      await capture(page, info, "editor-temperature")
      await page.getByRole("button", { name: /^Review & publish/ }).click()
      const review = page.getByRole("dialog", { name: "Review and publish Climate panel" })
      await expect(review).toContainText("Temperature comes from Sample temperature readout 1.0.0.")
      await review.getByRole("button", { name: "Publish", exact: true }).click()
      await expect(review).toHaveCount(0)

      // Live, then stale while the thermometer is down, then recovered with a new reading.
      const tile = display.getByRole("article", { name: "Temperature" })
      await expect(tile).toContainText("21.5°C")
      await expect(tile.getByRole("switch")).toHaveCount(0)
      await capture(display, info, "display-temperature-live")
      await rehearsal("temperature", { status: 503 })
      await expect(tile.getByRole("status")).toContainText("Stale", { timeout: 100_000 })
      await capture(display, info, "display-temperature-stale")
      await rehearsal("temperature", { status: 200, temperature: 23 })
      await expect(tile).toContainText("23°C", { timeout: 60_000 })
      await expect(tile.getByRole("status")).toHaveCount(0)

      // Update to the latest release (K29, K30): Haku moves the published widget to the new release and keeps its binding.
      // The catalog moves its pin to 1.1.0 (a curated extension follows the pin, HAK-394). The daily check hasn't run
      // yet in a fresh rehearsal, so look now (HAK-399). The household updates automatically, but only patches: a new minor version waits for the Owner (HAK-514).
      await rehearsal("github", { catalogVersions: { "example-public/haku-sample-temperature": "1.1.0" } })
      await page.goto(studio("extensions/updates"))
      await page.getByRole("button", { name: "Check now" }).click()
      await expect(page.getByText("Checked just now")).toBeVisible()
      await page.goto(studio("extensions/installed"))
      const installedTable = page.getByRole("table", { name: "Installed extensions" })
      await expect(installedTable.getByText("1.1.0 waits for you", { exact: true })).toBeVisible()
      await expect(installedTable).toContainText("Climate panel")
      const actions = installedTable.getByRole("button", { name: "Sample temperature readout actions" })
      await actions.click()
      await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
      const update = page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })
      await expect(update).toContainText("Climate panel")
      await expect(update).toContainText("Temperature adds 4×2")
      await capture(page, info, "extension-update-preview")
      await update.getByRole("button", { name: "Update to 1.1.0" }).click()
      await expect(page.getByRole("status").filter({ hasText: "Sample temperature readout 1.1.0 is active." })).toBeVisible()
      await expect(installedTable.getByText("Up to date", { exact: true })).toBeVisible()
      await expect(tile).toContainText("23°C", { timeout: 60_000 })

      // Roll back (K33), then remove it with the display's widget and its connection (K34).
      await actions.click()
      await page.getByRole("menuitem", { name: "Roll back to 1.0.0" }).click()
      await page.getByRole("dialog", { name: "Roll back Sample temperature readout to 1.0.0?" }).getByRole("button", { name: "Roll back to 1.0.0" }).click()
      await expect(page.getByRole("status").filter({ hasText: "Sample temperature readout 1.0.0 is active again." })).toBeVisible()
      await expect(tile).toContainText("23°C", { timeout: 60_000 })
      await actions.click()
      await page.getByRole("menuitem", { name: "Remove" }).click()
      const removal = page.getByRole("dialog", { name: "Remove Sample temperature readout?" })
      await expect(removal).toContainText("1 widget will be removed from Climate panel.")
      await capture(page, info, "extension-remove-in-use")
      await removal.getByRole("button", { name: "Remove", exact: true }).click()
      await expect(removal).toBeHidden()
      await expect(tile).toHaveCount(0, { timeout: 60_000 })
      await expect(installedTable.getByText("Sample temperature readout")).toHaveCount(0)
    } finally {
      await kiosk.close()
    }
  } finally {
    await rehearsal("github", { available: true, catalogVersions: {} })
    await rehearsal("temperature", { status: 200, temperature: 21.5 })
  }
})

test("Editors can’t open Extensions", async ({ browser }) => {
  const username = process.env.HAKU_E2E_EDITOR_USERNAME
  const password = process.env.HAKU_E2E_EDITOR_PASSWORD
  test.skip(!username || !password, "Use the disposable rehearsal.")
  const context = await browser.newContext({ ignoreHTTPSErrors: insecure, baseURL: `${origin}/studio/` })
  try {
    const page = await context.newPage()
    await page.goto("sign-in")
    await page.getByLabel("Username").fill(username!)
    await page.getByLabel("Password", { exact: true }).fill(password!)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible()
    await expect(page.getByRole("link", { name: "Extensions" })).toHaveCount(0)
    await page.goto("extensions")
    await expect(page).toHaveURL(/\/studio\/overview$/)
    // Overview works for Editors without any Owner-only read.
    const forbidden: string[] = []
    page.on("response", response => { if (response.status() === 403) forbidden.push(response.url()) })
    await page.getByRole("link", { name: "Overview", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible()
    await expect(page.getByText(/displays? in 1 Space$/)).toBeVisible()
    expect(forbidden).toEqual([])
    expect((await page.request.get(`${origin}/api/v1/extensions/catalog`, { headers })).status()).toBe(403)
  } finally {
    await context.close()
  }
})

test("built-in Clock, Date and Text publish without resources and follow the display's clock", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const { items: widgets } = await send("GET", "/widgets?limit=1000", 200)
  const builtIn = (key: string) => widgets.find((item: { key: string }) => item.key === key)
  for (const key of ["haku.words", "haku.serif-date", "haku.text"]) expect(builtIn(key)?.extension).toBeNull()
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Hall clock", screen: { widthCssPx: 800, heightCssPx: 480 } })
  const path = `/displays/${id}`
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const add = (key: string, settings: Record<string, string>, col: number, cols: number) => {
    const instanceId = crypto.randomUUID()
    home.widgets.push({ id: instanceId, definitionId: builtIn(key).id, settings, bindings: {} })
    home.layouts.landscape!.placements.push({ instanceId, col, row: 0, cols, rows: 2 })
  }
  add("haku.words", { label: "Hall clock", hourCycle: "h12" }, 0, 4)
  add("haku.serif-date", { label: "Today" }, 4, 2)
  add("haku.text", { label: "Notice", title: "Bins tonight", body: "Green bin out by 8 pm." }, 6, 4)
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 }, locale: "en-GB" })
  try {
    await kiosk.clock.setFixedTime(new Date("2026-11-21T21:41:00"))
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    const clock = display.getByRole("article", { name: "Hall clock" })
    await expect(clock.locator(".hw-text").first()).toHaveText(/^9:41\s*pm$/i)
    await expect(clock).toContainText("It’s just after twenty to ten")
    await expect(display.getByRole("article", { name: "Today" })).toContainText("Saturday21November")
    await expect(display.getByRole("article", { name: "Notice" })).toContainText("Green bin out by 8 pm.")
    await expect(display.getByRole("article", { name: "Hall clock" }).getByRole("status")).toHaveCount(0)
    await capture(display, info, "display-clock-date-text")

    // The Owner Overview: the paired display counts as online, fleet health has samples, and the Displays row shows its live page.
    await expect.poll(async () => (await send("GET", "/owner/overview?range=24h", 200)).samples.length, { timeout: 20_000 }).toBeGreaterThan(0)
    const overview = await send("GET", "/owner/overview?range=24h", 200)
    expect(overview.current.displaysOnline).toBeGreaterThanOrEqual(1)
    const live = await send("GET", `/owner/displays/${id}/live`, 200)
    expect(live.snapshot.widgets.every((widget: { availableActions: unknown[] }) => widget.availableActions.length === 0)).toBe(true)
    await page.goto(`${origin}/studio/overview`)
    await expect(page.getByRole("region", { name: "Displays", exact: true })).toContainText(/online over 7 days/)
    const tile = page.getByRole("list", { name: "Displays", exact: true }).getByRole("listitem").filter({ hasText: "Hall clock" })
    // The row's miniature is hidden from assistive tech, so this finds its tile by name directly.
    await expect(tile.locator('article.hw[aria-label="Hall clock"]')).toContainText(/\d:\d\d/)
    await expect(tile.getByText("Online", { exact: true })).toBeVisible()
    await capture(page, info, "overview-dashboard")
  } finally {
    await kiosk.close()
  }
})

test("the Gutters setting spaces a display's widgets at once, without moving any", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return response.json()
  }
  const { items: widgets } = await send("GET", "/widgets?limit=1000", 200)
  const { items: spaces } = await send("GET", "/spaces", 200)
  const { id } = await send("POST", `/spaces/${spaces.find((item: { name: string }) => item.name === "Home").id}/displays`, 201,
    { name: "Gutter panel", screen: { widthCssPx: 800, heightCssPx: 480 } })
  const path = `/displays/${id}`
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  for (const [key, label, col, row, cols, rows] of [
    ["haku.words", "Clock", 0, 0, 4, 2], ["haku.serif-date", "Today", 4, 0, 2, 2], ["haku.ceramic-clock", "Ceramic", 6, 0, 2, 2], ["haku.sweep-clock", "Sweep", 8, 0, 2, 2],
    ["haku.text", "Notice", 0, 2, 4, 2], ["haku.this-week", "Week", 4, 2, 4, 2], ["haku.big-date", "Small date", 8, 2, 1, 1], ["haku.stacked", "Small clock", 9, 2, 1, 1],
    ["haku.day-dial", "Dial", 8, 3, 2, 1], ["haku.year", "Year", 0, 4, 4, 2], ["haku.duet-clock", "Duet", 4, 4, 4, 2], ["haku.stacked", "Stacked", 8, 4, 2, 2],
  ] as const) {
    const instanceId = crypto.randomUUID()
    home.widgets.push({ id: instanceId, definitionId: widgets.find((item: { key: string }) => item.key === key).id, bindings: {},
      settings: { label, ...(key === "haku.text" ? { title: "Bins tonight", body: "Green bin out by 8 pm." } : {}) } })
    home.layouts.landscape!.placements.push({ instanceId, col, row, cols, rows })
  }
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 }, locale: "en-GB" })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    /** The space around and between two neighbours: from the screen's edge, across, and down. */
    const spaces = async (from: Page) => {
      const box = async (name: string) => (await from.getByRole("article", { name, exact: true }).boundingBox())!
      const [clock, today, notice] = [await box("Clock"), await box("Today"), await box("Notice")]
      return [clock.x, today.x - clock.x - clock.width, notice.y - clock.y - clock.height].map(Math.round)
    }
    await expect.poll(() => spaces(display)).toEqual([12, 8, 8])
    await capture(display, info, "gutter-8")

    await page.goto(`${origin}/studio/displays/${id}/editor`)
    await page.getByRole("button", { name: "Display settings", exact: true }).click()
    const gutters = page.getByRole("combobox", { name: "Gutters" })
    for (const gutter of [16, 24, 4]) {
      await gutters.click()
      await page.getByRole("option", { name: `${gutter} px`, exact: true }).click()
      await expect.poll(() => spaces(display)).toEqual([gutter + 4, gutter, gutter])
      await expect(display.getByRole("article")).toHaveCount(12)
      await capture(display, info, `gutter-${gutter}`)
      await capture(page, info, `gutter-${gutter}-studio`)
    }
    // A live setting: the draft and the published pages keep their grid and placements.
    const after = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
    expect(after.configuration).toEqual(saved.configuration)
    expect(after.version).toBe(saved.version)
  } finally {
    await kiosk.close()
  }
})

test("the display flags a different screen size, returns Home when idle, and says when it was retired", async ({ page, browser }, info) => {
  test.setTimeout(90_000)
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const { items: widgets } = await send("GET", "/widgets?limit=1000", 200)
  const builtIn = (key: string) => widgets.find((item: { key: string }) => item.key === key).id
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Landing panel", screen: { widthCssPx: 800, heightCssPx: 480 } })
  const path = `/displays/${id}`
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const clockId = crypto.randomUUID()
  home.widgets.push({ id: clockId, definitionId: builtIn("haku.words"), settings: { label: "Clock", hourCycle: "h23" }, bindings: {} })
  home.layouts.landscape!.placements.push({ instanceId: clockId, col: 0, row: 0, cols: 4, rows: 2 })
  const noteId = crypto.randomUUID()
  const notes = { ...structuredClone(home), id: crypto.randomUUID(), name: "Notes",
    widgets: [{ id: noteId, definitionId: builtIn("haku.text"), settings: { label: "Note", title: "Hello", body: "Back Home soon." }, bindings: {} }],
    layouts: { landscape: { type: "grid" as const, placements: [{ instanceId: noteId, col: 0, row: 0, cols: 4, rows: 2 }] } },
    background: { type: "solid" as const, color: "#204060" } }
  const shader = { type: "shader" as const, preset: "meshGradient" as const, colors: null, speed: 1 }
  const glow = { ...structuredClone(notes), id: crypto.randomUUID(), name: "Glow", widgets: [],
    layouts: { landscape: { type: "grid" as const, placements: [] } }, background: shader }
  configuration.pages.push(notes, glow)
  configuration.pageOrder.push(notes.id, glow.id)
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  // A short idle return, so the test needn't wait minutes.
  const look = await send("GET", path + "/settings", 200)
  await send("PUT", path + "/settings", 200, { expectedVersion: look.version, settings: { ...look.settings, background: shader, idleReturnSeconds: 15 } })
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 1024, height: 600 } })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect(display.getByRole("status").filter({ hasText: "Screen size changed 1024 × 600 vs 800 × 480" })).toBeVisible()
    // Every background fills the screen, while the grid keeps its calibrated size in the middle (HAK-753).
    const fills = async (background: string) => expect.poll(() => display.locator(background).first().boundingBox()).toEqual({ x: 0, y: 0, width: 1024, height: 600 })
    await fills(".react-display-fixed-background .hd-background")
    expect(await display.getByRole("region", { name: "Home", exact: true }).boundingBox()).toEqual({ x: 112, y: 60, width: 800, height: 480 })
    await capture(display, info, "display-screen-mismatch")
    // Tapping the notice opens Calibrate; with a settings PIN, only once the PIN is right (HAK-754).
    const mismatch = display.getByRole("button", { name: /^Screen size changed/ })
    const checkEdges = display.getByRole("dialog", { name: "Check the edges" })
    await mismatch.click()
    await checkEdges.getByRole("button", { name: "Keep current size" }).click()
    await expect(checkEdges).toHaveCount(0)
    await send("PUT", "/household/pin", 200, { pin: "2468" })
    try {
      await display.reload()
      await mismatch.click()
      await expect(display.getByRole("heading", { name: "Enter PIN" })).toBeVisible()
      await expect(checkEdges).toHaveCount(0)
      for (const digit of "2468") await display.getByRole("button", { name: digit, exact: true }).click()
      await checkEdges.getByRole("button", { name: "Keep current size" }).click()
      await expect(checkEdges).toHaveCount(0)
    } finally {
      await send("DELETE", "/household/pin", 200)
    }
    await display.reload()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Notes", exact: true })).toBeVisible()
    await fills('.react-display-pane[data-slot="0"] .hd-background')
    await capture(display, info, "display-screen-mismatch-solid")
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Glow", exact: true })).toBeVisible()
    await fills(`.react-display-page-background[data-view="${glow.id}"] .hd-background`)
    await expect(display.getByRole("status").filter({ hasText: /^Returning to Home 0:\d\d$/ })).toBeVisible({ timeout: 15_000 })
    await capture(display, info, "display-idle-return")
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible({ timeout: 15_000 })

    // The settings page (ADR-029) and calibration (R15): lay pages out for this 1024 × 600 screen instead of 800 × 480.
    await display.keyboard.press("s")
    const settings = display.getByRole("region", { name: "Display settings" })
    await expect(settings.getByRole("heading", { name: "Settings", exact: true })).toBeVisible()
    for (const name of ["Appearance", "Background", "Screen", "Behaviour", "Security", "About"]) {
      await expect(settings.getByRole("region", { name, exact: true })).toBeVisible()
    }
    await expect(settings.getByRole("region", { name: "Screen", exact: true })).toContainText("1024 × 600 · 10 × 6 grid")
    await settings.getByRole("slider", { name: "Brightness" }).fill("60")
    await expect(display.locator("main.react-display")).toHaveCSS("filter", "brightness(0.6)")
    await capture(display, info, "display-settings")
    // Unpair asks first (ADR-029); Cancel leaves the display paired.
    await settings.getByRole("button", { name: "Unpair…" }).click()
    const unpair = display.getByRole("alertdialog", { name: "Unpair Landing panel?" })
    await expect(unpair).toBeVisible()
    await unpair.getByRole("button", { name: "Cancel" }).click()
    await expect(unpair).toHaveCount(0)
    await expect(settings).toBeVisible()
    await settings.getByRole("button", { name: "Calibrate…" }).click()
    const calibration = display.getByRole("dialog", { name: "Check the edges" })
    await expect(calibration).toContainText("Measured 1024 × 600 · grid 12 × 7 · current 800 × 480")
    await capture(display, info, "display-calibration")
    // It refits the draft and the published pages, which the display shows at once (HAK-731).
    await calibration.getByRole("button", { name: "Use this screen" }).click()
    const screenSaved = display.getByRole("dialog", { name: "Screen saved" })
    await expect(screenSaved).toContainText("Your pages now fit 1024 × 600")
    await expect(settings.getByRole("region", { name: "Screen", exact: true })).toContainText("1024 × 600 · 12 × 7 grid")
    await screenSaved.getByRole("button", { name: "Done" }).click()
    await expect(screenSaved).toHaveCount(0)
    const calibrated = await send("GET", path + "/draft", 200) as { configuration: V1Configuration }
    expect(calibrated.configuration.profiles.landscape).toMatchObject({ widthCssPx: 1024, heightCssPx: 600 })

    await send("DELETE", path, 204)
    // Retired, the browser goes back to the pairing screen to be added again (HAK-406), its saved pages gone.
    await expect(display.getByRole("heading", { name: "Add this screen in Studio" })).toBeVisible({ timeout: 15_000 })
    await expect(display.getByText("Its display was retired in Studio", { exact: false })).toBeVisible()
    await capture(display, info, "display-retired")
    await display.reload()
    await expect(display.getByRole("heading", { name: "Add this screen in Studio" })).toBeVisible()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toHaveCount(0)
  } finally {
    await kiosk.close()
  }
})
