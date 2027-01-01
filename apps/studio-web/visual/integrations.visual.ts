import { readFileSync } from "node:fs"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { homeAssistantId, integrationProviders } from "./integration-providers"

/** What the Owner can choose. Its address and token are asked for when connecting. */
const homeAssistantSettings = (JSON.parse(readFileSync(new URL("../../../extensions/home-assistant/haku-extension.json", import.meta.url), "utf8")) as {
  connection: { settings: { key: string }[] }
}).connection.settings.filter(({ key }) => key !== "url" && key !== "token")

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: false }
const home = { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Home", archived: false }
const lastGoodAt = "2026-11-24T14:22:00Z"
const incumbent = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10"
const weather = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e11"
const cabin = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e12"
const garage = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e13"
const storage = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e14"
const buses = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e16"
const nasFingerprint = Array.from({ length: 32 }, (_, index) => (index * 7 % 256).toString(16).toUpperCase().padStart(2, "0")).join(":")
const resourceId = "b4ffb968-75ff-40f1-ad0f-621984ef9001"

async function mockIntegrations(page: Page) {
  const active = { id: incumbent, name: "Home Assistant · Home", kind: "extension", extensionId: homeAssistantId as string | null, enabled: true, status: "ready", allowDeviceControl: false, lastGoodAt }
  const list = [
    active,
    { ...active, id: cabin, name: "Home Assistant · Cabin", status: "offline" },
    { ...active, id: weather, name: "Weather station", extensionId: null },
    { ...active, id: garage, name: "Garage sensors", extensionId: null, status: "incompatible" },
    { ...active, id: storage, name: "Storage metrics", extensionId: null, enabled: false, status: "disabled" },
  ]
  // Reachable by its address only, so the list baselines stay as they are.
  const hidden = [{ ...active, id: buses, name: "Bus arrivals", extensionId: null }]
  const power = { id: resourceId, integrationId: incumbent, label: "Front light", capabilities: ["light.power.v1"], availability: "ready", allowDeviceControl: false,
    enabled: true, disabledAt: null, publishedWidgetCount: 1 }
  const porch = { ...power, id: "b4ffb968-75ff-40f1-ad0f-621984ef9003", label: "Porch light", enabled: false,
    disabledAt: lastGoodAt, publishedWidgetCount: 0 }
  const weatherResources = [{ ...power, id: "b4ffb968-75ff-40f1-ad0f-621984ef9002", integrationId: weather,
    label: "Outdoor temperature", capabilities: ["sensor.number.v1"], availability: "stale", publishedWidgetCount: 0 }]
  // A climate unit and two of its parts (ADR-036), listed out of order as the server pages them.
  const aircon = { ...power, id: "b4ffb968-75ff-40f1-ad0f-621984ef9010", label: "Bedroom AC", capabilities: ["climate.control.v1"], publishedWidgetCount: 0 }
  const parts = [
    { ...aircon, id: "b4ffb968-75ff-40f1-ad0f-621984ef9011", label: "Bedroom AC · Fan mode", capabilities: ["control.mode.v1"], partOf: aircon.id },
    aircon,
    { ...aircon, id: "b4ffb968-75ff-40f1-ad0f-621984ef9012", label: "Bedroom AC · Target temperature", capabilities: ["control.number.v1"], partOf: aircon.id },
  ]
  // A module running on the Haku server (HAK-207): counters, refusals by host and its recent log lines.
  const runtime = {
    running: true, location: { asked: "precise", approximate: false }, module: "satorusaka.sgbus", oauth: null as Record<string, unknown> | null,
    trustedCertificates: [] as { origin: string; fingerprint: string }[],
    untrustedCertificates: [{ origin: "https://192.168.1.40:5001", fingerprint: nasFingerprint, at: "2026-12-15T00:40:02Z" }], startedAt: "2026-12-15T00:05:12Z", lastRefreshAt: "2026-12-15T00:41:30Z",
    calls: { catalog: 1, refresh: 146, invoke: 0, message: 0 }, failedCalls: 2, budgetHits: 0, requests: 149, refused: 3,
    refusedBy: { "tracker.example.net": 3 }, bytesIn: 1_843_200, openConnections: 0, droppedMessages: 0,
    usage: { memoryBytes: 19_922_944, engineBytes: 4_194_304, cpuPercent: 0.4 }, restarts: 2,
    logs: [
      { at: "2026-12-15T00:05:13Z", level: "info", message: "Listed 20 stops near home" },
      { at: "2026-12-15T00:21:04Z", level: "warn", message: "Analytics beacon refused: tracker.example.net is not a declared host" },
      { at: "2026-12-15T00:33:47Z", level: "error", message: "refresh: DataMall answered 503 Service Unavailable" },
      { at: "2026-12-15T00:34:02Z", level: "error", message: "refresh: DataMall answered 503 Service Unavailable" },
      { at: "2026-12-15T00:41:30Z", level: "info", message: "Stop 59009: 6 services" },
    ],
  }
  const state = { unavailable: false, runtime: runtime as Record<string, unknown>, installed: [] as unknown[], tests: [] as Record<string, unknown>[], addressTests: [] as Record<string, unknown>[], testRequests: 0, addRequests: 0, parts: false, updates: [] as Record<string, unknown>[], signIns: [] as Record<string, unknown>[],
    signIn: null as Record<string, unknown> | null, access: null as Record<string, unknown> | null, deviceStarts: 0 }
  // Cabin signed in with Home Assistant; Home uses a long-lived access token.
  const signedIn: Record<string, boolean> = { [incumbent]: false, [cabin]: true }
  const endpoints: Record<string, string> = { [incumbent]: "http://192.168.1.20:8123", [cabin]: "https://cabin.example", [weather]: "haku-runtime://example.weather",
    [garage]: "haku-runtime://example.garage", [storage]: "haku-runtime://example.metrics",
    [buses]: "haku-runtime://satorusaka.sgbus" }
  const paged = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const method = route.request().method()
    const ok = (json: unknown, status = 200) => route.fulfill({ json, status })
    const failure = (status: number, code: string) => route.fulfill({
      status, contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: "Request failed", status, code, requestId: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e99" }),
    })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: owner, oidcAvailable: false, oidcOnly: false })
    if (path === "/spaces") return ok(paged([home]))
    if (path === "/extensions/installed") return ok(paged(state.installed))
    if (path === "/integration-providers") {
      return ok(integrationProviders(state.installed, list.filter(item => item.extensionId === homeAssistantId).length, homeAssistantSettings))
    }
    if (path === "/integrations/test") {
      state.tests.push(route.request().postDataJSON())
      if (String(state.tests.at(-1)?.endpoint).startsWith("haku-runtime://")) return ok({ result: "ready", capabilities: ["example.bus.arrivals.v1"] })
      state.testRequests++
      return ok({ result: state.testRequests === 1 ? "unreachable" : "ready", capabilities: ["sensor.number.v1"] })
    }
    if (path === "/integrations/address-test") {
      const body = route.request().postDataJSON()
      state.addressTests.push(body)
      return ok(String(body.endpoint).includes("offline") ? { result: "unreachable", message: "Nothing answered at this address." }
        : body.extensionId === homeAssistantId ? { result: "reachable", address: new URL(body.endpoint).host, detail: "Home Assistant 2026.12.1" }
          : { result: "reachable", address: new URL(body.endpoint).host })
    }
    const homeAssistantLogin = (endpoint: string) => {
      const login = new URL("/auth/authorize", endpoint)
      login.search = new URLSearchParams({ response_type: "code", client_id: "https://haku.example/", redirect_uri: "https://haku.example/api/v1/integrations/sign-in/callback", state: "s" }).toString()
      return ok({ authorizeUrl: login.href })
    }
    if (path === "/integrations/sign-in") {
      const { extensionId, ...body } = route.request().postDataJSON()
      expect(extensionId).toBe(homeAssistantId)
      state.signIns.push(body)
      return homeAssistantLogin(body.endpoint)
    }
    if (path === "/integrations" && method === "POST") {
      const body = route.request().postDataJSON()
      state.tests.push(body)
      // Adding tests first: the first Home Assistant added is unreachable, the next one passes.
      if (!String(body.endpoint).startsWith("haku-runtime://") && ++state.addRequests === 1) {
        return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Unprocessable Content",
          status: 422, code: "INTEGRATION_TEST_FAILED", testResult: "unreachable", requestId: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e99" }) })
      }
      const added = { ...active, id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e15", name: body.name ?? "Home Assistant · Lake", extensionId: body.extensionId ?? null }
      list.push(added)
      return ok(added, 201)
    }
    if (path === "/integrations") return state.unavailable ? failure(500, "INTERNAL") : ok(paged(list))
    const item = [...list, ...hidden].find(row => path.startsWith(`/integrations/${row.id}`))
    if (!item) return failure(404, "NOT_FOUND")
    if (path.endsWith("/connection")) {
      return ok({ id: item.id, name: item.name, kind: item.kind, endpoint: endpoints[item.id],
        ...item.extensionId === homeAssistantId ? { signedIn: signedIn[item.id] ?? false } : {} })
    }
    if (path === `/integrations/${item.id}` && method === "PUT") {
      const body = route.request().postDataJSON()
      state.updates.push(body)
      if (body.endpoint !== endpoints[item.id] && !body.credential) return failure(409, "INTEGRATION_CREDENTIAL_REQUIRED")
      if (body.credential === "other-account-token") return failure(409, "PROVIDER_CHANGED")
      item.name = body.name
      endpoints[item.id] = body.endpoint
      return ok({ ...item, status: body.credential ? "connecting" : item.status })
    }
    if (path.endsWith("/replacement")) {
      const front = { id: resourceId, label: "Front light", needs: ["light.power.v1"], widgetCount: 1, householdDefault: false, match: null }
      return ok(item.id === incumbent ? { resources: [front], candidates: [],
        displays: [{ id: "67cadc45-e21b-4288-bec2-5b00b3a32d21", name: "Hallway clock", published: true, unpublishedEdits: false, widgets: [[resourceId]] }], photoDisplays: 0 }
        : { resources: [], candidates: [], displays: [], photoDisplays: 0 })
    }
    if (path.endsWith("/runtime/certificates")) {
      const { origin, fingerprint } = route.request().postDataJSON()
      const current = state.runtime as typeof runtime
      const trusted = current.trustedCertificates.filter(entry => entry.origin !== origin).concat(fingerprint ? [{ origin, fingerprint }] : [])
      state.runtime = { ...current, trustedCertificates: trusted, untrustedCertificates: current.untrustedCertificates.filter(entry => entry.origin !== origin) }
      return ok({ items: trusted })
    }
    if (path.endsWith("/sign-in")) {
      if (item.extensionId === homeAssistantId) {
        if (method === "GET") return ok({ signIn: { strategy: "oauth", provider: "Home Assistant", host: "cabin.example", scopes: [], redirectUri: null, signedIn: signedIn[item.id] ?? false, problem: null, revocable: false, device: null } })
        const body = route.request().postDataJSON()
        state.signIns.push({ ...body, integrationId: item.id, allowDeviceControl: item.allowDeviceControl })
        return homeAssistantLogin(body.endpoint)
      }
      if (method === "GET") return ok({ signIn: state.signIn })
      if (method === "DELETE") {
        state.signIn = { ...state.signIn, signedIn: false, device: null }
        return route.fulfill({ status: 204 })
      }
      if (state.signIn?.strategy === "device") {
        state.deviceStarts++
        const device = { userCode: state.deviceStarts === 1 ? "WDJB-MJHT" : "KQPL-RTZV", verificationUri: "https://www.google.com/device", verificationUriComplete: null,
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), status: "waiting", problem: null }
        state.signIn = { ...state.signIn, device }
        return ok({ device })
      }
      return ok({ authorizeUrl: "https://provider.invalid/authorize?response_type=code&client_id=client-one&state=s" })
    }
    if (path.endsWith("/access")) return state.access ? ok(state.access) : ok({ publisher: null, approvedVersion: null, approvedAt: null, items: [] })
    if (path.endsWith("/runtime/location")) {
      const location = { asked: "precise", approximate: route.request().postDataJSON().approximate }
      state.runtime = { ...state.runtime, location }
      return ok(location)
    }
    if (path.endsWith("/runtime")) return endpoints[item.id]?.startsWith("haku-runtime://") ? ok(state.runtime) : failure(404, "NOT_FOUND")
    if (path.endsWith("/resources")) return ok(paged(item.id === incumbent ? [power, porch, ...state.parts ? parts : []] : item.id === weather ? weatherResources : []))
    if (path.endsWith("/write-impact")) return ok(paged([{
      id: "67cadc45-e21b-4288-bec2-5b00b3a32d21", displayName: "Hallway clock", spaceName: "Home",
      controls: [{ instanceId: "0ebdd035-68ca-4d3b-b5b0-9395aabc0134", inputKey: "light", resourceId,
        resourceLabel: "Front light", action: "setPower" }],
    }]))
    return ok(item)
  })
  return state
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`live Integrations list, detail and resources in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockIntegrations(page)
    await page.goto("integrations")
    const list = page.getByRole("table", { name: "Integrations", exact: true })
    await expect(list.getByRole("row").nth(1)).toContainText("Garage sensors")
    if (info.project.name === "desktop-1440") await expect(list.getByText("Hallway clock")).toBeVisible()
    await expect(page).toHaveScreenshot(`I1-${theme}.png`, { scale: "css" })
    await page.getByRole("link", { name: "Home Assistant · Home" }).click()
    await expect(page.getByRole("heading", { name: "Home Assistant · Home", level: 1 })).toBeFocused()
    await expect(page.getByRole("region", { name: "Used on" }).getByRole("link", { name: "Hallway clock 1 widget" })).toBeVisible()
    await expect(page).toHaveScreenshot(`I6-${theme}.png`, { scale: "css" })
    await page.getByRole("switch", { name: "Device control" }).click()
    const confirmation = page.getByRole("dialog", { name: "Allow device control for Home Assistant · Home?" })
    await expect(confirmation.getByText("Hallway clock", { exact: false })).toBeVisible()
    await expect(page).toHaveScreenshot(`I15-${theme}.png`, { scale: "css" })
    await confirmation.getByRole("button", { name: "Cancel" }).click()
    await expect(page.getByRole("switch", { name: "Device control" })).toBeFocused()
    await page.getByRole("button", { name: "Lights" }).click()
    const catalog = page.getByRole("table", { name: "Resources", exact: true })
    await expect(catalog.getByText("Front light", { exact: true })).toBeVisible()
    await expect(catalog.getByRole("switch", { name: "Enable Front light" })).toBeChecked()
    await expect(catalog.getByRole("switch", { name: "Enable Porch light" })).not.toBeChecked()
    if (info.project.name !== "phone-390") await expect(catalog.getByText("1 widget", { exact: true })).toBeVisible()
    await expect(page).toHaveScreenshot(`I7-${theme}.png`, { scale: "css" })
  })
}

test("device parts sit under their device by their own name (ADR-036)", async ({ page }) => {
  const state = await mockIntegrations(page)
  state.parts = true
  await page.goto(`integrations/${incumbent}?tab=resources`)
  // The kinds scroll sideways only.
  await expect(page.getByRole("group", { name: "Kind" })).toHaveCSS("overflow-y", "hidden")
  const catalog = page.getByRole("table", { name: "Resources", exact: true })
  const rows = catalog.getByRole("row")
  await expect(rows.filter({ hasText: "Fan mode" })).toHaveAttribute("data-part", "true")
  const names = await rows.evaluateAll(items => items.map(item => item.querySelector("td:not([colspan])")?.childNodes ?? []).map(nodes => [...nodes].find(node => node.nodeType === 3)?.textContent ?? ""))
  expect(names.filter(Boolean)).toEqual(["Front light", "Porch light", "Bedroom AC", "Fan mode", "Target temperature"])
  await expect(catalog.getByRole("switch", { name: "Enable Bedroom AC · Fan mode" })).toBeChecked()
  await expect(page).toHaveScreenshot("I7-parts.png", { scale: "css" })
})

test("integration filters use the URL and list errors can retry", async ({ page }) => {
  const state = await mockIntegrations(page)
  state.unavailable = true
  await page.goto("integrations")
  await expect(page.getByRole("heading", { name: "Couldn’t load integrations" })).toBeVisible()
  state.unavailable = false
  await page.getByRole("button", { name: "Try again" }).click()
  const list = page.getByRole("table", { name: "Integrations", exact: true })
  await expect(list.getByText("Home Assistant · Home", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Filter by status" }).click()
  await page.getByRole("menuitemradio", { name: "Offline" }).click()
  await expect(page).toHaveURL(/status=offline/)
  await expect(list.getByText("Home Assistant · Home", { exact: true })).toHaveCount(0)
  await page.getByRole("searchbox", { name: "Search integrations" }).fill("unknown")
  await expect(page).toHaveURL(/q=unknown/)
  await expect(page.getByRole("heading", { name: "No integrations match your filters" })).toBeVisible()
  await page.getByRole("button", { name: "Clear filters" }).click()
  await expect(list.getByText("Home Assistant · Home", { exact: true })).toBeVisible()
})

test("adding Home Assistant with a token tests it in one step and only stops when the test fails", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  await page.goto("integrations/new")
  await page.getByRole("button", { name: "Add another Home Assistant" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect Home Assistant" })
  const endpoint = dialog.getByRole("textbox", { name: "Address" })
  await endpoint.fill("wss://lake.example")
  await dialog.getByRole("button", { name: "Use an access token instead" }).click()
  await dialog.getByLabel("Long-lived access token").fill("fixture-credential")
  const add = dialog.getByRole("button", { name: "Connect", exact: true })
  await add.click()
  await expect(dialog.getByText("Enter an address that starts with http:// or https://.")).toBeVisible()
  expect(state.addRequests).toBe(0)
  await endpoint.fill("https://lake.example")
  await dialog.getByRole("button", { name: "Test Address" }).click()
  await expect(dialog.getByText("Haku reached Home Assistant 2026.12.1 at lake.example.")).toBeVisible()
  await add.click()
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t reach Home Assistant")
  await add.click()
  const success = page.getByRole("dialog", { name: "Integration added" })
  await expect(success.getByText("Home Assistant · Lake is available in Integrations.")).toBeVisible()
  await expect(success.getByRole("link", { name: "Open integration" })).toHaveAttribute("href", /integrations\/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e15$/)
  await capture(page, info, "K13b-integration-added")
  await expect(success.getByRole("button", { name: "Close", exact: true })).toBeFocused()
  await success.getByRole("button", { name: "Close", exact: true }).click()
  await expect(page.getByRole("button", { name: "Add another Home Assistant" })).toBeFocused()
  expect(state.addRequests).toBe(2)
  expect(state.tests.at(-1)).not.toHaveProperty("name")
})

test("a Home Assistant address can be tested before the token, and the name can stay empty", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  await page.goto("integrations/new")
  await page.getByRole("button", { name: "Add another Home Assistant" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect Home Assistant" })
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://offline.example")
  await dialog.getByRole("button", { name: "Test Address" }).click()
  await expect(dialog.getByText("Nothing answered at this address.")).toBeVisible()
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://homeassistant.local:8123")
  await dialog.getByRole("button", { name: "Test Address" }).click()
  await expect(dialog.getByText("Haku reached Home Assistant 2026.12.1 at homeassistant.local:8123.")).toBeVisible()
  expect(state.addressTests.at(-1)).toEqual({ extensionId: homeAssistantId, endpoint: "https://homeassistant.local:8123" })
  await capture(page, info, "K13a-home-assistant-address-test")
})

test("Home Assistant connections can be renamed and moved to a new address", async ({ page }) => {
  const state = await mockIntegrations(page)
  await page.goto(`integrations/${incumbent}`)
  await expect(page.getByText("http://192.168.1.20:8123")).toBeVisible()
  const edit = page.getByRole("button", { name: "Edit connection" })
  await edit.click()
  const dialog = page.getByRole("dialog", { name: "Edit connection" })
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Home Assistant · Home")
  await expect(dialog.getByRole("textbox", { name: "Address" })).toHaveValue("http://192.168.1.20:8123")

  // A name-only change keeps the saved token.
  await dialog.getByLabel("Name", { exact: true }).fill("Home Assistant · Flat")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: "Connection renamed." })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Home Assistant · Flat" })).toBeVisible()
  expect(state.updates.at(-1)).toEqual({ kind: "extension", name: "Home Assistant · Flat", endpoint: "http://192.168.1.20:8123" })
  await expect(edit).toBeFocused()

  // A new address needs the token again, and must reach the same Home Assistant.
  await edit.click()
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://ha.flat.example")
  await expect(dialog.getByText("Haku never sends a saved token to a different address")).toBeVisible()
  const save = dialog.getByRole("button", { name: "Test and save" })
  await save.click()
  await expect(dialog.getByText("Enter the token again to use a new address.")).toBeVisible()
  expect(state.updates).toHaveLength(1)
  await dialog.getByLabel("Long-lived access token").fill("other-account-token")
  await save.click()
  await expect(dialog.getByRole("alert")).toContainText("reaches a different account or server")
  await dialog.getByLabel("Long-lived access token").fill("fixture-token")
  await save.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: "Connection updated. Haku is reconnecting." })).toBeVisible()
  expect(state.updates.at(-1)).toEqual({ kind: "extension", name: "Home Assistant · Flat", endpoint: "https://ha.flat.example", credential: "fixture-token" })
  await expect(page.getByText("https://ha.flat.example")).toBeVisible()
  await page.getByRole("button", { name: "Integration actions" }).click()
  await expect(page.getByRole("menuitem", { name: "Rotate token" })).toBeVisible()
})

test("Home Assistant signs in on its own login page by default, with a long-lived token as the fallback", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  // Plays the Owner's Home Assistant: the browser leaves Studio for its login page.
  const logins: string[] = []
  await page.route("https://homeassistant.local:8123/**", route => {
    logins.push(route.request().url())
    return route.fulfill({ status: 200, contentType: "text/html", body: "<title>Login</title><p>Login</p>" })
  })
  await page.goto("integrations/new")
  await page.getByRole("button", { name: "Add another Home Assistant" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect Home Assistant" })
  await expect(dialog.getByLabel("Long-lived access token")).toHaveCount(0)
  await expect(dialog.getByText("You’ll sign in on your Home Assistant, then come back here.")).toBeVisible()
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://homeassistant.local:8123")
  await dialog.getByRole("button", { name: "Test Address" }).click()
  await expect(dialog.getByText("Haku reached Home Assistant 2026.12.1 at homeassistant.local:8123.")).toBeVisible()
  await capture(page, info, "K15a-home-assistant-sign-in")

  // The token stays one click away.
  await dialog.getByRole("button", { name: "Use an access token instead" }).click()
  await expect(dialog.getByLabel("Long-lived access token")).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Connect", exact: true })).toBeVisible()
  await capture(page, info, "K15b-home-assistant-token-fallback")
  await dialog.getByRole("button", { name: "Sign in with Home Assistant instead" }).click()

  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Home Assistant · Loft")
  await dialog.getByRole("button", { name: "Sign in with Home Assistant" }).click()
  await page.waitForURL(/homeassistant\.local:8123\/auth\/authorize/)
  expect(state.signIns.at(-1)).toEqual({ endpoint: "https://homeassistant.local:8123", name: "Home Assistant · Loft", allowDeviceControl: true })
  expect(new URL(logins[0] ?? "").searchParams.get("client_id")).toBe("https://haku.example/")

  // Back without a connection: the form reopens as it was, saying what happened.
  await page.goto("integrations/new?signIn=OAUTH_DENIED&providerError=access_denied")
  const back = page.getByRole("dialog", { name: "Connect Home Assistant" })
  await expect(back.getByRole("alert")).toContainText("Home Assistant didn’t sign you in (access_denied). Try again.")
  await expect(back.getByRole("textbox", { name: "Address" })).toHaveValue("https://homeassistant.local:8123")
  await expect(back.getByRole("textbox", { name: /^Name/ })).toHaveValue("Home Assistant · Loft")
  await expect(page).toHaveURL(/integrations\/new$/)
  await capture(page, info, "K15c-home-assistant-sign-in-denied")
})

test("a signed-in Home Assistant connection says so, and signs in again instead of rotating a token", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  await page.route(/^https:\/\/cabin\.example(:8123)?\/auth\//, route => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Login</title>" }))
  await page.goto(`integrations/${cabin}?signIn=signed-in`)
  await expect(page.getByText("Signed in with Home Assistant.", { exact: true })).toBeVisible()
  await expect(page.getByText("Signed in with Home Assistant", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Rotate token" })).toHaveCount(0)
  await capture(page, info, "K15d-home-assistant-signed-in")

  // Editing keeps the sign-in for a rename; a new address signs in again there.
  await page.getByRole("button", { name: "Edit connection" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit connection" })
  await expect(dialog.getByLabel("Long-lived access token")).toHaveCount(0)
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://cabin.example:8123")
  await expect(dialog.getByRole("button", { name: "Sign in with Home Assistant" })).toBeVisible()
  await capture(page, info, "K15e-home-assistant-edit-sign-in")
  await dialog.getByRole("button", { name: "Sign in with Home Assistant" }).click()
  await page.waitForURL(/cabin\.example:8123\/auth\/authorize/)
  expect(state.signIns.at(-1)).toEqual({ endpoint: "https://cabin.example:8123", name: "Home Assistant · Cabin", integrationId: cabin, allowDeviceControl: false })

  await page.goto(`integrations/${cabin}`)
  await page.getByRole("button", { name: "Integration actions" }).click()
  await page.getByRole("menuitem", { name: "Sign in again" }).click()
  await page.waitForURL(/cabin\.example\/auth\/authorize/)
  expect(state.signIns.at(-1)).toEqual({ endpoint: "https://cabin.example", name: "Home Assistant · Cabin", integrationId: cabin, allowDeviceControl: false })
})

/** Review screenshots for the owner, outside the baselines, when HAKU_REVIEW_SHOTS names a folder. */
async function capture(page: Page, info: TestInfo, name: string, fullPage = true) {
  const folder = process.env.HAKU_REVIEW_SHOTS
  if (!folder) return
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(400) // let switches and drawers finish moving
  await page.screenshot({ path: `${folder}/${name}-${info.project.name}.png`, fullPage })
}

test("a connection that runs extension code shows its status and recent log (HAK-207)", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  await page.goto(`integrations/${buses}`)
  const section = page.locator("main")
  await expect(section.getByText("Running", { exact: true })).toBeVisible()
  await expect(section.getByText("2 failed calls", { exact: true })).toBeVisible()
  await expect(section.getByText("tracker.example.net (3)")).toBeVisible()
  await expect(section.getByText("19 MB")).toBeVisible()
  await expect(section.getByRole("link", { name: "Download log" })).toHaveAttribute("href", `/api/v1/owner/logs?integrationId=${buses}`)
  await section.getByRole("button", { name: "Show log" }).click()
  const log = section.getByRole("list", { name: "Recent log, newest first" })
  await expect(log.getByRole("listitem")).toHaveCount(5)
  await expect(log.getByRole("listitem").first()).toContainText("Stop 59009: 6 services")
  await capture(page, info, "K9a-runtime-status")

  // The module asked for the exact location; the Owner gives it an approximate one instead.
  await expect(section.getByText("Precise", { exact: true })).toBeVisible()
  await section.getByRole("switch", { name: "Use approximate location" }).click()
  await expect(section.getByText("Approximate, about 1 km", { exact: true })).toBeVisible()
  await expect(section.getByRole("switch", { name: "Use approximate location" })).toBeChecked()
  await capture(page, info, "K9b-runtime-approximate-location")

  // A NAS on the home network uses a self-signed certificate: the Owner checks its fingerprint and trusts it.
  await expect(section.getByText("uses a certificate Haku can’t verify", { exact: false })).toBeVisible()
  await section.getByRole("button", { name: "Review certificate" }).click()
  const trust = page.getByRole("dialog", { name: "Trust 192.168.1.40:5001?" })
  await expect(trust.getByText(nasFingerprint)).toBeVisible()
  await capture(page, info, "K9c-trust-device-certificate")
  await trust.getByRole("button", { name: "Trust certificate" }).click()
  await expect(trust).toHaveCount(0)
  await expect(section.getByText(/^Trusted · SHA-256/)).toBeVisible()
  await expect(section.getByRole("button", { name: "Review certificate" })).toHaveCount(0)
  await section.getByRole("button", { name: "Remove trusted certificate for 192.168.1.40:5001" }).click()
  await expect(section.getByText("Device certificates")).toHaveCount(0)

  // Not running: the connection is offline or the runtime is turned off.
  state.runtime = { running: false, restarts: 0, location: { asked: "coarse", approximate: false }, trustedCertificates: [], oauth: null }
  await page.reload()
  await expect(section.getByText("Not running", { exact: true })).toBeVisible()
  await expect(section.getByRole("list", { name: "Recent log, newest first" })).toHaveCount(0)
  // What it logged before it stopped can still be downloaded.
  await expect(section.getByRole("link", { name: "Download log" })).toBeVisible()
})

// An installed extension that runs its code on the server (ADR-041) is listed beside the built-ins.
const busExtension = {
  id: "61e0b3a2-5c1d-4f7e-8a90-000000000061", packageKey: "example.bus", repository: "example-public/haku-bus-arrivals", origin: "own",
  githubId: "9002", activeVersion: "1.0.1", previousVersion: null, commit: "a".repeat(40), manifestDigest: "9".repeat(64),
  update: { policy: "automatic", override: null, outdated: false, blocked: null, checkedAt: lastGoodAt, problem: null, skipped: [], candidate: null, watchUntil: null, lastEvent: null },
  manifest: {
    formatVersion: 1, id: "example.bus", title: "Bus arrivals", description: "Next buses at the stops you choose, from LTA DataMall.", icon: "directions_bus", repository: "example-public/haku-bus-arrivals", version: "1.0.1",
    compatibility: { serverMajor: 1 }, widgets: [{ path: "arrivals.widget.json", sha256: "c".repeat(64) }],
    capabilities: [{ path: "capabilities/0.json", sha256: "b".repeat(64) }],
    connection: { household: true, settings: [{ key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 256 }] },
    runtime: {
      module: { path: "runtime/module.js", sha256: "e".repeat(64) }, refreshSeconds: 30,
      network: [{ host: "datamall2.mytransport.sg", purpose: "Bus arrival times" }], local: [],
      location: { precision: "precise", purpose: "To list the bus stops near you" },
      sendTo: { accountKey: ["datamall2.mytransport.sg"] }, storageBytes: 4 * 1024 * 1024, actions: false,
    },
  },
}

test("an extension that uses an account signs in with OAuth on its connection page (HAK-212, HAK-510)", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  const signIn = {
    strategy: "oauth", provider: "Spotify", host: "accounts.spotify.com", scopes: ["user-read-playback-state", "user-read-currently-playing"],
    redirectUri: "https://haku.local.example/api/v1/integrations/sign-in/callback", signedIn: false, problem: null, revocable: true, device: null,
  }
  state.signIn = signIn
  state.runtime = { ...state.runtime, untrustedCertificates: [] }
  await page.goto(`integrations/${buses}`)
  const section = page.getByRole("region", { name: "Account" })
  await expect(section.getByText("Not signed in", { exact: true })).toBeVisible()
  await expect(section.getByRole("textbox", { name: "Redirect URI" })).toHaveValue(signIn.redirectUri)
  await capture(page, info, "K11a-oauth-signed-out")

  // Sign in sends the Owner to the provider; Haku has the sign-in when they come back.
  await page.route("https://provider.invalid/**", route => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Spotify</title>" }))
  await section.getByRole("button", { name: "Sign in to Spotify" }).click()
  await expect(page).toHaveURL(/^https:\/\/provider\.invalid\/authorize\?/)
  await page.goBack()

  // The provider refused: the page says what to check, and the query is cleared.
  await page.goto(`integrations/${buses}?signIn=OAUTH_EXCHANGE_FAILED&providerError=invalid_client`)
  await expect(section.getByRole("alert")).toContainText("Spotify refused the sign-in (invalid_client). Check the client ID and secret")
  await expect(page).not.toHaveURL(/signIn=/)
  await capture(page, info, "K11b-oauth-refused")

  state.signIn = { ...signIn, signedIn: true }
  await page.goto(`integrations/${buses}?signIn=signed-in`)
  await expect(section.getByText("Signed in", { exact: true })).toBeVisible()
  await expect(section.getByRole("status").filter({ hasText: "Signed in to Spotify" })).toBeVisible()
  await capture(page, info, "K11c-oauth-signed-in")
  await section.getByRole("button", { name: "Revoke" }).click()
  await expect(section.getByText("Not signed in", { exact: true })).toBeVisible()
})

test("a device sign-in shows the code to enter on the provider's site (HAK-510)", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  state.signIn = {
    strategy: "device", provider: "Google", host: "oauth2.googleapis.com", scopes: ["calendar.readonly"],
    redirectUri: null, signedIn: false, problem: null, revocable: true, device: null,
  }
  state.runtime = { ...state.runtime, untrustedCertificates: [] }
  await page.goto(`integrations/${buses}`)
  const section = page.getByRole("region", { name: "Account" })
  await expect(section.getByRole("textbox", { name: "Redirect URI" })).toHaveCount(0)
  await section.getByRole("button", { name: "Sign in to Google" }).click()
  const dialog = page.getByRole("dialog", { name: "Sign in to Google" })
  await expect(dialog.getByLabel("Google code")).toHaveText("WDJB-MJHT")
  await expect(dialog.getByRole("link", { name: "Open Google" })).toHaveAttribute("href", "https://www.google.com/device")
  await capture(page, info, "K11d-device-code")

  // The code expires: a new one is a click away.
  state.signIn = { ...state.signIn, device: { ...(state.signIn!.device as object), status: "expired" } }
  await expect(dialog.getByText("The code expired")).toBeVisible()
  await capture(page, info, "K11e-device-code-expired")
  await dialog.getByRole("button", { name: "Get a new code" }).click()
  await expect(dialog.getByLabel("Google code")).toHaveText("KQPL-RTZV")

  // Haku keeps the sign-in once the Owner finishes on Google.
  state.signIn = { ...state.signIn, signedIn: true, device: { ...(state.signIn!.device as object), status: "signed-in" } }
  await expect(dialog.getByText("Signed in. The extension restarted with your Google account.")).toBeVisible()
  await capture(page, info, "K11f-device-code-signed-in")
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(section.getByText("Signed in", { exact: true })).toBeVisible()
})

test("a connection lists what the Owner approved for its code (HAK-511)", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  state.runtime = { ...state.runtime, untrustedCertificates: [] }
  state.access = {
    publisher: "satorusaka/haku-sg-bus-arrivals", approvedVersion: "2.4.2", approvedAt: "2026-12-21T09:00:00.000Z",
    items: [
      { kind: "host", text: "Connects to datamall2.mytransport.sg" },
      { kind: "location", text: "Uses the household’s exact location" },
      { kind: "secret", text: "Sends your LTA account key to datamall2.mytransport.sg" },
      { kind: "storage", text: "Stores up to 4096 KB" },
    ],
  }
  await page.goto(`integrations/${buses}`)
  const section = page.getByRole("region", { name: "Access" })
  await expect(section.getByText("Sends your LTA account key to datamall2.mytransport.sg")).toBeVisible()
  await expect(section.getByText("satorusaka/haku-sg-bus-arrivals")).toBeVisible()
  // Device control is there only when the connection has something to control (HAK-390).
  await expect(page.getByRole("region", { name: "Device control" }).getByText("Read-only")).toBeVisible()
  await expect(page.getByRole("tab", { name: "Settings" })).toHaveCount(0)
  await capture(page, info, "K11g-access")
})

test("an extension that runs on the server is added from Add integration, with no address or token", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  state.installed = [busExtension]
  await page.goto("integrations/new")
  const kinds = page.getByRole("list", { name: "Integrations to add" })
  // Every provider is the same card: what it is, what it does and how its connections are (HAK-517).
  const card = (title: string) => kinds.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) })
  await expect(card("Bus arrivals").getByText("Next buses at the stops you choose, from LTA DataMall.")).toBeVisible()
  await expect(card("Bus arrivals").getByText("Extension", { exact: true })).toBeVisible()
  // One of the two Home Assistants is offline, and a problem shows before the count.
  await expect(card("Home Assistant").getByText("Offline")).toBeVisible()
  await expect(page.getByRole("link", { name: "All extensions" })).toBeVisible()
  await capture(page, info, "K10a-add-integration-list")
  await kinds.getByRole("button", { name: "Connect Bus arrivals" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect Bus arrivals" })
  await expect(dialog.getByRole("textbox", { name: "Name (optional)" })).toHaveAttribute("placeholder", "Bus arrivals")
  await expect(dialog.getByLabel("Address")).toHaveCount(0)
  await expect(dialog.getByLabel("Long-lived access token")).toHaveCount(0)
  await expect(dialog.getByText("Allow device control")).toHaveCount(0)
  await dialog.getByLabel("LTA account key").fill("fixture-account-key")
  await capture(page, info, "K10b-connect-runtime-extension")
  await dialog.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Integration added" })).toBeVisible()
  expect(state.tests.at(-1)).toEqual({ kind: "extension", endpoint: "haku-runtime://example.bus",
    extensionId: busExtension.id, settings: { accountKey: "fixture-account-key" }, allowDeviceControl: false })
  expect(state.tests.at(-1)).not.toHaveProperty("credential")
})

test("a runtime connection reads as its extension and edits only its name and settings", async ({ page }) => {
  const state = await mockIntegrations(page)
  state.installed = [busExtension]
  await page.route(`**/api/v1/integrations/${buses}`, route => route.request().method() === "GET"
    ? route.fulfill({ json: { id: buses, name: "Bus arrivals", kind: "extension", enabled: true, status: "ready", allowDeviceControl: false,
      lastGoodAt, extensionId: busExtension.id } }) : route.fallback())
  await page.goto(`integrations/${buses}`)
  await expect(page.getByRole("heading", { name: "Bus arrivals", level: 1 })).toBeVisible()
  await expect(page.getByRole("region", { name: "About" }).getByText("Extension", { exact: true })).toBeVisible()
  await expect(page.getByText("haku-runtime://")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Rotate token" })).toHaveCount(0)
  await page.getByRole("button", { name: "Edit connection" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit connection" })
  await expect(dialog.getByLabel("Name")).toBeVisible()
  await expect(dialog.getByLabel("LTA account key")).toHaveCount(0)
  await expect(dialog.getByLabel("Address")).toHaveCount(0)
  await expect(dialog.getByLabel(/access token/)).toHaveCount(0)
})

test("extension settings ask for a choice, a number, a toggle and a testable address (HAK-233)", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  const nas = structuredClone(busExtension)
  Object.assign(nas, { id: "61e0b3a2-5c1d-4f7e-8a90-000000000062", packageKey: "example.nas" })
  Object.assign(nas.manifest, { id: "example.nas", title: "NAS stats", description: "Disk space and load from your NAS.", icon: "storage" })
  nas.manifest.connection = { household: false, settings: [
    { key: "address", label: "NAS address", type: "address", help: "The address you open the NAS at.", secret: false, required: true, maxLength: 256 },
    { key: "apiKey", label: "API key", secret: true, required: true, maxLength: 256 },
    { key: "units", label: "Disk units", type: "choice", options: [{ value: "si", label: "GB (1000)" }, { value: "iec", label: "GiB (1024)" }], default: "si", secret: false, required: true, maxLength: 256 },
    { key: "every", label: "Check every", type: "number", min: 15, max: 300, step: 15, unit: "seconds", default: 60, secret: false, required: true, maxLength: 256 },
    { key: "history", label: "Keep 24 hours of history", type: "toggle", default: true, secret: false, required: true, maxLength: 256 },
  ] } as typeof nas.manifest.connection
  Object.assign(nas.manifest.runtime, { network: [], location: undefined, sendTo: { apiKey: ["local:address"] },
    local: [{ setting: "address", protocols: ["https", "http"], ports: [], topics: [], purpose: "Reads disk and CPU use" }] })
  state.installed = [nas]
  const tested: unknown[] = []
  await page.route("**/api/v1/integrations/address-test", async route => {
    const body = route.request().postDataJSON() as { value: string }
    tested.push(body)
    const result = body.value.includes("nas.lan") ? { result: "reachable", address: "nas.lan:5001" }
      : body.value.includes("192.168.1.20") ? { result: "reachable", address: "192.168.1.20:5001", detail: "NAS stats 7.2" }
      : body.value.includes("proxy.lan") ? { result: "unreachable", message: "This address answered 502. Check that NAS stats is running." }
      : { result: "unreachable", message: "No answer from 192.168.1.99 within 4000 ms." }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) })
  })
  await page.goto("integrations/new")
  await page.getByRole("list", { name: "Integrations to add" }).getByRole("button", { name: "Connect NAS stats" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect NAS stats" })
  await expect(dialog.getByRole("spinbutton", { name: "Check every" })).toHaveValue("60")
  await expect(dialog.getByRole("switch")).toBeChecked()
  await expect(dialog.getByText("From 15 to 300.")).toBeVisible()
  await dialog.getByRole("textbox", { name: "NAS address" }).fill("192.168.1.99:5001")
  await dialog.getByRole("button", { name: "Test NAS address" }).click()
  await expect(dialog.getByText("No answer from 192.168.1.99 within 4000 ms.")).toBeVisible()
  // The module says what answers, so another service or a proxy with nothing behind it doesn't pass (HAK-719).
  await dialog.getByRole("textbox", { name: "NAS address" }).fill("https://proxy.lan")
  await dialog.getByRole("button", { name: "Test NAS address" }).click()
  await expect(dialog.getByText("This address answered 502. Check that NAS stats is running.")).toBeVisible()
  await capture(page, info, "K12a-address-wrong-service")
  await dialog.getByRole("textbox", { name: "NAS address" }).fill("192.168.1.20:5001")
  await dialog.getByRole("button", { name: "Test NAS address" }).click()
  await expect(dialog.getByText("Haku reached NAS stats 7.2 at 192.168.1.20:5001.")).toBeVisible()
  await capture(page, info, "K12a-address-service")
  await dialog.getByRole("textbox", { name: "NAS address" }).fill("https://nas.lan:5001")
  await dialog.getByRole("button", { name: "Test NAS address" }).click()
  await expect(dialog.getByText("Something answered at nas.lan:5001.")).toBeVisible()
  expect(tested.at(-1)).toEqual({ extensionId: nas.id, key: "address", value: "https://nas.lan:5001" })
  await dialog.getByLabel("API key").fill("fixture-api-key")
  await capture(page, info, "K12a-typed-settings")
  await dialog.getByRole("spinbutton", { name: "Check every" }).fill("70")
  await dialog.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(dialog.getByText("Check every goes in steps of 15.")).toBeVisible()
  await capture(page, info, "K12b-number-out-of-step")
  await dialog.getByRole("spinbutton", { name: "Check every" }).fill("90")
  await dialog.getByRole("switch").click()
  await dialog.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Integration added" })).toBeVisible()
  expect(state.tests.at(-1)).toMatchObject({ settings: { address: "https://nas.lan:5001", apiKey: "fixture-api-key", every: "90", history: "false" } })
})

// API key sign-in (HAK-540): the page that creates a key, a refusal at the field, and a key that stopped working.
test("an extension signs in with an API key, explains a refusal, and takes a new key later", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  const photos = structuredClone(busExtension)
  Object.assign(photos, { id: "61e0b3a2-5c1d-4f7e-8a90-000000000063", packageKey: "example.photos" })
  Object.assign(photos.manifest, { id: "example.photos", title: "Immich", description: "Your own photos.", icon: "photo_library" })
  photos.manifest.connection = { settings: [
    { key: "address", label: "Server address", type: "address", secret: false, required: true, maxLength: 256 },
    { key: "apiKey", label: "API key", secret: true, required: true, maxLength: 256 },
  ], apiKey: { setting: "apiKey", create: { setting: "address", path: "/user-settings?isOpen=api-keys" } } } as unknown as typeof photos.manifest.connection
  Object.assign(photos.manifest.runtime, { network: [], location: undefined, sendTo: { apiKey: ["local:address"] },
    local: [{ setting: "address", protocols: ["http", "https"], ports: [], topics: [], purpose: "Reads your photos" }] })
  state.installed = [photos]
  const id = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e17"
  const connection = { id, name: "Immich", kind: "extension", extensionId: photos.id, enabled: true, allowDeviceControl: false, lastGoodAt, status: "ready" as string, problem: undefined as string | undefined }
  const refused = (testMessage: string) => ({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Unprocessable Content",
    status: 422, code: "INTEGRATION_TEST_FAILED", testResult: "invalidCredentials", testMessage, requestId: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e99" }) })
  const good = "good-key"
  await page.route("**/api/v1/integrations", async route => {
    if (route.request().method() !== "POST") return route.fallback()
    const { settings } = route.request().postDataJSON()
    return settings.apiKey === good ? route.fulfill({ status: 201, json: connection }) : route.fulfill(refused("Turn on album.read and asset.view for this key."))
  })
  await page.route(`**/api/v1/integrations/${id}**`, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/connection")) return route.fulfill({ json: { id, name: "Immich", kind: "extension", endpoint: "haku-runtime://example.photos", settings: { address: { value: "192.168.1.20:2283" }, apiKey: { set: true } } } })
    if (path.endsWith("/settings")) {
      if (route.request().postDataJSON().settings.apiKey !== good) return route.fulfill(refused("Immich doesn’t know this key."))
      Object.assign(connection, { status: "ready", problem: undefined })
    }
    return route.fulfill({ json: connection })
  })
  await page.route(`**/api/v1/integrations/${id}/*`, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/resources")) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (path.endsWith("/replacement")) return route.fulfill({ json: { resources: [], candidates: [], displays: [], photoDisplays: 0 } })
    if (path.endsWith("/access")) return route.fulfill({ json: { publisher: null, approvedVersion: null, approvedAt: null, items: [] } })
    if (path.endsWith("/runtime")) return route.fulfill({ json: { running: false, restarts: 0, location: { asked: "none", approximate: false }, trustedCertificates: [] } })
    if (path.endsWith("/sign-in")) return route.fulfill({ json: { signIn: null } })
    return route.fallback()
  })

  await page.goto("integrations/new")
  await page.getByRole("list", { name: "Integrations to add" }).getByRole("button", { name: "Connect Immich" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect Immich" })
  const create = dialog.getByRole("link", { name: "Create a key in Immich" })
  await expect(create).toHaveCount(0)
  await expect(dialog.getByRole("link", { name: "Setup guide" })).toHaveAttribute("href", /^https:\/\/github\.com\/.+#set-it-up$/)
  await capture(page, info, "K14a-api-key-no-address")
  await dialog.getByRole("textbox", { name: "Server address" }).fill("192.168.1.20:2283")
  await expect(create).toHaveAttribute("href", "http://192.168.1.20:2283/user-settings?isOpen=api-keys")
  await dialog.getByLabel("API key").fill("narrow-key")
  await capture(page, info, "K14b-api-key-create-link")
  await dialog.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(dialog.getByText("Turn on album.read and asset.view for this key.")).toBeVisible()
  await expect(dialog.getByLabel("API key")).toBeFocused()
  await capture(page, info, "K14c-api-key-missing-permission")
  await dialog.getByLabel("API key").fill(good)
  await dialog.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Integration added" })).toBeVisible()

  Object.assign(connection, { status: "invalidCredentials", problem: "Immich doesn’t know this key." })
  await page.goto(`integrations/${id}`)
  const alert = page.getByRole("alert").filter({ hasText: "Immich refused the API key" })
  await expect(alert).toContainText("Immich doesn’t know this key.")
  await capture(page, info, "K14d-api-key-stopped-working")
  await page.goto(`integrations/${id}?tab=settings`)
  await expect(page.getByText("Not working")).toBeVisible()
  await capture(page, info, "K14e-api-key-settings")
  await page.getByRole("button", { name: "Replace key", exact: true }).click()
  const replace = page.getByRole("dialog", { name: "Replace key" })
  await expect(replace.getByRole("link", { name: "Create a key in Immich" })).toBeVisible()
  await replace.getByLabel("API key").fill("wrong-key")
  await replace.getByRole("button", { name: "Replace key" }).click()
  await expect(replace.getByText("Immich doesn’t know this key.")).toBeVisible()
  await capture(page, info, "K14f-api-key-replace")
  await replace.getByLabel("API key").fill(good)
  await replace.getByRole("button", { name: "Replace key" }).click()
  await expect(replace).toHaveCount(0)
  await expect(alert).toHaveCount(0)
})

// The Settings tab (doc 12, HAK-387): sections of settings, a location, and bus stops searched by the extension.
test("an extension's Settings tab adds bus stops from a search and saves without a reconnect", async ({ page }, info) => {
  const state = await mockIntegrations(page)
  const stopsExtension = structuredClone(busExtension)
  stopsExtension.manifest.connection = { household: true, settings: [
    { key: "accountKey", label: "Account key", section: "LTA DataMall", secret: true, required: true, maxLength: 256 },
    { key: "place", label: "Location", type: "location", section: "Location", secret: false, required: false, maxLength: 128 },
    { key: "stops", label: "Bus stops", type: "choices", maxItems: 30, placeholder: "Add a bus stop by name or code", secret: false, required: false, maxLength: 256 },
  ] } as unknown as typeof stopsExtension.manifest.connection
  state.installed = [stopsExtension]
  const stops = [
    { value: "59009", label: "Yishun Int", detail: "Yishun Ave 2", latitude: 1.4280, longitude: 103.8360 },
    { value: "59008", label: "Yishun Int", detail: "Yishun Ave 2 · alighting", latitude: 1.4282, longitude: 103.8358 },
    { value: "59011", label: "Opp Yishun Int", detail: "Yishun Ave 2", latitude: 1.4277, longitude: 103.8366 },
    { value: "59519", label: "Northpoint City", detail: "Yishun Ave 2", latitude: 1.4297, longitude: 103.8360 },
    { value: "59073", label: "Blk 846", detail: "Yishun Ring Rd", latitude: 1.4330, longitude: 103.8330 },
    { value: "83139", label: "Opp Blk 1", detail: "Joo Chiat Rd", latitude: 1.3100, longitude: 103.9000 },
  ]
  const saved: Record<string, string | null> = { place: '{"mode":"none"}', stops: null }
  const saves: Record<string, string>[] = []
  const searches: { query: string; settings: Record<string, string> }[] = []
  const metres = (stop: typeof stops[number], place: { latitude: number; longitude: number }) =>
    Math.round(Math.hypot((stop.latitude - place.latitude) * 111_000, (stop.longitude - place.longitude) * 111_000))
  const household = { version: 4, location: { label: "Home", latitude: 1.4296, longitude: 103.8354, timeZone: "Asia/Singapore" },
    timeZone: "Asia/Singapore", timeZoneSet: true, formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" }, pinSet: false }
  const placeOf = (value: string | null | undefined) => {
    const parsed = JSON.parse(value ?? '{"mode":"none"}')
    return parsed.mode === "custom" ? parsed : parsed.mode === "household" ? household.location : null
  }
  await page.route("**/api/v1/household", route => route.fulfill({ json: household }))
  await page.route(`**/api/v1/integrations/${buses}**`, async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const method = route.request().method()
    const summary = { id: buses, name: "Bus arrivals", kind: "extension", enabled: true, status: "ready", allowDeviceControl: false, lastGoodAt, extensionId: stopsExtension.id }
    if (path === `/integrations/${buses}` && method === "GET") return route.fulfill({ json: summary })
    if (path.endsWith("/connection")) return route.fulfill({ json: { id: buses, name: "Bus arrivals", kind: "extension", endpoint: "haku-runtime://example.bus",
      settings: { accountKey: { set: true }, place: { value: saved.place }, stops: { value: saved.stops } } } })
    if (path.endsWith("/resources")) {
      const listed = JSON.parse(saved.stops ?? "[]") as { value: string; label: string }[]
      return route.fulfill({ json: { items: listed.map((stop, order) => ({ id: `b4ffb968-75ff-40f1-ad0f-6219840${stop.value}`, integrationId: buses, key: stop.value,
        label: stop.label, capabilities: ["example.bus.arrivals.v1"], availability: "ready", allowDeviceControl: false, order, enabled: true, disabledAt: null,
        publishedWidgetCount: stop.value === "59009" ? 2 : stop.value === "59519" ? 1 : 0 })), nextCursor: null } })
    }
    if (path.endsWith("/settings") && method === "PUT") {
      const body = route.request().postDataJSON().settings as Record<string, string>
      saves.push(body)
      Object.assign(saved, Object.fromEntries(Object.entries(body).filter(([key]) => key !== "accountKey")))
      return route.fulfill({ json: summary })
    }
    if (path.endsWith("/settings/stops/options")) {
      const body = route.request().postDataJSON() as { query: string; settings: Record<string, string> }
      searches.push(body)
      const place = placeOf(body.settings.place ?? saved.place)
      const query = body.query.toLowerCase()
      const found = stops.filter(stop => !query || stop.value.startsWith(query) || stop.label.toLowerCase().includes(query))
      const options = place
        ? found.sort((a, b) => metres(a, place) - metres(b, place)).map(stop => ({ value: stop.value, label: stop.label, detail: stop.detail,
          meta: metres(stop, place) < 1000 ? `${metres(stop, place)} m` : `${(metres(stop, place) / 1000).toFixed(1)} km`, ...query ? {} : { group: "Nearest first" } }))
        : found.map(stop => ({ value: stop.value, label: stop.label, detail: stop.detail }))
      return route.fulfill({ json: { options } })
    }
    return route.fallback()
  })

  // Empty to start: the Resources tab points at Settings.
  await page.goto(`integrations/${buses}?tab=resources`)
  await expect(page.getByRole("heading", { name: "No bus stops yet" })).toBeVisible()
  await capture(page, info, "K14a-no-stops-yet")
  await page.getByRole("button", { name: "Open Settings" }).click()
  await expect(page).toHaveURL(/tab=settings/)
  await expect(page.getByText("Set", { exact: true })).toBeVisible()
  await expect(page.getByText("0 of 30")).toBeVisible()
  await capture(page, info, "K14b-settings-empty")

  // No location: search by name or code.
  const search = page.getByRole("combobox", { name: "Add a bus stop by name or code" })
  await search.fill("yishun int")
  await expect(page.getByRole("option", { name: /59009/ })).toBeVisible()
  await capture(page, info, "K14c-search-by-name")
  await page.getByRole("option", { name: /59009/ }).click()
  await expect(page.getByRole("list", { name: "Bus stops" }).getByText("Yishun Int")).toBeVisible()

  // A location sorts the search by distance, before it's saved.
  await page.getByRole("button", { name: "Change…" }).click()
  const location = page.getByRole("dialog", { name: "Location" })
  await location.getByRole("radio", { name: "Household location" }).click()
  await capture(page, info, "K14d-location-dialog")
  await location.getByRole("button", { name: "Done" }).click()
  await expect(page.getByText("Household", { exact: true })).toBeVisible()
  await search.fill("")
  await search.click()
  await expect(page.getByText("Nearest first")).toBeVisible()
  expect(searches.at(-1)?.settings).toMatchObject({ place: '{"mode":"household"}' })
  await capture(page, info, "K14e-nearest-first")
  await page.getByRole("option", { name: /59519/ }).click()
  await search.click()
  await page.getByRole("option", { name: /59073/ }).click()
  await page.keyboard.press("Escape")

  // Reorder with the keyboard, then save.
  await page.getByRole("button", { name: "Reorder Blk 846" }).focus()
  await page.keyboard.press("ArrowUp")
  await expect(page.getByRole("list", { name: "Bus stops" }).locator("li").nth(1)).toContainText("Blk 846")
  await capture(page, info, "K14f-stops-draft")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible()
  expect(saves.at(-1)).toEqual({ stops: JSON.stringify([
    { value: "59009", label: "Yishun Int", detail: "Yishun Ave 2" }, { value: "59073", label: "Blk 846", detail: "Yishun Ring Rd" },
    { value: "59519", label: "Northpoint City", detail: "Yishun Ave 2" }]), place: '{"mode":"household"}' })
  await expect(page.getByText("Yishun Ave 2 · Used by 2 widgets")).toBeVisible()
  await capture(page, info, "K14g-stops-saved")

  // A stop in use asks before it goes.
  await page.getByRole("button", { name: "Remove Yishun Int" }).click()
  const confirm = page.getByRole("dialog", { name: "Remove Yishun Int?" })
  await expect(confirm.getByText("Used by 2 widgets. They show as unavailable after you save.")).toBeVisible()
  await capture(page, info, "K14h-remove-in-use")
  await confirm.getByRole("button", { name: "Remove" }).click()
  await expect(page.getByRole("button", { name: "Discard" })).toBeVisible()
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(page.getByRole("list", { name: "Bus stops" }).getByText("Yishun Int")).toBeVisible()

  // The Resources tab lists the saved stops.
  await page.getByRole("tab", { name: "Resources" }).click()
  await expect(page.getByLabel("Resources").getByText("Northpoint City").filter({ visible: true })).toBeVisible()
})

test("Home Assistant's Settings tab chooses what comes in, names and read ahead, and holds device control (HAK-390)", async ({ page }, info) => {
  await mockIntegrations(page)
  const saved: Record<string, string | null> = {}
  const saves: Record<string, string>[] = []
  const areas = [{ value: "kitchen", label: "Kitchen" }, { value: "living_room", label: "Living room" }, { value: "bedroom", label: "Bedroom" }, { value: "garden", label: "Garden" }]
  const entities = [
    { value: "a1b2c3d4e5f60718293a4b5c6d7e8f90", label: "Garden temperature", detail: "sensor.garden_temperature" },
    { value: "b1b2c3d4e5f60718293a4b5c6d7e8f90", label: "Garden lights", detail: "light.garden" },
    { value: "c1b2c3d4e5f60718293a4b5c6d7e8f90", label: "Garage door", detail: "cover.garage_door" },
  ]
  await page.route(`**/api/v1/integrations/${incumbent}/**`, async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const method = route.request().method()
    if (path.endsWith("/connection")) return route.fulfill({ json: { id: incumbent, name: "Home Assistant · Home", kind: "extension",
      endpoint: "http://192.168.1.20:8123", signedIn: true, settings: Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, { value }])) } })
    if (path.endsWith("/settings") && method === "PUT") {
      const body = route.request().postDataJSON().settings as Record<string, string>
      saves.push(body)
      Object.assign(saved, body)
      return route.fulfill({ json: { id: incumbent, name: "Home Assistant · Home", kind: "extension", extensionId: homeAssistantId, enabled: true, status: "connecting", allowDeviceControl: false, lastGoodAt } })
    }
    const options = path.match(/\/settings\/(\w+)\/options$/)
    if (options) {
      const query = String(route.request().postDataJSON().query).toLowerCase()
      const pool = options[1] === "areas" ? areas : options[1] === "labels" ? [] : query ? entities : []
      return route.fulfill({ json: { options: pool.filter(item => item.label.toLowerCase().includes(query) || ("detail" in item && String(item.detail).includes(query))) } })
    }
    return route.fallback()
  })

  await page.goto(`integrations/${incumbent}?tab=settings`)
  await expect(page.getByRole("switch", { name: "Device control" })).not.toBeChecked()
  await expect(page.getByRole("switch", { name: "Lights", exact: true })).toBeChecked()
  await expect(page.getByRole("combobox", { name: "Add an area" })).toHaveCount(0)
  await capture(page, info, "K16a-home-assistant-settings")
  // A section with one row is as tall as that row, so the row's highlight reaches the line under it.
  for (const title of ["Names", "Calendars", "Device control"]) {
    const gap = await page.getByRole("region", { name: title, exact: true }).evaluate(section =>
      section.getBoundingClientRect().bottom - section.querySelector("[data-slot=settings-row]")!.getBoundingClientRect().bottom)
    expect(gap, `${title}: space under its row`).toBeLessThanOrEqual(1)
  }
  // An empty list has nothing under its search box to divide it from.
  await expect(page.getByRole("region", { name: "Also bring in" }).locator("> div > div")).toHaveCSS("border-bottom-width", "0px")

  // Chosen areas shows the area list; the search lists every area.
  await page.getByRole("combobox", { name: "Bring in", exact: true }).click()
  await page.getByRole("option", { name: "Chosen areas" }).click()
  const areaSearch = page.getByRole("combobox", { name: "Add an area" })
  await areaSearch.click()
  await page.getByRole("option", { name: "Kitchen" }).click()
  await areaSearch.click()
  await page.getByRole("option", { name: "Living room" }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("switch", { name: "Sensors", exact: true }).click()

  // Entities by name or entity ID, without Home Assistant's IDs on show.
  const include = page.getByRole("combobox", { name: "Add an entity" })
  await include.fill("garden")
  await expect(page.getByRole("option", { name: /Garden temperature/ })).toBeVisible()
  await expect(page.getByRole("option", { name: /a1b2c3d4/ })).toHaveCount(0)
  await capture(page, info, "K16b-home-assistant-entity-search")
  await page.getByRole("option", { name: /Garden temperature/ }).click()
  await page.keyboard.press("Escape")

  await page.getByRole("combobox", { name: "Names", exact: true }).click()
  await page.getByRole("option", { name: "Area · name" }).click()
  await page.getByRole("combobox", { name: "Read ahead" }).click()
  await page.getByRole("option", { name: "1 month" }).click()
  await capture(page, info, "K16c-home-assistant-settings-draft")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible()
  expect(saves.at(-1)).toEqual({
    bringIn: "areas", areas: JSON.stringify([{ value: "kitchen", label: "Kitchen" }, { value: "living_room", label: "Living room" }]),
    kindSensors: "false", include: JSON.stringify([entities[0]]), names: "area", calendarDays: "31",
  })
  await capture(page, info, "K16d-home-assistant-settings-saved")

  // The Overview has the same switch.
  await page.getByRole("tab", { name: "Overview" }).click()
  await expect(page.getByRole("switch", { name: "Device control" })).not.toBeChecked()
})

// Replace one connection with another (HAK-518): suggested matches, the Owner's choices, then one step across displays.
const id = (prefix: string, index: number) => `${prefix}ffb968-75ff-40f1-ad0f-6219840${String(index).padStart(5, "0")}`
const kitchenTemp = id("c1", 5)
const balconyFan = id("c1", 7)
function replacementPlan(matched: boolean) {
  const rows: [string, string, number, number | null, string | null][] = [
    ["Living room lights", "light.control.v1", 3, 1, null], ["Bedroom AC", "climate.control.v1", 1, 2, null],
    ["Front door", "sensor.state.v1", 2, 3, "several"], ["Family", "calendar.events.v1", 2, 4, null],
    ["Kitchen temp", "sensor.number.v1", 1, 5, "name"], ["Home", "weather.forecast.v1", 0, 6, null], ["Balcony fan", "fan.control.v1", 1, null, null],
  ]
  const uses = (...indexes: number[]) => indexes.map(index => [id("c1", index)])
  return {
    resources: rows.map(([label, capability, widgetCount, to, doubt], index) => ({ id: id("c1", index + 1), label, needs: [capability], widgetCount,
      householdDefault: label === "Home", match: matched && to ? { resourceId: id("c2", to), doubt } : null })),
    candidates: matched ? [
      { id: id("c2", 1), label: "Living room lights", capabilities: ["light.control.v1"] }, { id: id("c2", 2), label: "Bedroom AC", capabilities: ["climate.control.v1"] },
      { id: id("c2", 3), label: "Front door", capabilities: ["sensor.state.v1"] }, { id: id("c2", 4), label: "Family", capabilities: ["calendar.events.v1"] },
      { id: id("c2", 5), label: "Kitchen temperature", capabilities: ["sensor.number.v1"] }, { id: id("c2", 8), label: "Oven temperature", capabilities: ["sensor.number.v1"] },
      { id: id("c2", 6), label: "Home", capabilities: ["weather.forecast.v1"] }, { id: id("c2", 7), label: "Ceiling fan", capabilities: ["fan.control.v1"] },
    ] : [],
    displays: [
      { id: "67cadc45-e21b-4288-bec2-5b00b3a32d21", name: "Hallway", published: true, unpublishedEdits: false, widgets: uses(1, 1, 3, 4) },
      { id: "67cadc45-e21b-4288-bec2-5b00b3a32d22", name: "Kitchen", published: true, unpublishedEdits: false, widgets: uses(1, 5, 4) },
      { id: "67cadc45-e21b-4288-bec2-5b00b3a32d23", name: "Bedroom", published: true, unpublishedEdits: true, widgets: uses(2, 3, 7) },
    ],
    photoDisplays: 0,
  }
}

test("one connection replaces another across displays, and can be undone (HAK-518)", async ({ page }, info) => {
  await mockIntegrations(page)
  const sent: unknown[] = []
  let retired = 0
  let undone = 0
  await page.route(`**/api/v1/integrations/${cabin}/replacement**`, route => {
    if (route.request().method() === "GET") return route.fulfill({ json: replacementPlan(new URL(route.request().url()).searchParams.get("with") === incumbent) })
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: { id: id("c3", 1), displays: replacementPlan(true).displays.map(({ id, name, widgets }) => ({ id, name, widgetCount: widgets.length })),
      keptDisplays: [], householdDefaults: true } })
  })
  await page.route(`**/api/v1/integrations/${cabin}`, route => {
    if (route.request().method() !== "DELETE") return route.fallback()
    retired++
    return route.fulfill({ status: 204 })
  })
  await page.route("**/api/v1/integration-replacements/*/undo", route => { undone++; return route.fulfill({ json: { keptDisplays: [] } }) })

  await page.goto(`integrations/${cabin}`)
  await expect(page.getByRole("region", { name: "Used on" }).getByRole("listitem")).toHaveText(["Hallway4 widgets", "Kitchen3 widgets", "Bedroom3 widgets"])
  await page.getByRole("button", { name: "Integration actions" }).click()
  await capture(page, info, "M4a-detail-menu")
  await page.getByRole("menuitem", { name: "Replace with another…" }).click()
  await expect(page.getByRole("heading", { name: "Replace Home Assistant · Cabin", level: 1 })).toBeFocused()
  const review = page.getByRole("button", { name: "Review" })
  await expect(review).toBeDisabled()
  await capture(page, info, "M4b-replace-start")
  await page.getByRole("combobox", { name: "Integration", exact: true }).click()
  await page.getByRole("option", { name: "Home Assistant · Home" }).click()

  const picker = (name: string) => page.getByRole("combobox", { name: `Replacement for ${name}` })
  await expect(picker("Living room lights")).toHaveValue("Living room lights")
  await expect(picker("Kitchen temp")).toHaveValue("Kitchen temperature")
  await expect(picker("Kitchen temp")).toHaveAccessibleDescription("The name is different.")
  await expect(page.getByText("No match", { exact: true })).toBeVisible()
  await expect(page.getByText("unpublished edits")).toBeVisible()
  await capture(page, info, "M4c-replace-matches")

  // Balcony fan has no match, so the old connection can't be retired yet.
  await review.click()
  const confirm = page.getByRole("dialog", { name: "Replace on 3 displays?" })
  await expect(confirm.getByRole("listitem").filter({ hasText: "Bedroom" })).toContainText("2 widgets, 1 kept")
  await expect(confirm.getByRole("switch")).toBeDisabled()
  await expect(confirm.getByText("Balcony fan still uses it.", { exact: false })).toBeVisible()
  await capture(page, info, "M4d-replace-confirm")
  await confirm.getByRole("button", { name: "Back" }).click()
  await expect(review).toBeFocused()

  // The Owner picks one, keeps another, and replaces.
  await picker("Balcony fan").click()
  await page.getByRole("option", { name: "Ceiling fan" }).click()
  await expect(page.getByText("Chosen", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Keep Kitchen temp" }).click()
  await expect(page.getByText("Kept", { exact: true })).toBeVisible()
  await review.click()
  await confirm.getByRole("button", { name: "Replace", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Home Assistant · Home", level: 1 })).toBeVisible()
  await expect(page.getByText("10 widgets moved.")).toBeVisible()
  const body = sent.at(-1) as { with: string; resources: { from: string; to: string }[] }
  expect(body.with).toBe(incumbent)
  expect(body.resources).toHaveLength(6)
  expect(body.resources).toContainEqual({ from: balconyFan, to: id("c2", 7) })
  expect(body.resources.some(item => item.from === kitchenTemp)).toBe(false)
  await capture(page, info, "M4e-replaced")
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByText("Undone. Home Assistant · Cabin is back in use.")).toBeVisible()
  expect([undone, retired]).toEqual([1, 0])
  // It says so once: a reload is an ordinary visit.
  await page.reload()
  await expect(page.getByRole("heading", { name: "Home Assistant · Home", level: 1 })).toBeVisible()
  await expect(page.getByText("widgets moved")).toHaveCount(0)

  // With everything replaced, the old connection can go in the same step.
  await page.goto(`integrations/${cabin}/replace?with=${incumbent}`)
  await picker("Balcony fan").click()
  await page.getByRole("option", { name: "Ceiling fan" }).click()
  await review.click()
  await confirm.getByRole("switch", { name: "Retire Home Assistant · Cabin" }).click()
  await confirm.getByRole("button", { name: "Replace and retire" }).click()
  await expect(page.getByText("10 widgets moved, and Home Assistant · Cabin is retired.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0)
  expect(retired).toBe(1)
})

test("retiring a connection in use says what leaves the displays, then takes it along", async ({ page }, info) => {
  await mockIntegrations(page)
  const loss = (index: number, name: string, widgetCount: number, photoBackground = false) => ({ id: `b4ffb968-75ff-40f1-ad0f-6219840000a${index}`, name, widgetCount, complicationCount: 0, photoBackground })
  let displays = [loss(1, "Kitchen", 2), loss(2, "Hallway", 1)]
  const retired: string[] = []
  await page.route(`**/api/v1/integrations/${incumbent}/impact`, route => route.fulfill({ json: { resourceCount: 12, displays } }))
  await page.route(`**/api/v1/integrations/${incumbent}?*`, route => {
    if (route.request().method() !== "DELETE") return route.fallback()
    retired.push(new URL(route.request().url()).search)
    return route.fulfill({ status: 204 })
  })
  const open = async () => {
    await page.goto(`integrations/${incumbent}`)
    await page.getByRole("button", { name: "Integration actions" }).click()
    await page.getByRole("menuitem", { name: "Retire connection" }).click()
    return page.getByRole("dialog", { name: "Retire connection for Home Assistant · Home?" })
  }
  const dialog = await open()
  await expect(dialog).toContainText("3 widgets will be removed from 2 displays.")
  await expect(dialog.getByRole("listitem")).toHaveText([/Kitchen\s+· 2 widgets/, /Hallway\s+· 1 widget/])
  await capture(page, info, "I9-retire-in-use")
  displays = []
  const unused = await open()
  await expect(unused).toContainText("No displays")
  await expect(unused).not.toContainText("will be removed")
  await unused.getByRole("button", { name: "Retire connection" }).click()
  await expect(page).toHaveURL(/integrations$/)
  expect(retired).toEqual(["?allowRemoval=true"])
})

test("a connection nothing uses has nothing to replace", async ({ page }) => {
  await mockIntegrations(page)
  await page.goto(`integrations/${weather}/replace`)
  await expect(page.getByRole("heading", { name: "Nothing uses this integration" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Review" })).toHaveCount(0)
})

test("Settings opened by its address never shows Overview first, so a first press isn't lost (HAK-658)", async ({ page }) => {
  await mockIntegrations(page)
  await page.addInitScript(() => {
    let pressed = false
    // The very first device control switch on the page, in the frame it appears.
    new MutationObserver(() => {
      const control = document.querySelector<HTMLElement>('[role=switch][aria-label="Device control"]')
      if (control && !pressed) { pressed = true; control.click() }
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto(`integrations/${incumbent}?tab=settings`)
  await expect(page.getByRole("dialog", { name: "Allow device control for Home Assistant · Home?" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Settings", includeHidden: true })).toHaveAttribute("aria-selected", "true")
})

// Every kind of setting an extension can ask for (HAK-842), saved and read back.
for (const theme of ["light", "dark"] as const) test(`an extension's settings take dates, times, picks, forms and lists (${theme})`, async ({ page }, info) => {
  await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
  await page.clock.setFixedTime(new Date("2027-01-01T04:00:00Z"))
  const state = await mockIntegrations(page)
  const extension = structuredClone(busExtension)
  const optional = { secret: false, required: false, maxLength: 256 }
  const field = { type: "text", required: true, maxLength: 256 }
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(label => ({ value: label.toLowerCase(), label }))
  extension.manifest.connection = { settings: [
    { ...optional, key: "trips", label: "Trips", type: "choices", maxItems: 20, sorted: true, item: "trip", fields: [
      { ...field, key: "number", label: "Number", placeholder: "SQ322", maxLength: 8 }, { ...field, key: "date", label: "Leaves on", type: "date", min: "today", max: { days: 360 } }] },
    { ...optional, key: "bins", label: "Bins", type: "list", maxItems: 12, item: "bin", fields: [
      { ...field, key: "name", label: "Name" }, { ...field, key: "next", label: "Next collection", type: "date" },
      { ...field, key: "every", label: "Every", type: "number", min: 1, max: 8, unit: "wk", default: 1 }, { ...field, key: "color", label: "Colour", type: "color", required: false }] },
    { ...optional, key: "start", label: "Start day", section: "Dates and times", type: "date", icon: "event" },
    { ...optional, key: "away", label: "Away", section: "Dates and times", type: "dateRange" },
    { ...optional, key: "change", label: "Change at", section: "Dates and times", type: "time", required: true, default: "06:00" },
    { ...optional, key: "quiet", label: "Quiet hours", section: "Dates and times", type: "timeRange", required: true, default: { start: "22:00", end: "07:00" } },
    { ...optional, key: "ahead", label: "Remind before", section: "Dates and times", type: "duration", max: 1440, step: 5, default: 90 },
    { ...optional, key: "speaker", label: "Speaker", section: "Picks", type: "choice", search: true, placeholder: "Find a speaker" },
    { ...optional, key: "days", label: "Days", section: "Picks", type: "choice", multiple: true, options: days, default: ["mon", "wed"] },
    { ...optional, key: "accent", label: "Colour", section: "Picks", type: "color", default: "#0e9f6e" },
    { ...optional, key: "volume", label: "Volume", section: "Numbers and text", type: "number", slider: true, min: 0, max: 100, step: 5, unit: "%", default: 60 },
    { ...optional, key: "note", label: "Note for guests", section: "Numbers and text", multiline: true, maxLength: 500 },
  ] } as unknown as typeof extension.manifest.connection
  Object.assign(extension.manifest.runtime!, { location: undefined, sendTo: {} })
  state.installed = [extension]
  const saved: Record<string, string> = {}
  const asked: unknown[] = []
  await page.route("**/api/v1/household", route => route.fulfill({ json: { version: 4, location: null, timeZone: "Asia/Singapore", timeZoneSet: true,
    formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" }, pinSet: false } }))
  await page.route(`**/api/v1/integrations/${buses}**`, route => {
    const { pathname } = new URL(route.request().url())
    const summary = { id: buses, name: "Trips and bins", kind: "extension", enabled: true, status: "ready", allowDeviceControl: false, lastGoodAt, extensionId: extension.id }
    if (pathname.endsWith("/connection")) return route.fulfill({ json: { ...summary, endpoint: "haku-runtime://example.bus", settings: Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, { value: value || null }])) } })
    if (pathname.endsWith("/resources")) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (pathname.endsWith("/trips/options")) {
      const { fields } = route.request().postDataJSON()
      asked.push(fields)
      if (fields.number === "XX1") return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Unprocessable Content",
        status: 422, requestId: buses, code: "SETTING_SEARCH_FAILED", testMessage: "No flight has this number.", field: "number" }) })
      return route.fulfill({ json: { options: [
        { value: "2027-02-12 TR805 A", code: "TR805", label: "Tokyo to Taipei", detail: "Fri 12 Feb · 09:30", meta: "3 h 35 min" },
        { value: "2027-02-12 TR805 B", code: "TR805", label: "Taipei to Singapore", detail: "Fri 12 Feb · 14:05", meta: "4 h 40 min" }].slice(fields.number === "TR805" ? 0 : 1) } })
    }
    if (pathname.endsWith("/speaker/options")) return route.fulfill({ json: { options: [{ value: "s1", label: "Living room", detail: "Sonos Beam" }, { value: "s2", label: "Kitchen", detail: "Sonos One" }] } })
    if (pathname.endsWith("/settings")) { Object.assign(saved, route.request().postDataJSON().settings); return route.fulfill({ json: summary }) }
    return pathname.endsWith(buses) ? route.fulfill({ json: summary }) : route.fallback()
  })
  const shot = async (name: string) => {
    // The whole page in one window, so the bar with Save stays at its end.
    if (name.startsWith("e")) await page.setViewportSize({ width: page.viewportSize()!.width, height: await page.evaluate(() => document.documentElement.scrollHeight) })
    await capture(page, info, `K15${name}-${theme}`, false)
  }
  await page.goto(`integrations/${buses}?tab=settings`)

  // A form on a list: what is missing shows at its field before anything is sent.
  await page.getByRole("button", { name: "Add a trip" }).click()
  const trip = page.getByRole("dialog", { name: "Add a trip" })
  await trip.getByLabel("Number").fill("XX1")
  await trip.getByRole("button", { name: "Find trip" }).click()
  await expect(trip.getByText("Choose a date.")).toBeVisible()
  await shot("a-form-missing")
  await trip.getByRole("button", { name: /Leaves on/ }).click()
  await page.getByRole("button", { name: /next month/i }).click()
  await shot("b-form-calendar")
  await page.getByRole("button", { name: /February 12/ }).click()
  await trip.getByRole("button", { name: "Find trip" }).click()
  await expect(trip.getByText("No flight has this number.")).toBeVisible()
  await trip.getByLabel("Number").fill("TR805")
  await page.keyboard.press("Enter")
  await expect(trip.getByRole("radio", { name: /Tokyo to Taipei/ })).toBeChecked()
  await shot("c-form-found")
  await trip.getByRole("radio", { name: /Taipei to Singapore/ }).click()
  await trip.getByRole("button", { name: "Add trip" }).click()
  await expect(page.getByRole("list", { name: "Trips" }).getByText("Taipei to Singapore")).toBeVisible()
  expect(asked).toEqual([{ number: "XX1", date: "2027-02-12" }, { number: "TR805", date: "2027-02-12" }])

  // A list of forms.
  for (const [name, color] of [["Recycling", "#2563eb"], ["Food waste", "#16a34a"]]) {
    await page.getByRole("button", { name: "Add a bin" }).click()
    const bin = page.getByRole("dialog", { name: "Add a bin" })
    await bin.getByLabel("Name").fill(name!)
    await bin.getByRole("button", { name: /Next collection/ }).click()
    await page.getByRole("button", { name: /January 8/ }).click()
    await bin.getByLabel("Colour", { exact: true }).fill(color!)
    await page.waitForTimeout(500)
    if (name === "Recycling") await shot("d-item-form")
    await bin.getByRole("button", { name: "Add bin" }).click()
    await expect(bin).toHaveCount(0)
  }
  await page.getByRole("button", { name: "Reorder Food waste" }).press("ArrowUp")
  await expect(page.getByRole("list", { name: "Bins" }).getByRole("listitem").first()).toContainText("Food waste")
  // Focus goes back to the row a frame after it moves.
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await expect(page.getByRole("button", { name: "Reorder Food waste" })).toBeFocused()

  // The rest, each by its own control. The calendar works from the keyboard alone.
  await page.getByRole("button", { name: /^Start day/ }).press("Enter")
  await expect(page.getByRole("button", { name: /January 1st?,/ })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: /^Start day: .*9 Jan 2027/ })).toBeFocused()
  await page.getByRole("button", { name: /^Away/ }).click()
  await page.getByRole("button", { name: /January 21/ }).click()
  await page.getByRole("button", { name: /January 12/ }).click()
  await expect(page.getByRole("button", { name: /^Away: 12.*21 Jan 2027/ })).toBeVisible()
  await page.getByLabel("Quiet hours, to").fill("06:45")
  await page.getByLabel("Quiet hours, to").blur()
  await page.getByRole("combobox", { name: "Speaker" }).click()
  await page.getByRole("option", { name: /Kitchen/ }).click()
  await page.getByRole("button", { name: "Fri", exact: true }).click()
  await page.getByRole("slider", { name: "Volume" }).press("ArrowRight")
  await page.getByLabel(/Note for guests/).fill("Shoes off, please.\nWi-Fi details are on the fridge.")
  await shot("e-every-input")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible()
  expect(saved).toMatchObject({ start: "2027-01-09", away: "2027-01-12/2027-01-21", quiet: "22:00/06:45", days: '["mon","wed","fri"]', volume: "65", note: "Shoes off, please.\nWi-Fi details are on the fridge." })
  expect(JSON.parse(saved.bins!).map((item: { fields: object }) => item.fields)).toEqual([
    { name: "Food waste", next: "2027-01-08", every: "1", color: "#16a34a" }, { name: "Recycling", next: "2027-01-08", every: "1", color: "#2563eb" }])
  await page.reload()
  await expect(page.getByRole("button", { name: /^Away: 12.*21 Jan 2027/ })).toBeVisible()
  await expect(page.getByRole("combobox", { name: "Speaker" })).toHaveValue("Kitchen")
  await expect(page.getByLabel(/Note for guests/)).toHaveValue(/fridge/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

// Several ways to find one thing, looked up without a button, with its ends and its way back (HAK-842).
for (const theme of ["light", "dark"] as const) test(`a list adds by one of several forms, and offers what follows (${theme})`, async ({ page }, info) => {
  await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
  await page.clock.setFixedTime(new Date("2027-01-01T04:00:00Z"))
  const state = await mockIntegrations(page)
  const extension = structuredClone(busExtension)
  const airport = (key: string, label: string) => ({ key, label, type: "choice", search: true, required: true, placeholder: "City or airport", maxLength: 256 })
  const date = { key: "date", label: "Leaves on", type: "date", required: true, min: "today", max: { days: 360 }, maxLength: 256 }
  extension.manifest.connection = { settings: [{ key: "trips", label: "Trips", type: "choices", secret: false, required: false, maxLength: 256, maxItems: 20, sorted: true, item: "trip", find: "auto", forms: [
    { key: "number", label: "Trip number", fields: [{ key: "number", label: "Trip number", type: "text", required: true, placeholder: "SQ322", maxLength: 8 }, date] },
    { key: "route", label: "Route", fields: [airport("from", "From"), airport("to", "To"), date], swap: ["from", "to"] },
  ] }] } as unknown as typeof extension.manifest.connection
  Object.assign(extension.manifest.runtime!, { location: undefined, sendTo: {} })
  state.installed = [extension]
  const place = (value: string, label: string, detail: string) => ({ value, label, detail, code: value })
  const sin = place("SIN", "Singapore", "Changi"), osaka = [place("KIX", "Osaka", "Kansai"), place("ITM", "Osaka", "Itami"), place("UKB", "Osaka", "Kobe")]
  const trip = (code: string, note: string, leaves: string, lands: string, length: string, from = "SIN", to = "KIX") => ({ value: `2027-02-12 ${code}`, code, note, label: `${from} to ${to}`, detail: `Fri 12 Feb · ${leaves}`,
    start: { text: leaves, note: from }, end: { text: lands, note: to }, length, next: { label: "Add the way back", detail: "Osaka to Singapore", form: "route", fields: { from: JSON.stringify(osaka[0]), to: JSON.stringify(sin) } } })
  const asked: { form?: string; field?: string; query?: string; fields?: Record<string, string> }[] = []
  await page.route("**/api/v1/household", route => route.fulfill({ json: { version: 4, location: null, timeZone: "Asia/Singapore", timeZoneSet: true,
    formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" }, pinSet: false } }))
  await page.route(`**/api/v1/integrations/${buses}**`, async route => {
    const { pathname } = new URL(route.request().url())
    const summary = { id: buses, name: "Trips", kind: "extension", enabled: true, status: "ready", allowDeviceControl: false, lastGoodAt, extensionId: extension.id }
    if (pathname.endsWith("/connection")) return route.fulfill({ json: { ...summary, endpoint: "haku-runtime://example.bus", settings: {} } })
    if (pathname.endsWith("/resources")) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (pathname.endsWith("/trips/options")) {
      const { settings: _, ...request } = route.request().postDataJSON()
      asked.push(request)
      if (request.field) return route.fulfill({ json: { options: request.query ? osaka : [sin] } })
      if (request.form === "route") return route.fulfill({ json: { options: [trip("SQ618", "Singapore Airlines", "01:30", "08:35", "6h 05m"), trip("MM774", "Peach", "02:15", "09:35", "6h 20m"), trip("TR880", "Scoot", "03:05", "10:15", "6h 10m"),
        trip("SQ620", "Singapore Airlines", "08:25", "15:30", "6h 05m"), trip("SQ622", "Singapore Airlines", "14:25", "05:55 +1", "6h 00m")] } })
      await new Promise(resolve => setTimeout(resolve, 300))
      return route.fulfill({ json: request.fields.date === "2027-02-12" ? { options: [trip("TR805", "Scoot", "02:15", "08:40", "7h 25m", "HND", "SIN")] }
        : { options: [], message: "TR805 doesn’t leave on Thu 11 Feb.", try: [{ date: "2027-02-12" }, { date: "2027-02-13" }] } })
    }
    return pathname.endsWith(buses) ? route.fulfill({ json: summary }) : route.fallback()
  })
  const shot = (name: string) => capture(page, info, `K16${name}-${theme}`, false)
  await page.goto(`integrations/${buses}?tab=settings`)
  await page.getByRole("button", { name: "Add a trip" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a trip" })
  await dialog.getByLabel("Trip number", { exact: true }).last().fill("TR805")
  await dialog.getByRole("button", { name: /next month/i }).click()
  await shot("a-number")
  await dialog.getByRole("button", { name: /February 11/ }).click()
  await expect(dialog.getByRole("status", { name: "Looking it up" })).toBeVisible()
  await expect(dialog.getByText("TR805 doesn’t leave on Thu 11 Feb.")).toBeVisible()
  await shot("b-none")
  await dialog.getByRole("button", { name: /^Fri,? 12 Feb$/ }).click()
  await expect(dialog.getByRole("radio", { name: /TR805/ })).toBeChecked()
  await shot("c-found")
  expect(asked).toEqual(["2027-02-11", "2027-02-12"].map(date => ({ form: "number", fields: { number: "TR805", date } })))

  await dialog.getByRole("radio", { name: "Route" }).click()
  await dialog.getByRole("combobox", { name: "From" }).click()
  await page.getByRole("option", { name: /Singapore/ }).click()
  await dialog.getByRole("combobox", { name: "To" }).fill("osa")
  await expect(page.getByRole("option")).toHaveCount(3)
  await shot("d-places")
  await page.getByRole("option", { name: /Kansai/ }).click()
  await dialog.getByRole("radio", { name: /TR880/ }).click()
  await shot("e-route")
  expect(asked.at(-1)).toEqual({ form: "route", fields: { from: JSON.stringify(sin), to: JSON.stringify(osaka[0]), date: "2027-02-12" } })
  await dialog.getByRole("button", { name: "Add TR880" }).click()
  const added = page.getByRole("dialog", { name: "Trip added" })
  await shot("f-added")
  await added.getByRole("button", { name: /Add the way back/ }).click()
  await expect(dialog.getByRole("combobox", { name: "From" })).toHaveValue("Osaka · KIX")
  await expect(dialog.getByText("February 2027")).toBeVisible()
  await shot("g-back")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("list", { name: "Trips" }).getByText("SIN to KIX")).toBeVisible()
})
