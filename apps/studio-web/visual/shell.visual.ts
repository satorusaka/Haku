import { expect, test } from "@playwright/test"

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
    await expect(page.getByRole("button", { name: "New display" })).toHaveCSS("height", phone ? "40px" : "32px")
    await expect(page.getByRole("button", { name: "New display" })).toHaveCSS("border-radius", "6px")
    if (desktop) {
      await expect(page.getByRole("combobox", { name: "Filter by Space" })).toHaveCSS("width", "200px")
      await expect(page.getByRole("searchbox", { name: "Search displays" }).locator("xpath=..")).toHaveCSS("width", "320px")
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
}

test("Editor sees only shared destinations", async ({page}, info) => {
  await page.goto("__shell/displays?role=editor")
  if (info.project.name !== "desktop-1440") await page.getByRole("button", {name:"Open navigation"}).click()
  await expect(page.getByRole("link", {name:"Displays"})).toHaveAttribute("aria-current","page")
  await expect(page.getByRole("link", {name:"Integrations"})).toHaveCount(0)
  await expect(page.getByRole("link", {name:"People"})).toHaveCount(0)
})

test("the Displays toolbar filters the responsive fixture", async ({ page }, info) => {
  await page.goto("__shell/displays")
  const phone = info.project.name === "phone-390"
  const list = page.getByRole(phone ? "list" : "table", { name: "Displays", exact: true })

  await page.getByRole(phone ? "button" : "combobox", { name: "Filter by Space" }).click()
  await page.getByRole(phone ? "menuitemradio" : "option", { name: "Home", exact: true }).click()
  if (phone) await expect(page.getByRole("menu")).toBeHidden()
  await expect(list.getByText("Bedroom", { exact: true })).toBeVisible()
  await expect(list.getByText("Kitchen panel", { exact: true })).toHaveCount(0)

  if (phone) await page.getByRole("button", { name: "Search displays" }).click()
  await page.getByRole("searchbox", { name: "Search displays" }).fill("hallway")
  await expect(list.getByText("Hallway clock", { exact: true })).toBeVisible()
  await expect(list.getByText("Bedroom", { exact: true })).toHaveCount(0)
})

test("the preview dialog keeps its title and description while closing", async ({ page }) => {
  await page.goto("__shell/displays")
  await page.addStyleTag({
    content: '[data-slot="dialog-popup"][data-ending-style] { transition-duration: 1s !important; }',
  })
  await page.getByRole("button", { name: "New display" }).click()
  await expect(page.getByRole("dialog", { name: "New display" })).toHaveCSS("opacity", "1")
  await page.keyboard.press("Escape")

  const closing = page.locator('[data-slot="dialog-popup"][data-ending-style]')
  await expect(closing.locator('[data-slot="dialog-title"]')).toHaveText("New display")
  await expect(closing.locator('[data-slot="dialog-description"]')).toHaveText("Display creation is available in the reference Studio.")
  await expect(page.locator('[data-slot="dialog-popup"]')).toHaveCount(0)
})
