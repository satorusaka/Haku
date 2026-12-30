import { expect, test } from "@playwright/test"

// Account settings: sign-in methods and browser sessions, in the grouped cards Settings uses.
const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })
for (const theme of ["dark", "light"]) test(`account settings in ${theme}`, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-12T09:47:00Z"))
  await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    const list = (items: unknown[]) => ({ items, nextCursor: null })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: owner, oidcAvailable: true, oidcOnly: false })
    if (path === "/auth/sessions") return ok([
      { id: "6f1c0a2e-0000-4000-8000-000000000001", current: true, createdAt: "2026-12-10T02:00:00Z", expiresAt: "2027-01-09T02:00:00Z" },
      { id: "9b2d4e6f-0000-4000-8000-000000000002", current: false, createdAt: "2026-12-01T11:30:00Z", expiresAt: "2026-12-31T11:30:00Z" },
    ])
    if (path === "/spaces" || path === "/integrations" || path === "/widgets") return ok(list([]))
    if (path === "/accounts") return ok(list([owner]))
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }) })
  })
  await page.goto("account")
  await expect(page.getByRole("list", { name: "Browser sessions" })).toBeVisible()
  await expect(page.locator("main")).toHaveScreenshot(`account-settings-${theme}.png`, { scale: "css" })
})
