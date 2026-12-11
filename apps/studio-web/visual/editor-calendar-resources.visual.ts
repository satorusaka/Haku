// Several calendars on one Calendar (multi-resource inputs): the inspector lists the bound calendars in order as an
// ordered list setting, the rest under Hidden, and the preview combines them as the server does.
import { expect, test } from "@playwright/test"

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
})

test("a Calendar binds several calendars in order", async ({ page }) => {
  await page.goto("__editor?calendars")
  const tile = page.getByRole("article", { name: "Household" })
  await page.locator(".editor-widget", { has: tile }).first().click()
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  const list = inspector.getByRole("group", { name: "Calendars" })
  const labels = (card: "Shown" | "Hidden") => list.getByRole("list", { name: card }).locator("[data-row-label]").allTextContents()
  expect(await labels("Shown")).toEqual(["Work · Office calendars", "Family · Home Assistant"])
  expect(await labels("Hidden")).toEqual(["School · Home Assistant", "Holidays · Office calendars"])
  await expect(list.getByText("2 of 8", { exact: true })).toBeVisible()
  // Both calendars' events show in the preview, each named by its calendar.
  await expect(tile.getByText("Design review")).toBeVisible()
  await expect(tile.getByText("Swim class")).toBeVisible()

  await list.getByRole("button", { name: "Show School · Home Assistant", exact: true }).click()
  expect(await labels("Shown")).toEqual(["Work · Office calendars", "Family · Home Assistant", "School · Home Assistant"])
  for (const name of ["Work · Office calendars", "Family · Home Assistant", "School · Home Assistant"]) {
    await list.getByRole("button", { name: `Hide ${name}`, exact: true }).click()
  }
  expect(await labels("Shown")).toEqual([])
  await expect(tile.getByText("Design review")).toHaveCount(0)
})
