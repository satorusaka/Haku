import { expect, test, type Page } from "@playwright/test"

const home = { id: "00000000-0000-4000-8000-000000000011", name: "Family room", isDefault: true, archived: false }
const kitchen = { id: "00000000-0000-4000-8000-000000000012", name: "Kitchen", isDefault: false, archived: false }
const studio = { id: "00000000-0000-4000-8000-000000000013", name: "Studio flat", isDefault: false, archived: false }
const owner = { id: "00000000-0000-4000-8000-000000000001", username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [] }
const editor = { id: "00000000-0000-4000-8000-000000000002", username: "Mika", role: "editor", active: true, oidcLinked: false,
  spaceIds: [home.id, kitchen.id] }
const disabled = { ...editor, id: "00000000-0000-4000-8000-000000000003", username: "Ines", active: false }
const shared = { id: "00000000-0000-4000-8000-000000000021", integrationId: "00000000-0000-4000-8000-000000000022",
  label: "Fixture light", allowDeviceControl: false, capabilities: ["light.power.v1"], availability: "ready" }
const display = { id: "00000000-0000-4000-8000-000000000031", spaceId: home.id, name: "Hallway clock",
  activeRevisionId: null, lastSeenAt: null, archived: false }
const invitation = { id: "00000000-0000-4000-8000-000000000041", expiresAt: "2026-11-28T04:00:00.000Z", spaceIds: [studio.id] }

async function mockSpaces(page: Page, mode: "owner" | "editor" | "default" = "owner", defaultName = home.name) {
  const state = { accountReads: 0, invitationReads: 0, spaceReads: 0 }
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length)
    if (path === "/auth/state") return route.fulfill({ json: {
      bootstrapRequired: false, oidcAvailable: true, account: mode === "editor" ? editor : owner,
    } })
    if (path === "/spaces") {
      state.spaceReads++
      return route.fulfill({ json: list(mode === "default" ? [{ ...home, name: defaultName }] : mode === "editor" ? [home, kitchen] : [home, kitchen, studio]) })
    }
    if (path === "/accounts") {
      state.accountReads++
      if (mode !== "editor") return route.fulfill({ json: list([owner, editor, disabled]) })
    }
    if (path === "/invitations") {
      state.invitationReads++
      if (mode !== "editor") return route.fulfill({ json: list([invitation]) })
    }
    if (path === `/spaces/${home.id}/displays`) return route.fulfill({ json: list([display]) })
    if (path === `/spaces/${home.id}/resources`) return route.fulfill({ json: list([shared]) })
    return route.fulfill({ json: list([]) })
  })
  return state
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`Spaces index in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockSpaces(page)
    await page.goto("spaces")
    const phone = info.project.name === "phone-390"
    const roster = page.getByRole(phone ? "list" : "table", { name: "Spaces", exact: true })
    const family = roster.getByRole(phone ? "listitem" : "row").filter({ hasText: "Family room" })
    await expect(family).toContainText("Default Space")
    await expect(family).toContainText("1 display")
    await expect(family).toContainText("Kai, Mika")
    await expect(family).not.toContainText("Ines")
    await expect(roster.getByText("Invitation pending")).toBeVisible()
    if (phone) await expect(family).toContainText("1 shared")
    else {
      for (const name of ["Space", "Displays", "Members", "Shared", "Status", "Actions"]) {
        await expect(roster.getByRole("columnheader", { name, exact: true })).toBeVisible()
      }
      await expect(family.getByRole("cell", { name: "1", exact: true })).toBeVisible()
    }
    await expect(page).toHaveScreenshot(`H5-spaces-${theme}.png`, { scale: "css" })
  })

  test(`Spaces first-run with a renamed default in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockSpaces(page, "default")
    await page.goto("spaces")
    await expect(page.getByRole("heading", { name: "Only the default Space so far" })).toBeVisible()
    await expect(page.getByRole("button", { name: "New Space" })).toBeVisible()
    await expect(page.getByRole("link", { name: "Open Family room" })).toBeVisible()
    await expect(page.getByRole("searchbox", { name: "Search Spaces" })).toHaveCount(0)
    await expect(page).toHaveScreenshot(`Z3-spaces-${theme}.png`, { scale: "css" })
  })
}

test("Spaces search, sort and refresh work for Editors without Owner-only reads", async ({ page }, info) => {
  const state = await mockSpaces(page, "editor")
  await page.goto("spaces")
  const phone = info.project.name === "phone-390"
  const roster = page.getByRole(phone ? "list" : "table", { name: "Spaces", exact: true })
  await expect(roster.getByRole("link", { name: "Family room" })).toBeVisible()
  await expect(roster.getByRole("link", { name: "Studio flat" })).toHaveCount(0)
  await expect(roster.getByRole("columnheader", { name: "Members" })).toHaveCount(0)
  await expect(roster.getByRole("button", { name: "Actions for Family room" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "New Space" })).toHaveCount(0)

  const sort = phone ? page.getByRole("button", { name: "Sort Spaces descending" }) : roster.getByRole("button", { name: "Space", exact: true })
  await sort.click()
  await expect(roster.getByRole("link").first()).toHaveText("Kitchen")
  const search = page.getByRole("searchbox", { name: "Search Spaces" })
  await search.fill("family")
  await expect(page).toHaveURL(/q=family$/)
  await expect(roster.getByRole("link", { name: "Kitchen" })).toHaveCount(0)
  await search.fill("No match")
  await expect(page.getByRole("heading", { name: "No Spaces match your search" })).toBeVisible()
  await page.getByRole("button", { name: "Clear search" }).click()
  await expect(search).toBeFocused()
  await expect(roster.getByRole("link", { name: "Kitchen" })).toBeVisible()

  const reads = state.spaceReads
  await page.getByRole("button", { name: "Refresh Spaces" }).click()
  await expect.poll(() => state.spaceReads).toBeGreaterThan(reads)
  expect(state.accountReads).toBe(0)
  expect(state.invitationReads).toBe(0)
})

test("the default Space link fits a long name with its trailing arrow", async ({ page }) => {
  const name = "A".repeat(120)
  await mockSpaces(page, "default", name)
  await page.goto("spaces")
  const open = page.getByRole("link", { name: `Open ${name}`, exact: true })
  await expect(open.locator(":scope > span + svg")).toBeVisible()
  const { left, right, viewport } = await open.evaluate(link => {
    const { left, right } = link.getBoundingClientRect()
    return { left, right, viewport: document.documentElement.clientWidth }
  })
  expect(left).toBeGreaterThanOrEqual(0)
  expect(right).toBeLessThanOrEqual(viewport)
  await open.click()
  await expect(page.getByRole("heading", { name, exact: true })).toBeFocused()
})
