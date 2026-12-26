import { expect, test, type Locator } from "@playwright/test"

async function expectEllipsis(label: Locator) {
  await expect(label).toBeVisible()
  await expect(label).toHaveCSS("text-overflow", "ellipsis")
  await expect(label).toHaveCSS("white-space", "nowrap")
  expect(await label.evaluate(el => el.scrollWidth > el.clientWidth && el.clientWidth > 0)).toBe(true)
}

async function expectNoHorizontalOverflow(container: Locator) {
  expect(await container.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
}

// Two layouts give the longest rows: the default one has its name, a badge and a Remove button (HAK-716).
test("the Screen settings fit the Display inspector", async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto("__editor?settings")

  const display = page.getByRole("complementary", { name: "Display inspector" })
  const layouts = display.getByRole("list", { name: "Layouts" })
  await expect(layouts.getByRole("listitem")).toHaveCount(2)
  await expect(layouts.getByText("Default", { exact: true })).toBeVisible()
  await display.screenshot({ path: info.outputPath("display-inspector.png") })
  const right = async (locator: Locator) => { const box = (await locator.boundingBox())!; return box.x + box.width }
  const edge = await right(display.getByRole("region", { name: "Screen" }))
  for (const control of [display.getByRole("combobox", { name: "Size" }), display.getByRole("combobox", { name: "Zoom" }), layouts,
    ...await layouts.getByRole("button").all()]) expect(await right(control)).toBeLessThanOrEqual(edge + 0.5)
})

test("long names fit the Display, Page and Widget inspectors", async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto("__editor?long-labels")

  const display = page.getByRole("complementary", { name: "Display inspector" })
  const longPage = "DownstairsLighting".repeat(6)
  const pageRow = display.getByRole("button", { name: `${longPage}, page 2` })
  await expectEllipsis(pageRow.getByText(longPage, { exact: true }))
  await expect(pageRow.getByText("02", { exact: true })).toBeInViewport()
  await expect(display.getByRole("button", { name: `Move ${longPage}` })).toBeInViewport()
  await expectNoHorizontalOverflow(display)
  await display.getByRole("button", { name: "Home, Home, page 1" }).click()

  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  const widgetName = "Living Room Aircon Horizontal swing direction"
  const widget = inspector.getByRole("button", { name: widgetName, exact: true })
  await expectEllipsis(widget.getByText(widgetName, { exact: true }))
  const unplacedName = "UnplacedWidget".repeat(8)
  const unplaced = inspector.getByRole("button", { name: `${unplacedName} Unplaced` })
  await expectEllipsis(unplaced.getByText(unplacedName, { exact: true }))
  await expect(unplaced.getByText("Unplaced", { exact: true })).toBeInViewport()
  const shortLabel = inspector.getByRole("button", { name: "Desk lamp", exact: true }).getByText("Desk lamp")
  await expect(shortLabel).toBeInViewport()
  await expectNoHorizontalOverflow(shortLabel)
  await expect(inspector.getByText("Layout", { exact: true })).toBeInViewport()
  for (const name of ["Zoom", "Surface", "Widget colour"]) {
    await expect(inspector.getByRole("combobox", { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await expectNoHorizontalOverflow(inspector)
  await inspector.screenshot({ path: info.outputPath("page-inspector-long-labels.png") })
  await widget.press("Enter")

  const settings = page.getByRole("complementary", { name: "Widget inspector" })
  await expect(settings.getByRole("heading", { name: widgetName })).toBeVisible()
  const longOption = "LongAvailableOption".repeat(6)
  const list = settings.getByRole("group", { name: "Checklist" })
  await expectEllipsis(list.getByText(longOption, { exact: true }))
  await expectEllipsis(list.getByText("RemovedOption".repeat(6), { exact: true }))
  await expect(list.getByRole("img", { name: "No longer offered" })).toBeInViewport({ ratio: 1 })
  await expect(list.getByRole("button", { name: `Remove ${"RemovedOption".repeat(6)}`, exact: true })).toBeInViewport()
  await expect(list.getByRole("button", { name: `Hide ${longOption}` })).toBeInViewport()
  await list.getByRole("button", { name: "Show Short option" }).click()
  await expect(list.getByRole("button", { name: "Hide Short option" })).toBeVisible()
  const segment = settings.getByRole("group", { name: "Segments" }).getByRole("button", { name: longOption })
  await expectEllipsis(segment.getByText(longOption, { exact: true }))
  await segment.click()
  await expect(segment).toHaveAttribute("aria-pressed", "true")
  await expectNoHorizontalOverflow(settings)

  const dropdown = settings.getByRole("combobox", { name: "Dropdown" })
  await expectEllipsis(dropdown.getByText(longOption, { exact: true }))
  await dropdown.click()
  const option = page.getByRole("option", { name: longOption })
  await expectEllipsis(option.getByText(longOption, { exact: true }))
  await expectNoHorizontalOverflow(page.locator('[data-slot="select-list"]'))
  await page.getByRole("option", { name: "Short option" }).click()
  await expect(dropdown).toContainText("Short option")

  const resource = settings.getByRole("combobox", { name: "Resource", exact: true })
  await resource.fill("LongResource")
  const longResource = "LongResourceName".repeat(6)
  await expectEllipsis(page.getByRole("option", { name: longResource }).getByText(longResource, { exact: true }))
  await resource.press("Escape")

  // Move to page lives in the widget's right-click menu.
  await page.locator(".react-flow__node-widget .editor-widget[data-selected=true]").first().click({ button: "right" })
  await page.getByRole("menuitem", { name: "Move to page" }).click()
  const destination = page.getByRole("menu", { name: "Move to page" }).getByRole("menuitem", { name: longPage })
  await expectEllipsis(destination.getByText(longPage, { exact: true }))
  await destination.click()
  await expect(settings.getByText(new RegExp(`^${longPage} ·`))).toBeVisible()
  await expectNoHorizontalOverflow(settings)
})
