import { expect, test, type Page } from "@playwright/test"

// Settings (ADR-040): the Owner's household-wide location, time zone and formats, in grouped cards.

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
const household = {
  version: 4, location: { label: "Home", latitude: 1.35, longitude: 103.82, timeZone: "Asia/Singapore" },
  timeZone: "Asia/Singapore", timeZoneSet: true, formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" },
}

async function mockStudio(page: Page, saved: unknown[]) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  let current = household
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, account: owner, oidcAvailable: false })
    if (path === "/spaces" || path === "/integrations" || path === "/widgets") return ok(list([]))
    if (path === "/accounts") return ok(list([owner]))
    if (path === "/household") return ok(current)
    if (path === "/household/formats" && route.request().method() === "PUT") {
      const formats = route.request().postDataJSON()
      saved.push(formats)
      current = { ...current, version: current.version + 1, formats }
      return ok(current)
    }
    return route.fulfill({
      status: 404, contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }),
    })
  })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`household settings in ${theme}`, async ({ page }) => {
    const saved: unknown[] = []
    await page.clock.setFixedTime(new Date("2026-12-12T08:31:00Z"))
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockStudio(page, saved)
    await page.goto("settings")
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible()
    for (const name of ["Location & time", "Formats"]) await expect(page.getByRole("region", { name })).toBeVisible()
    const phone = test.info().project.name.startsWith("phone")
    if (phone) await expect(page.getByRole("combobox", { name: "Time format" })).toHaveText(/24-hour/)
    else await expect(page.getByRole("radiogroup", { name: "Time format" }).getByRole("radio", { name: "24-hour" })).toBeChecked()
    await expect(page.getByRole("combobox", { name: "Week starts on" })).toHaveText(/Monday/)
    await expect(page.getByText("Sat, 12 Dec · 16:31 · 24°C")).toBeVisible()
    await expect(page.locator("main")).toHaveScreenshot(`household-settings-${theme}.png`, { scale: "css" })
    if (phone) {
      // On a phone the whole row opens the menu: tap the label, not the value.
      await page.getByRole("combobox", { name: "Units" }).getByText("Units").click()
      await expect(page.getByRole("option", { name: "Imperial" })).toBeVisible()
      await expect(page).toHaveScreenshot(`household-settings-units-menu-${theme}.png`, { scale: "css" })
      await page.getByRole("option", { name: "Imperial" }).click()
    } else await page.getByRole("radiogroup", { name: "Units" }).getByRole("radio", { name: "Imperial" }).click()
    await expect.poll(() => saved).toEqual([{ locale: "en-SG", hourCycle: "h23", units: "imperial", weekStart: "monday" }])
    await expect(page.getByText("· 75°F")).toBeVisible()
    await page.getByRole("combobox", { name: "Week starts on" }).click()
    await page.getByRole("option", { name: "Sunday" }).click()
    await expect.poll(() => saved.at(-1)).toEqual({ locale: "en-SG", hourCycle: "h23", units: "imperial", weekStart: "sunday" })
  })
}
