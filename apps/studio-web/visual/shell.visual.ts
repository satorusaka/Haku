import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

async function openShell(page: Page, query: string, theme: "dark" | "light" = "dark") {
  await page.addInitScript(t => {
    try {
      localStorage.setItem("haku.studio.theme", t)
    } catch {}
  }, theme)
  await page.goto(`__kit/shell?${query}`)
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

const isPhone = (name: string) => name.startsWith("phone")

for (const theme of ["dark", "light"] as const) {
  test(`shell matches F1 chrome (Owner, full Sketch nav) in ${theme} @tablet`, async ({ page }) => {
    await openShell(page, "role=owner", theme)
    await expect(page).toHaveScreenshot(`shell-owner-${theme}.png`)
  })

  test(`editor layout: top bar without sidebar in ${theme}`, async ({ page }, info) => {
    test.skip(isPhone(info.project.name), "Editing needs a tablet or desktop; phones get a read-only preview.")
    await openShell(page, "role=editor&layout=editor", theme)
    await expect(page.getByRole("complementary", { name: "Studio" })).toHaveCount(0)
    await expect(page).toHaveScreenshot(`shell-editor-${theme}.png`)
  })
}

test("Editors never get Owner-only areas, even in the full Sketch nav @tablet", async ({ page }, info) => {
  await openShell(page, "role=editor")
  if (isPhone(info.project.name)) await page.getByRole("button", { name: "Open navigation" }).click()
  const nav = page.getByRole("navigation", { name: "Main" })
  await expect(nav.getByRole("link", { name: "Displays" })).toBeVisible()
  for (const ownerOnly of ["Integrations", "Context rules", "Extensions", "People", "Activity", "Settings"]) {
    await expect(page.getByRole("link", { name: ownerOnly })).toHaveCount(0)
  }
})

test("the live shell shows only working destinations (D3) @tablet", async ({ page }, info) => {
  await openShell(page, "role=owner&preview=0")
  if (isPhone(info.project.name)) await page.getByRole("button", { name: "Open navigation" }).click()
  const nav = page.getByRole("navigation", { name: "Main" })
  await expect(nav.getByRole("link")).toHaveCount(1)
  await expect(nav.getByRole("link")).toHaveAccessibleName(/^Displays\b/)
  await expect(page.getByRole("button", { name: "Notifications" })).toHaveCount(0)
})

test("Owner-only actions are disabled for Editors with a tooltip @tablet", async ({ page }) => {
  await openShell(page, "role=editor")
  const pair = page.getByRole("button", { name: "Pair display" })
  await expect(pair).toHaveAttribute("aria-disabled", "true")
  await pair.hover()
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText("Only the Owner can pair displays.")
})

test("phone navigation drawer traps focus, closes on Esc and returns focus", async ({ page }, info) => {
  test.skip(!isPhone(info.project.name), "Phones only.")
  await openShell(page, "role=owner")
  const open = page.getByRole("button", { name: "Open navigation" })
  await open.focus()
  await page.keyboard.press("Enter")
  const drawer = page.getByRole("dialog")
  await expect(drawer).toBeVisible()
  // Base UI moves focus into the sheet a frame after it opens.
  await expect.poll(() => drawer.evaluate(el => el.contains(document.activeElement))).toBe(true)
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab")
    // Base UI's focus guards sit just outside the popup and redirect focus back in.
    await expect.poll(() => drawer.evaluate(el => el.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press("Escape")
  await expect(drawer).toBeHidden()
  await expect(open).toBeFocused()
})

test("phone navigation drawer matches N2", async ({ page }, info) => {
  test.skip(!isPhone(info.project.name), "Phones only.")
  await openShell(page, "role=owner")
  await page.getByRole("button", { name: "Open navigation" }).click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.waitForTimeout(300)
  await expect(page).toHaveScreenshot("shell-drawer-dark.png")
})

test("⌘B and the sidebar button collapse and expand the sidebar @tablet", async ({ page }, info) => {
  test.skip(isPhone(info.project.name), "Phones use the drawer.")
  await openShell(page, "role=owner")
  const sidebar = page.getByRole("complementary", { name: "Studio" })
  const toggle = sidebar.getByRole("button", { name: /sidebar/ })
  const startExpanded = (await toggle.getAttribute("aria-expanded")) === "true"
  await page.keyboard.press("ControlOrMeta+b")
  await expect(toggle).toHaveAttribute("aria-expanded", String(!startExpanded))
  await toggle.focus()
  await page.keyboard.press("Enter")
  await expect(toggle).toHaveAttribute("aria-expanded", String(startExpanded))
  // Collapsed items keep accessible names.
  if (!startExpanded) await page.keyboard.press("ControlOrMeta+b")
  await page.keyboard.press("ControlOrMeta+b")
  await expect(sidebar.getByRole("link", { name: "Displays" })).toBeVisible()
})

for (const theme of ["dark", "light"] as const) {
  test(`shell has no horizontal scroll and passes axe in ${theme} @tablet`, async ({ page }) => {
    await openShell(page, "role=owner", theme)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude("[aria-disabled='true']").analyze()
    expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(" | ")}`)).toEqual([])
  })
}
