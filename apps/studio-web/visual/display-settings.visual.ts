import { expect, test, type Page } from "@playwright/test"
import { defaultDisplaySettings, type V1DisplaySettingsDocument } from "@haku/contracts"

// The display settings sheet (ADR-030): grouped cards with an icon on each top-level row.

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
const space = { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Hallway", archived: false }
const display = {
  id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10", spaceId: space.id, name: "Hallway clock",
  activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a19", lastSeenAt: "2026-11-24T14:22:00Z", archived: false,
}
const document: V1DisplaySettingsDocument = {
  version: 3,
  settings: {
    ...defaultDisplaySettings,
    appearance: { ...defaultDisplaySettings.appearance, mode: "automatic" },
    keyColor: "#54d8f4",
    background: { type: "shader", preset: "meshGradient", colors: null, speed: 1 },
    reactions: { "media.playing": "rotate" },
  },
  viewport: { widthCssPx: 1133, heightCssPx: 488, reportedAt: "2026-11-24T14:22:00Z" },
  schedule: { source: "custom", timeZone: "Asia/Singapore", days: [] },
}

async function mockStudio(page: Page) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: owner, oidcAvailable: false, oidcOnly: false })
    if (path === "/spaces") return ok(list([space]))
    if (path === "/integrations" || path === "/widgets" || path === "/background-images") return ok(list([]))
    if (path === "/accounts") return ok(list([owner]))
    if (path === `/spaces/${space.id}/displays`) return ok(list([display]))
    if (path === `/displays/${display.id}/settings`) return ok(document)
    if (path === "/household") return ok({ version: 1, location: null, timeZone: "Asia/Singapore", timeZoneSet: true, formats: { locale: null, hourCycle: "auto", units: "auto", weekStart: "auto" }, pinSet: false })
    return route.fulfill({
      status: 404, contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }),
    })
  })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`display settings sheet in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockStudio(page)
    await page.goto("displays")
    await page.getByRole("button", { name: "Actions for Hallway clock" }).click()
    await page.getByRole("menuitem", { name: "Display settings" }).click()
    const sheet = page.getByRole("dialog", { name: "Display settings" })
    await expect(sheet.getByRole("region", { name: "Appearance" })).toBeVisible()
    for (const name of ["Background", "Screen", "Behaviour"]) await expect(sheet.getByRole("region", { name })).toBeVisible()
    // On a phone, short choices are picker rows; wider, they're segmented controls.
    if (info.project.name === "phone-390") await expect(sheet.getByRole("combobox", { name: "Theme" })).toHaveText(/Auto/)
    else await expect(sheet.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Auto" })).toBeChecked()
    await expect(sheet.getByLabel("Light from")).toHaveValue("07:00")
    await expect(sheet.getByText("1133 × 488")).toBeVisible()
    await expect(sheet).toHaveScreenshot(`display-settings-${theme}.png`, { scale: "css" })
    await sheet.getByRole("region", { name: "Behaviour" }).getByText("Low power").scrollIntoViewIfNeeded()
    await expect(sheet).toHaveScreenshot(`display-settings-end-${theme}.png`, { scale: "css" })
  })
}
