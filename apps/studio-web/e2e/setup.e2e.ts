import { expect, test } from "@playwright/test"

// Guided setup on a server nobody has set up yet: `npm run rehearse:setup` starts an empty one, and `npm run rehearse:http`
// one without HTTPS (ADR-043).
const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const plainHttp = origin.startsWith("http:")
const code = process.env.HAKU_E2E_SETUP_CODE ?? ""
const homeAssistant = { origin: process.env.HAKU_E2E_HOME_ASSISTANT_ORIGIN ?? "", token: process.env.HAKU_E2E_HOME_ASSISTANT_TOKEN ?? "" }

test.skip(!code, "Needs an empty server: run rehearse:setup.")

test("takes a new Owner from an empty server to a page on a screen", async ({ page, browser }) => {
  test.setTimeout(120_000)
  // Any page of a server without an Owner leads to setup.
  await page.goto("displays")
  await expect(page).toHaveURL(/\/studio\/setup$/)

  // The logged link fills in the code, which then leaves the address bar.
  await page.goto("about:blank")
  await page.goto(`setup#code=${code}`)
  await expect(page.getByText("Filled in from your server’s link")).toBeVisible()
  expect(new URL(page.url()).hash).toBe("")
  // Studio says what this install goes without only where browsers leave out what needs HTTPS.
  expect(await page.evaluate(() => window.isSecureContext)).toBe(!plainHttp)
  await expect(page.getByText(/isn’t encrypted/)).toHaveCount(plainHttp ? 1 : 0)
  await page.getByLabel("Username").fill("kai")
  await page.getByLabel("Password", { exact: true }).fill("rehearsal-owner-password")
  await page.getByRole("button", { name: "Create account" }).click()

  await expect(page.getByRole("heading", { name: "Where is home?" })).toBeVisible()
  await page.getByRole("button", { name: "Looks right" }).click()

  await expect(page.getByRole("heading", { name: "What should Haku show?" })).toBeVisible()
  // Weather turns itself on once Haku knows where home is.
  await page.getByRole("button", { name: "Set location" }).click()
  const location = page.getByRole("dialog", { name: "Household location" })
  await location.getByLabel("Latitude").fill("1.3521")
  await location.getByLabel("Longitude").fill("103.8198")
  await location.getByRole("button", { name: "Save location" }).click()
  await expect(page.getByRole("switch", { name: "Weather" })).toBeChecked()
  await expect(page.getByText("28° and partly cloudy · Open-Meteo")).toBeVisible()
  // Off stays off, even after a reload.
  await page.getByRole("switch", { name: "Weather" }).click()
  await expect(page.getByText("From Open-Meteo")).toBeVisible()
  await page.reload()
  await expect(page.getByRole("switch", { name: "Weather" })).not.toBeChecked()
  await page.getByRole("switch", { name: "Weather" }).click()
  await expect(page.getByText("28° and partly cloudy · Open-Meteo")).toBeVisible()
  // The first link connects the Calendar extension; calendars from an iCloud account join it.
  await page.getByRole("button", { name: "Add a calendar" }).click()
  const add = page.getByRole("dialog", { name: "Add a calendar" })
  await add.getByLabel("Secret address").fill("https://calendar.google.com/calendar/ical/family/private-0/basic.ics")
  await expect(add.getByText("Found Family, 5 events")).toBeVisible()
  await add.getByRole("button", { name: "Add calendar" }).click()
  await expect(page.getByText("Family", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Add another calendar" }).click()
  await add.getByRole("radio", { name: "Apple" }).click()
  await add.getByLabel("Apple Account email").fill("alex@example.com")
  await add.getByLabel("App-specific password").fill("not-this-one")
  await add.getByRole("button", { name: "Sign in" }).click()
  await expect(add.getByText(/Apple didn’t accept this/)).toBeVisible()
  await add.getByLabel("App-specific password").fill("abcd-efgh-ijkl-mnop")
  await add.getByRole("button", { name: "Sign in" }).click()
  const choose = page.getByRole("dialog", { name: "Choose calendars" })
  await choose.getByRole("checkbox", { name: "Home" }).click()
  await choose.getByRole("checkbox", { name: "Work" }).click()
  await choose.getByRole("button", { name: "Add 2 calendars" }).click()
  await expect(page.getByText("Family, Home and Work", { exact: true })).toBeVisible()
  if (homeAssistant.origin) {
    await page.getByRole("button", { name: "Connect Home Assistant" }).click()
    const connect = page.getByRole("dialog")
    await connect.getByRole("textbox", { name: "Address" }).fill(homeAssistant.origin)
    await connect.getByRole("button", { name: "Use an access token instead" }).click()
    await connect.getByRole("textbox", { name: /token/i }).fill(homeAssistant.token)
    await connect.getByRole("button", { name: /^(Connect|Add)/ }).last().click()
    await expect(page.getByText("2 things found")).toBeVisible()
  }
  await page.getByRole("button", { name: "Continue" }).click()

  const kiosk = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } })).newPage()
  await kiosk.goto(origin + "/display")
  const shown = (await kiosk.locator(".pairing-code").getAttribute("aria-label"))!.replace(/^Code /, "").replaceAll(" ", "")
  const mine = page.getByRole("button", { name: /is mine$/ })
  expect((await mine.getAttribute("aria-label"))!.replace(/[^A-Z0-9]/g, "")).toBe(shown.replace(/[^A-Z0-9]/g, ""))

  // A reload in the middle comes back to the same step.
  await page.goto("overview")
  await expect(page.getByRole("heading", { name: "Add your first screen" })).toBeVisible()
  await mine.click()
  await page.getByLabel("Name", { exact: true }).fill("Kitchen")
  await page.getByRole("button", { name: "Add screen" }).click()

  await expect(page.getByRole("heading", { name: "Pick a first page" })).toBeVisible()
  await expect(page.getByRole("radio", { name: /^Home/ })).toBeChecked()
  await page.getByRole("button", { name: "Open in the editor" }).click()

  const tour = page.getByRole("dialog", { name: "This is your page" })
  await tour.getByRole("button", { name: "Next" }).click()
  await page.getByRole("dialog", { name: "Add more here" }).getByRole("button", { name: "Skip" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("button", { name: /Review & publish/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click()

  await expect(page.getByRole("heading", { name: "Kitchen is live" })).toBeVisible()
  await expect(kiosk.locator("[data-haku-display-theme]").first()).toBeVisible()
  await expect(kiosk.locator(".pairing-code")).toHaveCount(0)
  await expect(kiosk.getByText("28°").first()).toBeVisible()
  await expect(kiosk.getByText("Swimming lesson").first()).toBeVisible()
  if (homeAssistant.origin) {
    // A control reaches Home Assistant, which answers with the new state.
    const light = kiosk.locator("article.hw").filter({ hasText: "Fixture front light" })
    await expect(light.getByRole("slider")).toHaveAttribute("aria-disabled", "false")
    await light.getByRole("slider").click()
    // A lit slider draws its words twice, once in the ink of each side of its level: the first is the content itself.
    await expect(light.getByText("64%").first()).toBeVisible()
  }
  await page.getByRole("button", { name: "Go to Overview" }).click()
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible()

  await page.getByRole("link", { name: "About" }).click()
  await expect(page.getByText("Connection", { exact: true })).toHaveCount(plainHttp ? 1 : 0)
  await page.goto("displays")
  await page.getByRole("link", { name: "Kitchen" }).first().click()
  await expect(page.getByRole("heading", { name: "Kitchen", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Set up HTTPS" })).toHaveCount(plainHttp ? 1 : 0)

  // Setup is over for good.
  await page.goto("setup")
  await expect(page).toHaveURL(/\/studio\/overview$/)
  await kiosk.context().close()
})
