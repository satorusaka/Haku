import { expect, test, type Page } from "@playwright/test"

// Calendar sets (HA round-out, part 3) on the Integrations page: the Owner merges calendars from any integration into one
// calendar resource, and picks the calendars in the order that sets their colours.
const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: false }
const home = { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Home", archived: false }
const ha = { id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10", name: "Home Assistant · Home", kind: "home-assistant", enabled: true, status: "ready",
  allowDeviceControl: true, lastGoodAt: "2026-12-08T09:00:00Z" }
const calendar = (n: number, label: string, integrationName = ha.name) =>
  ({ resourceId: `b4ffb968-75ff-40f1-ad0f-621984ef90${String(n).padStart(2, "0")}`, label, integrationName })
const sources = [calendar(1, "Work"), calendar(2, "Family"), calendar(3, "Jimmy"), calendar(4, "School terms", "School feed")]
const household = {
  id: "7a3c9e10-1b2d-4e5f-8a9b-0c1d2e3f4a50", name: "Household", resourceId: "b4ffb968-75ff-40f1-ad0f-621984ef9100",
  sources: [
    { resourceId: sources[0]!.resourceId, label: "Work", availability: "ready" },
    { resourceId: sources[1]!.resourceId, label: "Family", availability: "ready" },
    { resourceId: sources[3]!.resourceId, label: "School terms", availability: "stale" },
  ],
}

async function mock(page: Page) {
  const saved: unknown[] = []
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown, status = 200) => route.fulfill({ json, status })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, account: owner, oidcAvailable: false })
    if (path === "/spaces") return ok({ items: [home], nextCursor: null })
    if (path === "/integrations") return ok({ items: [ha], nextCursor: null })
    if (path === `/integrations/${ha.id}/resources`) return ok({ items: [], nextCursor: null })
    if (path === "/calendar-sets/sources") return ok({ items: sources })
    if (path === "/calendar-sets" && route.request().method() === "GET") return ok({ items: [household] })
    if (path.startsWith("/calendar-sets")) {
      saved.push(route.request().postDataJSON())
      return ok({ id: household.id })
    }
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ status: 404, code: "NOT_FOUND" }) })
  })
  return saved
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`calendar sets list and editor in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "One layout is enough for the section and its dialog.")
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    const saved = await mock(page)
    await page.goto("integrations")
    const section = page.getByRole("region", { name: "Calendar sets" }).or(page.locator("section").filter({ hasText: "Calendar sets" }))
    await expect(section.getByText("Work · Family · School terms (not updating)")).toBeVisible()
    await expect(section).toHaveScreenshot(`calendar-sets-${theme}.png`, { scale: "css" })
    await section.getByRole("button", { name: "Edit Household" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("checkbox")).toHaveCount(4)
    await dialog.getByText("Jimmy", { exact: true }).click()
    await expect(dialog.getByLabel("Colour 4")).toBeVisible()
    await dialog.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
    await expect(dialog).toHaveScreenshot(`calendar-set-dialog-${theme}.png`, { scale: "css" })
    await dialog.getByRole("button", { name: "Save set" }).click()
    await expect(dialog).toBeHidden()
    expect(saved).toEqual([{ name: "Household", sources: [sources[0]!.resourceId, sources[1]!.resourceId, sources[3]!.resourceId, sources[2]!.resourceId] }])
  })
}
