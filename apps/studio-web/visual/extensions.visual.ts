import { expect, test, type Page, type TestInfo } from "@playwright/test"

// Studio Extensions (Haku Flows K1–K34) against a mocked Server v1, so the screens are covered without GitHub.
const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`
const date = "2026-11-27T09:12:00.000Z"
const owner = { id: uuid("01"), username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [], lastSeenAt: date }
const repository = "example-public/haku-sample-temperature"
const pin = { githubId: "9000", commit: "a".repeat(40), manifestDigest: "9f2c" + "0".repeat(56) + "41ab" }
const widget = {
  formatVersion: 2, key: "example.temperature.readout", release: "1.0.0", title: "Temperature",
  inputs: { reading: { capability: "sensor.number.v1" } }, settings: { label: { kind: "text", label: "Name", default: "Temperature" } },
  layouts: ["2x2", "2x1"].map(footprint => ({ footprint, root: { type: "stack", children: [
    { type: "text", text: { bind: "setting.label" }, role: "label" }, { type: "value", value: { bind: "reading.value" }, unit: { bind: "reading.unit" } },
  ] } })),
}
const connector = {
  formatVersion: 1, kind: "http-json", capability: "sensor.number.v1", pollSeconds: 5,
  mapping: { type: "single", key: "living-room", label: "Living room temperature", value: ["temperature"], unit: "°C", conversion: "identity" },
}
const manifest = (version: string) => ({
  formatVersion: 1, id: "example.temperature", title: "Sample temperature readout", repository, version, compatibility: { serverMajor: 1 },
  widgets: [{ path: "temperature.widget.json", sha256: "c".repeat(64) }], connector: { path: "temperature.connector.json", sha256: "d".repeat(64) },
})
const preview = (version: string, extra: Record<string, unknown> = {}) => ({
  ...pin, version, repository, curated: true, manifest: manifest(version), hasConnector: true, connector,
  widgets: [{ key: widget.key, title: widget.title, release: version, package: { ...widget, release: version, ...extra } }],
})
const installed = {
  id: uuid("61"), packageKey: "example.temperature", repository, curated: true, githubId: pin.githubId,
  activeVersion: "1.0.0", previousVersion: null, manifest: manifest("1.0.0"), commit: pin.commit, manifestDigest: pin.manifestDigest,
}
const integration = { id: uuid("31"), name: "Living room thermometer", kind: "http-json", status: "ready", enabled: true,
  allowDeviceControl: false, lastGoodAt: date }
const display = { id: uuid("21"), spaceId: uuid("11"), name: "Climate panel", archived: false, lastSeenAt: date,
  activeRevisionId: uuid("22"), publishedAt: date, publishedControlCount: 0,
  profile: { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 } }

// A bus arrivals extension that ships a runtime module (ADR-041, HAK-207).
const busRepository = "example-public/haku-bus-arrivals"
const busManifest = (version: string) => ({
  formatVersion: 1, id: "example.bus", title: "Bus arrivals", repository: busRepository, version, compatibility: { serverMajor: 1 },
  widgets: [{ path: "arrivals.widget.json", sha256: "c".repeat(64) }],
  adapter: { household: true, settings: [{ key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 256 }] },
  runtime: {
    module: { path: "runtime/module.js", sha256: "e".repeat(64) }, refreshSeconds: 30,
    network: [{ host: "datamall2.mytransport.sg", purpose: "Bus arrival times, stops and routes" }], local: [],
    location: { precision: "precise", purpose: "To list the bus stops near you" },
    sendTo: { accountKey: ["datamall2.mytransport.sg"] }, storageBytes: 4 * 1024 * 1024, actions: false,
  },
})
const busPreview = (version: string, codeNoticeSeen: boolean) => ({
  ...pin, version, repository: busRepository, curated: false, manifest: busManifest(version), hasConnector: false, connector: null, codeNoticeSeen,
  widgets: [{ key: "example.bus.arrivals", title: "Bus arrivals", release: version, package: { ...widget, key: "example.bus.arrivals", title: "Bus arrivals", release: version } }],
})

// The bus extension installed at 1.0.0, offered 1.1.0; widening is what 1.1.0 adds (HAK-213).
const busInstalled = {
  id: uuid("62"), packageKey: "example.bus", repository: busRepository, curated: false, githubId: pin.githubId,
  activeVersion: "1.0.0", previousVersion: null, manifest: busManifest("1.0.0"), commit: pin.commit, manifestDigest: pin.manifestDigest,
}
type Widening = { kind: string; text: string }[]

async function mockExtensions(page: Page, { installed: isInstalled = false, curatedStatus = "ready", codeNoticeSeen = false,
  busWidening = undefined as Widening | undefined } = {}) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice("/api/v1".length)
    const method = route.request().method()
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, oidcAvailable: true, account: owner } })
    if (path === "/spaces") return route.fulfill({ json: list([{ id: uuid("11"), name: "Home", archived: false, isDefault: true }]) })
    if (path === `/spaces/${uuid("11")}/displays`) return route.fulfill({ json: list([display]) })
    if (path === "/extensions/catalog") return route.fulfill({ json: { curatedStatus, items: [
      { repository, curated: true, title: "Sample temperature readout", version: "1.0.0" },
      { repository: "kai-lab/haku-extras", curated: false, title: "kai-lab/haku-extras", version: null },
    ] } })
    if (path === "/extensions/sources") return route.fulfill({ json: list([{ id: uuid("71"), repository: "kai-lab/haku-extras", githubId: "9001" }]) })
    if (path === "/extensions/catalog/release" && url.searchParams.get("repository") === busRepository) {
      return route.fulfill({ json: busPreview(url.searchParams.get("version") ?? "1.1.0", codeNoticeSeen) })
    }
    if (path === "/extensions/catalog/release") {
      const version = url.searchParams.get("version")
      const problem = (code: string, details = {}) => route.fulfill({ status: 422, contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", status: 422, title: "Unprocessable Content", code, requestId: uuid("99"), ...details }) })
      if (version === "1.0.1") {
        return problem("EXTENSION_ARTIFACT_MISMATCH", { artifact: { path: "temperature.widget.json",
          expectedSha256: "9f2c" + "0".repeat(56) + "41ab", receivedSha256: "77e0" + "1".repeat(56) + "c913" } })
      }
      if (version === "2.0.0") return problem("INCOMPATIBLE_EXTENSION")
      return route.fulfill({ json: preview(version ?? "1.0.0") })
    }
    if (path === "/extensions/releases") {
      const release = (version: string, day: number, extra = {}) => ({ version, publishedAt: `2026-11-${day}T09:00:00.000Z`,
        prerelease: false, compatibility: "compatible", serverMajor: 1, ...extra })
      return route.fulfill({ json: { latestCompatible: "1.1.0", items: [
        release("2.0.0", 21, { compatibility: "incompatible", serverMajor: 2 }), release("1.2.0-rc.1", 19, { prerelease: true }),
        release("1.1.0", 18), release("1.0.1", 12), release("1.0.0", 10),
      ] } })
    }
    if (path === "/extensions/installed") return route.fulfill({ json: list(busWidening ? [busInstalled] : isInstalled ? [installed] : []) })
    if (busWidening && path === `/extensions/installed/${busInstalled.id}`) {
      const { githubId: _, ...release } = { ...pin, version: "1.0.0", manifest: busManifest("1.0.0"), connector: null }
      return route.fulfill({ json: { extension: busInstalled, release, rollback: null } })
    }
    if (busWidening && path === `/extensions/installed/${busInstalled.id}/release`) {
      const next = busPreview("1.1.0", true)
      const runtime = busWidening.length ? { ...next.manifest.runtime, actions: true,
        network: [...next.manifest.runtime.network, { host: "api.example-transit.net", purpose: "Service alerts" }] } : next.manifest.runtime
      return route.fulfill({ json: { ...next, manifest: { ...next.manifest, runtime }, runtimeWidening: busWidening } })
    }
    if (busWidening && path === `/extensions/installed/${busInstalled.id}/impact`) return route.fulfill({ json: { connections: [], displayIds: [] } })
    if (path === `/extensions/installed/${installed.id}`) {
      const { githubId: _, ...release } = { ...pin, version: "1.0.0", manifest: manifest("1.0.0"), connector }
      return route.fulfill({ json: { extension: installed, release, rollback: null } })
    }
    if (path === `/extensions/installed/${installed.id}/release`) return route.fulfill({ json: preview("1.1.0", { layouts: [...widget.layouts, { ...widget.layouts[0], footprint: "4x2" }] }) })
    if (path === `/extensions/installed/${installed.id}/impact`) {
      return route.fulfill({ json: { connections: [{ id: integration.id, name: integration.name }], displayIds: [display.id] } })
    }
    if (path === `/extensions/installed/${installed.id}/connections/${integration.id}`) {
      return route.fulfill({ json: { id: integration.id, name: integration.name, endpoint: "http://192.168.1.20:8781/temperature", allowPrivateEndpoint: true } })
    }
    if (path === `/extensions/installed/${installed.id}/connections` && method === "POST") {
      // Adding tests first: without a token the service rejects it.
      const body = route.request().postDataJSON() as { token?: string; name?: string }
      if (!body.token) return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank",
        title: "Unprocessable Content", status: 422, code: "CONNECTOR_TEST_FAILED", testResult: "invalidCredentials", requestId: uuid("99") }) })
      return route.fulfill({ status: 201, json: { ...integration, name: body.name ?? "Living room temperature" } })
    }
    if (path === `/extensions/installed/${installed.id}/connections/test` && method === "POST") {
      // A token passes the test and shows the first values read (K13); without one the service rejects it (K14).
      const tested = route.request().postDataJSON() as { token?: string }
      return route.fulfill({ json: tested.token
        ? { result: "ready", resourceCount: 1, preview: [{ key: "living-room", label: "Living room temperature", value: 21.5, unit: "°C" }] }
        : { result: "invalidCredentials", resourceCount: 0, preview: [] } })
    }
    if (path === "/widgets") return route.fulfill({ json: list(isInstalled ? [{ id: uuid("81"), key: widget.key, title: widget.title,
      activeVersionId: uuid("82"), retired: false, extension: { title: "Sample temperature readout", version: "1.0.0" } }] : []) })
    if (path === `/widgets/${uuid("81")}/versions/${uuid("82")}`) {
      return route.fulfill({ json: { id: uuid("82"), definitionId: uuid("81"), digest: "e".repeat(64), package: widget, createdAt: date } })
    }
    if (path === "/integrations") return route.fulfill({ json: list([integration]) })
    if (path === `/integrations/${integration.id}`) return route.fulfill({ json: integration })
    if (path === `/integrations/${integration.id}/resources`) return route.fulfill({ json: list([{ id: uuid("41"), integrationId: integration.id,
      label: "Living room temperature", allowDeviceControl: false, capabilities: ["sensor.number.v1"], availability: "ready" }]) })
    return route.fulfill({ json: list([]) })
  })
}

async function shot(page: Page, info: TestInfo, name: string) {
  // The screens are reviewed at desktop width; the other projects still run every assertion.
  if (info.project.name === "desktop-1440") await expect(page).toHaveScreenshot(name, { scale: "css" })
}

/** Review screenshots for the owner, outside the baselines, when HAKU_REVIEW_SHOTS names a folder. */
async function capture(page: Page, info: TestInfo, name: string) {
  const folder = process.env.HAKU_REVIEW_SHOTS
  if (!folder) return
  await page.waitForTimeout(600) // let a phone drawer finish sliding in
  await page.screenshot({ path: `${folder}/${name}-${info.project.name}.png` })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

test("Browse lists curated and custom extensions and keeps the saved catalog when GitHub is unreachable", async ({ page }, info) => {
  await mockExtensions(page, { curatedStatus: "stale" })
  await page.goto("extensions")
  await expect(page.getByText("Showing the saved catalog")).toBeVisible()
  const cards = page.getByRole("list", { name: "Extensions" })
  await expect(cards.getByRole("link")).toHaveCount(2)
  await shot(page, info, "K2-extensions-browse-stale.png")
  await page.getByRole("button", { name: /^Custom · 1/ }).click()
  await expect(cards.getByRole("link")).toHaveCount(1)
  await page.getByRole("searchbox", { name: "Search extensions" }).fill("nothing like this")
  await expect(page.getByRole("heading", { name: "No extensions match" })).toBeVisible()
})

test("an extension's detail previews its widget and states what installing changes", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${repository}`)
  await expect(page.getByRole("list", { name: "Widget previews" }).getByRole("article", { name: "Temperature" })).toBeVisible()
  await expect(page.getByText("Read-only HTTP · polls every 5 s · sensor.number.v1")).toBeVisible()
  await shot(page, info, "K7-extension-detail.png")
  await page.getByRole("button", { name: "Install 1.0.0" }).click()
  const dialog = page.getByRole("dialog", { name: "Install Sample temperature readout 1.0.0?" })
  await expect(dialog).toContainText("1 integration · 1 widget")
  await expect(dialog).toContainText("sha256:9f2c…41ab")
  await shot(page, info, "K8-install-preview.png")
})

test("releases that fail their checks or need another server can't be installed", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${repository}?version=1.0.1`)
  await expect(page.getByRole("alert").filter({ hasText: "This release failed Haku’s checks, so nothing was installed." })).toContainText(
    "temperature.widget.json doesn’t match the digest in its manifest: expected sha256:9f2c…41ab, received sha256:77e0…c913.")
  await expect(page.getByRole("button", { name: "Install 1.0.1" })).toBeDisabled()
  await shot(page, info, "K10-release-failed-checks.png")
  await page.goto(`extensions/${repository}?version=2.0.0`)
  await expect(page.getByRole("alert").filter({ hasText: "Version 2.0.0 needs a newer Haku." })).toContainText(
    "It needs Haku Server 2; this server runs 1. 1.1.0 is the newest release that works on this server.")
  await expect(page.getByRole("button", { name: "Install 2.0.0" })).toBeDisabled()
  await shot(page, info, "K11-incompatible-release.png")
  await page.getByRole("tab", { name: "Releases · 5" }).click()
  const rows = page.getByRole("table", { name: "Releases" }).getByRole("row")
  await expect(rows.filter({ hasText: "2.0.0" })).toContainText("Needs Server 2")
  await expect(rows.filter({ hasText: "1.2.0-rc.1" })).toContainText("Prerelease")
  await shot(page, info, "K11-releases.png")
  // Installing the newest compatible release instead checks it, then opens its install preview.
  await page.getByRole("button", { name: "Install 1.1.0 instead" }).click()
  await expect(page.getByRole("dialog", { name: "Install Sample temperature readout 1.1.0?" })).toBeVisible()
})

test("Installed shows updates and the update, rollback and removal previews", async ({ page }, info) => {
  await mockExtensions(page, { installed: true })
  await page.goto("extensions?tab=installed")
  const table = page.getByRole("table", { name: "Installed extensions" })
  await expect(table.getByText("Update 1.1.0", { exact: true })).toBeVisible()
  await expect(table).toContainText("1 published display")
  await shot(page, info, "K29-extensions-installed.png")
  await table.getByRole("button", { name: "Sample temperature readout actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })
  await expect(update).toContainText("Temperature adds 4×2")
  await expect(update).toContainText("Climate panel")
  await shot(page, info, "K30-update-preview.png")
  await update.getByRole("button", { name: "Cancel" }).click()
  await expect(update).toHaveCount(0)
  await table.getByRole("button", { name: "Sample temperature readout actions" }).click()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  const removal = page.getByRole("dialog", { name: "Remove Sample temperature readout?" })
  await expect(removal.getByText("Can’t remove while a display uses it.")).toBeVisible()
  await expect(removal.getByRole("button", { name: "Remove", exact: true })).toBeDisabled()
  await shot(page, info, "K34-remove-blocked.png")
})

test("Add integration offers extension connectors and a rejected token shows on its field", async ({ page }, info) => {
  await mockExtensions(page, { installed: true })
  await page.goto(`integrations/new?extension=${installed.id}`)
  const connect = page.getByRole("dialog", { name: "Connect Living room temperature" })
  await connect.getByRole("textbox", { name: "Address", exact: true }).fill("http://192.168.1.20:8781/temperature")
  await connect.getByRole("button", { name: "Test Address" }).click()
  await expect(connect.getByText("Haku reached it. It asks for a token: enter it below.")).toBeVisible()
  await connect.getByRole("button", { name: "Add integration" }).click()
  await expect(connect.getByText("The service rejected the token. Check it and try again.")).toBeVisible()
  await shot(page, info, "K14-connect-token-rejected.png")
  await connect.getByLabel("Token").fill("fixture-token")
  await connect.getByRole("button", { name: "Test Address" }).click()
  await expect(connect.getByText("Haku read 1 value: Living room temperature 21.5 °C.")).toBeVisible()
  await shot(page, info, "K13-connect-first-values.png")
  await connect.getByRole("button", { name: "Add integration" }).click()
  const added = page.getByRole("dialog", { name: "Integration added" })
  await expect(added.getByRole("link", { name: "Open integration" })).toBeVisible()
  await added.getByRole("button", { name: "Close", exact: true }).click()
  await expect(page.getByRole("list", { name: "Integration kinds" }).getByRole("button", { name: "Add Sample temperature readout" })).toBeVisible()
  await shot(page, info, "I2-add-integration.png")
})

test("an extension connection shows its source, address and polling", async ({ page }, info) => {
  await mockExtensions(page, { installed: true })
  await page.goto(`integrations/${integration.id}`)
  await expect(page.getByRole("link", { name: "Sample temperature readout 1.0.0" })).toBeVisible()
  await expect(page.getByText("http://192.168.1.20:8781/temperature")).toBeVisible()
  await expect(page.getByText("Every 5 s", { exact: true })).toBeVisible()
  await shot(page, info, "K16-extension-connection.png")
  await page.getByRole("button", { name: "Edit connection" }).click()
  const edit = page.getByRole("dialog", { name: "Edit connection" })
  await expect(edit.getByText("Leave this empty to keep the stored token, or enter a new one to replace it.")).toBeVisible()
  await shot(page, info, "K16-edit-connection.png")
})

test("an extension that runs code shows the one-time notice, then what it can reach, and asks to install and allow", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${busRepository}`)
  await expect(page.getByText("In Haku’s sandbox, on this server")).toBeVisible()
  await capture(page, info, "K7a-runtime-extension-detail")
  await page.getByRole("button", { name: /^Install 1\.1\.0$/ }).click()
  const notice = page.getByRole("dialog", { name: "Extensions can run code on your Haku server" })
  await expect(notice).toContainText("Haku doesn’t review extensions")
  await capture(page, info, "K8a-code-notice")
  await notice.getByRole("button", { name: "Continue" }).click()
  const dialog = page.getByRole("dialog", { name: "Install Bus arrivals 1.1.0?" })
  const permissions = dialog.getByRole("region", { name: "Runs on your Haku server" })
  await expect(permissions).toContainText("Contacts datamall2.mytransport.sg")
  await expect(permissions).toContainText("Uses your exact location")
  await expect(permissions).toContainText("Sends your LTA account key only to datamall2.mytransport.sg")
  await expect(permissions).toContainText("stores up to 4 MB on this server")
  await expect(permissions.getByText("Internet", { exact: true })).toBeVisible()
  await expect(permissions.getByText("Exact location", { exact: true })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Install and allow" })).toBeVisible()
  await capture(page, info, "K8b-runtime-install-preview")
})

test("once the notice was seen, an extension that runs code goes straight to its permissions", async ({ page }) => {
  await mockExtensions(page, { codeNoticeSeen: true })
  await page.goto(`extensions/${busRepository}`)
  await page.getByRole("button", { name: /^Install 1\.1\.0$/ }).click()
  await expect(page.getByRole("dialog", { name: "Install Bus arrivals 1.1.0?" }).getByRole("button", { name: "Install and allow" })).toBeVisible()
})

test("an update asks again only when it adds permissions (HAK-213)", async ({ page }, info) => {
  await mockExtensions(page, { busWidening: [
    { kind: "host", text: "Connects to api.example-transit.net" },
    { kind: "actions", text: "Responds when someone uses its widgets’ controls, such as play or a switch" },
  ] })
  await page.goto("extensions?tab=installed")
  const table = page.getByRole("table", { name: "Installed extensions" })
  await table.getByRole("button", { name: "Bus arrivals actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Bus arrivals to 1.1.0?" })
  const added = update.getByRole("region", { name: "New in 1.1.0" })
  await expect(added.getByRole("listitem")).toHaveText(["Connects to api.example-transit.net", "Responds when someone uses its widgets’ controls, such as play or a switch"])
  await expect(update.getByRole("button", { name: "Update and allow" })).toBeVisible()
  await capture(page, info, "K8c-runtime-update-widened")
})

test("an update that asks for nothing new applies without asking again", async ({ page }) => {
  await mockExtensions(page, { busWidening: [] })
  await page.goto("extensions?tab=installed")
  await page.getByRole("table", { name: "Installed extensions" }).getByRole("button", { name: "Bus arrivals actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Bus arrivals to 1.1.0?" })
  await expect(update.getByText("This update asks for nothing new.")).toBeVisible()
  await expect(update.getByRole("button", { name: "Update to 1.1.0" })).toBeVisible()
  await expect(update.getByRole("button", { name: "Update and allow" })).toHaveCount(0)
})
