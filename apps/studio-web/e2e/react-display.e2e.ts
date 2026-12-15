import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { referenceProfile, type DisplayZoom, type V1Configuration } from "@haku/contracts"

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const insecure = process.env.HAKU_E2E_INSECURE_TLS === "1"
const headers = { Origin: origin }

test.skip(!origin || !session, "Use the disposable rehearsal.")

async function openOwnerStudio(page: Page) {
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
}

async function confirmPairing(page: Page, url: string) {
  await page.goto(url)
  const result = page.waitForResponse(response => response.url().endsWith("/api/v1/pairings/redeem"))
  await page.getByRole("button", { name: "Confirm pairing" }).click()
  expect((await result).status()).toBe(201)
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

  const { id: integration } = await request("POST", "/integrations", 201,
    { name: "Sensor fixture", kind: "home-assistant", endpoint, credential, allowDeviceControl: false })
  const provider = `/integrations/${integration}`
  await expect.poll(async () => (await request("GET", provider, 200)).status).toBe("ready")
  const { items: catalog } = await request("GET", "/widgets", 200)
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
  const { pairingUrl } = await request("POST", path + "/pairing-links", 201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const screen = await kiosk.newPage()
    await confirmPairing(screen, pairingUrl)
    const calibration = screen.getByRole("dialog", { name: "Check the edges" })
    await calibration.getByRole("button", { name: "Keep current size" }).click()
    await expect(calibration).toBeHidden()
    const temperature = screen.getByRole("article", { name: "Fixture temperature" })
    const doors = screen.getByRole("article", { name: "Fixture front door" })
    const compact = doors.and(screen.locator('[data-footprint="1x1"]'))
    const larger = doors.and(screen.locator('[data-footprint="2x1"], [data-footprint="2x2"]'))
    await expect(temperature.locator(".hd2-value")).toHaveText(["22.8°C", "22.8°C", "22.8°C"])
    await expect(compact.getByRole("img", { name: "Closed" })).toBeVisible()
    await expect(larger.locator(".hd2-text[data-role=title]")).toHaveText(["Closed", "Closed"])
    await expect(screen.getByRole("article", { name: "Fixture washer" }).first()).toContainText("Ready to start")

    await state("sensor.temperature", "23.92")
    await state("binary_sensor.front_door", "on")
    await expect(temperature.locator(".hd2-value")).toHaveText(["23.9°C", "23.9°C", "23.9°C"])
    await expect(larger.locator(".hd2-text[data-role=title]")).toHaveText(["Open", "Open"])
    await expect(doors.and(screen.locator("[data-lit]"))).toHaveCount(3)
    await expect(compact.getByRole("img", { name: "Open" })).toBeVisible()
    await capture(screen, info, "home-assistant-sensors-dark")

    const display = await request("GET", path + "/settings", 200)
    await request("PUT", path + "/settings", 200, {
      expectedVersion: display.version, settings: { ...display.settings, appearance: { ...display.settings.appearance, mode: "light" } },
    })
    await expect(doors.first().locator('xpath=ancestor::*[@data-haku-display-theme][1]')).toHaveAttribute("data-theme", "light")
    await capture(screen, info, "home-assistant-sensors-light")
    await state("binary_sensor.front_door", "unavailable")
    await expect(doors.and(screen.locator('[data-state="unavailable"]'))).toHaveCount(3)
    await expect(doors.and(screen.locator("[data-lit]"))).toHaveCount(0)
    await expect(doors.locator(".hd-light-status")).toHaveText(["No data", "No data", "No data"])
  } finally {
    await kiosk.close()
  }
})

async function expectNameLines(tile: Locator, label: string, lines: 1 | 2) {
  await expect(tile).toHaveAccessibleName(label)
  await expect(tile.locator('.hd2-text[data-role="label"]')).toHaveText(/^(On|Off)$/)
  await tile.page().evaluate(() => document.fonts.ready.then(() => undefined))
  const measured = await tile.locator('.hd2-surface').evaluate(element => {
    const surface = element as HTMLElement
    const name = surface.querySelector<HTMLElement>('.hd2-text[data-role="title"]')!
    const state = surface.querySelector<HTMLElement>('.hd2-text[data-role="label"]')!
    const block = getComputedStyle(name)
    return {
      height: name.offsetHeight, lineHeight: parseFloat(block.lineHeight),
      stateBelowName: state.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 0.1,
      target: [surface.offsetWidth, surface.offsetHeight],
    }
  })
  expect(Math.abs(measured.height - lines * measured.lineHeight)).toBeLessThan(1)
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
    { name: "Two-line names fixture", kind: "home-assistant", endpoint, credential, allowDeviceControl: true })
  const provider = `/integrations/${integration}`
  await expect.poll(async () => (await request("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await request("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture desk light")
  const { items: catalog } = await request("GET", "/widgets", 200)
  const switchId = catalog.find((item: { key: string }) => item.key === "haku.switch").id
  const iconSwitchId = catalog.find((item: { key: string }) => item.key === "haku.icon-switch").id
  const { items: spaces } = await request("GET", "/spaces", 200)
  const home = spaces.find((item: { name: string }) => item.name === "Home")

  const scenarios: { width: number; height: number; zooms: DisplayZoom[]; capsuleLines?: 1 }[] = [
    { width: 800, height: 480, zooms: [75, 100, 200] },
    { width: 240, height: 320, zooms: [75] },
    { width: 320, height: 236, zooms: [75], capsuleLines: 1 },
  ]
  const labels = ["Kitchen ceiling lights", "Front entrance pendant lights"]
  for (const { width, height, zooms, capsuleLines = 2 } of scenarios) {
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
    for (const item of pages) for (const [position, widget] of item.widgets.entries()) {
      const tile = page.locator(`.react-flow__node-widget[data-id="${widget.id}"]`).getByRole("article", { name: widget.settings.label })
      await expectNameLines(tile, widget.settings.label, position === 0 ? capsuleLines : 2)
    }

    await request("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
    const { pairingUrl } = await request("POST", path + "/pairing-links", 201)
    const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width, height } })
    try {
      const screen = await kiosk.newPage()
      await confirmPairing(screen, pairingUrl)
      const calibration = screen.getByRole("dialog", { name: "Check the edges" })
      await calibration.getByRole("button", { name: "Keep current size" }).click()
      await expect(calibration).toBeHidden()
      for (const [index, item] of pages.entries()) {
        if (index > 0) await screen.keyboard.press("ArrowRight")
        const region = screen.getByRole("region", { name: item.name, exact: true })
        for (const [position, label] of labels.entries()) {
          const tile = region.getByRole("article", { name: label })
          await expect(tile.getByRole("switch", { name: label })).toBeVisible()
          await expectNameLines(tile, label, position === 0 ? capsuleLines : 2)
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
  const issued = await page.request.post(api + "/pairing-links", { headers })
  expect(issued.status()).toBe(201)
  const { pairingUrl } = await issued.json()
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const display = await kiosk.newPage()
    await confirmPairing(display, pairingUrl)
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
    await display.getByRole("button", { name: "Keep current size" }).click()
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
    await expect(display.getByRole("status")).toHaveText("Offline")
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
    await expect(display.getByRole("heading", { name: "Pair this display" })).toBeVisible()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toHaveCount(0)
    await kiosk.setOffline(true)
    await display.reload()
    await expect(display.getByRole("heading", { name: "Haku is offline" })).toBeVisible()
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
  const { id: connection } = await send("POST", "/integrations", 201, { name: "React fixture", kind: "home-assistant", endpoint, credential, allowDeviceControl: false })
  const provider = `/integrations/${connection}`
  await expect.poll(async () => (await send("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await send("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture front light")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "React Light" })
  const path = `/displays/${id}`
  const { items: catalog } = await send("GET", "/widgets", 200)
  const light = catalog.find((item: { key: string }) => item.key === "haku.light")
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const instanceId = crypto.randomUUID()
  home.widgets.push({ id: instanceId, definitionId: light.id, settings: { label: "Kitchen light" }, bindings: { light: resource.id } })
  home.layouts.landscape!.placements.push({ instanceId, col: 0, row: 0, cols: 2, rows: 2 })
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  const revision = await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const { pairingUrl } = await send("POST", path + "/pairing-links", 201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const display = await kiosk.newPage()
    await confirmPairing(display, pairingUrl)
    const tile = display.getByRole("article", { name: "Kitchen light" })
    const power = tile.getByRole("switch", { name: "Kitchen light power" })
    await expect(tile.getByText("Read-only", { exact: true })).toBeVisible()
    await expect(power).toHaveCount(0)
    await send("PUT", provider + "/write-policy", 200, { allowDeviceControl: true })
    await expect(power).toBeEnabled()
    const first = await power.getAttribute("aria-checked")
    await power.click()
    await expect.poll(async () => {
      const snapshot = await kiosk.request.get(`${origin}/api/v1/runtime/snapshot?revisionId=${revision.id}`)
      return String((await snapshot.json()).widgets[0]?.inputs.light.value?.isOn)
    }).toBe(first === "true" ? "false" : "true")
    // Turned on, the dimmable light shows its brightness (ADR-024): 164 of 255 is 64%, with the level bar at 64%.
    if (first !== "true") {
      await expect(tile.locator(".hd2-value")).toHaveText("64%")
      await expect(tile.locator(".hd2-bar > span")).toHaveAttribute("style", /width: 64%/)
    } else await expect(power).toHaveText("Off")
    await capture(display, info, "react-display-light")
    await send("PUT", provider + "/write-policy", 200, { allowDeviceControl: false })
    await expect(power).toHaveCount(0)
    await expect(tile.getByText("Read-only", { exact: true })).toBeVisible()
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
    const card = page.getByRole("list", { name: "Extensions" }).getByRole("link", { name: "Sample temperature readout" })
    await expect(card).toBeVisible()
    await capture(page, info, "extensions-browse")
    await page.goto(detail + "?version=1.0.1")
    const failed = page.getByRole("alert").filter({ hasText: "This release failed Haku’s checks" })
    await expect(failed).toContainText(/temperature\.widget\.json doesn’t match the digest in its manifest: expected sha256:\w{4}…\w{4}, received sha256:\w{4}…\w{4}/)
    await expect(page.getByRole("button", { name: "Install 1.0.1" })).toBeDisabled()
    // The release list checks each manifest (K11): 2.0.0 needs Server 2, and 1.1.0 is the newest that runs here.
    await page.goto(detail + "?version=2.0.0")
    await expect(page.getByRole("alert").filter({ hasText: "Version 2.0.0 needs a newer Haku." }))
      .toContainText("It needs Haku Server 2; this server runs 1. 1.1.0 is the newest release that works on this server.")
    await expect(page.getByRole("button", { name: "Install 2.0.0" })).toBeDisabled()
    await expect(page.getByRole("button", { name: "Install 1.1.0 instead" })).toBeVisible()
    await page.getByRole("tab", { name: "Releases · 4" }).click()
    const releaseRows = page.getByRole("table", { name: "Releases" }).getByRole("row")
    await expect(releaseRows.filter({ hasText: "2.0.0" })).toContainText("Needs Server 2")
    await expect(releaseRows.filter({ hasText: "1.1.0" })).toContainText("Newest compatible")
    await page.getByRole("tab", { name: "Overview" }).click()

    // Install the recommended release (K7–K9). Its widget previews in the shared renderer.
    await page.getByRole("link", { name: "View the recommended release" }).click()
    await expect(page.getByRole("list", { name: "Widget previews" }).getByRole("article", { name: "Temperature" })).toBeVisible()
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
    await expect(connect.getByText(/Haku reached/)).toBeVisible()
    await capture(page, info, "extension-connect-tested")
    await connect.getByRole("button", { name: "Add integration" }).click()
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
    await page.goto(studio("extensions"))
    await page.getByRole("tab", { name: /^Installed/ }).click()
    await expect(page.getByRole("table", { name: "Installed extensions" })).toContainText("Sample temperature readout")
    await rehearsal("github", { available: true })

    // The integration reads as its extension and runs its code on the server.
    await page.goto(studio(`integrations/${connection}`))
    await expect(page.locator("header").getByText("Extension", { exact: true })).toBeVisible()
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
    const { pairingUrl } = await send("POST", `/displays/${id}/pairing-links`, 201)

    const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
    try {
      const display = await kiosk.newPage()
      await confirmPairing(display, pairingUrl)

      // Add, bind and publish it in the editor.
      await page.goto(studio(`displays/${id}?tab=pages`))
      await page.getByRole("link", { name: "Open editor" }).click()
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
      await expect(tile.getByText("Stale", { exact: true })).toBeVisible({ timeout: 100_000 })
      await capture(display, info, "display-temperature-stale")
      await rehearsal("temperature", { status: 200, temperature: 23 })
      await expect(tile).toContainText("23°C", { timeout: 60_000 })
      await expect(tile.getByText("Stale", { exact: true })).toHaveCount(0)

      // Update to the latest release (K29, K30): Haku moves the published widget to the new release and keeps its binding.
      await page.goto(studio("extensions?tab=installed"))
      const installedTable = page.getByRole("table", { name: "Installed extensions" })
      await expect(installedTable.getByText("Update 1.1.0", { exact: true })).toBeVisible()
      await expect(installedTable).toContainText("1 published display")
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

      // Roll back (K33), then removal is blocked while the display uses it (K34).
      await actions.click()
      await page.getByRole("menuitem", { name: "Roll back to 1.0.0" }).click()
      await page.getByRole("dialog", { name: "Roll back Sample temperature readout to 1.0.0?" }).getByRole("button", { name: "Roll back to 1.0.0" }).click()
      await expect(page.getByRole("status").filter({ hasText: "Sample temperature readout 1.0.0 is active again." })).toBeVisible()
      await expect(tile).toContainText("23°C", { timeout: 60_000 })
      await actions.click()
      await page.getByRole("menuitem", { name: "Remove" }).click()
      const removal = page.getByRole("dialog", { name: "Remove Sample temperature readout?" })
      await expect(removal.getByText("Can’t remove while a display uses it.")).toBeVisible()
      await expect(removal.getByRole("button", { name: "Remove", exact: true })).toBeDisabled()
      await capture(page, info, "extension-remove-blocked")
      await removal.getByRole("button", { name: "Cancel" }).click()
    } finally {
      await kiosk.close()
    }
  } finally {
    await rehearsal("github", { available: true })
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
  const { items: widgets } = await send("GET", "/widgets", 200)
  const builtIn = (key: string) => widgets.find((item: { key: string }) => item.key === key)
  for (const key of ["haku.clock", "haku.date", "haku.text"]) expect(builtIn(key)?.extension).toBeNull()
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Hall clock" })
  const path = `/displays/${id}`
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const add = (key: string, settings: Record<string, string>, col: number, cols: number) => {
    const instanceId = crypto.randomUUID()
    home.widgets.push({ id: instanceId, definitionId: builtIn(key).id, settings, bindings: {} })
    home.layouts.landscape!.placements.push({ instanceId, col, row: 0, cols, rows: 2 })
  }
  add("haku.clock", { label: "Hall clock", hourCycle: "h12" }, 0, 4)
  add("haku.date", { label: "Today" }, 4, 2)
  add("haku.text", { label: "Notice", title: "Bins tonight", body: "Green bin out by 8 pm." }, 6, 4)
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const { pairingUrl } = await send("POST", path + "/pairing-links", 201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 }, locale: "en-GB" })
  try {
    await kiosk.clock.setFixedTime(new Date("2026-11-21T21:41:00"))
    const display = await kiosk.newPage()
    await confirmPairing(display, pairingUrl)
    const clock = display.getByRole("article", { name: "Hall clock" })
    await expect(clock.locator("time.hd2-value")).toHaveText(/^9:41\s*pm$/i)
    await expect(clock).toContainText("Saturday 21 Nov")
    await expect(display.getByRole("article", { name: "Today" })).toContainText("Sat 21")
    await expect(display.getByRole("article", { name: "Notice" })).toContainText("Green bin out by 8 pm.")
    await expect(display.getByRole("article", { name: "Hall clock" }).getByRole("status")).toHaveCount(0)
    await capture(display, info, "display-clock-date-text")

    // The Owner Overview: the paired display counts as online, fleet health has samples, and the wall shows its live page.
    await expect.poll(async () => (await send("GET", "/owner/overview?range=24h", 200)).samples.length, { timeout: 20_000 }).toBeGreaterThan(0)
    const overview = await send("GET", "/owner/overview?range=24h", 200)
    expect(overview.current.displaysOnline).toBeGreaterThanOrEqual(1)
    const live = await send("GET", `/owner/displays/${id}/live`, 200)
    expect(live.snapshot.widgets.every((widget: { availableActions: unknown[] }) => widget.availableActions.length === 0)).toBe(true)
    await page.goto(`${origin}/studio/overview`)
    await expect(page.getByRole("group", { name: "Summary" })).toContainText("Displays online")
    const tile = page.getByRole("list", { name: "Display wall" }).getByRole("listitem").filter({ hasText: "Hall clock" })
    await expect(tile.locator("time.hd2-value")).toBeVisible()
    await expect(tile.getByText("Online", { exact: true })).toBeVisible()
    await capture(page, info, "overview-dashboard")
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
  const { items: widgets } = await send("GET", "/widgets", 200)
  const builtIn = (key: string) => widgets.find((item: { key: string }) => item.key === key).id
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Landing panel" })
  const path = `/displays/${id}`
  const { version, configuration } = await send("GET", path + "/draft", 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const clockId = crypto.randomUUID()
  home.widgets.push({ id: clockId, definitionId: builtIn("haku.clock"), settings: { label: "Clock", hourCycle: "h23" }, bindings: {} })
  home.layouts.landscape!.placements.push({ instanceId: clockId, col: 0, row: 0, cols: 4, rows: 2 })
  const noteId = crypto.randomUUID()
  const notes = { ...structuredClone(home), id: crypto.randomUUID(), name: "Notes",
    widgets: [{ id: noteId, definitionId: builtIn("haku.text"), settings: { label: "Note", title: "Hello", body: "Back Home soon." }, bindings: {} }],
    layouts: { landscape: { type: "grid" as const, placements: [{ instanceId: noteId, col: 0, row: 0, cols: 4, rows: 2 }] } } }
  configuration.pages.push(notes)
  configuration.pageOrder.push(notes.id)
  const saved = await send("PUT", path + "/draft", 200, { expectedVersion: version, configuration })
  await send("POST", path + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })
  const { pairingUrl } = await send("POST", path + "/pairing-links", 201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 1024, height: 600 } })
  try {
    // A short idle return, as an installer might set on this device.
    await kiosk.addInitScript(([key]) => localStorage.setItem(key!, "15"), [`haku-idle-return:${id}`])
    const display = await kiosk.newPage()
    await confirmPairing(display, pairingUrl)
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect(display.getByRole("status").filter({ hasText: "Screen size changed 1024 × 600 vs 800 × 480" })).toBeVisible()
    await capture(display, info, "display-screen-mismatch")
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Notes", exact: true })).toBeVisible()
    await expect(display.getByRole("status").filter({ hasText: /^Returning to Home 0:\d\d$/ })).toBeVisible({ timeout: 15_000 })
    await capture(display, info, "display-idle-return")
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible({ timeout: 15_000 })

    // The settings page (ADR-029) and calibration (R15): fill this 1024 × 600 screen instead of the 800 × 480 profile.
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
    await expect(calibration).toContainText("Profile 800 × 480 · 10 × 6 · measured 1024 × 600")
    await capture(display, info, "display-calibration")
    await calibration.getByRole("button", { name: "Use this size" }).click()
    await expect(calibration).toHaveCount(0)
    const viewport = (await display.locator(".react-display-viewport").boundingBox())!
    expect(Math.round(viewport.width)).toBe(1000)
    expect(Math.round(viewport.height)).toBe(600)

    await send("DELETE", path, 204)
    await expect(display.getByRole("heading", { name: "This display was retired" })).toBeVisible({ timeout: 15_000 })
    await expect(display.getByText("The Owner retired Landing panel in Studio", { exact: false })).toBeVisible()
    await capture(display, info, "display-retired")
    // The retired display keeps saying so after a reload; its saved pages are gone.
    await display.reload()
    await expect(display.getByRole("heading", { name: "This display was retired" })).toBeVisible()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toHaveCount(0)
  } finally {
    await kiosk.close()
  }
})
