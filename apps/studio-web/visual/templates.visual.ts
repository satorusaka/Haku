import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

async function open(page: Page, query: string, theme: "dark" | "light" = "dark") {
  await page.addInitScript(t => {
    try {
      localStorage.setItem("haku.studio.theme", t)
    } catch {}
  }, theme)
  await page.goto(`__kit/templates?${query}`)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}
const isPhone = (name: string) => name.startsWith("phone")

for (const theme of ["dark", "light"] as const) {
  test(`table page (ready) in ${theme} @tablet`, async ({ page }) => {
    await open(page, "page=table&state=ready", theme)
    await expect(page).toHaveScreenshot(`table-ready-${theme}.png`)
  })
  test(`detail page in ${theme} @tablet`, async ({ page }) => {
    await open(page, "page=detail", theme)
    await expect(page).toHaveScreenshot(`detail-${theme}.png`)
  })
}

for (const state of ["loading", "empty", "no-results", "error"] as const) {
  test(`table page (${state}) @tablet`, async ({ page }) => {
    await open(page, `page=table&state=${state}`)
    if (state === "error") await expect(page.getByRole("alert")).toContainText("Couldn’t load displays")
    if (state === "loading") await expect(page.locator("[aria-busy=true]")).toBeVisible()
    await expect(page).toHaveScreenshot(`table-${state}.png`)
  })
}

test("sortable headers sort and report aria-sort", async ({ page }, info) => {
  test.skip(isPhone(info.project.name), "Phones show list rows.")
  await open(page, "page=table&state=ready")
  const table = page.getByRole("table", { name: "Displays" })
  const nameHeader = table.getByRole("columnheader", { name: /Name/ })
  await expect(nameHeader).toHaveAttribute("aria-sort", "ascending")
  const names = () => table.locator("tbody tr td:first-child").allInnerTexts()
  expect(await names()).toEqual(["Bedroom", "Hallway clock", "Kitchen panel", "Office portrait"])
  await nameHeader.getByRole("button").click()
  await expect(nameHeader).toHaveAttribute("aria-sort", "descending")
  expect(await names()).toEqual(["Office portrait", "Kitchen panel", "Hallway clock", "Bedroom"])
  await table.getByRole("columnheader", { name: /Last seen/ }).getByRole("button").click()
  expect((await names())[0]).toBe("Kitchen panel")
})

test("row menu works from the keyboard and returns focus @tablet", async ({ page }) => {
  await open(page, "page=table&state=ready")
  const trigger = page.getByRole("button", { name: "Actions for Kitchen panel" })
  await trigger.focus()
  await page.keyboard.press("Enter")
  const menu = page.getByRole("menu")
  await expect(menu).toBeVisible()
  await expect(menu.getByRole("menuitem").last()).toHaveText(/Retire display/)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()
})

test("row menu matches Haku DS", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "One width is enough for the menu.")
  await open(page, "page=table&state=ready")
  await page.getByRole("button", { name: "Actions for Kitchen panel" }).click()
  await expect(page.getByRole("menu")).toHaveScreenshot("row-menu.png")
})

test("phones replace the table with list rows", async ({ page }, info) => {
  test.skip(!isPhone(info.project.name), "Phones only.")
  await open(page, "page=table&state=ready")
  await expect(page.getByRole("table")).toHaveCount(0)
  const list = page.getByRole("list", { name: "Displays" })
  await expect(list.getByRole("listitem")).toHaveCount(4)
  await expect(list.getByRole("link", { name: /Kitchen panel/ })).toBeVisible()
})

test("detail tabs follow the keyboard and the URL @tablet", async ({ page }) => {
  await open(page, "page=detail")
  const overview = page.getByRole("tab", { name: "Overview" })
  await expect(overview).toHaveAttribute("aria-selected", "true")
  await overview.focus()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("tab", { name: "Controls" })).toHaveAttribute("aria-selected", "true")
  await expect(page).toHaveURL(/tab=controls/)
  await page.reload()
  await expect(page.getByRole("tab", { name: "Controls" })).toHaveAttribute("aria-selected", "true")
})

test("side sheet: right drawer from 768 px, bottom sheet on phones; Esc returns focus @tablet", async ({ page }, info) => {
  await open(page, "page=detail")
  const trigger = page.getByRole("button", { name: "Rename" })
  await trigger.click()
  const sheet = page.getByRole("dialog", { name: "Rename Kitchen panel" })
  await expect(sheet).toBeVisible()
  const viewport = page.viewportSize()!
  // Wait for the entry slide to finish before measuring.
  if (isPhone(info.project.name)) await expect.poll(async () => Math.round((await sheet.boundingBox())!.width)).toBe(viewport.width)
  else await expect.poll(async () => { const b = (await sheet.boundingBox())!; return Math.round(b.x + b.width) }).toBe(viewport.width)
  await expect(page).toHaveScreenshot("side-sheet.png")
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(trigger).toBeFocused()
})

for (const query of ["page=table&state=ready", "page=table&state=empty", "page=detail"]) {
  for (const theme of ["dark", "light"] as const) {
    test(`${query} has no horizontal scroll and passes axe in ${theme} @tablet`, async ({ page }) => {
      await open(page, query, theme)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()
      expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(" | ")}`)).toEqual([])
    })
  }
}
