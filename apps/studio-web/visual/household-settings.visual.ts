import { expect, test, type Page } from "@playwright/test"

// Settings (ADR-040): the Owner's household-wide location, time zone and formats, in grouped cards.

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
const household = {
  version: 4, location: { label: "Home", latitude: 1.35, longitude: 103.82, timeZone: "Asia/Singapore" },
  timeZone: "Asia/Singapore", timeZoneSet: true, formats: { locale: "en-SG", hourCycle: "h23", units: "metric", weekStart: "monday" },
  pinSet: false,
}

const ids = {
  family: "00000000-0000-4000-8000-0000000000c1", work: "00000000-0000-4000-8000-0000000000c2", school: "00000000-0000-4000-8000-0000000000c3",
  holidays: "00000000-0000-4000-8000-0000000000c4", home: "00000000-0000-4000-8000-0000000000d1", office: "00000000-0000-4000-8000-0000000000d2",
  lounge: "00000000-0000-4000-8000-0000000000e1",
}
const source = (id: string, label: string, integrationName: string, color?: string, enabled = true) => ({ id, label, integrationName, enabled, ...color ? { color } : {} })
const initialDefaults = {
  calendars: [ids.family, ids.work], holidayCalendar: ids.holidays, weather: null, mediaPlayer: null,
  resolved: { calendars: [ids.family, ids.work], holidayCalendar: ids.holidays, weather: ids.home, mediaPlayer: ids.lounge },
  sources: {
    calendars: [source(ids.family, "Family", "Google", "blue"), source(ids.work, "Work", "Google", "red"),
      source(ids.school, "School", "Home Assistant", "green"), source(ids.holidays, "Public holidays", "Google", "purple")],
    weather: [source(ids.home, "Home", "Home Assistant"), source(ids.office, "Office", "Home Assistant")],
    mediaPlayer: [source(ids.lounge, "Lounge", "Home Assistant")],
  },
}

const calendarProvider = {
  id: "00000000-0000-4000-8000-0000000000f1", kind: "extension", extensionId: "00000000-0000-4000-8000-0000000000f1", title: "Calendar", description: null, icon: "calendar_month", iconUrl: null, builtIn: true, credit: null, guide: null,
  endpoint: "haku-runtime://haku.calendar-links", address: null, signsInAtAddress: false, token: null, apiKey: null, testableSettings: [], controls: true, household: false,
  capabilities: ["calendar.events.v1", "calendar.range.v1"], photos: false, connections: 0,
  // The guides are the Calendar extension's own (extensions/calendar-links), so review screenshots show the real steps.
  settings: [{ key: "calendars", label: "Calendars", help: "Haku never changes your calendars.", type: "addresses", maxItems: 20, required: true, secret: false, maxLength: 256,
    addresses: { item: "calendar", guides: [
      { title: "Google", field: "Secret address", steps: [
        "Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings) on a computer",
        "Pick your calendar on the left",
        "Copy **Secret address in iCal format**",
      ] },
      { title: "Apple", steps: [
        "Open [Apple Account](https://account.apple.com)",
        "Go to **Sign-In and Security**, **App-Specific Passwords**",
        "Generate one called Haku and copy it",
      ], account: {
        server: "https://caldav.icloud.com", title: "iCloud", username: "Apple Account email", password: "App-specific password",
        note: "Apple lets this password open your mail and contacts too. Haku only reads calendars.",
        refused: "Apple didn’t accept this. Use an app-specific password, not your Apple Account password.",
      }, link: { label: "Use a public link instead", field: "Calendar link", note: "Anyone with this link can see the calendar.", steps: [
        "Open [iCloud Calendar](https://www.icloud.com/calendar/)",
        "Click the person icon next to your calendar",
        "Turn on **Public Calendar** and copy the link",
      ] } },
      { title: "Outlook", field: "ICS link", note: "Anyone with this link can see the calendar.", steps: [
        "Open [Outlook Calendar](https://outlook.live.com/calendar/)",
        "Go to **Settings**, **Calendar**, **Shared calendars**",
        "Publish your calendar with **Can view all details** and copy the **ICS** link",
      ] },
      { title: "Other", field: "Calendar link or server address", note: "Works with iCal links, Nextcloud, Fastmail and other CalDAV servers.",
        account: { note: "Use an app password if your server offers one.", tasks: true } },
    ] } }],
}

async function mockStudio(page: Page, saved: unknown[], savedDefaults: unknown[] = []) {
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  let current = household
  let defaults = initialDefaults
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: owner, oidcAvailable: false, oidcOnly: false })
    if (path === "/spaces" || path === "/integrations" || path === "/widgets") return ok(list([]))
    if (path === "/accounts") return ok(list([owner]))
    if (path === "/integration-providers") return ok({ items: [calendarProvider] })
    if (path === "/household") return ok(current)
    if (path === "/extensions/update-policy") return ok({ policy: "automatic" })
    if (path === "/household/defaults" && route.request().method() === "PUT") {
      const chosen = route.request().postDataJSON()
      savedDefaults.push(chosen)
      defaults = { ...defaults, ...chosen, resolved: { ...defaults.resolved, calendars: chosen.calendars } }
      return ok(defaults)
    }
    if (path === "/household/defaults") return ok(defaults)
    if (path === "/household/pin") {
      const pin = route.request().method() === "PUT" ? route.request().postDataJSON().pin : null
      saved.push(pin)
      current = { ...current, version: current.version + 1, pinSet: pin !== null }
      return ok(current)
    }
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
    for (const name of ["Location & time", "Formats", "Defaults", "Displays", "Extensions"]) await expect(page.getByRole("region", { name })).toBeVisible()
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

/** Review screenshots for the owner, outside the baselines, when HAKU_REVIEW_SHOTS names a folder. */
async function capture(page: Page, name: string) {
  const folder = process.env.HAKU_REVIEW_SHOTS
  if (!folder) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${folder}/${name}-${test.info().project.name}.png` })
}

for (const theme of ["dark", "light"] as const) {
  test(`household defaults and calendars in ${theme}`, async ({ page }) => {
    const savedDefaults: unknown[] = []
    await page.clock.setFixedTime(new Date("2026-12-12T08:31:00Z"))
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockStudio(page, [], savedDefaults)
    await page.goto("settings")
    const defaults = page.getByRole("region", { name: "Defaults" })
    await expect(defaults.getByRole("combobox", { name: "Weather" })).toHaveText(/Automatic \(Home\)/)
    await expect(defaults.getByText("Holidays")).toHaveCount(0)
    await expect(page.getByRole("region", { name: "Extensions" })).toContainText("Automatically")
    await capture(page, `settings-defaults-${theme}`)
    await defaults.getByRole("combobox", { name: "Weather" }).click()
    await capture(page, `settings-weather-menu-${theme}`)
    await page.getByRole("option", { name: "Office" }).click()
    await expect.poll(() => savedDefaults.at(-1)).toMatchObject({ weather: ids.office })

    await defaults.getByRole("button", { name: /Calendars/ }).click()
    await expect(page).toHaveURL(/settings\/calendars$/)
    const list = page.getByRole("list", { name: "Your calendars" })
    // Every calendar but the holidays one, by name, on or off.
    await expect(list.getByRole("listitem")).toHaveText([/^Family/, /^School/, /^Work/])
    await expect(list.getByRole("switch", { name: "Show Work" })).toBeChecked()
    await expect(list.getByRole("switch", { name: "Show School" })).not.toBeChecked()
    await capture(page, `settings-calendars-${theme}`)
    await list.getByRole("switch", { name: "Show School" }).click()
    await expect.poll(() => savedDefaults.at(-1)).toMatchObject({ calendars: [ids.family, ids.work, ids.school] })
    await list.getByRole("switch", { name: "Show Family" }).click()
    await expect.poll(() => savedDefaults.at(-1)).toMatchObject({ calendars: [ids.work, ids.school] })
    const holidays = page.getByRole("combobox", { name: "Public holidays" })
    await expect(holidays).toHaveText(/Public holidays/)
    await holidays.click()
    await capture(page, `settings-calendars-holidays-${theme}`)
    await page.getByRole("option", { name: "School" }).click()
    await expect.poll(() => savedDefaults.at(-1)).toMatchObject({ calendars: [ids.work], holidayCalendar: ids.school })
    await expect(list.getByRole("listitem")).toHaveText([/^Family/, /^Public holidays/, /^Work/])
    await page.getByRole("button", { name: "Add calendar" }).click()
    await expect(page.getByRole("menuitem", { name: "Another integration" })).toHaveAttribute("href", /integrations\/new$/)
    await capture(page, `settings-calendars-add-${theme}`)
    await page.getByRole("menuitem", { name: /Google/ }).click()
    await expect(page.getByRole("dialog", { name: "Add a calendar" })).toBeVisible()
    await capture(page, `settings-calendars-dialog-${theme}`)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await capture(page, `settings-calendars-after-${theme}`)
  })
}

for (const theme of ["dark", "light"] as const) {
  test(`settings PIN in ${theme}`, async ({ page }) => {
    const saved: unknown[] = []
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockStudio(page, saved)
    await page.goto("settings")
    const row = page.getByRole("region", { name: "Displays" }).getByRole("button", { name: /Settings PIN/ })
    await expect(row).toContainText("Off")
    await row.click()
    const dialog = page.getByRole("dialog", { name: "Set a settings PIN" })
    await dialog.getByRole("textbox").first().click()
    await page.keyboard.type("2468")
    await capture(page, `settings-pin-${theme}`)
    await dialog.getByRole("button", { name: "Save PIN" }).click()
    await expect(row).toContainText("On")
    await row.click()
    await page.getByRole("button", { name: "Remove PIN" }).click()
    await expect(row).toContainText("Off")
    expect(saved).toEqual(["2468", null])
  })
}
