import { expect, test, type Page } from "@playwright/test"

const owner = { id: "00000000-0000-4000-8000-000000000001", username: "Kai", role: "owner", active: true, oidcLinked: true, spaceIds: [] }
const home = { id: "00000000-0000-4000-8000-000000000011", name: "Home", archived: false }
const kitchen = { id: "00000000-0000-4000-8000-000000000012", name: "Kitchen", archived: false }
const editor = { id: "00000000-0000-4000-8000-000000000002", username: "Mika", role: "editor", active: false, oidcLinked: false,
  spaceIds: [home.id, kitchen.id] }
const invitation = { id: "00000000-0000-4000-8000-000000000021", expiresAt: "2026-11-27T04:00:00.000Z", spaceIds: [kitchen.id] }

async function mockPeople(page: Page, onlyOwner = false) {
  const result = { invitationReads: 0 }
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length)
    if (path === "/auth/state") return route.fulfill({ json: { bootstrapRequired: false, setupOpen: false, encrypted: true, oidcAvailable: true, oidcOnly: false, account: owner } })
    if (path === "/accounts") return route.fulfill({ json: list(onlyOwner ? [owner] : [owner, editor]) })
    if (path === "/spaces") return route.fulfill({ json: list([home, kitchen]) })
    if (path === "/invitations") {
      result.invitationReads++
      return route.fulfill({ json: list(onlyOwner ? [] : [invitation]) })
    }
    return route.fulfill({ json: list([]) })
  })
  return result
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`People roster in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockPeople(page)
    await page.goto("people")
    const desktopTable = info.project.name !== "phone-390"
    const roster = page.getByRole(desktopTable ? "table" : "list", { name: "People", exact: true })
    await expect(roster.getByText("Home, Kitchen", { exact: true })).toBeVisible()
    await expect(roster.getByText(desktopTable ? "Local · OIDC" : "Owner · Local · OIDC", { exact: true })).toBeVisible()
    await expect(roster.getByText("Pending invitation", { exact: true })).toBeVisible()
    await expect(roster.getByText("Disabled", { exact: true })).toBeVisible()
    if (desktopTable) {
      for (const name of ["Name", "Role", "Spaces", "Sign-in", "Status", "Actions"]) {
        await expect(roster.getByRole("columnheader", { name, exact: true })).toBeVisible()
      }
    }
    await expect(page).toHaveScreenshot(`H1-people-${theme}.png`, { scale: "css" })
  })

  test(`People first-run in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockPeople(page, true)
    await page.goto("people")
    await expect(page.getByRole("heading", { name: "Just you so far" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Invite Editor" })).toBeVisible()
    await expect(page.getByRole("searchbox", { name: "Search people" })).toHaveCount(0)
    await expect(page).toHaveScreenshot(`Z7-people-${theme}.png`, { scale: "css" })
  })
}

test("People search, sort and refresh work across the responsive roster", async ({ page }, info) => {
  const server = await mockPeople(page)
  await page.goto("people")
  const phone = info.project.name === "phone-390"
  const roster = page.getByRole(phone ? "list" : "table", { name: "People" })
  const sort = phone ? page.getByRole("button", { name: "Sort names descending" }) : roster.getByRole("button", { name: "Name" })
  await sort.click()
  if (!phone) await expect(roster.getByRole("columnheader", { name: "Name", exact: true })).toHaveAttribute("aria-sort", "descending")
  await expect(roster.getByRole(phone ? "listitem" : "row").nth(phone ? 0 : 1)).toContainText("Pending invitation")
  const search = page.getByRole("searchbox", { name: "Search people" })
  await search.fill("mIkA")
  await expect(roster.getByText("Mika", { exact: true })).toBeVisible()
  await expect(roster.getByText("Kai", { exact: true })).toHaveCount(0)
  await expect(page).toHaveURL(/q=mIkA$/)
  await search.fill("no-match")
  await expect(page.getByRole("heading", { name: "No people match your search" })).toBeVisible()
  await page.getByRole("button", { name: "Clear search" }).click()
  await expect(roster.getByText("Kai", { exact: true })).toBeVisible()
  const reads = server.invitationReads
  await page.getByRole("button", { name: "Refresh people" }).click()
  await expect.poll(() => server.invitationReads).toBeGreaterThan(reads)
})
