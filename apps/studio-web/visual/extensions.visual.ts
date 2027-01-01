import { readFileSync } from "node:fs"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { integrationProviders } from "./integration-providers"

// Studio Extensions (Haku Flows K1–K34) against a mocked Server v1, so the screens are covered without GitHub.
const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`
const date = "2026-11-27T09:12:00.000Z"
const owner = { id: uuid("01"), username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [], lastSeenAt: date }
const repository = "example-public/haku-sample-temperature"
const pin = { githubId: "9000", commit: "a".repeat(40), manifestDigest: "9f2c" + "0".repeat(56) + "41ab" }
// A readout (HAK-330 releases ship format 1), from the seeded built-in with the extension's key.
const readout = (JSON.parse(readFileSync(new URL("../../server/src/v1/modules/widgets/builtins.json", import.meta.url), "utf8")) as
  { key: string; layouts: { footprint: string }[] }[]).find(item => item.key === "haku.readout")!
const widget = {
  ...readout, key: "example.temperature.readout", release: "1.0.0", title: "Temperature",
  layouts: readout.layouts.filter(layout => layout.footprint !== "1x1"),
}
const manifest = (version: string) => ({
  formatVersion: 1, id: "example.temperature", title: "Sample temperature readout", repository, version, compatibility: { serverMajor: 1 },
  widgets: [{ path: "temperature.widget.json", sha256: "c".repeat(64) }],
  connection: { settings: [{ key: "address", label: "Thermometer address", type: "address", required: true, maxLength: 256 }] },
  runtime: {
    module: { path: "runtime.js", sha256: "d".repeat(64) }, refreshSeconds: 30, network: [],
    local: [{ setting: "address", protocols: ["http", "https"], ports: [], topics: [], purpose: "Reads the temperature from your thermometer" }],
    sendTo: {}, storageBytes: 1024 * 1024, actions: false,
  },
})
const preview = (version: string, extra: Record<string, unknown> = {}) => ({
  ...pin, version, repository, origin: "official", manifest: manifest(version), codeNoticeSeen: true,
  widgets: [{ key: widget.key, title: widget.title, release: version, package: { ...widget, release: version, ...extra } }],
})
// Update state (HAK-399): 1.1.0 found under "Notify me", so it waits for the Owner.
const updateState = (extra: Record<string, unknown> = {}) => ({ policy: "notify", override: null, outdated: false, blocked: null, checkedAt: date, problem: null, skipped: [],
  candidate: { version: "1.1.0", seenAt: date, waiting: null, appliesAfter: null }, watchUntil: null, lastEvent: null, ...extra })
const installed = {
  id: uuid("61"), packageKey: "example.temperature", repository, origin: "official", githubId: pin.githubId,
  activeVersion: "1.0.0", previousVersion: null, testBuild: null, manifest: manifest("1.0.0"), commit: pin.commit, manifestDigest: pin.manifestDigest,
  update: updateState(),
}
const integration = { id: uuid("31"), name: "Living room thermometer", kind: "extension", status: "ready", enabled: true,
  allowDeviceControl: false, lastGoodAt: date }
const display = { id: uuid("21"), spaceId: uuid("11"), name: "Climate panel", archived: false, lastSeenAt: date,
  activeRevisionId: uuid("22"), publishedAt: date, publishedControlCount: 0,
  profile: { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 } }

// A bus arrivals extension that ships a runtime module (ADR-041, HAK-207).
const busRepository = "example-public/haku-bus-arrivals"
const busManifest = (version: string) => ({
  formatVersion: 1, id: "example.bus", title: "Bus arrivals", iconFile: { path: "release/icon.png", sha256: "f".repeat(64) }, repository: busRepository, version, compatibility: { serverMajor: 1 },
  widgets: [{ path: "arrivals.widget.json", sha256: "c".repeat(64) }],
  connection: { household: true, settings: [{ key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 256 }] },
  runtime: {
    module: { path: "runtime/module.js", sha256: "e".repeat(64) }, refreshSeconds: 30,
    network: [{ host: "datamall2.mytransport.sg", purpose: "Bus arrival times, stops and routes" }], local: [],
    location: { precision: "precise", purpose: "To list the bus stops near you" },
    sendTo: { accountKey: ["datamall2.mytransport.sg"] }, storageBytes: 4 * 1024 * 1024, actions: false,
  },
})
const busPreview = (version: string, codeNoticeSeen: boolean) => ({
  ...pin, version, repository: busRepository, origin: "own", manifest: busManifest(version), codeNoticeSeen,
  widgets: [{ key: "example.bus.arrivals", title: "Bus arrivals", release: version, package: { ...widget, key: "example.bus.arrivals", title: "Bus arrivals", release: version } }],
})

// The bus extension installed at 1.0.0, offered 1.1.0; widening is what 1.1.0 adds (HAK-213).
const busInstalled = {
  id: uuid("62"), packageKey: "example.bus", repository: busRepository, origin: "own", githubId: pin.githubId,
  activeVersion: "1.0.0", previousVersion: null, testBuild: null, manifest: busManifest("1.0.0"), commit: pin.commit, manifestDigest: pin.manifestDigest,
  update: updateState({ candidate: { version: "1.1.0", seenAt: date, waiting: "permissions", appliesAfter: null } }),
}
const macbook = { id: uuid("91"), name: "macbook-pro", os: "macOS", address: "192.168.1.24", createdAt: date, lastUsedAt: date,
  extension: { id: "example.bus", title: "Bus arrivals", repository: busRepository } }
type Widening = { kind: string; text: string }[]

type TestBuilds = { enabled: boolean; check?: object; refused?: { code: string; issues?: object[] }; replacedBy?: object; published?: string; computers?: Computer[]; code?: string }
type Computer = { id: string; name: string; live: boolean; waiting: object | null; [key: string]: unknown }

async function mockExtensions(page: Page, { installed: isInstalled = false, officialStatus = "ready", codeNoticeSeen = false,
  busWidening = undefined as Widening | undefined, extensions = undefined as unknown[] | undefined, householdPolicy = "notify",
  notifications = [] as unknown[], rcFrom = {}, testBuilds = undefined as TestBuilds | undefined,
  losses = [] as { id: string; name: string; widgets: string[]; photos: boolean; complications?: string[]; icons?: string[] }[], tooLarge = [] as string[],
  removal = { connections: [{ id: integration.id, name: integration.name }], displays: [{ id: display.id, name: display.name, widgetCount: 2, complicationCount: 0, photoBackground: false }] } } = {}) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice("/api/v1".length)
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, setupOpen: false, encrypted: true, oidcAvailable: true, oidcOnly: false, account: owner } })
    if (path === "/spaces") return route.fulfill({ json: list([{ id: uuid("11"), name: "Home", archived: false, isDefault: true }]) })
    if (path === `/spaces/${uuid("11")}/displays`) return route.fulfill({ json: list([display]) })
    if (path === "/extensions/catalog") return route.fulfill({ json: { officialStatus, community: { enabled: false, offered: false, status: null }, items: [
      { repository, origin: "official", listedIn: "official", title: "Sample temperature readout", version: "1.0.0", author: null, description: null },
      { repository: "kai-lab/haku-extras", origin: "own", listedIn: null, title: "kai-lab/haku-extras", version: null, author: null, description: null },
    ] } })
    if (path === "/extensions/catalog/summary") {
      // The Owner's repository has a bus extension; the catalog's is the temperature readout.
      const { widgets, manifest: held } = url.searchParams.get("repository") === repository ? preview("1.0.0") : busPreview("1.1.0", true)
      const of = url.searchParams.get("repository")!
      return route.fulfill({ json: { repository: of, version: held.version, manifest: { ...held, repository: of }, widgets, capabilities: [] } })
    }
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
      if (version === "2.0.0") return problem("INCOMPATIBLE_EXTENSION", { needsHaku: "0.3.0" })
      return route.fulfill({ json: preview(version ?? "1.0.0") })
    }
    if (path === "/extensions/releases") {
      const release = (version: string, day: number, extra = {}) => ({ version, publishedAt: `2026-11-${day}T09:00:00.000Z`,
        prerelease: false, compatibility: "compatible", needsHaku: null, notes: [], ...extra })
      return route.fulfill({ json: { latestCompatible: "1.1.0", items: [
        release("2.0.0", 21, { compatibility: "incompatible", needsHaku: "0.3.0" }), release("1.2.0-rc.1", 19, { prerelease: true, ...rcFrom }),
        release("1.1.0", 18, { notes: [
          { kind: "text", text: "The temperature widget now fits a single cell." }, { kind: "item", text: "Temperature adds a 1×1 size" }, { kind: "item", text: "Clearer message when the thermometer can’t be reached" },
        ] }), release("1.0.1", 12, { notes: [{ kind: "text", text: "Fixes readings below zero." }] }), release("1.0.0", 10),
      ] } })
    }
    if (path === "/extensions/installed") return route.fulfill({ json: list(extensions ?? (busWidening ? [busInstalled] : isInstalled ? [installed] : [])) })
    if (path === "/notifications") return route.fulfill({ json: { items: notifications, unreadCount: notifications.length, readThrough: null } })
    // A 192 px stand-in for the icon the server draws (HAK-592).
    if (path === "/extensions/icon") return route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="#0b8f5a"/><rect x="48" y="40" width="96" height="104" rx="20" fill="#fff"/><rect x="60" y="56" width="72" height="42" rx="8" fill="#0b8f5a"/></svg>' })
    if (testBuilds && path === "/extensions/developer-mode") {
      if (route.request().method() === "PUT") testBuilds.enabled = (route.request().postDataJSON() as { enabled: boolean }).enabled
      return route.fulfill({ json: { enabled: testBuilds.enabled } })
    }
    if (testBuilds?.refused && path === "/extensions/test-builds/check") {
      return route.fulfill({ status: 422, contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", status: 422, title: "Unprocessable Content", requestId: uuid("99"), ...testBuilds.refused }) })
    }
    if (testBuilds && path === "/extensions/computers") return route.fulfill({ json: { items: testBuilds.computers ?? [] } })
    if (testBuilds && path === "/extensions/computers/lookup") {
      const { code } = route.request().postDataJSON() as { code: string }
      return code === testBuilds.code ? route.fulfill({ json: macbook }) : route.fulfill({ status: 404, contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", status: 404, title: "Not Found", code: "NOT_FOUND", requestId: uuid("99") }) })
    }
    if (testBuilds && path === "/extensions/computers/approve") {
      testBuilds.computers = [{ ...macbook, live: true, waiting: null }]
      return route.fulfill({ status: 204 })
    }
    const computer = testBuilds?.computers?.find(item => path.startsWith(`/extensions/computers/${item.id}`))
    if (testBuilds && computer && route.request().method() === "DELETE") {
      testBuilds.computers = testBuilds.computers!.filter(item => item !== computer)
      return route.fulfill({ status: 204 })
    }
    if (testBuilds && computer && route.request().method() === "GET") return route.fulfill({ json: testBuilds.check })
    if (testBuilds && computer) {
      const next = testBuilds.replacedBy as typeof installed
      extensions = [next]
      testBuilds.computers = testBuilds.computers!.map(item => ({ ...item, waiting: null }))
      const { githubId: _, ...release } = { ...pin, commit: null, version: next.activeVersion, manifest: next.manifest }
      return route.fulfill({ status: 201, json: { extension: next, release, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [] } })
    }
    if (testBuilds && path === "/extensions/test-builds/check") return route.fulfill({ json: testBuilds.check })
    if (testBuilds?.replacedBy && path === "/extensions/test-builds") {
      const next = testBuilds.replacedBy as typeof installed
      extensions = [next]
      const { githubId: _, ...release } = { ...pin, commit: null, version: next.activeVersion, manifest: next.manifest }
      return route.fulfill({ status: 201, json: { extension: next, release, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [] } })
    }
    if (path === "/extensions/update-policy") return route.fulfill({ json: { policy: householdPolicy } })
    const named = extensions?.find(item => path.startsWith(`/extensions/installed/${(item as { id: string }).id}`)) as typeof installed | undefined
    if (named && path.endsWith("/check")) return route.fulfill({ json: named.update })
    if (named && testBuilds?.published && path.endsWith("/update")) return route.fulfill({ json: { update: busPreview(testBuilds.published, true) } })
    if (named && path === `/extensions/installed/${named.id}`) {
      const { githubId: _, ...release } = { ...pin, commit: testBuilds ? null : pin.commit, version: named.activeVersion, manifest: named.manifest }
      return route.fulfill({ json: { extension: named, release, rollback: null } })
    }
    if (named && path.endsWith("/update")) return route.fulfill({ json: { update: named.update.candidate ? preview(named.update.candidate.version) : null } })
    if (path.endsWith("/update-impact") && tooLarge.length) return route.fulfill({ status: 409, contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", status: 409, title: "Conflict", code: "EXTENSION_DISPLAY_TOO_LARGE", requestId: uuid("99"), affectedDisplayIds: tooLarge }) })
    if (path.endsWith("/update-impact")) return route.fulfill({ json: { displays: losses } })
    if (named && path.endsWith("/impact")) return route.fulfill({ json: { connections: [], displayIds: [] } })
    if (busWidening && path === `/extensions/installed/${busInstalled.id}`) {
      const { githubId: _, ...release } = { ...pin, version: "1.0.0", manifest: busManifest("1.0.0") }
      return route.fulfill({ json: { extension: busInstalled, release, rollback: null } })
    }
    if (busWidening && path === `/extensions/installed/${busInstalled.id}/update`) {
      const next = busPreview("1.1.0", true)
      const runtime = busWidening.length ? { ...next.manifest.runtime, actions: true,
        network: [...next.manifest.runtime.network, { host: "api.example-transit.net", purpose: "Service alerts" }] } : next.manifest.runtime
      return route.fulfill({ json: { update: { ...next, manifest: { ...next.manifest, runtime }, runtimeWidening: busWidening } } })
    }
    if (busWidening && path === `/extensions/installed/${busInstalled.id}/impact`) return route.fulfill({ json: { connections: [], displayIds: [] } })
    if (path === `/extensions/installed/${installed.id}`) {
      const { githubId: _, ...release } = { ...pin, version: "1.0.0", manifest: manifest("1.0.0") }
      return route.fulfill({ json: { extension: installed, release, rollback: null } })
    }
    if (path === `/extensions/installed/${installed.id}/update`) {
      return route.fulfill({ json: { update: preview("1.1.0", { layouts: [...widget.layouts, ...readout.layouts.filter(layout => layout.footprint === "1x1")] }) } })
    }
    if (path === `/extensions/installed/${installed.id}/impact`) {
      return route.fulfill({ json: { connections: [{ id: integration.id, name: integration.name }], displayIds: [display.id] } })
    }
    if (path === `/extensions/installed/${installed.id}/removal`) return route.fulfill({ json: removal })
    if (path === "/widgets") return route.fulfill({ json: list(isInstalled ? [{ id: uuid("81"), key: widget.key, title: widget.title,
      activeVersionId: uuid("82"), retired: false, extension: { id: uuid("83"), title: "Sample temperature readout", version: "1.0.0", author: null, description: null } }] : []) })
    if (path === `/widgets/${uuid("81")}/versions/${uuid("82")}`) {
      return route.fulfill({ json: { id: uuid("82"), definitionId: uuid("81"), digest: "e".repeat(64), package: widget, createdAt: date } })
    }
    if (path === "/integration-providers") return route.fulfill({ json: integrationProviders(isInstalled ? [installed] : []) })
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

test("Browse lists official extensions and your own and keeps the saved catalog when GitHub is unreachable", async ({ page }, info) => {
  await mockExtensions(page, { officialStatus: "stale" })
  await page.goto("extensions")
  await expect(page.getByText("Showing the saved catalog")).toBeVisible()
  const cards = page.getByRole("list", { name: "Extensions" })
  // Neither is installed: their names, icons and widgets come from their releases (HAK-594).
  await expect(cards.getByRole("heading", { level: 2 })).toHaveText(["Sample temperature readout", "Bus arrivals"])
  await expect(cards.getByRole("list", { name: "Widget previews" })).toHaveCount(2)
  await shot(page, info, "K2-extensions-browse-stale.png")
  await capture(page, info, "HAK-594-discover-rows")
  // The view is remembered on this device.
  await page.getByRole("radio", { name: "Grid" }).click()
  await expect(cards.getByRole("definition").filter({ hasText: "1.0.0" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("radio", { name: "Grid" })).toBeChecked()
  await expect(cards.getByRole("article")).toHaveCount(2)
  await capture(page, info, "HAK-594-discover-grid")
  await page.getByRole("radio", { name: "Yours" }).click()
  await expect(cards.getByRole("heading", { level: 2 })).toHaveText(["Bus arrivals"])
  await page.getByRole("searchbox", { name: "Search extensions" }).fill("nothing like this")
  await expect(page.getByRole("heading", { name: "No extensions match" })).toBeVisible()
})

test("Discover offers community extensions, and shows them once they're on (HAK-763)", async ({ page }, info) => {
  await mockExtensions(page)
  let state: "offered" | "on" | "off" = "offered"
  const community = "mira-dev/haku-tides", far = Array.from({ length: 12 }, (_, index) => `mira-dev/haku-more-${index}`)
  const sent: unknown[] = [], read: string[] = []
  await page.route("**/api/v1/extensions/community", route => {
    const { enabled } = route.request().postDataJSON() as { enabled: boolean }
    sent.push(enabled)
    state = enabled ? "on" : "off"
    return route.fulfill({ json: { enabled } })
  })
  await page.route("**/api/v1/extensions/catalog", route => route.fulfill({ json: { officialStatus: "ready",
    community: { enabled: state === "on", offered: state === "offered", status: state === "on" ? "ready" : null }, items: [
      { repository, origin: "official", listedIn: "official", title: "Sample temperature readout", version: "1.0.0", author: null, description: null },
      ...state === "on" ? [community, ...far].map((item, index) => ({ repository: item, origin: "community", listedIn: "community", title: index ? `More ${index}` : "Tides", version: "1.1.0", author: "Mira", description: "High and low water near you." })) : [],
    ] } }))
  await page.route("**/api/v1/extensions/catalog/summary?**", route => {
    const of = new URL(route.request().url()).searchParams.get("repository")!
    if (of.startsWith("mira-dev/")) read.push(of)
    return route.fallback()
  })
  await page.goto("extensions")
  const offer = page.getByRole("region", { name: "Community extensions" }), cards = page.getByRole("list", { name: "Extensions" })
  await expect(offer).toBeVisible()
  await expect(page.getByRole("radio", { name: "Community" })).toHaveCount(0)
  await capture(page, info, "HAK-763-offer")
  // Nothing is turned on before the Owner read what Haku checks.
  await offer.getByRole("button", { name: "Turn on" }).click()
  const dialog = page.getByRole("dialog", { name: "Turn on community extensions?" })
  await expect(dialog).toContainText("doesn’t test it")
  await capture(page, info, "HAK-763-turn-on")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  expect(sent).toEqual([])
  await offer.getByRole("button", { name: "Turn on" }).click()
  await dialog.getByRole("button", { name: "Turn on" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(offer).toHaveCount(0)
  await page.getByRole("radio", { name: "Community" }).click()
  await expect(cards.getByRole("heading", { level: 2 })).toHaveCount(13)
  await expect(cards.getByText("By Mira").first()).toBeVisible()
  // Only what comes near the screen is read.
  await expect.poll(() => read).toContain(community)
  expect(read).not.toContain(far.at(-1))
  await cards.getByRole("listitem").last().scrollIntoViewIfNeeded()
  await expect.poll(() => read).toContain(far.at(-1))
  // Sources turns it off at once, and asks again before it's on.
  await page.goto("extensions/sources")
  const toggle = page.getByRole("switch", { name: "Community catalog" })
  await expect(toggle).toBeChecked()
  await capture(page, info, "HAK-763-sources")
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(toggle).not.toBeChecked()
  expect(sent).toEqual([true, false])
  await page.goto("extensions")
  await expect(cards).toBeVisible()
  await expect(offer).toHaveCount(0)
})

test("Community shows what the catalog has, also when the Owner added its repository (HAK-776)", async ({ page }, info) => {
  await mockExtensions(page)
  const added = "kai-lab/haku-extras"
  let listed = true
  await page.route("**/api/v1/extensions/catalog", route => route.fulfill({ json: { officialStatus: "ready", community: { enabled: true, offered: false, status: "ready" }, items: [
    { repository, origin: "official", listedIn: "official", title: "Sample temperature readout", version: "1.0.0", author: null, description: null },
    { repository: added, origin: "own", listedIn: listed ? "community" : null, title: added, version: null, author: null, description: null },
  ] } }))
  await page.goto("extensions")
  const cards = page.getByRole("list", { name: "Extensions" })
  for (const name of ["Community", "Yours"]) {
    await page.getByRole("radio", { name }).click()
    await expect(cards.getByRole("heading", { level: 2 })).toHaveText(["Bus arrivals"])
  }
  await page.getByRole("radio", { name: "Community" }).click()
  await capture(page, info, "HAK-776-community-own")
  await page.goto("extensions/sources")
  await expect(page.getByRole("region", { name: "Community catalog" }).getByRole("listitem")).toHaveCount(1)
  // Nothing was searched for, so an empty catalog isn't a misspelling.
  listed = false
  await page.goto("extensions")
  await page.getByRole("radio", { name: "Community" }).click()
  await expect(page.getByText("No community extensions")).toBeVisible()
  await expect(page.getByText("Check the spelling")).toHaveCount(0)
  await capture(page, info, "HAK-776-community-empty")
})

test("Hide takes the community offer away (HAK-763)", async ({ page }) => {
  await mockExtensions(page)
  let offered = true
  await page.route("**/api/v1/extensions/community", route => { offered = false; return route.fulfill({ json: { enabled: false } }) })
  await page.route("**/api/v1/extensions/catalog", route => route.fulfill({ json: { officialStatus: "ready", community: { enabled: false, offered, status: null },
    items: [{ repository, origin: "official", listedIn: "official", title: "Sample temperature readout", version: "1.0.0", author: null, description: null }] } }))
  await page.goto("extensions")
  const offer = page.getByRole("region", { name: "Community extensions" })
  await offer.getByRole("button", { name: "Hide" }).click()
  await expect(offer).toHaveCount(0)
})

test("Discover's table has a line for each extension, and installs from it (HAK-768)", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto("extensions")
  await page.getByRole("radio", { name: "Table" }).click()
  const table = page.getByRole("table", { name: "Extensions" })
  await expect(table.getByRole("row")).toHaveCount(3)
  await capture(page, info, "HAK-768-discover-table")
  await page.reload()
  await expect(table.getByRole("button", { name: "Install Bus arrivals" })).toBeVisible()
  await table.getByRole("button", { name: "Install Bus arrivals" }).click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await table.getByRole("link", { name: "Sample temperature readout" }).click()
  await expect(page).toHaveURL(new RegExp(`/extensions/${repository}$`))
})

test("Refresh in Discover reads the catalog, then the releases that aren't installed (HAK-601)", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto("extensions")
  const cards = page.getByRole("list", { name: "Extensions" })
  await expect(cards.getByRole("list", { name: "Widget previews" })).toHaveCount(2)
  const read: string[] = []
  page.on("request", request => { if (request.url().includes("refresh=true")) read.push(new URL(request.url()).searchParams.get("repository") ?? "catalog") })
  const button = page.getByRole("button", { name: "Refresh extensions" })
  await capture(page, info, "HAK-601-discover-refresh")
  await button.click()
  await expect.poll(() => read).toEqual(["catalog", repository, "kai-lab/haku-extras"])
  await expect(button).toBeEnabled()
  await expect(cards.getByRole("list", { name: "Widget previews" })).toHaveCount(2)
  await page.route("**/api/v1/extensions/catalog?refresh=true", route => route.fulfill({ status: 503 }))
  await button.click()
  await expect(page.getByText("Couldn’t refresh extensions")).toBeVisible()
  await expect(cards.getByRole("listitem").first()).toBeVisible()
})

test("an added repository comes first in Discover until it's installed (HAK-657)", async ({ page }, info) => {
  await page.clock.install()
  await mockExtensions(page)
  let state: "before" | "added" | "installed" = "before"
  await page.route("**/api/v1/extensions/sources", route => {
    if (route.request().method() !== "POST") return route.fallback()
    state = "added"
    return route.fulfill({ status: 201, json: { id: uuid("72"), repository: busRepository, githubId: "9002" } })
  })
  await page.route("**/api/v1/extensions/catalog", route => route.fulfill({ json: { officialStatus: "ready", community: { enabled: false, offered: false, status: null }, items: [
    { repository, origin: "official", listedIn: "official", title: "Sample temperature readout", version: "1.0.0", author: null, description: null },
    ...state === "before" ? [] : [{ repository: busRepository, origin: "own", listedIn: null, title: busRepository, version: null, author: null, description: null }],
  ] } }))
  await page.route("**/api/v1/extensions/installed", route => state === "installed" ? route.fulfill({ json: { items: [busInstalled], nextCursor: null } }) : route.fallback())
  await page.goto("extensions")
  const others = page.getByRole("list", { name: "Extensions", exact: true }), added = page.getByRole("list", { name: "Just added" })
  await expect(others.getByRole("heading", { level: 2 })).toHaveText(["Sample temperature readout"])
  await expect(added).toHaveCount(0)
  // What was searched for doesn't hide the new extension.
  const search = page.getByRole("searchbox", { name: "Search extensions" })
  await page.getByRole("radio", { name: "Official" }).click()
  await search.fill("temperature")
  await page.getByRole("button", { name: "Add repository" }).click()
  const dialog = page.getByRole("dialog", { name: "Add repository" })
  await dialog.getByRole("textbox", { name: "Repository URL" }).fill(`https://github.com/${busRepository}`)
  await dialog.getByRole("button", { name: "Add repository" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(added.getByRole("heading", { level: 2 })).toHaveText(["Bus arrivals"])
  await expect(added.getByRole("list", { name: "Widget previews" })).toBeVisible()
  await expect(others.getByRole("heading", { level: 2 })).toHaveText(["Sample temperature readout"])
  await expect(search).toHaveValue("")
  await expect(page.getByRole("radio", { name: "All" })).toBeChecked()
  await capture(page, info, "HAK-657-just-added-rows")
  await page.getByRole("radio", { name: "Grid" }).click()
  await expect(added.getByRole("button", { name: "Install Bus arrivals" })).toBeVisible()
  await capture(page, info, "HAK-657-just-added-grid")
  // It's still first after looking at another page, and joins the others once it's installed.
  await page.getByRole("radio", { name: "Rows" }).click()
  await added.getByRole("link", { name: "Bus arrivals", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/extensions/${busRepository}$`))
  await page.goBack()
  await expect(added).toBeVisible()
  state = "installed"
  await page.clock.fastForward("01:00") // the installed list is read again
  await added.getByRole("link", { name: "Bus arrivals", exact: true }).click()
  await expect(page.getByRole("button", { name: /^Update/ }).first()).toBeVisible()
  await page.goBack()
  await expect(others.getByRole("heading", { level: 2 })).toHaveText(["Sample temperature readout", "Bus arrivals"])
  await expect(added).toHaveCount(0)
})

for (const view of ["Rows", "Grid"]) test(`Install in Discover's ${view} installs without leaving it, and the text opens the extension (HAK-717, HAK-777)`, async ({ page }, info) => {
  await mockExtensions(page)
  let done = false, failing = true, checks = 0
  const extras = { ...busPreview("1.1.0", true), repository: "kai-lab/haku-extras", manifest: { ...busManifest("1.1.0"), repository: "kai-lab/haku-extras" } }
  const busExtras = { ...busInstalled, repository: extras.repository, activeVersion: "1.1.0", manifest: extras.manifest }
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route("**/api/v1/extensions/installed", route => {
    if (route.request().method() === "POST") {
      done = true
      return route.fulfill({ status: 201, json: { extension: busExtras, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [],
        release: { ...pin, githubId: undefined, version: "1.1.0", manifest: extras.manifest } } })
    }
    return done ? route.fulfill({ json: { items: [busExtras], nextCursor: null } }) : route.fallback()
  })
  await page.route("**/api/v1/extensions/catalog/release?*", async route => {
    if (!route.request().url().includes("haku-extras")) return route.fallback()
    checks++
    if (failing) return route.fulfill({ status: 422, contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", status: 422, title: "Unprocessable Content", code: "EXTENSION_ARTIFACT_MISMATCH", requestId: uuid("99") }) })
    await held
    return route.fulfill({ json: extras })
  })
  await page.goto("extensions")
  await page.getByRole("radio", { name: view }).click()
  const row = page.getByRole("list", { name: "Extensions" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Bus arrivals", level: 2 }) })
  const install = row.getByRole("button", { name: "Install Bus arrivals" })
  // A release that fails its checks says so in its row, and can be tried again.
  await capture(page, info, `HAK-777-discover-${view}`)
  await install.click()
  await expect(row.getByRole("alert")).toHaveText("This release failed Haku’s checks, so nothing was installed.")
  failing = false
  await install.click()
  await expect(install).toHaveAttribute("aria-disabled", "true")
  await expect(row.getByRole("alert")).toHaveCount(0)
  // A second click while the release is checked doesn't open the page behind the button.
  const box = (await install.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page).toHaveURL(/\/extensions$/)
  release()
  const dialog = page.getByRole("dialog", { name: "Install Bus arrivals 1.1.0?" })
  await expect(dialog).toBeVisible()
  expect(checks).toBe(2)
  await capture(page, info, `HAK-717-install-in-discover-${view}`)
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(install).toBeFocused()
  await install.click()
  await dialog.getByRole("button", { name: "Install and allow" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/extensions$/)
  await expect(row.getByText("Installed", { exact: true })).toBeVisible()
  await expect(row.getByRole("link", { name: "Set up connection" })).toHaveAttribute("href", new RegExp(`/integrations/new\\?extension=${busInstalled.id}$`))
  await capture(page, info, `HAK-717-installed-in-discover-${view}`)
  // The link lies over the text, so the click is aimed at the text and lands on the link.
  await row.getByText(view === "Grid" ? "Yours" : "Yours · ").click({ force: true })
  await expect(page).toHaveURL(/\/extensions\/kai-lab\/haku-extras$/)
})

test("an extension's detail previews its widget and states what installing changes", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${repository}`)
  await expect(page.getByRole("list", { name: "Widget previews" }).getByRole("article", { name: "Living room" }).first()).toBeVisible()
  await expect(page.getByRole("region", { name: "Access" })).toContainText("The device you enter for Thermometer address")
  await expect(page.getByRole("region", { name: "Release", exact: true })).toContainText("1 integration · 1 widget")
  await shot(page, info, "K7-extension-detail.png")
  await page.getByRole("button", { name: "Install 1.0.0" }).click()
  const dialog = page.getByRole("dialog", { name: "Install Sample temperature readout 1.0.0?" })
  await expect(dialog).toContainText("1 integration · 1 widget")
  await expect(dialog).toContainText("sha256:9f2c…41ab")
  await shot(page, info, "K8-install-preview.png")
})

test("an extension's widgets drift until someone takes over (HAK-593)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.setViewportSize({ width: 390, height: 844 })
  await mockExtensions(page)
  await page.goto(`extensions/${repository}`)
  const strip = page.getByRole("list", { name: "Widget previews" })
  const offset = () => strip.evaluate(list => new DOMMatrix(getComputedStyle(list).transform).m41)
  await expect(strip.getByRole("article").first()).toBeVisible()
  const start = await offset()
  await expect.poll(offset).toBeGreaterThan(start + 2)
  await page.getByRole("button", { name: "Next widget" }).click()
  await expect.poll(() => strip.evaluate(list => list.getAnimations().length)).toBe(0)
  await expect.poll(offset).toBe(0)
  expect(await strip.evaluate(list => list.parentElement!.scrollLeft)).toBeGreaterThan(0)
})

test("an extension's widgets stand still with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockExtensions(page)
  await page.goto(`extensions/${repository}`)
  const strip = page.getByRole("list", { name: "Widget previews" })
  await expect(strip.getByRole("article").first()).toBeVisible()
  expect(await strip.evaluate(list => list.getAnimations().length)).toBe(0)
})

test("releases that fail their checks or need another server can't be installed", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${repository}?version=1.0.1`)
  await expect(page.getByRole("alert").filter({ hasText: "This release failed Haku’s checks, so nothing was installed." })).toContainText(
    "temperature.widget.json doesn’t match the digest in its manifest: expected sha256:9f2c…41ab, received sha256:77e0…c913.")
  await expect(page.getByRole("button", { name: "Install 1.0.1" })).toBeDisabled()
  await shot(page, info, "K10-release-failed-checks.png")
  await page.goto(`extensions/${repository}?version=2.0.0`)
  await expect(page.getByRole("alert").filter({ hasText: "Version 2.0.0 needs Haku 0.3.0 or newer." })).toContainText(
    "Update Haku to install it. 1.1.0 is the newest release that works on this server.")
  await expect(page.getByRole("button", { name: "Install 2.0.0" })).toBeDisabled()
  await shot(page, info, "K11-incompatible-release.png")
  await capture(page, info, "HAK-604-release")
  await page.getByRole("tab", { name: "Releases · 5" }).click()
  const rows = page.getByRole("list", { name: "Releases" }).locator(":scope > li")
  await expect(rows.filter({ hasText: "2.0.0" })).toContainText("Needs Haku 0.3.0")
  await expect(rows.filter({ hasText: "1.2.0-rc.1" })).toContainText("Prerelease")
  await shot(page, info, "K11-releases.png")
  await capture(page, info, "HAK-604-releases")
  // Installing the newest compatible release instead checks it, then opens its install preview.
  await page.getByRole("button", { name: "Install 1.1.0 instead" }).click()
  await expect(page.getByRole("dialog", { name: "Install Sample temperature readout 1.1.0?" })).toBeVisible()
})

test("a release with settings this server doesn't know says it needs a newer Haku (HAK-603)", async ({ page }, info) => {
  await mockExtensions(page, { rcFrom: { compatibility: "incompatible", needsHaku: null } })
  await page.goto(`extensions/${repository}?version=1.0.0`)
  await page.getByRole("tab", { name: "Releases · 5" }).click()
  await expect(page.getByRole("list", { name: "Releases" }).locator(":scope > li").filter({ hasText: "1.2.0-rc.1" })).toContainText("Needs a newer Haku")
  await capture(page, info, "HAK-603-releases")
})

test("Installed shows updates and the update, rollback and removal previews", async ({ page }, info) => {
  await mockExtensions(page, { installed: true })
  await page.goto("extensions/installed")
  const table = page.getByRole("table", { name: "Installed extensions" })
  await expect(table.getByText("Update 1.1.0", { exact: true })).toBeVisible()
  await expect(table).toContainText("Climate panel")
  await shot(page, info, "K29-extensions-installed.png")
  await table.getByRole("button", { name: "Sample temperature readout actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })
  await expect(update).toContainText("Temperature adds 1×1")
  await expect(update).toContainText("Climate panel")
  // Every version between the installed one and the update, and no prerelease (HAK-591).
  const notes = update.getByRole("region", { name: "What’s new" })
  await expect(notes.getByRole("heading", { level: 4 })).toHaveText([/^1\.1\.0/, /^1\.0\.1/])
  await expect(notes).toContainText("Fixes readings below zero.")
  await capture(page, info, "HAK-591-update-notes")
  await shot(page, info, "K30-update-preview.png")
  await update.getByRole("button", { name: "Cancel" }).click()
  await expect(update).toHaveCount(0)
  await table.getByRole("button", { name: "Sample temperature readout actions" }).click()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  const removal = page.getByRole("dialog", { name: "Remove Sample temperature readout?" })
  await expect(removal).toContainText("2 widgets will be removed from Climate panel.")
  await expect(removal).toContainText("Its connection and saved settings will be deleted.")
  await expect(removal.getByRole("button", { name: "Remove", exact: true })).toBeEnabled()
  await capture(page, info, "K34-remove-in-use")
  await shot(page, info, "K34-remove-in-use.png")
})

test("An update names what it removes from displays before it runs (HAK-659)", async ({ page }, info) => {
  const loses = (index: string, name: string, widgets: string[], photos = false, complications: string[] = []) => ({ id: uuid(index), name, widgets, complications, photos })
  const open = async (losses: (ReturnType<typeof loses> & { icons?: string[] })[]) => {
    await page.unrouteAll({ behavior: "ignoreErrors" })
    await mockExtensions(page, { installed: true, losses })
    await page.goto("extensions/installed")
    await page.getByRole("button", { name: "Sample temperature readout actions" }).click()
    await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
    return page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })
  }
  const one = await open([loses("21", "Climate panel", ["Temperature"])])
  await expect(one.getByRole("alert")).toHaveText("Temperature will be removed from Climate panel.Rolling back to 1.0.0 won’t bring it back.")
  await one.getByRole("alert").scrollIntoViewIfNeeded()
  await capture(page, info, "HAK-659-one")
  const sent = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith("/release"))
  await one.getByRole("button", { name: "Update to 1.1.0" }).click()
  expect((await sent).postDataJSON()).toMatchObject({ version: "1.1.0", allowRemoval: true })

  const many = await open([loses("21", "Kitchen", ["Temperature", "Temperature", "Humidity"], true), loses("22", "Hall", ["Humidity"])])
  await expect(many.getByRole("alert")).toContainText("4 widgets will be removed from 2 displays.")
  await expect(many.getByRole("alert").getByRole("listitem")).toHaveText(["Kitchen: Temperature ×2, Humidity", "Hall: Humidity"])
  await expect(many.getByRole("alert")).toContainText("Photos on Kitchen will stop updating.")
  await many.getByRole("alert").scrollIntoViewIfNeeded()
  await capture(page, info, "HAK-659-many")

  const mixed = await open([loses("21", "Kitchen", ["Humidity"], false, ["Fine dust"])])
  await expect(mixed.getByRole("alert")).toContainText("1 widget and 1 complication will be removed from Kitchen.")
  await expect(mixed.getByRole("alert").getByRole("listitem")).toHaveText(["Humidity, Fine dust"])

  const photos = await open([loses("21", "Kitchen", [], true)])
  await expect(photos.getByRole("alert")).toHaveText("Photos on Kitchen will stop updating.")

  // An icon the release no longer adds goes back to the widget's own; the update still runs (doc 34).
  const icons = await open([{ ...loses("21", "Kitchen", []), icons: ["Double-decker bus"] }])
  await expect(icons.getByRole("alert")).toHaveText("The Double-decker bus icon on Kitchen will go back to the widget’s default.")
  await icons.getByRole("alert").scrollIntoViewIfNeeded()
  await capture(page, info, "HAK-337-icon-leaving")
})

test("An update names a display it would make too big, with a way to its editor (HAK-709)", async ({ page }, info) => {
  await mockExtensions(page, { installed: true, tooLarge: [display.id] })
  await page.goto("extensions/installed")
  await page.getByRole("button", { name: "Sample temperature readout actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const dialog = page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })
  await expect(dialog.getByRole("alert")).toHaveText("Climate panel would be too big with 1.1.0.Remove some widgets there and publish, then update.")
  await expect(dialog.getByRole("link", { name: "Climate panel" })).toHaveAttribute("href", new RegExp(`/displays/${display.id}/editor$`))
  await expect(dialog.getByRole("button", { name: "Update to 1.1.0" })).toBeDisabled()
  await dialog.getByRole("alert").scrollIntoViewIfNeeded()
  await capture(page, info, "HAK-709-too-large")
})

test("Remove counts widgets over several displays, and says nothing when nothing uses the extension (HAK-643)", async ({ page }, info) => {
  const panel = (index: string, name: string, widgetCount: number, photoBackground = false) => ({ id: uuid(index), name, widgetCount, complicationCount: 0, photoBackground })
  const open = async (removal: { connections: { id: string; name: string }[]; displays: ReturnType<typeof panel>[] }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" })
    await mockExtensions(page, { installed: true, removal })
    await page.goto("extensions/installed")
    await page.getByRole("button", { name: "Sample temperature readout actions" }).click()
    await page.getByRole("menuitem", { name: "Remove" }).click()
    return page.getByRole("dialog", { name: "Remove Sample temperature readout?" })
  }
  const several = await open({ connections: [], displays: [panel("a1", "Kitchen", 2), panel("a2", "Hallway", 1, true), panel("a3", "Study", 0, true)] })
  await expect(several).toContainText("3 widgets will be removed from 2 displays.")
  await expect(several).toContainText("Backgrounds with its photos will be cleared.")
  await expect(several.getByRole("listitem")).toHaveText([/Kitchen\s+· 2 widgets/, /Hallway\s+· 1 widget, background/, /Study\s+· background/])
  await capture(page, info, "HAK-643-remove-several")
  const unused = await open({ connections: [], displays: [] })
  await expect(unused).toContainText("This deletes its widgets from Haku.")
  await expect(unused).not.toContainText("will be")
  await expect(unused.getByRole("button", { name: "Remove", exact: true })).toBeEnabled()
})

test("Add integration lists an installed extension beside the built-ins", async ({ page }, info) => {
  await mockExtensions(page, { installed: true })
  await page.goto("integrations/new")
  const kinds = page.getByRole("list", { name: "Integrations to add" })
  await expect(kinds.getByRole("button", { name: "Connect Sample temperature readout" })).toBeVisible()
  await expect(kinds).toContainText("Extension")
  // A named product shows its logo, and the others a symbol on a tile of the same size (HAK-644).
  const logo = kinds.getByRole("listitem").filter({ hasText: "Home Assistant" }).locator("img")
  await expect(logo).toHaveJSProperty("naturalWidth", 192)
  await expect(logo).toHaveCSS("width", "40px")
  await capture(page, info, "I2-add-integration")
  await shot(page, info, "I2-add-integration.png")
})

test("an extension that runs code shows the one-time notice, then what it can reach, and asks to install and allow", async ({ page }, info) => {
  await mockExtensions(page)
  await page.goto(`extensions/${busRepository}`)
  const reach = page.getByRole("region", { name: "Access" })
  await expect(reach.getByRole("listitem").first()).toContainText("datamall2.mytransport.sg")
  await expect(reach.getByRole("listitem").first()).toContainText("Gets your LTA account key")
  await expect(reach).toContainText("Exact location")
  await capture(page, info, "K7a-runtime-extension-detail")
  await page.getByRole("button", { name: /^Install 1\.1\.0$/ }).click()
  const notice = page.getByRole("dialog", { name: "Extensions can run code on your Haku server" })
  await expect(notice).toContainText("It doesn’t check repositories you add")
  await capture(page, info, "K8a-code-notice")
  await notice.getByRole("button", { name: "Continue" }).click()
  const dialog = page.getByRole("dialog", { name: "Install Bus arrivals 1.1.0?" })
  const permissions = dialog.getByRole("region", { name: "Runs on your Haku server" })
  await expect(permissions).toContainText("Contacts datamall2.mytransport.sg")
  await expect(permissions).toContainText("Uses the household’s exact location")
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
  await page.goto("extensions/installed")
  const table = page.getByRole("table", { name: "Installed extensions" })
  await table.getByRole("button", { name: "Bus arrivals actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Bus arrivals to 1.1.0?" })
  const added = update.getByRole("region", { name: "New access in 1.1.0" })
  await expect(added.getByRole("listitem")).toHaveText(["Connects to api.example-transit.net", "Responds when someone uses its widgets’ controls, such as play or a switch"])
  await expect(update.getByRole("button", { name: "Update and allow" })).toBeVisible()
  await capture(page, info, "K8c-runtime-update-widened")
})

test("an update that asks for nothing new applies without asking again", async ({ page }, info) => {
  await mockExtensions(page, { busWidening: [] })
  await page.goto("extensions/installed")
  await page.getByRole("table", { name: "Installed extensions" }).getByRole("button", { name: "Bus arrivals actions" }).click()
  await page.getByRole("menuitem", { name: "Update to 1.1.0" }).click()
  const update = page.getByRole("dialog", { name: "Update Bus arrivals to 1.1.0?" })
  await expect.poll(() => update.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(192)
  const access = update.getByRole("button", { name: "Access Nothing new" })
  await expect(update.getByRole("region", { name: "Runs on your Haku server" })).toHaveCount(0)
  await access.click()
  await expect(update.getByRole("region", { name: "Runs on your Haku server" })).toBeVisible()
  await capture(page, info, "HAK-591-update-access-open")
  await expect(update.getByRole("button", { name: "Update to 1.1.0" })).toBeVisible()
  await expect(update.getByRole("button", { name: "Update and allow" })).toHaveCount(0)
})

test("Installed shows the update rule and what each extension's updates are doing (HAK-399)", async ({ page }, info) => {
  const hours = (count: number) => new Date(Date.parse(date) + count * 3_600_000).toISOString()
  const automatic = { policy: "automatic", override: null }
  const extensions = [
    { ...installed, update: updateState({ ...automatic, candidate: { version: "1.1.0", seenAt: date, waiting: null, appliesAfter: hours(24) } }) },
    { ...busInstalled, update: updateState({ ...automatic, candidate: null }) },
    { ...installed, id: uuid("63"), packageKey: "example.calendar", repository: "example-public/haku-calendar", origin: "own",
      manifest: { ...manifest("2.4.1"), title: "School calendar" }, activeVersion: "2.4.1",
      update: updateState({ ...automatic, candidate: { version: "3.0.0", seenAt: date, waiting: "major", appliesAfter: null } }) },
    { ...installed, id: uuid("64"), packageKey: "example.energy", repository: "example-public/haku-energy", origin: "own",
      manifest: { ...manifest("1.3.0"), title: "Solar and battery" }, activeVersion: "1.3.0", previousVersion: "1.3.1",
      update: updateState({ ...automatic, candidate: null, skipped: ["1.3.1"],
        lastEvent: { kind: "rolledBack", from: "1.3.1", to: "1.3.0", at: new Date(Date.now() - 3 * 3_600_000).toISOString() } }) },
  ]
  await mockExtensions(page, { installed: true, extensions, householdPolicy: "automatic" })
  await page.goto("extensions/installed")
  const table = page.getByRole("table", { name: "Installed extensions" })
  await expect(table.getByText("Updates to 1.1.0", { exact: true })).toBeVisible()
  await expect(table.getByText("3.0.0 waits for you", { exact: true })).toBeVisible()
  await expect(table.getByText("Rolled back to 1.3.0", { exact: true })).toBeVisible()
  await expect(table.getByText("Up to date", { exact: true })).toBeVisible()
  await capture(page, info, "K29a-installed")
  if (info.project.name === "desktop-1440") {
    // The sidebar opens Extensions to its pages, with the one showing marked.
    const nav = page.getByRole("navigation", { name: "Main" })
    await expect(nav.getByRole("link", { name: "Installed" })).toHaveAttribute("aria-current", "page")
    await nav.getByRole("link", { name: "Updates" }).click()
    await expect(page).toHaveURL(/extensions\/updates$/)
  } else await page.goto("extensions/updates")
  // Each update is its own block, with every version it brings (HAK-593).
  const temperature = page.getByRole("region", { name: "Sample temperature readout" })
  await expect(temperature).toContainText("1.0.0 → 1.1.0")
  const versions = temperature.getByRole("list", { name: "New versions" })
  await expect(versions.getByRole("heading", { level: 3 })).toHaveText(["1.1.0", "1.0.1"])
  await expect(versions).toContainText("Fixes readings below zero.")
  await expect(page.getByRole("region", { name: "School calendar" })).toContainText("New major version")
  await capture(page, info, "K29b-updates")
  await versions.getByRole("button", { name: "Release notes of 1.0.1" }).click()
  await expect(versions.getByRole("button", { name: "Release notes of 1.0.1" })).toHaveAttribute("aria-expanded", "false")
  const history = page.getByRole("region", { name: "History" })
  await expect(history).toContainText("Rolled back from 1.3.1 to 1.3.0")
  await expect(history).toContainText("1.3.1 skipped")
  await expect(history.getByRole("button", { name: "Allow 1.3.1 again" })).toBeVisible()
  await page.getByRole("button", { name: "Check now" }).click()
  await expect(page.getByText("Checked just now")).toBeVisible()
  await page.goto("extensions")
  await capture(page, info, "K29e-discover")
  await page.goto("extensions/sources")
  await expect(page.getByRole("region", { name: "Official catalog" })).toContainText("Sample temperature readout")
  const own = page.getByRole("region", { name: "Your repositories" })
  await expect(own.getByRole("link", { name: "Bus arrivals" })).toBeVisible()
  await expect(own.getByRole("button", { name: "Remove kai-lab/haku-extras" })).toBeVisible()
  await capture(page, info, "K29f-sources")
})

test("Update all updates what needs nothing decided and leaves the rest (HAK-775)", async ({ page }, info) => {
  const named = (suffix: string, title: string, waiting: string | null = null) => ({ ...installed, id: uuid(suffix), packageKey: `example.${suffix}`,
    repository: `example-public/haku-${suffix}`, manifest: { ...manifest("1.0.0"), title }, update: updateState({ candidate: { version: "1.1.0", seenAt: date, waiting, appliesAfter: null } }) })
  const extensions = [named("63", "Jellyfin"), named("64", "Uptime Kuma", "minor"), named("65", "Seerr", "permissions"), named("66", "Synology"), named("67", "Plex")]
  await mockExtensions(page, { installed: true, extensions })
  const updated: string[] = []
  await page.route("**/api/v1/extensions/installed/*/update-impact?*", route => route.fulfill({ json: {
    displays: route.request().url().includes(uuid("66")) ? [{ id: display.id, name: display.name, widgets: ["Storage"], complications: [], photos: false }] : [] } }))
  await page.route("**/api/v1/extensions/installed/*/release", route => {
    const extension = extensions.find(item => route.request().url().includes(item.id))!
    if (extension.id === uuid("64") && !updated.includes("refused")) {
      updated.push("refused")
      return route.fulfill({ status: 503, contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", status: 503, title: "Service Unavailable", code: "EXTENSION_CATALOG_UNAVAILABLE", requestId: uuid("99") }) })
    }
    updated.push(extension.manifest.title)
    extensions.splice(extensions.indexOf(extension), 1)
    const { githubId: _, ...release } = { ...pin, version: "1.1.0", manifest: extension.manifest }
    return route.fulfill({ json: { extension: { ...extension, activeVersion: "1.1.0" }, release, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [] } })
  })
  await page.goto("extensions/updates")
  await expect(page.getByRole("button", { name: "Update to 1.1.0" })).toHaveCount(5)
  await capture(page, info, "HAK-775-updates")
  await page.getByRole("button", { name: "Update all" }).click()
  const dialog = page.getByRole("dialog", { name: "Update all extensions?" })
  await expect(dialog.getByRole("listitem").filter({ hasText: "Seerr" })).toContainText("Skipped: asks for more access")
  await expect(dialog.getByRole("listitem").filter({ hasText: "Synology" })).toContainText("Skipped: removes something from a display")
  await expect(dialog.getByRole("button", { name: "Update 3 extensions" })).toBeEnabled()
  await capture(page, info, "HAK-775-dialog")
  await dialog.getByRole("button", { name: "Update 3 extensions" }).click()
  // One that fails says why and doesn't stop the next.
  await expect(dialog.getByRole("listitem").filter({ hasText: "Uptime Kuma" }).getByRole("alert")).toBeVisible()
  await expect(dialog.getByRole("img", { name: "Updated" }).or(dialog.getByLabel("Updated"))).toHaveCount(2)
  expect(updated).toEqual(["Jellyfin", "refused", "Plex"])
  await capture(page, info, "HAK-775-failed")
  await dialog.locator("[data-slot$=footer]").getByRole("button", { name: "Close" }).click()
  await expect(page.getByRole("button", { name: "Update to 1.1.0" })).toHaveCount(3)
  // What is left can be tried again.
  await page.getByRole("button", { name: "Update all" }).click()
  await dialog.getByRole("button", { name: "Update 1 extension" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("1 extension updated.")).toBeVisible()
})

test("Update all says once that GitHub's limit is reached and links to Connect GitHub (HAK-825)", async ({ page }, info) => {
  const named = (suffix: string, title: string) => ({ ...installed, id: uuid(suffix), packageKey: `example.${suffix}`,
    repository: `example-public/haku-${suffix}`, manifest: { ...manifest("1.0.0"), title }, update: updateState({ candidate: { version: "1.1.0", seenAt: date, waiting: null, appliesAfter: null } }) })
  await mockExtensions(page, { installed: true, extensions: [named("63", "Plex"), named("64", "Seerr"), named("65", "Synology")] })
  let account: { login: string } | null = null
  await page.route("**/api/v1/extensions/github", route => route.fulfill({ json: { configured: true, account, rejected: false } }))
  await page.route("**/api/v1/extensions/installed/*/update-impact?*", route => route.fulfill({ json: { displays: [] } }))
  await page.route("**/api/v1/extensions/installed/*/release", route => route.fulfill({ status: 429, contentType: "application/problem+json",
    body: JSON.stringify({ type: "about:blank", status: 429, title: "Too Many Requests", code: "GITHUB_RATE_LIMITED", requestId: uuid("99"),
      retryAt: "2026-12-30T02:20:00.000Z", githubConnected: Boolean(account) }) }))
  const dialog = page.getByRole("dialog", { name: "Update all extensions?" })
  const run = async () => {
    await page.goto("extensions/updates")
    await page.getByRole("button", { name: "Update all" }).click()
    await dialog.getByRole("button", { name: "Update 3 extensions" }).click()
    await expect(dialog.getByText("Not updated")).toHaveCount(3)
    await expect(dialog.getByRole("alert")).toHaveCount(1)
    await expect(dialog.getByRole("alert")).toContainText(/Try again after 10:20/)
  }
  await run()
  await capture(page, info, "HAK-825-limit")
  await dialog.getByRole("link", { name: "Connect GitHub" }).click()
  await expect(page).toHaveURL(/extensions\/sources#github-account$/)
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Connect GitHub" })).toBeInViewport()
  await capture(page, info, "HAK-825-sources")
  // With an account connected there is nothing to connect.
  account = { login: "kai" }
  await run()
  await expect(dialog.getByRole("link", { name: "Connect GitHub" })).toHaveCount(0)
})

test("an extension's page shows its update rule, the waiting update and skipped versions (HAK-399)", async ({ page }, info) => {
  const temperature = { ...installed, previousVersion: "0.9.0", update: updateState({ policy: "notify", override: "notify",
    skipped: ["1.0.5"], lastEvent: { kind: "updated", from: "0.9.0", to: "1.0.0", at: new Date(Date.now() - 5 * 3_600_000).toISOString() } }) }
  await mockExtensions(page, { installed: true, extensions: [temperature], householdPolicy: "automatic" })
  await page.goto(`extensions/${repository}`)
  const updates = page.getByRole("region", { name: "Updates" })
  await expect(updates.getByRole("combobox", { name: "Install" })).toHaveText("Notify me")
  await expect(updates).toContainText("Updated0.9.0 → 1.0.0")
  await expect(updates).toContainText("Skipped1.0.5")
  await expect(updates.getByRole("button", { name: "Allow 1.0.5 again" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Used on" })).toContainText("No published displays")
  const about = page.getByRole("region", { name: "About" })
  await expect(about).toContainText("→ 1.1.0 available")
  const news = page.getByRole("region", { name: "What’s new" })
  await expect(news).toContainText("The temperature widget now fits a single cell.")
  await expect(news.getByRole("button", { name: "Skip" })).toBeVisible()
  await capture(page, info, "K29c-extension-updates")
  // Releases are grouped around the installed one, with their notes (HAK-593).
  await page.getByRole("tab", { name: "Releases · 5" }).click()
  await expect(page.getByRole("region", { name: "Newer than yours" }).getByRole("listitem").filter({ hasText: "2.0.0" })).toContainText("Needs Haku 0.3.0")
  await expect(page.getByRole("region", { name: "Installed" }).getByRole("heading", { level: 3 })).toHaveText(["1.0.0"])
  await capture(page, info, "HAK-593-releases")
  await about.getByRole("button", { name: "Update to 1.1.0" }).click()
  await expect(page.getByRole("dialog", { name: "Update Sample temperature readout to 1.1.0?" })).toBeVisible()
})

test("an extension's page shows the memory and CPU its connections use (HAK-516)", async ({ page }, info) => {
  await mockExtensions(page, { busWidening: [] })
  const connection = (id: string, name: string) => ({ ...integration, id, name, kind: "extension", extensionId: busInstalled.id })
  const home = connection(uuid("a1"), "Bus arrivals"), office = connection(uuid("a2"), "Office bus arrivals")
  await page.route("**/api/v1/integrations", route => route.fulfill({ json: { items: [integration, home, office], nextCursor: null } }))
  const usage = (memoryBytes: number, cpuPercent: number) => ({ running: true, restarts: 0, location: { asked: "none", approximate: false },
    trustedCertificates: [], untrustedCertificates: [], module: "example.bus", startedAt: date, lastRefreshAt: date,
    calls: { catalog: 1, refresh: 9, invoke: 0, message: 0 }, failedCalls: 0, budgetHits: 0, requests: 9, refused: 0, refusedBy: {},
    bytesIn: 0, openConnections: 0, droppedMessages: 0, usage: { memoryBytes, engineBytes: 1, cpuPercent }, logs: [] })
  await page.route(`**/api/v1/integrations/${home.id}/runtime`, route => route.fulfill({ json: usage(19_922_944, 0.4) }))
  await page.route(`**/api/v1/integrations/${office.id}/runtime`, route => route.fulfill({ json: usage(17_825_792, 0.2) }))
  await page.goto(`extensions/${busRepository}`)
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Connections", exact: true }) })
  await expect(section.getByText("19 MB RAM · 0.4% CPU")).toBeVisible()
  await expect(section.getByText("36 MB RAM · 0.6% CPU")).toBeVisible()
  await expect(section.getByRole("link", { name: "Office bus arrivals" })).toBeVisible()
  await capture(page, info, "K30-extension-usage")
})

test("an extension that a Haku update left behind says it needs an update (HAK-713)", async ({ page }, info) => {
  const extensions = [
    { ...installed, update: updateState({ outdated: true }) },
    { ...installed, ...busTestBuild, id: uuid("65"), update: updateState({ outdated: true, candidate: null }) },
  ]
  const notifications = [{ id: "extension-outdated:1", at: new Date(Date.now() - 5 * 60_000).toISOString(), unread: true, kind: "extensionOutdated",
    extension: { id: uuid("65"), label: "Bus arrivals", repository: busRepository }, version: "1.2.0+8ce35753796a" }]
  await mockExtensions(page, { installed: true, extensions, notifications })
  await page.goto("extensions/installed")
  await expect(page.getByRole("table", { name: "Installed extensions" }).getByText("Needs an update", { exact: true })).toHaveCount(2)
  await page.getByRole("button", { name: "Notifications, 1 unread" }).click()
  const tray = page.getByRole("list", { name: "Notifications" })
  await expect(tray).toContainText("Bus arrivals needs an update")
  await expect(tray).toContainText("Some of its widgets in 1.2.0 don’t work with this version of Haku.")
  await capture(page, info, "K29e-outdated")
})

test("a blocked extension says why, and offers to remove it (HAK-764)", async ({ page }) => {
  const reason = "Sends your account key to another server."
  const blocked = { ...busInstalled, origin: "community", update: updateState({ blocked: reason, candidate: null }) }
  const notifications = [{ id: "extension-blocked:1", at: new Date(Date.now() - 5 * 60_000).toISOString(), unread: true, kind: "extensionBlocked",
    extension: { id: busInstalled.id, label: "Bus arrivals", repository: busRepository }, reason }]
  await mockExtensions(page, { installed: true, extensions: [blocked], notifications })
  await page.goto("extensions/installed")
  await expect(page.getByRole("table", { name: "Installed extensions" }).getByText("Blocked", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Notifications, 1 unread" }).click()
  await page.getByRole("list", { name: "Notifications" }).getByRole("link", { name: /Bus arrivals is blocked/ }).click()
  await expect(page).toHaveURL(new RegExp(busRepository))
  const alert = page.getByRole("alert").filter({ hasText: "is blocked" })
  await expect(alert).toContainText(reason)
  await expect(page.getByRole("link", { name: "Set up connection" })).toHaveCount(0)
  await alert.getByRole("button", { name: "Remove" }).click()
  await expect(page.getByRole("dialog", { name: /Remove/ })).toBeVisible()
})

test("the tray says what Haku did with updates, and why one waits (HAK-400)", async ({ page }, info) => {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  const extension = (label: string, repo: string) => ({ id: uuid("61"), label, repository: repo })
  const notifications = [
    { id: "extension-event:1", at: ago(20), unread: true, kind: "extensionRolledBack", extension: extension("Solar and battery", "example-public/haku-energy"), from: "1.3.1", to: "1.3.0" },
    { id: "extension-event:2", at: ago(90), unread: true, kind: "extensionUpdated", extension: extension("Sample temperature readout", repository), from: "1.0.0", to: "1.1.0" },
    { id: "extension-update:3", at: ago(300), unread: true, kind: "extensionUpdateAvailable", extension: extension("School calendar", "example-public/haku-calendar"), version: "3.0.0", reason: "major" },
    { id: "extension-update:4", at: ago(600), unread: true, kind: "extensionUpdateAvailable", extension: extension("Bus arrivals", busRepository), version: "1.1.0", reason: null },
    { id: "held:5", at: ago(10), unread: true, kind: "displayHeldBack", display: { id: uuid("71"), name: "Kitchen" }, widget: { label: "Bus arrivals" },
      kept: "2.3.0", latest: "2.4.0", problem: { code: "RESOURCE_UNAVAILABLE", message: "Choose an active, enabled resource." } },
  ]
  await mockExtensions(page, { installed: true, notifications })
  await page.goto("extensions/installed")
  await page.getByRole("button", { name: "Notifications, 5 unread" }).click()
  const tray = page.getByRole("list", { name: "Notifications" })
  await expect(tray).toContainText("Kitchen kept Bus arrivals 2.3.0")
  await expect(tray).toContainText("2.4.0 needs a change: Choose an active, enabled resource.")
  await expect(tray).toContainText("Solar and battery rolled back to 1.3.0")
  await expect(tray).toContainText("Sample temperature readout updated to 1.1.0")
  await expect(tray).toContainText("A new major version can change how it works")
  await expect(tray).toContainText("Your update rule is Notify me")
  await capture(page, info, "K29d-tray-updates")
})

const busTestBuild = { ...busInstalled, activeVersion: "1.2.0", previousVersion: "1.0.0", manifest: busManifest("1.2.0"), commit: null,
  testBuild: { file: "bus-1.2.0.haku", uploadedAt: date, computer: null }, update: updateState({ candidate: null }) }
const busCheck = (replaces: object | null, runtimeWidening: Widening = []) => {
  const { widgets, manifest } = busPreview("1.2.0", true)
  return { repository: busRepository, version: "1.2.0", manifest, manifestDigest: pin.manifestDigest, widgets, capabilities: [], codeNoticeSeen: true,
    runtimeWidening, icon: null, replaces, displayIds: replaces ? [display.id] : [] }
}
const allAccess = [{ kind: "host", text: "Contact datamall2.mytransport.sg" }]
const file = { name: "bus-1.2.0.haku", mimeType: "", buffer: Buffer.from("a packed extension") }

test("Developer mode shows the upload, which installs a new test build once its access is allowed (HAK-600)", async ({ page }, info) => {
  await mockExtensions(page, { extensions: [], testBuilds: { enabled: false, check: busCheck(null, allAccess), replacedBy: { ...busTestBuild, previousVersion: null } } })
  await page.goto("extensions/sources")
  const section = page.getByRole("region", { name: "Developer mode" })
  await expect(section.getByRole("switch")).not.toBeChecked()
  await expect(section.getByRole("button", { name: "Choose file" })).toHaveCount(0)
  await section.scrollIntoViewIfNeeded()
  await capture(page, info, "HAK-600-off")
  await section.getByRole("switch").click()
  await expect(section.getByRole("button", { name: "Choose file" })).toBeVisible()
  await section.locator("input[type=file]").setInputFiles(file)
  const dialog = page.getByRole("dialog", { name: "Install Bus arrivals 1.2.0 as a test build?" })
  await expect(dialog).toContainText("bus-1.2.0.haku")
  await expect(dialog).toContainText("Contacts datamall2.mytransport.sg")
  await capture(page, info, "HAK-600-new")
  const upload = page.waitForRequest(request => /\/test-builds\?/.test(request.url()))
  await dialog.getByRole("button", { name: "Install and allow" }).click()
  const sent = await upload
  expect(Object.fromEntries(new URL(sent.url()).searchParams)).toEqual({ file: "bus-1.2.0.haku", manifestDigest: pin.manifestDigest, allowRuntime: "true" })
  expect(sent.headers()["content-type"]).toBe("application/octet-stream")
  await expect(dialog).toHaveCount(0)
  await expect(section.getByRole("status")).toHaveText("Bus arrivals 1.2.0 is installed.")
  await expect(section.getByRole("listitem")).toContainText("Test build")
  await capture(page, info, "HAK-600-sources")
})

test("a file Haku can't install says which part is wrong (HAK-600)", async ({ page }, info) => {
  await mockExtensions(page, { extensions: [], testBuilds: { enabled: true, refused: { code: "INVALID_EXTENSION_ARTIFACT",
    issues: [{ path: "/arrivals.widget.json", code: "invalid", message: "Haku runs widget format 1. Build the widget with the current haku-sdk." }] } } })
  await page.goto("extensions/sources")
  await page.getByRole("region", { name: "Developer mode" }).locator("input[type=file]").setInputFiles(file)
  const dialog = page.getByRole("dialog", { name: "Haku can’t install this file" })
  await expect(dialog.getByRole("alert")).toContainText("arrivals.widget.json: Haku runs widget format 1.")
  await expect(dialog.getByRole("button", { name: "Choose another file" })).toBeVisible()
  await capture(page, info, "HAK-600-refused")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  // Not an extension at all: the one thing wrong is about the whole file.
  await mockExtensions(page, { extensions: [], testBuilds: { enabled: true, refused: { code: "INVALID_EXTENSION_FILE",
    issues: [{ path: "", code: "INVALID", message: "This isn’t an extension packed with haku pack." }] } } })
  await page.getByRole("region", { name: "Developer mode" }).locator("input[type=file]").setInputFiles(file)
  await expect(dialog.getByRole("alert")).toHaveText("This isn’t an extension packed with haku pack.")
})

test("a test build replaces the published version at once and says which displays change (HAK-600)", async ({ page }, info) => {
  await mockExtensions(page, { extensions: [{ ...busInstalled, update: updateState({ candidate: null }) }], testBuilds: { enabled: true,
    check: busCheck({ id: busInstalled.id, version: "1.0.0", testBuild: false }, allAccess), replacedBy: busTestBuild } })
  await page.goto("extensions/sources")
  await page.getByRole("region", { name: "Developer mode" }).locator("input[type=file]").setInputFiles(file)
  const dialog = page.getByRole("dialog", { name: "Replace Bus arrivals 1.0.0 with a test build?" })
  await expect(dialog).toContainText("You can go back to 1.0.0 at any time.")
  await expect(dialog).toContainText("Climate panel changes right away")
  await expect(dialog).toContainText("Contacts datamall2.mytransport.sg")
  await capture(page, info, "HAK-600-replace")
  await dialog.getByRole("button", { name: "Replace and allow" }).click()
  await expect(dialog).toHaveCount(0)
})

test("a test build's page takes the next build, and offers the published versions instead of updates (HAK-600)", async ({ page }, info) => {
  await mockExtensions(page, { extensions: [busTestBuild], testBuilds: { enabled: true, published: "1.1.0",
    check: busCheck({ id: busInstalled.id, version: "1.2.0", testBuild: true }, [{ kind: "host", text: "Contact api.example-transit.net" }]), replacedBy: busTestBuild } })
  await page.goto("extensions/installed")
  await expect(page.getByRole("table").getByText("Test build")).toBeVisible()
  await capture(page, info, "HAK-600-installed")
  await page.goto(`extensions/${busRepository}`)
  await expect(page.getByRole("region", { name: "About" })).toContainText("Test build")
  await expect(page.getByRole("region", { name: "Updates" })).toHaveCount(0)
  await expect(page.getByRole("region", { name: "What’s new" })).toHaveCount(0)
  await expect(page.getByRole("region", { name: "Test build" })).toContainText("bus-1.2.0.haku")
  const published = page.getByRole("region", { name: "Published version" })
  await expect(published).toContainText("1.1.0 is on GitHub")
  await expect(published).toContainText("1.0.0 was here before")
  await capture(page, info, "HAK-600-extension")
  await published.getByRole("button", { name: "Go back" }).click()
  const back = page.getByRole("dialog", { name: "Go back to Bus arrivals 1.0.0?" })
  await expect(back.getByRole("button", { name: "Go back to 1.0.0" })).toBeVisible()
  await capture(page, info, "HAK-600-go-back")
  await back.getByRole("button", { name: "Cancel" }).click()
  await published.getByRole("button", { name: "Install 1.1.0" }).click()
  const install = page.getByRole("dialog", { name: "Install the published Bus arrivals 1.1.0?" })
  await expect(install).toContainText("It replaces your test build.")
  await install.getByRole("button", { name: "Cancel" }).click()
  await expect(install).toHaveCount(0)
  await page.getByRole("region", { name: "About" }).locator("input[type=file]").setInputFiles(file)
  const next = page.getByRole("dialog", { name: "Replace the Bus arrivals test build?" })
  await expect(next.getByRole("region", { name: "New access in 1.2.0" })).toContainText("api.example-transit.net")
  await expect(next.getByRole("button", { name: "Replace and allow" })).toBeVisible()
})

const waitingBuild = (first: boolean) => ({ version: "1.2.0", receivedAt: date, first, access: ["Contact api.example-transit.net"] })
const liveBuild = { ...busTestBuild, testBuild: { file: "example.bus-1.2.0.haku", uploadedAt: date, computer: "macbook-pro" } }

test("a computer connects with the code in its terminal, and its first build is installed from the list (HAK-621)", async ({ page }, info) => {
  const testBuilds: TestBuilds = { enabled: true, code: "K7M4QX", check: busCheck(null, allAccess), replacedBy: { ...liveBuild, previousVersion: null } }
  await mockExtensions(page, { extensions: [], testBuilds })
  await page.goto("extensions/sources")
  const section = page.getByRole("region", { name: "Developer mode" })
  await section.getByRole("button", { name: "Connect computer" }).click()
  const dialog = page.getByRole("dialog", { name: "Connect a computer" })
  await expect(dialog).toContainText(/npx haku dev --server http/)
  await expect(dialog.getByRole("button", { name: "Connect" })).toBeDisabled()
  await dialog.getByRole("textbox").first().click()
  await page.keyboard.type("ABCDEF")
  await expect(dialog.getByRole("alert")).toHaveText("No terminal shows this code.")
  for (let index = 0; index < 6; index++) await page.keyboard.press("Backspace")
  await page.keyboard.type("k7m4qx")
  await expect(dialog).toContainText("macbook-pro")
  await expect(dialog).toContainText(busRepository)
  await capture(page, info, "HAK-621-connect")
  await dialog.getByRole("button", { name: "Connect" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(section.getByRole("status")).toHaveText("macbook-pro is connected.")
  const computers = section.getByRole("list", { name: "Computers" })
  await expect(computers).toContainText("Live")

  testBuilds.computers = [{ ...macbook, live: true, waiting: waitingBuild(true) }]
  await page.reload()
  await capture(page, info, "HAK-621-first")
  await computers.getByRole("button", { name: "Review the build from macbook-pro" }).click()
  const install = page.getByRole("dialog", { name: "Install Bus arrivals 1.2.0 as a test build?" })
  await expect(install).toContainText("macbook-pro")
  await capture(page, info, "HAK-621-install")
  const sent = page.waitForRequest(request => request.method() === "POST" && request.url().endsWith(`/computers/${macbook.id}/build`))
  await install.getByRole("button", { name: "Install and allow" }).click()
  expect((await sent).postDataJSON()).toEqual({ manifestDigest: pin.manifestDigest })
  await expect(install).toHaveCount(0)
  await expect(section.getByRole("status")).toHaveText("Bus arrivals 1.2.0 is installed.")
  await expect(section.getByRole("list", { name: "Test builds" })).toContainText("Live")
  await capture(page, info, "HAK-621-sources")
  await computers.getByRole("button", { name: "Remove macbook-pro, Bus arrivals" }).click()
  await expect(computers).toHaveCount(0)
  await expect(section.getByRole("status")).toHaveText("macbook-pro was removed.")
  await expect(section.getByRole("list", { name: "Test builds" })).toContainText("Test build")
})

test("a live extension says so, and a build that needs new access waits on its page (HAK-621)", async ({ page }, info) => {
  const testBuilds: TestBuilds = { enabled: true, computers: [{ ...macbook, live: true, waiting: null }], replacedBy: liveBuild,
    check: busCheck({ id: busInstalled.id, version: "1.2.0", testBuild: true }, [{ kind: "host", text: "Contact api.example-transit.net" }]) }
  const extension = { id: macbook.extension.id, label: "Bus arrivals", repository: busRepository }
  await mockExtensions(page, { extensions: [liveBuild], testBuilds, notifications: [
    { id: "n1", at: new Date().toISOString(), unread: true, kind: "extensionBuildWaiting", extension, computer: "macbook-pro", first: false },
    { id: "n2", at: new Date().toISOString(), unread: true, kind: "extensionBuildWaiting", extension: { ...extension, label: "Trains" }, computer: "macbook-pro", first: true },
  ] })
  await page.goto(`extensions/${busRepository}`)
  const about = page.getByRole("region", { name: "About" })
  await expect(about).toContainText("Live")
  await expect(about.getByRole("button", { name: "Upload build" })).toHaveCount(0)
  await expect(page.getByRole("region", { name: "Test build" })).toContainText("macbook-pro")
  await capture(page, info, "HAK-621-page")

  testBuilds.computers = [{ ...macbook, live: true, waiting: waitingBuild(false) }]
  await page.goto("extensions/installed")
  await expect(page.getByRole("table").getByText("Live")).toBeVisible()
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await expect(page.getByRole("link", { name: /Trains is ready to try/ })).toHaveAttribute("href", /extensions\/sources$/)
  await capture(page, info, "HAK-621-bell")
  await page.getByRole("link", { name: /Bus arrivals needs new access/ }).click()
  await expect(page.getByRole("status").filter({ hasText: "The newest build needs new access." })).toBeVisible()
  await capture(page, info, "HAK-621-waiting")
  await page.getByRole("button", { name: "Review the build from macbook-pro" }).click()
  const dialog = page.getByRole("dialog", { name: "Allow new access?" })
  await expect(dialog.getByRole("region", { name: "New access in 1.2.0" })).toContainText("api.example-transit.net")
  await capture(page, info, "HAK-621-access")
  await dialog.getByRole("button", { name: "Allow and install" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText("The newest build needs new access.")).toHaveCount(0)
})
