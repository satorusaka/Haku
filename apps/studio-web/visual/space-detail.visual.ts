import { referenceProfile } from "@haku/contracts"
import { expect, test, type Page } from "@playwright/test"

const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`
const date = "2026-11-19T11:02:00.000Z"
const spaceId = uuid("11")
const spacePath = `spaces/${spaceId}`
const kitchen = { id: spaceId, name: "Kitchen", archived: false, isDefault: false }
const owner = { id: uuid("01"), username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [], lastSeenAt: date }
const editor = { ...owner, id: uuid("02"), username: "Mika", role: "editor", spaceIds: [spaceId] }
const availableEditor = { ...editor, id: uuid("03"), username: "Ines", spaceIds: [] }
const provider = { id: uuid("31"), name: "Home Assistant · Home", kind: "home-assistant", status: "ready",
  enabled: true, allowDeviceControl: true, lastGoodAt: date }
const display = { id: uuid("21"), spaceId, name: "Kitchen panel", archived: false, lastSeenAt: date,
  activeRevisionId: uuid("22"), publishedAt: date, publishedControlCount: 2,
  profile: referenceProfile }
const pendant = { id: uuid("41"), label: "Pendant", integrationId: provider.id, integrationName: provider.name,
  capabilities: ["light.power.v1"], availability: "ready", allowDeviceControl: true, sharedAt: date, publishedWidgetCount: 2 }
const strip = { ...pendant, id: uuid("42"), label: "Counter strip", availability: "stale", publishedWidgetCount: 0 }
const pantry = { ...pendant, id: uuid("43"), label: "Pantry", publishedWidgetCount: 0 }
const hallway = { ...pendant, id: uuid("44"), label: "Hallway", publishedWidgetCount: 0 }

async function mockSpace(page: Page, asEditor = false) {
  const shared = new Map([pendant, strip].map(resource => [resource.id, resource]))
  const catalog = [pendant, strip, hallway, pantry]
  const requests = { ownerReads: 0, displayReads: 0, shareAttempts: [] as string[] }
  const memberPath = `/${spacePath}/members`
  const resourcePath = `/${spacePath}/resources`
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length)
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, oidcAvailable: true, account: asEditor ? editor : owner } })
    if (path === "/accounts" || path === memberPath || path.startsWith("/integrations")) {
      requests.ownerReads++
      if (asEditor) return route.fulfill({ status: 403 })
    }
    if (path === "/accounts") return route.fulfill({ json: list([owner, editor, availableEditor]) })
    if (path === memberPath) return route.fulfill({ json: list([{ spaceId, userId: editor.id, joinedAt: date }]) })
    if (path === "/integrations") return route.fulfill({ json: list([provider]) })
    if (path === `/integrations/${provider.id}/resources`) return route.fulfill({ json: list(catalog) })
    if (path === "/spaces") return route.fulfill({ json: list([kitchen]) })
    if (path === `/${spacePath}/displays`) {
      requests.displayReads++
      return route.fulfill({ json: list([display, { ...display, id: uuid("23"), name: "Breakfast timer",
        lastSeenAt: null, activeRevisionId: null, publishedAt: null, publishedControlCount: 0 }]) })
    }
    if (path === resourcePath) return route.fulfill({ json: list([...shared.values()]) })
    if (path.startsWith(resourcePath + "/") && route.request().method() === "PUT") {
      const resource = catalog.find(item => item.id === path.split("/").at(-1))
      if (resource) {
        requests.shareAttempts.push(resource.label)
        if (resource === pantry && requests.shareAttempts.filter(label => label === pantry.label).length === 1)
          return route.fulfill({ status: 409, json: { status: 409, title: "Conflict", code: "RESOURCE_RETIRED" } })
        shared.set(resource.id, resource)
        return route.fulfill({ status: 204 })
      }
    }
    return route.fulfill({ json: list([]) })
  })
  return requests
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`Space detail tabs in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockSpace(page)
    await page.goto(spacePath)
    const phone = info.project.name === "phone-390"
    const tab = (name: string) => page.getByRole("tab", { name, exact: true })
    const roster = (name: string) => page.getByRole(phone ? "list" : "table", { name, exact: true })
    await expect(tab("Displays · 2")).toHaveAttribute("aria-selected", "true")
    await expect(tab("Members · 2")).toBeVisible()
    await expect(tab("Shared resources · 2")).toBeVisible()
    await expect(roster("Displays")).toContainText("800 × 480 · 10 × 6")
    await expect(roster("Displays")).toContainText("2 published")
    await expect(page).toHaveScreenshot(`S1-space-displays-${theme}.png`, { scale: "css" })

    await tab("Members · 2").click()
    await expect(roster("Space members")).toContainText("Mika")
    await expect(roster("Space members")).toContainText("19 Nov 2026")
    await expect(page).toHaveScreenshot(`S2-space-members-${theme}.png`, { scale: "css" })

    await tab("Shared resources · 2").click()
    await expect(roster("Shared resources")).toContainText("Home Assistant · Home")
    await expect(roster("Shared resources")).toContainText("2 widgets")
    await expect(page).toHaveScreenshot(`S3-shared-resources-${theme}.png`, { scale: "css" })
  })
}

test("Space detail respects Editor access and retains the resource deep link", async ({ page }, info) => {
  const requests = await mockSpace(page, true)
  await page.goto(spacePath + "?tab=members")
  await expect(page.getByRole("tab", { name: /Displays/ })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("tab", { name: /Members/ })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "New display" })).toHaveCount(0)
  const roster = page.getByRole(info.project.name === "phone-390" ? "list" : "table", { name: "Displays", exact: true })
  const sort = info.project.name === "phone-390" ? page.getByRole("button", { name: "Sort Displays descending" }) :
    roster.getByRole("button", { name: "Display", exact: true })
  await sort.click()
  await expect(roster.getByRole("link").first()).toHaveText("Kitchen panel")
  const reads = requests.displayReads
  await page.getByRole("button", { name: "Refresh displays" }).click()
  await expect.poll(() => requests.displayReads).toBeGreaterThan(reads)
  await page.getByRole("tab", { name: /Shared resources/ }).click()
  await expect(page).toHaveURL(/tab=resources$/)
  await page.reload()
  await expect(page.getByRole("tab", { name: /Shared resources/ })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("button", { name: "Share resources" })).toHaveCount(0)
  expect(requests.ownerReads).toBe(0)
})

test("sharing retries only the failed selection and refreshes the tab count", async ({ page }) => {
  const requests = await mockSpace(page)
  await page.goto(spacePath + "?tab=resources")
  await page.getByRole("button", { name: "Share resources", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Share resources with Kitchen" })
  await dialog.getByRole("checkbox", { name: /Hallway/ }).check()
  await dialog.getByRole("checkbox", { name: /Pantry/ }).check()
  await dialog.getByRole("button", { name: "Share 2 resources" }).click()
  await expect(dialog.getByRole("alert")).toContainText("Shared 1 resource. Couldn’t share 1 resource.")
  await expect(dialog.getByRole("checkbox", { name: /Hallway/ })).toHaveCount(0)
  await expect(dialog.getByRole("checkbox", { name: /Pantry/ })).toBeChecked()
  await dialog.getByRole("button", { name: "Share 1 resource" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("tab", { name: "Shared resources · 4", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Share resources", exact: true })).toBeFocused()
  expect(requests.shareAttempts).toEqual(["Hallway", "Pantry", "Pantry"])
})
