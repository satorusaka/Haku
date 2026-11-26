import { expect, test } from "@playwright/test"

test("editor page actions preserve Home independently of order", async ({ page }, info) => {
  page.setDefaultTimeout(7000)
  const narrow = info.project.name === "phone-390"
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto("__editor")
  await expect(page.getByRole("heading", { name: "Kitchen panel" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Home", exact: true })).toBeVisible()
  if (narrow) {
    await expect(page.getByText("Open on a larger screen to edit.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Add page" })).toHaveCount(0)
    await page.getByRole("combobox", { name: "Page", exact: true }).selectOption("lights")
    await expect(page.getByRole("region", { name: "Lights", exact: true })).toBeVisible()
  } else {
    await page.getByRole("button", { name: "Fit pages" }).click()
    const pages = page.getByRole("complementary", { name: "Page inspector" })
    await page.getByRole("button", { name: "Actions for Lights" }).click()
    await page.getByRole("menuitem", { name: "Set as Home" }).click()
    await expect(pages.getByRole("button", { name: /Lights.*Home/ })).toBeVisible()
    await page.getByRole("button", { name: "Actions for Climate" }).click()
    await page.getByRole("menuitem", { name: "Move earlier" }).click()
    await expect(pages.getByRole("group", { name: "Pages" }).getByRole("button")).toHaveText(["Home", "Climate", "LightsHome"])
    await page.getByRole("button", { name: "Add page" }).click()
    const add = page.getByRole("dialog", { name: "Add page" })
    await add.getByLabel("Page name").fill("Morning")
    await add.getByRole("button", { name: "Add page" }).click()
    await expect(pages.getByRole("button", { name: "Morning" })).toBeVisible()
    await page.getByRole("button", { name: "Undo" }).click()
    await expect(pages.getByRole("button", { name: "Morning" })).toHaveCount(0)
    await page.getByRole("button", { name: "Portrait", exact: true }).click()
    await expect(page.getByRole("button", { name: "Portrait", exact: true })).toHaveAttribute("aria-pressed", "true")
    await page.getByRole("button", { name: "Landscape", exact: true }).click()
    await page.getByRole("button", { name: "Fit pages" }).click()
  }
  await page.screenshot({ path: info.outputPath("editor-pages.png"), scale: "css", animations: "disabled" })
})
