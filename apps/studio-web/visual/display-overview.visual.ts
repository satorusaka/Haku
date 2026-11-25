import { expect, test } from "@playwright/test"

const listPath = "__shell/displays"
const kitchenPath = `${listPath}/kitchen-panel`
const kitchenUrl = "https://haku.example/display/kitchen-panel"

for (const theme of ["dark", "light"] as const) {
  test(`Display detail Overview in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await page.goto(listPath)
    const phone = info.project.name === "phone-390"
    await page.getByRole("link", { name: "Kitchen panel", exact: true }).click()
    const heading = page.getByRole("heading", { name: "Kitchen panel", exact: true })
    await expect(heading).toBeFocused()
    await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true")
    await expect(page.getByRole("tab", { name: "Pages" })).toBeDisabled()
    await expect(page.getByRole("tabpanel", { name: "Overview" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Status" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Pairing" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Activity" })).toHaveCount(phone ? 0 : 1)
    await expect(page.getByRole("textbox", { name: "Launch URL" })).toHaveValue(kitchenUrl)
    await expect(page.getByRole("link", { name: "Open display" })).toHaveAttribute("href", kitchenUrl)
    const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(hasHorizontalOverflow).toBe(false)
    await expect(page).toHaveScreenshot(`${phone ? "N3" : "F4"}-${theme}.png`, { scale: "css" })

    await page.keyboard.press("Tab")
    await expect(page.getByRole("link", { name: "Open display" })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(page.getByRole("tab", { name: "Overview" })).toBeFocused()
    await page.keyboard.press("ArrowRight")
    await expect(page.getByRole("tab", { name: "Controls" })).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(page.getByRole("tabpanel", { name: "Overview" })).toBeVisible()
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Displays" }).click()
    await expect(page.getByRole("heading", { name: "Displays", exact: true })).toBeVisible()
  })
}

test("an Owner can copy the launch URL, open pairing, and revoke a fixture pairing", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem("copiedLaunchUrl", value) },
    })
  })
  await page.goto(kitchenPath)
  const copy = page.getByRole("button", { name: "Copy launch URL" })
  await copy.click()
  await expect(page.getByText("Launch URL copied.", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem("copiedLaunchUrl"))).toBe(kitchenUrl)

  const replacement = page.getByRole("button", { name: "Pair replacement" })
  await replacement.click()
  const pairing = page.getByRole("dialog", { name: "Pair Kitchen panel" })
  await expect(pairing.getByRole("textbox", { name: "Pairing link" })).toHaveValue(`${kitchenUrl}#pair=7Q4M-NV2K-81XD-QF6T`)
  await page.keyboard.press("Escape")
  await expect(replacement).toBeFocused()

  const revoke = page.getByRole("button", { name: "Revoke pairing" })
  const confirmation = page.getByRole("alertdialog", { name: "Revoke this browser pairing?" })
  await revoke.click()
  await confirmation.getByRole("button", { name: "Cancel" }).click()
  await expect(revoke).toBeFocused()
  await expect(replacement).toBeVisible()

  await revoke.click()
  await confirmation.getByRole("button", { name: "Revoke browser" }).click()
  await expect(confirmation).toBeHidden()
  const pair = page.getByRole("button", { name: "Pair display", exact: true })
  await expect(pair).toBeFocused()
  await expect(revoke).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: "Launch URL" })).toHaveValue(kitchenUrl)
  await expect(page).toHaveScreenshot("unpaired-dark.png", { scale: "css" })
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Displays" }).click()
  const kitchen = page.getByRole("link", { name: "Kitchen panel", exact: true })
  await expect(kitchen.locator("xpath=ancestor::*[self::tr or self::li]").getByText("Unpaired")).toBeVisible()
})

test("the Editor can navigate from the fleet without pairing controls", async ({ page }, info) => {
  const compact = info.project.name !== "desktop-1440"
  await page.goto(`${listPath}?role=editor`)
  await page.getByRole(compact ? "button" : "combobox", { name: "Filter by Space" }).click()
  await page.getByRole(compact ? "menuitemradio" : "option", { name: "Kitchen", exact: true }).click()
  await page.getByRole("button", { name: "Actions for Kitchen panel" }).click()
  await page.getByRole("menuitem", { name: "View display details" }).press("Enter")
  await expect(page).toHaveURL(/\/displays\/kitchen-panel\?role=editor$/)
  await expect(page.getByRole("heading", { name: "Kitchen panel" })).toBeFocused()
  await expect(page.getByRole("heading", { name: "Pairing" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Copy launch URL" })).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole("link", { name: "Kitchen panel", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Bedroom", exact: true })).toHaveCount(0)
})

test("a display created from the empty fixture has its own unpaired Overview", async ({ page }) => {
  await page.goto(`${listPath}?empty=1`)
  await page.getByRole("button", { name: "New display" }).click()
  await page.getByRole("textbox", { name: "Display name" }).fill("Desk clock")
  await page.getByRole("button", { name: "Create display" }).click()
  await page.getByRole("button", { name: "Done" }).click()
  await page.getByRole("link", { name: "Desk clock", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Desk clock" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Pair display", exact: true })).toBeVisible()
  await expect(page.getByText("Not published", { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "Display unavailable" })).toBeVisible()
  await page.getByRole("link", { name: "Back to Displays" }).click()
  await expect(page.getByRole("heading", { name: "No displays yet" })).toBeVisible()
})
