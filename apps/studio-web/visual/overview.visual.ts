import { expect, test, type Page } from "@playwright/test"
import { defaultDisplaySettings, type V1Configuration } from "@haku/contracts"

const now = "2026-12-22T01:00:00Z"
const ago = (minutes: number) => new Date(Date.parse(now) - minutes * 60_000).toISOString()
const uid = (kind: number, index: number) => `00000000-0000-4000-8${String(kind).padStart(3, "0")}-${String(index).padStart(12, "0")}`
const space = { id: uid(1, 1), name: "Home", archived: false }
const profile = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 }
const configuration: V1Configuration = {
  formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: profile },
  pages: [{ id: "page-1", name: "Home", background: null, widgets: [], layouts: { landscape: { type: "grid", placements: [] } } }],
  pageOrder: ["page-1"], homePageId: "page-1",
}

/** Displays by name, each with the minutes since it was last seen. */
async function mockOverview(page: Page, { role = "owner", seen = {} as Record<string, number>, stale = [1, 1, 1] } = {}) {
  await page.clock.setFixedTime(now)
  const displays = Object.entries(seen).map(([name, minutes], index) => ({
    id: uid(2, index + 1), spaceId: space.id, name, activeRevisionId: uid(3, index + 1), lastSeenAt: ago(minutes),
    publishedAt: ago(9000), profile, archived: false,
  }))
  const online = displays.filter(display => Date.parse(now) - Date.parse(display.lastSeenAt) < 120_000).length
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  const owner = { id: uid(4, 1), username: "kai", role, active: true, oidcLinked: false }
  const asked: string[] = []
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    asked.push(path)
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: owner, oidcAvailable: false, oidcOnly: false })
    if (path === "/spaces") return ok(list([space]))
    if (path === `/spaces/${space.id}/displays`) return ok(list(displays))
    if (path === "/integrations") return ok(list([]))
    if (path === "/accounts") return ok(list([owner]))
    if (path === "/notifications") return ok({ items: [], unreadCount: 0, readThrough: null })
    if (path === "/owner/audit") return ok(list([{ id: uid(5, 1), at: ago(60), actorType: "owner", actorId: null, action: "display.publish", targetIds: [], result: "success", requestId: uid(5, 2) }]))
    if (path === "/owner/overview") {
      const range = new URL(route.request().url()).searchParams.get("range")
      return ok({
        range, generatedAt: now,
        current: { displaysTotal: displays.length, displaysOnline: online, integrationsTotal: 1, integrationsReady: 1, resourcesReady: 12, resourcesStale: 1, resourcesUnavailable: 3 },
        samples: stale.map((resourcesStale, index) => ({ at: ago(5 + 300 * (stale.length - 1 - index)), displaysTotal: displays.length, displaysOnline: online, integrationsTotal: 1, integrationsReady: 1, resourcesReady: 12 - resourcesStale, resourcesStale, resourcesUnavailable: 3 })),
        activity: [{ day: "2026-12-21", publishing: 4, sharing: 0, people: 0, integrations: 1, displays: 1, other: 0 }],
        commands: { confirmed: 3, different: 0, failed: 0, unknown: 1, canceled: 0, pending: 0 },
      })
    }
    const display = displays.find(item => path.includes(item.id))
    if (display && path.endsWith("/live")) return ok({ displayId: display.id, snapshot: { revisionId: display.activeRevisionId, projectionVersion: 1, configuration, definitions: [], widgets: [], navigation: null } })
    if (display && path.endsWith("/settings")) return ok({ version: 1, settings: defaultDisplaySettings, viewport: null, schedule: { source: "custom", timeZone: "Asia/Singapore", days: [] } })
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }) })
  })
  return asked
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

test("Overview answers each topic, and its cells open their pages", async ({ page }) => {
  await mockOverview(page, { seen: { Desk: 0, iPad: 3000 } })
  await page.goto("overview")
  const displays = page.getByRole("region", { name: "Displays", exact: true })
  await expect(displays).toContainText("1 / 2")
  await expect(displays).toContainText("50% online over 7 days")
  await expect(page.getByRole("region", { name: "Integrations" })).toContainText("1 / 1")
  await expect(page.getByRole("region", { name: "Commands" })).toContainText("75% confirmed · 24 hours")
  await expect(page.getByRole("list", { name: "Needs attention" }).getByRole("link", { name: /iPad is offline/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)

  // Changes are counted by day, so a day's range still shows a week of them.
  await page.getByRole("radio", { name: "24h" }).click()
  await expect(displays).toContainText("50% online over 24 hours")
  await expect(page.getByRole("region", { name: "Changes" })).toContainText("Publications over 7 days")

  // The whole cell is the link, not only its title.
  for (const [region, path] of [["Displays", "displays"], ["Integrations", "integrations"], ["Recent activity", "activity"]] as const) {
    const cell = page.getByRole("region", { name: region, exact: true })
    await (region === "Recent activity" ? cell : cell.locator("header")).click({ position: { x: 30, y: 70 } })
    await expect(page).toHaveURL(new RegExp(`/studio/${path}$`))
    await page.goBack()
  }
})

test("an empty band leaves no line or dot over the one below", async ({ page }) => {
  await mockOverview(page, { seen: { Desk: 0 }, stale: [0, 0, 5, 5, 0, 0, 0] })
  await page.goto("overview")
  const chart = page.getByRole("img", { name: /^Live, stale and missing resources/ })
  const stops = (band: string) => chart.locator(`linearGradient[id$="${band}"] stop`)
    .evaluateAll(all => all.map(stop => [Math.round(Number(stop.getAttribute("offset")) * 6), Number(stop.getAttribute("stop-opacity"))]))
  await expect.poll(() => stops("resourcesReady")).toEqual([[0, 1]])
  // Drawn from the last empty sample to the next one, so the band's sloping ends keep their line.
  expect(await stops("resourcesStale")).toEqual([[0, 0], [1, 0], [1, 1], [4, 1], [4, 0]])

  await chart.scrollIntoViewIfNeeded()
  const plot = (await chart.locator(".recharts-cartesian-grid").boundingBox())!
  const hover = (sample: number) => page.mouse.move(plot.x + plot.width * sample / 6 + (sample ? -2 : 2), plot.y + plot.height / 2)
  await hover(2)
  await expect(chart.locator("circle[data-band]")).toHaveCount(3)
  await hover(6)
  await expect(chart.locator("circle[data-band]")).toHaveCount(2)
  await expect(chart.locator('circle[data-band="resourcesStale"]')).toHaveCount(0)
  await expect(chart).toContainText("Stale0")
})

test("displays that don't fit fade out, with a button to reach them", async ({ page }, info) => {
  await mockOverview(page, { seen: { A: 0, B: 0, C: 0, D: 0, E: 0 } })
  await page.goto("overview")
  const row = page.getByRole("list", { name: "Displays", exact: true })
  await expect(row.getByRole("listitem")).toHaveCount(5)
  await expect(row).toHaveCSS("mask-image", /gradient/)
  const more = page.getByRole("button", { name: "More displays" })
  const previous = page.getByRole("button", { name: "Previous displays" })
  // Touch screens swipe.
  if (info.project.name === "phone-390") return expect(more).toBeHidden()
  await expect(previous).toHaveCount(0)
  await more.click()
  await expect(previous).toBeVisible()
  // Nothing more to reach at the end.
  await row.evaluate(list => { list.scrollLeft = list.scrollWidth })
  await expect(more).toHaveCount(0)
  await expect(row.getByRole("link", { name: "E", exact: true })).toBeInViewport()
})

test("an Editor sees their displays without any Owner-only read", async ({ page }) => {
  const asked = await mockOverview(page, { role: "editor", seen: { Desk: 0, iPad: 3000 } })
  await page.goto("overview")
  const displays = page.getByRole("region", { name: "Displays", exact: true })
  await expect(displays).toContainText("1 / 2")
  await expect(displays.getByRole("link", { name: /iPad.*Offline/ })).toBeVisible()
  await expect(page.getByRole("radiogroup", { name: "Range" })).toHaveCount(0)
  expect(asked.filter(path => path.startsWith("/owner") || path === "/integrations")).toEqual([])
})
