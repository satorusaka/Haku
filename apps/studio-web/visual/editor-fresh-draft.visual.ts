import { expect, test } from "@playwright/test"
import { mockStudio, studioPaths } from "./mock-studio"

// HAK-733: the display's page has already read the draft when a calibration changes it, so the editor must not open on that copy.
test("the editor opens at the size the display was just calibrated to", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The inspector needs a desktop window.")
  await mockStudio(page)
  const displayId = studioPaths.display.split("/")[1]!
  let profile = { cols: 10, rows: 6, widthCssPx: 857, heightCssPx: 509, paddingCssPx: 12, gapCssPx: 8 }
  let version = 1
  await page.route(`**/api/v1/displays/${displayId}/draft`, route => route.fulfill({ json: { version, activeRevisionId: null, configuration: {
    formatVersion: 1, defaultOrientation: "landscape", pageOrder: ["page-0"], homePageId: "page-0", profiles: { landscape: profile },
    pages: [{ id: "page-0", name: "Home", background: null, widgets: [], layouts: { landscape: { type: "grid", placements: [] } } }],
  } } }))
  await page.route("**/api/v1/spaces/*/resources*", route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.goto(studioPaths.display)
  await expect(page.getByText(/unpublished change/i).first()).toBeVisible()

  profile = { cols: 10, rows: 8, widthCssPx: 827, heightCssPx: 697, paddingCssPx: 12, gapCssPx: 8 }
  version = 2
  await page.locator(`a[href$="/displays/${displayId}/editor"]`).first().click()
  await expect(page.getByRole("combobox", { name: "Size", exact: true })).toContainText("827 × 697")
})
