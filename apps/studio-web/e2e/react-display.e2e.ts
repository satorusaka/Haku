import { expect, test, type Page, type TestInfo } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"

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
    const initial = await page.request.post(api + "/publications", { headers, data: { expectedVersion: 0, expectedRevisionId: null } })
    expect(initial.status()).toBe(201)
    const { id: previous } = await initial.json()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    const draft = (await (await page.request.get(api + "/draft")).json()) as { version: number; configuration: V1Configuration }
    const home = draft.configuration.pages[0]!
    const nextPage = { ...structuredClone(home), id: "status-page", name: "Status" }
    draft.configuration.pages.push(nextPage)
    draft.configuration.pageOrder.push(nextPage.id)
    const saved = await page.request.put(api + "/draft", { headers, data: { expectedVersion: draft.version, configuration: draft.configuration } })
    expect(saved.status()).toBe(200)
    const next = await page.request.post(api + "/publications", {
      headers, data: { expectedVersion: (await saved.json()).version, expectedRevisionId: previous },
    })
    expect(next.status()).toBe(201)
    await expect(display.getByRole("button", { name: "Next" })).toBeAttached()
    await display.keyboard.press("ArrowRight")
    await expect(display.getByRole("region", { name: "Status", exact: true })).toBeVisible()
    await display.keyboard.press("Home")
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect.poll(() => display.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
    await kiosk.setOffline(true)
    await display.reload()
    await expect(display.getByRole("region", { name: "Home", exact: true })).toBeVisible()
    await expect(display.getByRole("status")).toHaveText("Offline")
    await capture(display, info, "react-display-offline")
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
  const { id: connection } = await send("POST", "/integrations", 201, { name: "React fixture", kind: "home-assistant", endpoint, credential })
  const provider = `/integrations/${connection}`
  await expect.poll(async () => (await send("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await send("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture front light")
  await send("PUT", `/spaces/${space.id}/resources/${resource.id}`, 204)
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
    await capture(display, info, "react-display-light")
    await send("PUT", provider + "/write-policy", 200, { allowDeviceControl: false })
    await expect(power).toHaveCount(0)
    await expect(tile.getByText("Read-only", { exact: true })).toBeVisible()
    expect((await send("GET", path, 200)).activeRevisionId).toBe(revision.id)
  } finally {
    await kiosk.close()
  }
})

test("an installed read-only widget is added from the picker, published, and goes stale and recovers on the display", async ({ page, browser }, info) => {
  const endpoint = process.env.HAKU_E2E_TEMPERATURE_ENDPOINT
  test.skip(!endpoint, "The disposable thermometer needs a private IPv4 interface.")
  test.setTimeout(120_000)
  await openOwnerStudio(page)
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const thermometer = (state: { status?: number; temperature?: number }) =>
    page.request.put(`${origin}/__rehearsal/temperature`, { data: state })

  // Install the sample extension and connect its thermometer, as an Owner would through the API.
  const repository = "example-public/haku-sample-temperature"
  await send("POST", "/extensions/sources", 201, { url: `https://github.com/${repository}` })
  const release = await send("GET", `/extensions/catalog/release?repository=${repository}&version=1.0.0`, 200)
  const { repository: _, version, manifestDigest, githubId, commit } = release
  const { extension } = await send("POST", "/extensions/installed", 201, { repository, version, manifestDigest, githubId, commit })
  await thermometer({ status: 200, temperature: 21.5 })
  const { id: connection } = await send("POST", `/extensions/installed/${extension.id}/connections`, 201,
    { name: "Living room thermometer", endpoint, allowPrivateEndpoint: true })
  const provider = `/integrations/${connection}`
  let resource: { id: string } | undefined
  await expect.poll(async () => {
    resource = (await send("GET", provider + "/resources", 200)).items
      .find((item: { label: string; availability: string }) => item.label === "Living room temperature" && item.availability === "ready")
    return Boolean(resource)
  }, { timeout: 30_000 }).toBe(true)
  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  await send("PUT", `/spaces/${space.id}/resources/${resource!.id}`, 204)
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Climate panel" })
  const { pairingUrl } = await send("POST", `/displays/${id}/pairing-links`, 201)

  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  try {
    const display = await kiosk.newPage()
    await confirmPairing(display, pairingUrl)

    // Add, bind and publish it in the editor.
    await page.goto(`${origin}/studio/displays/${id}?tab=pages`)
    await page.getByRole("link", { name: "Open editor" }).click()
    await page.getByRole("button", { name: "Add widget", exact: true }).first().click()
    const picker = page.getByRole("dialog", { name: "Add widgets" })
    await picker.getByRole("button", { name: /^Sensors/ }).click()
    await picker.getByRole("checkbox", { name: /^Temperature / }).click()
    await picker.getByRole("button", { name: "Add widget", exact: true }).click()
    await page.locator(".react-flow__node-widget").filter({ hasText: "Temperature" }).first().click()
    const inspector = page.getByRole("complementary", { name: "Widget inspector" })
    await inspector.getByRole("combobox", { name: "Resource" }).click()
    await page.getByRole("option", { name: "Living room temperature" }).click()
    await capture(page, info, "editor-temperature")
    await page.getByRole("button", { name: /^Review & publish/ }).click()
    const review = page.getByRole("dialog", { name: "Review and publish Climate panel" })
    await review.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(review).toHaveCount(0)

    // Live, then stale while the thermometer is down, then recovered with a new reading.
    const tile = display.getByRole("article", { name: "Temperature" })
    await expect(tile).toContainText("21.5°C")
    await expect(tile.getByRole("switch")).toHaveCount(0)
    await capture(display, info, "display-temperature-live")
    await thermometer({ status: 503 })
    await expect(tile.getByText("Stale", { exact: true })).toBeVisible({ timeout: 60_000 })
    await capture(display, info, "display-temperature-stale")
    await thermometer({ status: 200, temperature: 23 })
    await expect(tile).toContainText("23°C", { timeout: 60_000 })
    await expect(tile.getByText("Stale", { exact: true })).toHaveCount(0)
  } finally {
    await kiosk.close()
    await thermometer({ status: 200, temperature: 21.5 })
  }
})
