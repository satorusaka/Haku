import { expect, test, type Page } from "@playwright/test"

// HAK-483: one picker for every input that takes several resources. Batteries (a list input, one entry renamed and
// recoloured), Power (units that can't share a scale) and Month (calendars, in their own colours).
// Reviewed from screenshots at 2× on every width.
test.use({ deviceScaleFactor: 2 })

const shot = (page: Page, name: string, info: { outputPath: (name: string) => string }) =>
  page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })

for (const theme of ["light", "dark"] as const) {
  test(`the resource list picker in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name === "tablet-768", "Reviewed at desktop and phone widths.")
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), theme)
    const phone = info.project.name === "phone-390"
    const inspector = page.getByRole("complementary", { name: "Widget inspector" })
    const open = async (n: number, name: string) => {
      if (phone) return page.goto(`__editor?lists&inspector=${n}`)
      await page.goto("__editor?lists")
      await page.getByRole("button", { name: "Home, Home, page 1" }).click()
      await page.getByRole("complementary", { name: "Page inspector" }).getByRole("button", { name, exact: true }).press("Enter")
    }

    await open(1, "Batteries")
    const list = inspector.locator("[data-slot=resource-list]")
    await expect(list.getByText("EV", { exact: true })).toBeVisible()
    await expect(inspector.getByText("4 of 8")).toBeVisible()
    await expect(inspector.getByRole("button", { name: "Colour of EV: Teal" })).toBeVisible()
    if (!phone) expect(await inspector.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await shot(page, `batteries-${theme}`, info)
    await inspector.getByRole("button", { name: "Colour of EV: Teal" }).click()
    await expect(page.getByText("In this widget")).toBeVisible()
    await shot(page, `batteries-colour-${theme}`, info)
    await page.keyboard.press("Escape")
    await inspector.getByRole("button", { name: "More for Phone" }).click()
    await page.getByRole("menuitem", { name: "Rename" }).click()
    await expect(inspector.getByLabel("Name of Phone")).toBeFocused()
    await shot(page, `batteries-rename-${theme}`, info)
    await page.keyboard.type("My phone")
    await page.keyboard.press("Enter")
    await expect(list.getByText("My phone", { exact: true })).toBeVisible()

    await open(3, "Power")
    await expect(inspector.getByText("Units don’t match")).toBeVisible()
    await shot(page, `power-mixed-units-${theme}`, info)

    await open(4, "Month")
    await expect(inspector.getByRole("combobox", { name: "Calendars 3 calendars" })).toBeVisible()
    await expect(inspector.getByRole("button", { name: "Colour of Family · Home Assistant: Blue" })).toBeVisible()
    await shot(page, `calendars-${theme}`, info)
  })

  // HAK-816: Household and the resources in one menu, for several calendars and for one weather source.
  test(`the household picker in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name === "tablet-768", "Reviewed at desktop and phone widths.")
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), theme)
    const id = (n: number) => `00000000-0000-4000-8000-0000000006${n}`
    await page.route("**/api/v1/household/defaults", route => route.fulfill({ json: { calendars: [id(30), id(31)], addNewCalendars: true, holidayCalendar: id(33), weather: null, mediaPlayer: null,
      sources: { calendars: [], weather: [], mediaPlayer: [] }, resolved: { calendars: [id(30), id(31)], holidayCalendar: id(33), weather: id(40), mediaPlayer: null } } }))
    const phone = info.project.name === "phone-390"
    const inspector = page.getByRole("complementary", { name: "Widget inspector" })
    const open = async (n: number, name: string) => {
      if (phone) return page.goto(`__editor?lists&inspector=${n}`)
      await page.goto("__editor?lists")
      await page.getByRole("button", { name: "Home, Home, page 1" }).click()
      await page.getByRole("complementary", { name: "Page inspector" }).getByRole("button", { name, exact: true }).press("Enter")
    }
    await open(5, "Up Next")
    await expect(inspector.getByRole("status").filter({ hasText: "Holidays in Singapore" })).toBeVisible()
    await shot(page, `household-${theme}`, info)
    // From the keyboard: open, move to a calendar and untick it; the menu stays open for the next one.
    const picker = inspector.getByRole("combobox", { name: /^Calendars/ })
    await picker.focus()
    await page.keyboard.press("Enter")
    await expect(page.getByRole("option", { name: /^Household:/ })).toHaveAttribute("aria-selected", "true")
    await shot(page, `household-menu-${theme}`, info)
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")
    await expect(page.getByRole("option", { name: /^Household:/ })).toHaveAttribute("aria-selected", "false")
    await expect(page.getByRole("option", { selected: true })).toHaveCount(2)
    await shot(page, `household-own-menu-${theme}`, info)
    await page.keyboard.press("Escape")
    await expect(picker).toBeFocused()
    await expect(picker).toContainText("2 calendars")
    await shot(page, `household-own-${theme}`, info)
    await picker.click()
    await page.getByRole("option", { name: /^Household:/ }).click()
    await expect(picker).toContainText("Household")

    await open(6, "Weather")
    const weather = inspector.getByRole("combobox", { name: /weather/i }).first()
    await expect(weather).toContainText("Home forecast")
    await weather.click()
    await expect(page.getByRole("option", { name: "Office" })).toBeVisible()
    await shot(page, `household-weather-${theme}`, info)
    await page.getByRole("option", { name: "Office" }).click()
    await expect(page.getByRole("option")).toHaveCount(0)
    await expect(weather).toContainText("Office")
  })
}
