import { expect, test } from "@playwright/test"

// A Full Page page and the widget that fills it share one inspector (Jimmy, 18 Dec): the widget's complications and
// resource, then the page's background, whichever of the two is picked.
test("a Full Page page and its widget share one inspector", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  await page.goto("__editor?fullpage")
  await expect(page.getByRole("heading", { name: "Kitchen panel", level: 1 })).toBeVisible()
  await page.getByRole("complementary", { name: "Display inspector" }).getByText("Clock").first().click()
  const inspector = page.getByRole("complementary", { name: "Full Page inspector" })
  await expect(inspector.getByRole("heading", { name: "Clock", level: 2 })).toBeVisible()
  await expect(inspector.getByText("Page 04 · Full Page · Weather station")).toBeVisible()
  // Complications pick from a dropdown, as Background does.
  await expect(inspector.getByRole("combobox", { name: "Top" })).toHaveText("Date")
  await expect(inspector.getByRole("combobox", { name: "Background" })).toBeVisible()
  // Nothing that does nothing on a Full Page.
  await expect(inspector.getByText("Widget label", { exact: true })).toHaveCount(0)
  await expect(inspector.getByRole("combobox", { name: "Zoom" })).toHaveText("Display · 100%")
  await expect(inspector.getByText("Layout", { exact: true })).toHaveCount(0)

  // Picking the screen itself, which selects the widget, keeps the same inspector.
  await page.locator(".editor-widget", { has: page.getByRole("article", { name: "Weather station" }) }).click()
  await expect(page.getByRole("complementary", { name: "Full Page inspector" })).toBeVisible()
  await inspector.getByRole("combobox", { name: "Bottom" }).click()
  await page.getByRole("option", { name: "Sunset" }).click()
  await expect(inspector.getByRole("combobox", { name: "Bottom" })).toHaveText("Sunset")

  // Deleting the widget deletes its page too: they're one thing.
  await page.locator(".editor-widget", { has: page.getByRole("article", { name: "Weather station" }) }).click()
  await page.keyboard.press("Delete")
  await expect(page.getByRole("region", { name: "Clock", exact: true })).toHaveCount(0)
  await expect(page.getByRole("complementary", { name: "Display inspector" })).toBeVisible()
})

// Widgets go only on grid pages (Jimmy, 18 Dec): with a Full Page page picked, Add widget uses the nearest grid page.
test("Add widget on a Full Page page adds to the nearest grid page", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  await page.goto("__editor?fullpage")
  await page.getByRole("complementary", { name: "Display inspector" }).getByText("Clock").first().click()
  await expect(page.getByRole("complementary", { name: "Full Page inspector" })).toBeVisible()
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "Add widgets" })
  await picker.getByRole("checkbox", { name: /^Switch / }).first().click()
  await picker.getByRole("button", { name: "Add widget", exact: true }).click()
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  await expect(inspector.getByRole("heading", { name: "Switch", exact: true })).toBeVisible()
  // Climate is the page before the Clock page.
  await expect(inspector.getByText(/^Climate · Switch/)).toBeVisible()
})

// A Full Page widget with nothing of its own to set shows no empty section, and has no resize handle even when the
// same widget also comes in tile sizes (Jimmy, 18 Dec).
test("a Full Page widget with no fields of its own shows no empty section or resize handle", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  await page.goto("__editor?fullpage=date")
  await page.getByRole("complementary", { name: "Display inspector" }).getByText("Clock").first().click()
  const inspector = page.getByRole("complementary", { name: "Full Page inspector" })
  await expect(inspector.getByText("Page 04 · Full Page · Date page")).toBeVisible()
  // Every section between the separators has something in it.
  const heights = await inspector.locator(":scope > div > :not([data-slot=separator])").evaluateAll(items => items.map(item => item.getBoundingClientRect().height))
  expect(heights.length).toBeGreaterThan(1)
  for (const height of heights) expect(height).toBeGreaterThan(0)
  await page.locator(".editor-widget", { has: page.getByRole("article", { name: "Date page" }) }).click()
  await expect(page.getByRole("complementary", { name: "Full Page inspector" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Resize widget" })).toHaveCount(0)
})
