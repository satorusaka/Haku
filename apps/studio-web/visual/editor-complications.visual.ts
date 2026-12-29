import { expect, test, type Page } from "@playwright/test"

// The complication picker (HAK-794): a place is filled from the page itself or from its row, by what each reading says.
const id = (group: number, index: number) => `00000000-0000-4000-8000-000000${group}${String(index).padStart(4, "0")}`
async function open(page: Page, query = "") {
  await page.route("**/api/v1/household/defaults", route => route.fulfill({ json: { calendars: [id(72, 2)], addNewCalendars: true, holidayCalendar: null, weather: null, mediaPlayer: null,
    sources: { calendars: [], weather: [], mediaPlayer: [] }, resolved: { calendars: [id(72, 2)], holidayCalendar: null, weather: id(72, 1), mediaPlayer: id(72, 3) } } }))
  await page.goto(`__editor?complications${query}`)
  await page.getByRole("complementary", { name: "Display inspector" }).getByText("Clock").first().click()
  await expect(page.getByRole("complementary", { name: "Full Page inspector" })).toBeVisible()
}
const place = (page: Page, slot: string) => page.locator(`.editor-widget .hw-slot[data-slot=${slot}]:visible`)
test.beforeEach(({ page: _page }, info) => { test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.") })

test("Add on the page fills an empty place, from the keyboard too", async ({ page }) => {
  await open(page)
  const row = (name: string) => page.getByRole("complementary", { name: "Full Page inspector" }).getByRole("combobox", { name })
  await expect(row("Right: Empty")).toBeVisible()
  await place(page, "fourth").click()
  await expect(place(page, "fourth")).toHaveAttribute("data-picking", "true")
  const search = page.getByRole("combobox", { name: "Search complications" })
  await expect(search).toBeFocused()
  await search.fill("front")
  await expect(page.getByRole("gridcell")).toHaveCount(1)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(search).toHaveCount(0)
  await expect(row("Right: Front door")).toContainText("Closed")
  await expect(place(page, "fourth")).toContainText("Closed")
  // Tapping what is there opens it again, picked, and takes it away.
  await place(page, "fourth").click()
  await page.getByRole("button", { name: "Remove" }).click()
  await expect(row("Right: Empty")).toBeVisible()
  await expect(place(page, "fourth")).toHaveText("Add")
})

test("a row opens the same picker and gives the focus back", async ({ page }) => {
  await open(page)
  const row = page.getByRole("complementary", { name: "Full Page inspector" }).getByRole("combobox", { name: "Centre right: Living room" })
  await row.focus()
  await page.keyboard.press("Enter")
  await page.getByRole("button", { name: "Home Assistant", exact: true }).click()
  await expect(page.getByRole("gridcell", { name: "Living room, 22.8°C" })).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Escape")
  await expect(row).toBeFocused()
})

test("the gear renames a complication and chooses its calendars", async ({ page }) => {
  await open(page)
  await page.getByRole("button", { name: "Options for Living room" }).click()
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Lounge")
  await page.keyboard.press("Tab")
  await expect(place(page, "third")).toContainText("Lounge")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Options for Next event" }).click()
  await page.getByRole("combobox", { name: "Calendars Household" }).click()
  await page.getByRole("option", { name: /^Household:/ }).press("Escape")
  await expect(page.getByRole("dialog").getByRole("status").getByText("Family")).toBeVisible()
})

test("a home with hundreds of devices opens at once and shows them all by scrolling", async ({ page }) => {
  await open(page, "&many")
  await place(page, "fourth").click()
  await expect(page.getByRole("gridcell").first()).toBeVisible()
  expect(await page.getByRole("gridcell").count()).toBeLessThan(150)
  await expect(async () => {
    await page.getByRole("gridcell").last().scrollIntoViewIfNeeded()
    await expect(page.getByRole("gridcell", { name: "Opp Blk 210, 4 min" })).toHaveCount(1, { timeout: 100 })
  }).toPass({ timeout: 10_000 })
})
