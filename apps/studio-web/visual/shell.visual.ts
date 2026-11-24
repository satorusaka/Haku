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
