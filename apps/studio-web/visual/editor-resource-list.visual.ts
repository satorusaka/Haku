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
    await expect(inspector.getByText("3", { exact: true })).toBeVisible()
    await expect(inspector.getByRole("button", { name: "Colour of Family · Home Assistant: Blue" })).toBeVisible()
    await shot(page, `calendars-${theme}`, info)
  })
}
