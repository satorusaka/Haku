import { expect, test, type Page } from "@playwright/test"

// Overview (Haku Flows X7, Z1) against a mocked Server v1, with a fixed clock so "online" and dates are stable.
const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`
const now = new Date("2026-11-21T09:41:00+08:00")
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
const owner = { id: uuid("01"), username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [] as string[], lastSeenAt: minutesAgo(0) }
const editor = { ...owner, id: uuid("02"), username: "Mika", role: "editor", spaceIds: [uuid("11")] }
const spaces = [{ id: uuid("11"), name: "Kitchen", archived: false, isDefault: true }, { id: uuid("12"), name: "Studio flat", archived: false, isDefault: false }]
const profile = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 }
const display = (suffix: string, spaceId: string, name: string, lastSeenAt: string | null, published = true) => ({
  // Display revision ids end with the display's own suffix, so the wall's live mock can find them.
  id: uuid(suffix), spaceId, name, archived: false, lastSeenAt, activeRevisionId: published ? uuid("9" + suffix.slice(1)) : null,
  publishedAt: published ? minutesAgo(600) : null, publishedControlCount: 1, profile,
})
const integrations = [
  { id: uuid("31"), name: "HA · Home", kind: "home-assistant", status: "ready", enabled: true, allowDeviceControl: true, lastGoodAt: minutesAgo(1) },
  { id: uuid("32"), name: "HA · Cabin", kind: "home-assistant", status: "offline", enabled: true, allowDeviceControl: false, lastGoodAt: minutesAgo(300) },
]
const audit = [
  ["display.publish", 60], ["integration.write.enable", 3000], ["resource.share", 6000], ["membership.assign", 9000],
].map(([action, minutes], index) => ({ id: uuid(`7${index}`), at: minutesAgo(minutes as number), actorType: "owner", actorId: owner.id,
  action, targetIds: [], result: "success", requestId: uuid(`8${index}`) }))

// Seven days of hourly samples with a short outage on day five, as the server would bucket them.
const samples = Array.from({ length: 168 }, (_, index) => {
  const outage = index > 100 && index < 106
  return { at: new Date(now.getTime() - (167 - index) * 3_600_000).toISOString(), displaysTotal: 3,
    displaysOnline: outage ? 1 : index > 140 ? 2 : 3, integrationsTotal: 2, integrationsReady: outage ? 1 : index > 160 ? 1 : 2,
    resourcesReady: outage ? 3 : 8 + (index % 7 === 0 ? -1 : 0), resourcesStale: outage ? 4 : index % 7 === 0 ? 1 : 0, resourcesUnavailable: outage ? 2 : 1 }
})
const activity = Array.from({ length: 14 }, (_, index) => {
  const day = new Date(now.getTime() - (13 - index) * 86_400_000).toISOString().slice(0, 10)
  return { day, publishing: [0, 2, 1, 0, 3, 1, 0, 0, 2, 4, 1, 0, 2, 1][index]!, sharing: index % 4 === 1 ? 2 : 0, people: index === 3 ? 2 : 0,
    integrations: index % 5 === 2 ? 1 : 0, displays: index % 6 === 0 ? 1 : 0, other: 0 }
}).slice(7)
const overview = { range: "7d", generatedAt: now.toISOString(), samples, activity,
  current: { displaysTotal: 3, displaysOnline: 2, integrationsTotal: 2, integrationsReady: 1, resourcesReady: 7, resourcesStale: 1, resourcesUnavailable: 1 },
  commands: { confirmed: 41, different: 2, failed: 1, unknown: 1, canceled: 0, pending: 0 } }
const clock = { formatVersion: 1, key: "haku.clock", release: "1.0.0", title: "Clock",
  footprints: [{ cols: 4, rows: 2 }], inputs: {}, settingDefaults: { label: "Clock", hourCycle: "h23" },
  root: { type: "stack", children: [{ type: "time", hourCycle: "hourCycle" }, { type: "date", style: "long" }] } }
const light = { formatVersion: 1, key: "haku.light", release: "1.0.0", title: "Light", footprints: [{ cols: 2, rows: 2 }],
  inputs: { light: "light.power.v1" }, settingDefaults: { label: "Light" },
  root: { type: "stack", children: [{ type: "text", setting: "label" }, { type: "value", input: "light", field: "isOn" }, { type: "powerControl", input: "light", action: "setPower" }] } }
function liveSnapshot(revisionId: string) {
  const widgets = [
    { id: uuid("51"), definitionId: uuid("61"), settings: { label: "Clock", hourCycle: "h23" }, bindings: {} },
    { id: uuid("52"), definitionId: uuid("62"), settings: { label: "Pendant" }, bindings: { light: uuid("71") } },
    { id: uuid("53"), definitionId: uuid("62"), settings: { label: "Desk lamp" }, bindings: { light: uuid("72") } },
  ]
  return { revisionId, projectionVersion: 0, navigation: null,
    configuration: { formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: profile }, pageOrder: [uuid("50")], homePageId: uuid("50"),
      pages: [{ id: uuid("50"), name: "Home", background: null, widgets, layouts: { landscape: { type: "grid", placements: [
        { instanceId: uuid("51"), col: 0, row: 0, cols: 4, rows: 2 }, { instanceId: uuid("52"), col: 4, row: 0, cols: 2, rows: 2 },
        { instanceId: uuid("53"), col: 6, row: 0, cols: 2, rows: 2 }] } } }] },
    definitions: [
      { id: uuid("63"), definitionId: uuid("61"), digest: "a".repeat(64), package: clock, createdAt: minutesAgo(9000) },
      { id: uuid("64"), definitionId: uuid("62"), digest: "b".repeat(64), package: light, createdAt: minutesAgo(9000) }],
    widgets: [
      { instanceId: uuid("51"), inputs: {}, availableActions: [] },
      { instanceId: uuid("52"), inputs: { light: { availability: "ready", value: { isOn: true }, receivedAt: minutesAgo(1) } }, availableActions: [] },
      { instanceId: uuid("53"), inputs: { light: { availability: "stale", value: { isOn: false }, receivedAt: minutesAgo(30) } }, availableActions: [] }] }
}

async function mock(page: Page, { account = owner as typeof owner, firstRun = false } = {}) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.clock.setFixedTime(now)
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length)
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, oidcAvailable: true, account } })
    if (path === "/spaces") return route.fulfill({ json: list(account === owner ? spaces : spaces.slice(0, 1)) })
    if (path === `/spaces/${uuid("11")}/displays`) return route.fulfill({ json: list(firstRun ? [] : [
      display("21", uuid("11"), "Kitchen panel", minutesAgo(1)), display("22", uuid("11"), "Bedroom", minutesAgo(120))]) })
    if (path === `/spaces/${uuid("12")}/displays`) return route.fulfill({ json: list(firstRun ? [] : [display("23", uuid("12"), "Office portrait", null, false)]) })
    if (account !== owner && (path.startsWith("/integrations") || path.startsWith("/owner") || path === "/accounts")) return route.fulfill({ status: 403 })
    if (path === "/integrations") return route.fulfill({ json: list(firstRun ? [] : integrations) })
    if (path === `/integrations/${uuid("32")}/write-impact`) return route.fulfill({ json: list([{ id: uuid("21"), displayName: "Kitchen panel",
      spaceName: "Kitchen", controls: [{ instanceId: uuid("41"), inputKey: "light", resourceId: uuid("42"), resourceLabel: "Porch light", action: "setPower" }] }]) })
    if (path === "/owner/audit") return route.fulfill({ json: list(audit) })
    if (path === "/owner/overview") return route.fulfill({ json: overview })
    const live = /^\/owner\/displays\/([^/]+)\/live$/.exec(path)
    if (live) return route.fulfill({ json: { displayId: live[1], snapshot: live[1] === uuid("23") ? null : liveSnapshot(`7f3a9c2e-0000-4000-8000-0000000000${live[1]!.slice(-2)}`) } })
    return route.fulfill({ json: list([]) })
  })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

test("Owners get a dashboard: summary tiles, fleet health, attention, activity, commands and a live display wall", async ({ page }, info) => {
  await mock(page)
  await page.goto("overview")
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible()
  await expect(page.getByText("3 displays in 2 Spaces")).toBeVisible()
  const summary = page.getByRole("group", { name: "Summary" })
  await expect(summary).toContainText("2 / 3")
  await expect(summary).toContainText("1 / 2")
  await expect(summary).toContainText("91.1% confirmed")
  await expect(page.getByRole("img", { name: "Fleet health over 7 days" })).toBeVisible()
  const attention = page.getByRole("region", { name: "Needs attention" })
  await expect(attention).toContainText("HA · Cabin isn’t connected")
  await expect(attention).toContainText("Bedroom is offline")
  await expect(attention).toContainText("1 published control is read-only")
  await expect(page.getByRole("img", { name: "41 of 45 commands confirmed" })).toBeVisible()
  const wall = page.getByRole("list", { name: "Display wall" })
  await expect(wall.getByRole("listitem")).toHaveCount(3)
  await expect(wall.getByRole("listitem").filter({ hasText: "Kitchen panel" }).locator(".hd-light")).toHaveCount(2)
  await expect(wall.getByRole("listitem").filter({ hasText: "Office portrait" })).toContainText("Not published yet")
  if (info.project.name === "desktop-1440") await expect(page).toHaveScreenshot("X7-overview-dashboard.png", { scale: "css", fullPage: true })
})

test("before the first publication, Owners get the Get started checklist", async ({ page }, info) => {
  await mock(page, { firstRun: true })
  await page.goto("overview")
  await expect(page.getByRole("heading", { name: "Welcome to Haku" })).toBeVisible()
  await expect(page.getByText("1 of 4 done")).toBeVisible()
  await expect(page.getByRole("link", { name: "Connect an integration" })).toHaveAttribute("href", "/studio/integrations/new")
  if (info.project.name === "desktop-1440") await expect(page).toHaveScreenshot("Z1-overview-first-run.png", { scale: "css" })
})

test("Editors see their Spaces' displays without Owner-only reads", async ({ page }) => {
  const forbidden: string[] = []
  page.on("response", response => { if (response.status() === 403) forbidden.push(new URL(response.url()).pathname) })
  await mock(page, { account: editor })
  await page.goto("overview")
  await expect(page.getByText("2 displays in 1 Space")).toBeVisible()
  await expect(page.getByRole("button", { name: "New display" })).toHaveCount(0)
  await expect(page.getByText("Recent activity")).toHaveCount(0)
  expect(forbidden).toEqual([])
})
