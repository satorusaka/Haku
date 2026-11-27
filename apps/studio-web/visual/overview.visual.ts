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
    return route.fulfill({ json: list([]) })
  })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

test("Owners see what needs attention, displays, integrations and recent activity", async ({ page }, info) => {
  await mock(page)
  await page.goto("overview")
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible()
  await expect(page.getByText("3 displays in 2 Spaces")).toBeVisible()
  await expect(page.getByText("1 published control is read-only.")).toBeVisible()
  await expect(page.getByText("Porch light on Kitchen panel shows state only.", { exact: false })).toBeVisible()
  const displays = page.getByRole("region", { name: "Displays" }).or(page.locator("section").filter({ has: page.getByRole("heading", { name: "Displays" }) }))
  await expect(displays.first()).toContainText("Online")
  await expect(displays.first()).toContainText("last seen 2 hours ago")
  await expect(displays.first()).toContainText("Not published")
  await expect(page.getByRole("list", { name: "Recent activity" }).getByRole("listitem")).toHaveCount(4)
  if (info.project.name === "desktop-1440") await expect(page).toHaveScreenshot("X7-overview-owner.png", { scale: "css" })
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
