import { readFileSync } from "node:fs"
import type { Page } from "@playwright/test"
import { defaultDisplaySettings, type V1Configuration } from "@haku/contracts"
import { homeAssistantId, integrationProviders } from "./integration-providers"

// A household with something on every page, so each page can be watched going from its placeholders to its content.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const now = Date.now()
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
const list = (items: unknown[]) => ({ items, nextCursor: null })

const owner = { id: id(1), username: "kai", role: "owner", active: true, oidcLinked: true, lastSeenAt: ago(1), joinedAt: ago(90_000), spaceIds: [] }
const editors = ["Ada", "Ben", "Chloe"].map((username, index) => ({ ...owner, id: id(2 + index), username, role: "editor", oidcLinked: false, spaceIds: [id(10)] }))
const spaces = ["Home", "Studio", "Cabin", "Office"].map((name, index) => ({ id: id(10 + index), name, archived: false, isDefault: !index }))
const profile = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 }
const pages = ["Home", "Weather", "Photos"].map((name, index) => ({ id: `page-${index}`, name, background: null, widgets: [], layouts: { landscape: { type: "grid" as const, placements: [] } } }))
const configuration: V1Configuration = {
  formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: profile }, pages, pageOrder: pages.map(page => page.id), homePageId: "page-0",
}
const displays = ["Kitchen panel", "Hallway", "Desk", "Bedside", "Studio wall", "Cabin door", "Office"].map((name, index) => ({
  id: id(20 + index), spaceId: spaces[0]!.id, name, activeRevisionId: id(40 + index), lastSeenAt: ago(0), publishedAt: ago(9_000), profile, archived: false, publishedControlCount: index,
}))
const integrations = ["Home Assistant · Home", "Bus arrivals", "Home Assistant · Cabin"].map((name, index) => ({
  id: id(60 + index), name, kind: "extension", enabled: true, status: "ready", allowDeviceControl: true, lastGoodAt: ago(3), extensionId: index === 1 ? id(80) : homeAssistantId,
}))
const resources = ["Front light", "Porch light", "Bedroom AC", "Outdoor temperature", "Family calendar"].map((label, index) => ({
  id: id(70 + index), integrationId: integrations[0]!.id, label, capabilities: [["light.power.v1"], ["light.power.v1"], ["climate.control.v1"], ["sensor.number.v1"], ["media.playback.v1"]][index],
  availability: "ready", allowDeviceControl: true, enabled: true, disabledAt: null, publishedWidgetCount: 1,
}))
const readout = (JSON.parse(readFileSync(new URL("../../server/src/v1/modules/widgets/builtins.json", import.meta.url), "utf8")) as { key: string }[]).find(item => item.key === "haku.readout")!
const repositories = ["example-public/haku-bus-arrivals", "example-public/haku-tides", "example-public/haku-trains"]
const manifest = (repository: string, version: string) => ({
  formatVersion: 1, id: "example.bus", title: repository.split("haku-")[1]!.replace("-", " ").replace(/^./, letter => letter.toUpperCase()), description: "Live arrivals for the stops near you, with the next three departures of every service.", repository, version, compatibility: { serverMajor: 1 },
  widgets: [{ path: "arrivals.widget.json", sha256: "c".repeat(64) }],
  connection: { settings: [{ key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 256 }] },
  runtime: { module: { path: "runtime/module.js", sha256: "e".repeat(64) }, refreshSeconds: 30, network: [{ host: "transport.example", purpose: "Arrival times" }], local: [],
    sendTo: { accountKey: ["transport.example"] }, storageBytes: 1_048_576, actions: false },
})
const pin = { githubId: "9000", commit: "a".repeat(40), manifestDigest: "9f".repeat(32) }
const releaseOf = (repository: string) => ({ ...pin, version: "1.1.0", repository, origin: "official", manifest: manifest(repository, "1.1.0"), codeNoticeSeen: true,
  widgets: [{ key: "example.bus.readout", title: "Arrivals", release: "1.1.0", package: { ...readout, key: "example.bus.readout", title: "Arrivals", release: "1.1.0" } }] })
const installed = { id: id(80), packageKey: "example.bus", repository: repositories[0]!, origin: "official", githubId: "9000", activeVersion: "1.0.0", previousVersion: null, testBuild: null,
  manifest: manifest(repositories[0]!, "1.0.0"), commit: pin.commit, manifestDigest: pin.manifestDigest,
  update: { policy: "notify", override: null, outdated: false, blocked: null, checkedAt: ago(20), problem: null, skipped: [], candidate: { version: "1.1.0", seenAt: ago(20), waiting: null, appliesAfter: null }, watchUntil: null, lastEvent: null } }
const source = (n: number, label: string) => ({ id: id(n), label, integrationName: "Google", enabled: true, color: "blue" })
const calendars = [source(90, "Family"), source(91, "Work"), source(92, "School")]
const release = { version: "0.2.0", publishedAt: ago(9_000), url: "https://github.com/satorusaka/Haku/releases", notes: ["Guided first-time setup", "Displays page as a grid", "Overview in ruled sections"], moreNotes: 0 }

const answers: Record<string, unknown> = {
  "/spaces": list(spaces), "/accounts": list([owner, ...editors]), "/invitations": list([]),
  "/notifications": { items: [], unreadCount: 0, readThrough: null },
  "/integrations": list(integrations),
  "/integration-providers": integrationProviders([installed, ...repositories.slice(1).map((repository, index) => ({ ...installed, id: id(81 + index), manifest: manifest(repository, "1.0.0") }))], 2),
  "/extensions/catalog": { officialStatus: "ready", community: { enabled: false, offered: false, status: null }, items: repositories.map(repository => ({ repository, origin: "official", listedIn: "official", title: manifest(repository, "1.1.0").title, version: "1.1.0", author: null, description: null })) },
  "/extensions/installed": list([installed]), "/extensions/sources": list([{ id: id(95), repository: repositories[1], githubId: "9001" }]),
  [`/extensions/installed/${installed.id}`]: { extension: installed, release: { commit: pin.commit, manifestDigest: pin.manifestDigest, version: "1.0.0", manifest: installed.manifest }, rollback: null },
  [`/extensions/installed/${installed.id}/update`]: { update: { ...releaseOf(installed.repository), runtimeWidening: [] } },
  [`/extensions/installed/${installed.id}/impact`]: { connections: [], displayIds: [displays[0]!.id] },
  "/extensions/computers": { items: [] }, "/extensions/developer-mode": { enabled: false },
  "/widgets": list([{ id: id(160), key: "example.bus.readout", title: "Arrivals", activeVersionId: id(161), retired: false, extension: { id: installed.id, title: "Bus arrivals", version: "1.0.0" } }]),
  [`/widgets/${id(160)}/versions/${id(161)}`]: { id: id(161), definitionId: id(160), digest: "e".repeat(64), createdAt: ago(20_000), package: releaseOf(installed.repository).widgets[0]!.package },
  "/extensions/update-policy": { policy: "automatic" },
  "/extensions/releases": { latestCompatible: "1.1.0", items: ["1.1.0", "1.0.0"].map(version => ({ version, publishedAt: ago(20_000), prerelease: false, compatibility: "compatible", needsHaku: null,
    notes: [{ kind: "item", text: "Shows the next three departures" }, { kind: "item", text: "Clearer message when a stop has no service" }] })) },
  "/household": { version: 4, location: { label: "Home", latitude: 1.35, longitude: 103.82, timeZone: "Asia/Singapore" }, timeZone: "Asia/Singapore", timeZoneSet: true,
    formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" }, pinSet: false },
  "/household/defaults": { calendars: calendars.map(item => item.id), addNewCalendars: true, holidayCalendar: null, weather: null, mediaPlayer: null,
    resolved: { calendars: calendars.map(item => item.id), holidayCalendar: null, weather: null, mediaPlayer: null }, sources: { calendars, weather: [], mediaPlayer: [] } },
  "/auth/sessions": [{ id: id(97), current: true, createdAt: ago(9_000), expiresAt: ago(-9_000) }, { id: id(98), current: false, createdAt: ago(12_000), expiresAt: ago(-7_000) }],
  "/about": { version: "v0.2.0", server: { address: "haku.home.arpa", startedAt: ago(4_000), commit: "f9ebfb8c0ffee", builtAt: ago(9_000), database: "PostgreSQL 18.7 · schema 112", platform: "Linux · x86_64" } },
  "/about/releases": { status: "current", running: release, latest: release },
  "/owner/audit": list(["display.publish", "display.create", "integration.create", "display.publish", "account.login", "display.publish", "pairing.claim"].map((action, index) => ({
    id: id(100 + index), at: ago(60 * index), actorType: "owner", actorId: null, action, targetIds: [], result: "success", requestId: id(120 + index) }))),
  "/owner/overview": {
    range: "7d", generatedAt: ago(0), current: { displaysTotal: 7, displaysOnline: 7, integrationsTotal: 3, integrationsReady: 3, resourcesReady: 12, resourcesStale: 1, resourcesUnavailable: 3 },
    samples: Array.from({ length: 20 }, (_, index) => ({ at: ago(500 * (20 - index)), displaysTotal: 7, displaysOnline: 5 + index % 3, integrationsTotal: 3, integrationsReady: 3, resourcesReady: 10 + index % 4, resourcesStale: 1, resourcesUnavailable: 3 })),
    activity: ["2026-12-20", "2026-12-21", "2026-12-22"].map((day, index) => ({ day, publishing: 4 - index, sharing: 0, people: 1, integrations: 1, displays: 1, other: 0 })),
    commands: { confirmed: 30, different: 1, failed: 0, unknown: 1, canceled: 0, pending: 0 },
  },
  ...Object.fromEntries(spaces.flatMap((space, index) => [[`/spaces/${space.id}/displays`, list(index ? [] : displays)], [`/spaces/${space.id}/members`, list(editors.map(editor => ({ spaceId: space.id, userId: editor.id, joinedAt: ago(20_000) })))]])),
  ...Object.fromEntries(displays.flatMap(display => [
    [`/displays/${display.id}`, display],
    [`/owner/displays/${display.id}/live`, { displayId: display.id, snapshot: { revisionId: display.activeRevisionId, projectionVersion: 1, configuration, definitions: [], widgets: [], navigation: null } }],
    [`/displays/${display.id}/settings`, { version: 1, settings: defaultDisplaySettings, viewport: null, schedule: { source: "custom", timeZone: "Asia/Singapore", days: [] } }],
    [`/displays/${display.id}/publications/${display.activeRevisionId}`, { id: display.activeRevisionId, displayId: display.id, configuration, publishedAt: display.publishedAt }],
    [`/displays/${display.id}/draft`, { version: 1, configuration, activeRevisionId: display.activeRevisionId }],
    [`/displays/${display.id}/activity`, list(["display.publish", "pairing.claim", "display.create", "display.publish", "display.publish", "display.publish"].map((action, index) => ({
      id: id(140 + index), at: ago(30 * index), actorType: "owner", actorId: null, actorName: "kai", action, targetIds: [display.id] })))],
    [`/displays/${display.id}/screen`, { pairingId: id(150), pairedAt: ago(20_000), lastSeenAt: ago(0), online: true, client: { browser: "Chromium 131", os: "Linux", address: "192.168.1.42" },
      screen: { widthCssPx: 800, heightCssPx: 480, devicePixelRatio: 2 }, appVersion: "0.2.0", showing: { revisionId: display.activeRevisionId, pageId: "page-0", since: ago(20) } }],
  ])),
  ...Object.fromEntries(integrations.flatMap(integration => [
    [`/integrations/${integration.id}`, integration], [`/integrations/${integration.id}/resources`, list(resources)], [`/integrations/${integration.id}/write-impact`, []],
    [`/integrations/${integration.id}/connection`, { id: integration.id, name: integration.name, kind: integration.kind, endpoint: "http://192.168.1.20:8123", signedIn: false, settings: {} }],
    [`/integrations/${integration.id}/replacement`, { resources: [{ id: resources[0]!.id, label: resources[0]!.label, needs: ["light.power.v1"], widgetCount: 1, householdDefault: false, match: null }], candidates: [],
      displays: displays.slice(0, 2).map(({ id, name }) => ({ id, name, published: true, unpublishedEdits: false, widgets: [[resources[0]!.id]] })), photoDisplays: 0 }],
  ])),
}

export const studioPaths = {
  overview: "overview", displays: "displays", display: `displays/${displays[0]!.id}`, spaces: "spaces", space: `spaces/${spaces[0]!.id}`,
  integrations: "integrations", "add-integration": "integrations/new", integration: `integrations/${integrations[0]!.id}`,
  discover: "extensions", installed: "extensions/installed", updates: "extensions/updates", sources: "extensions/sources", extension: `extensions/${repositories[0]}`,
  people: "people", activity: "activity", settings: "settings", calendars: "settings/calendars", account: "account", about: "about",
}

/** Answers for everything a page asks. While `held`, only what the shell needs to draw itself gets an answer. */
export async function mockStudio(page: Page, { role = "owner" } = {}) {
  let open = () => {}
  let gate = Promise.resolve()
  const unanswered = new Set<string>()
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/v1/, "")
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, setupOpen: false, encrypted: true, account: { ...owner, role }, oidcAvailable: true, oidcOnly: false } })
    await gate
    if (path === "/extensions/icon") return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="#0b8f5a"/></svg>' })
    const repository = url.searchParams.get("repository") ?? ""
    if (path === "/extensions/catalog/summary") {
      const { widgets, manifest, version } = releaseOf(repository)
      return route.fulfill({ json: { repository, version, manifest, widgets, capabilities: [] } })
    }
    if (path === "/extensions/catalog/release") return route.fulfill({ json: releaseOf(repository) })
    if (path in answers) return route.fulfill({ json: answers[path] })
    unanswered.add(path)
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }) })
  })
  return {
    hold() { gate = new Promise(resolve => { open = resolve }) },
    release() { open(); gate = Promise.resolve() },
    unanswered,
  }
}
