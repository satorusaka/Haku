import { expect, test } from "@playwright/test"

// Display settings are on hand whatever is selected: a button beside the orientation switch, and the Display inspector's
// Appearance card. The Display inspector has no Background of its own; the settings sheet has it.
test("the canvas bar and Display inspector open display settings", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "Editing starts at 1024 CSS pixels.")
  await page.goto("__editor?settings")
  const editor = page.getByRole("region", { name: "Editor workspace" })
  await expect(editor.getByRole("button", { name: "Display settings" })).toBeVisible()
  const display = page.getByRole("complementary", { name: "Display inspector" })
  const sections = await display.getByRole("region").evaluateAll(items => items.map(item => item.getAttribute("aria-label")))
  expect(sections).toEqual(["Screen", "Appearance", "Pages"])
  await expect(display.getByRole("button", { name: /^Display settings/ })).toContainText("Dark · Solid · Mesh gradient")
  await page.screenshot({ path: info.outputPath("display-inspector.png"), scale: "css", animations: "disabled" })

  await display.getByRole("button", { name: "Home, Home, page 1" }).click()
  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  expect(await inspector.getByRole("region").evaluateAll(items => items.map(item => item.getAttribute("aria-label")))).toEqual(["Appearance", "Widgets"])
  await expect(editor.getByRole("button", { name: "Display settings" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("page-inspector.png"), scale: "css", animations: "disabled" })
  await inspector.getByRole("button", { name: "Desk lamp", exact: true }).first().click()
  await expect(page.getByRole("complementary", { name: "Widget inspector" })).toBeVisible()
  await expect(editor.getByRole("button", { name: "Display settings" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("widget-inspector.png"), scale: "css", animations: "disabled" })
})
