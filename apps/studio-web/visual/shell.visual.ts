import { expect, test, type Locator } from "@playwright/test"

async function expectRoundedHighlight(surface: Locator) {
  await expect(surface).toBeVisible()
  const highlight = await surface.evaluate(element => {
    const style = getComputedStyle(element, "::before")
    return { display: style.display, radius: style.borderRadius, shadow: style.boxShadow }
  })
  await expect(surface).toHaveCSS("border-radius", "10px")
  expect(highlight.display).not.toBe("none")
  expect(highlight.radius).toBe("9px")
  expect(highlight.shadow).not.toBe("none")
}

for (const theme of ["dark", "light"] as const) {
  test(`owner shell in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await page.goto("__shell/displays")
    await expect(page.getByRole("heading", {name: "Displays"})).toBeVisible()
    const desktop = info.project.name === "desktop-1440"
    const phone = info.project.name === "phone-390"
    const frame = desktop ? "F1" : phone ? "N1" : "N8"
    await expect(page.locator("body")).toHaveAttribute("data-theme", theme)
    await expect(page.locator("main")).toHaveCSS("background-color", theme === "dark" ? "rgb(11, 12, 14)" : "rgb(249, 250, 251)")
    await expect(page.locator("main")).toHaveCSS("border-radius", "0px")
    const create = page.getByRole("button", { name: "New display" })
    await expect(create).toHaveCSS("height", phone ? "36px" : "32px")
    await expect(create).toHaveCSS("border-radius", "10px")
    await expect(create).toHaveCSS("background-color", theme === "dark" ? "rgb(76, 210, 171)" : "rgb(0, 134, 104)")
    if (desktop) {
      await expect(page.getByRole("combobox", { name: "Filter by Space" })).toHaveCSS("width", "200px")
      await expect(page.getByRole("searchbox", { name: "Search displays" }).locator("xpath=ancestor::*[@data-slot=\"input-group\"]")).toHaveCSS("width", "320px")
    }
    const shellDivider = await page.locator("header.sticky").evaluate(header => getComputedStyle(header).borderBottomColor)
    if (phone) {
      const row = page.getByRole("list", { name: "Displays", exact: true }).getByRole("listitem").first()
      await expect(row).toHaveCSS("border-bottom", `1px solid ${shellDivider}`)
    } else {
      const table = page.getByRole("table", { name: "Displays", exact: true })
      await expect(table).toHaveCSS("border-collapse", "separate")
      await expect(table).toHaveCSS("border-top", `1px solid ${shellDivider}`)
      const dividers = await table.locator("th:visible, td:visible").evaluateAll(cells =>
        [...new Set(cells.map(cell => getComputedStyle(cell).borderBottom))])
      expect(dividers).toEqual([`1px solid ${shellDivider}`])
    }
    await expect(page).toHaveScreenshot(frame + "-" + theme + ".png", {scale: "css"})
    if (desktop) {
      await expect(page.locator("aside")).toHaveCSS("width", "240px")
      await page.keyboard.press("Control+b")
      await expect(page.locator("aside")).toHaveCSS("width", "56px")
      await page.reload()
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible()
    } else {
      const trigger = page.getByRole("button", {name: "Open navigation"})
      await page.keyboard.press("Tab")
      await page.keyboard.press("Tab")
      await expect(trigger).toBeFocused()
      await expect(trigger).toHaveCSS("box-shadow", /0px 0px 0px 3px/)
      await page.keyboard.press("Enter")
      const drawer = page.getByRole("dialog")
      await expect(drawer).toHaveCSS("width", "300px")
      if (phone) await expect(page).toHaveScreenshot("N2-" + theme + ".png", {scale: "css"})
      await page.keyboard.press("Escape")
      await expect(trigger).toBeFocused()
      await trigger.click()
      await drawer.getByRole("link", {name:"Spaces"}).click()
      await expect(drawer).toBeHidden()
      await expect(page.getByRole("heading", {name:"Spaces"})).toBeVisible()
    }
  })

  test(`control highlights follow their borders in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await page.goto("__shell/displays")
    const phone = info.project.name === "phone-390"
    const compact = info.project.name !== "desktop-1440"
    const avatar = page.getByRole("button", { name: "Studio preferences" })
    const filter = page.getByRole(compact ? "button" : "combobox", { name: "Filter by Space" })
    await expect(avatar).toBeVisible()
    expect(await avatar.evaluate(element => getComputedStyle(element, "::before").display)).toBe("none")
    await expectRoundedHighlight(page.getByRole("button", { name: "Refresh displays" }))
    await expectRoundedHighlight(filter)

    const search = page.getByRole("searchbox", { name: "Search displays" })
    if (compact) {
      const openSearch = page.getByRole("button", { name: "Search displays" })
      await expectRoundedHighlight(openSearch)
      await openSearch.click()
      await expect(search).toBeFocused()
      await search.blur()
    }
    await expectRoundedHighlight(search.locator("xpath=ancestor::*[@data-slot=\"input-group\"]"))

    await filter.click()
    const filterPopup = compact
      ? page.getByRole("menu")
      : page.locator('[data-slot="select-list"]').locator("..")
    await expectRoundedHighlight(filterPopup)
    await page.keyboard.press("Escape")
    await expect(filterPopup).toBeHidden()

    await page.getByRole("button", { name: "Actions for Bedroom" }).click()
    await expectRoundedHighlight(page.getByRole("menu"))
    await page.getByRole("menuitem", { name: "Pair replacement" }).click()
    const overlay = page.getByRole("dialog", { name: "Pair Bedroom" })
    await expectRoundedHighlight(phone
      ? overlay.getByRole("button", { name: "Done" })
      : overlay.getByRole("link", { name: "Open pairing link" }))
  })
}

test("Editor sees only shared destinations", async ({page}, info) => {
  await page.goto("__shell/displays?role=editor")
  if (info.project.name !== "desktop-1440") await page.getByRole("button", {name:"Open navigation"}).click()
  await expect(page.getByRole("link", {name:"Displays"})).toHaveAttribute("aria-current","page")
  await expect(page.getByRole("link", {name:"Integrations"})).toHaveCount(0)
  await expect(page.getByRole("link", {name:"People"})).toHaveCount(0)
  if (info.project.name !== "desktop-1440") await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "New display" })).toBeDisabled()
  await page.getByRole("button", { name: "Actions for Bedroom" }).click()
  await expect(page.getByRole("menuitem", { name: "View display details" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Pair replacement" })).toHaveCount(0)
})

test("the Displays toolbar filters the responsive fixture", async ({ page }, info) => {
  await page.goto("__shell/displays")
  const phone = info.project.name === "phone-390"
  const compact = info.project.name !== "desktop-1440"
  const list = page.getByRole(phone ? "list" : "table", { name: "Displays", exact: true })

  await page.getByRole(compact ? "button" : "combobox", { name: "Filter by Space" }).click()
  await page.getByRole(compact ? "menuitemradio" : "option", { name: "Home", exact: true }).click()
  if (compact) await expect(page.getByRole("menu")).toBeHidden()
  await expect(list.getByText("Bedroom", { exact: true })).toBeVisible()
  await expect(list.getByText("Kitchen panel", { exact: true })).toHaveCount(0)

  if (compact) await page.getByRole("button", { name: "Search displays" }).click()
  await page.getByRole("searchbox", { name: "Search displays" }).fill("hallway")
  await expect(list.getByText("Hallway clock", { exact: true })).toBeVisible()
  await expect(list.getByText("Bedroom", { exact: true })).toHaveCount(0)
  await page.getByRole("searchbox", { name: "Search displays" }).fill("missing")
  await expect(page.getByRole("heading", { name: "No displays match “missing”" })).toBeVisible()
  await page.getByRole("button", { name: "Clear filters" }).click()
  await expect(list.getByText("Kitchen panel", { exact: true })).toBeVisible()
  if (!phone) {
    const name = list.getByRole("columnheader", { name: "Name" })
    await name.getByRole("button").click()
    await expect(name).toHaveAttribute("aria-sort", "ascending")
    await expect(list.getByRole("row").nth(1)).toContainText("Bedroom")
    await name.getByRole("button").click()
    await expect(name).toHaveAttribute("aria-sort", "descending")
    await expect(list.getByRole("row").nth(1)).toContainText("Office portrait")
  }
})
