import { expect, test, type Page } from "@playwright/test"
import { mockStudio } from "./mock-studio"

// Studio opens straight into its top bar and sidebar, in a browser that was signed in (HAK-663).
const signedIn = (page: Page, { theme = "dark", sidebar = "expanded", role = "owner" } = {}) => page.addInitScript(({ theme, sidebar, role }) => {
  localStorage.setItem("haku.studio.account", JSON.stringify({ id: "00000000-0000-4000-8000-000000000001", username: "kai", role }))
  localStorage.setItem("haku.studio.theme", theme)
  localStorage.setItem("haku.studio.sidebar", sidebar)
}, { theme, sidebar, role })

/** Holds Studio's code, then who's signed in, until let through. */
async function holdOpening(page: Page) {
  let code = () => {}, auth = () => {}
  const codeHeld = new Promise<void>(resolve => { code = resolve }), authHeld = new Promise<void>(resolve => { auth = resolve })
  await page.route("**/studio/assets/*.js", async route => { await codeHeld; await route.continue() })
  await page.route("**/api/v1/auth/state", async route => { await authHeld; await route.fallback() })
  return { code, auth }
}
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate(element => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height].map(Math.round) })

for (const theme of ["dark", "light"]) for (const sidebar of ["expanded", "collapsed"]) {
  test(`opens into the frame it keeps, ${theme} with the sidebar ${sidebar}`, async ({ page }, info) => {
    await mockStudio(page)
    await signedIn(page, { theme, sidebar })
    const held = await holdOpening(page)
    await page.goto("people", { waitUntil: "commit" })
    const outline = page.locator(".studio-opening")
    await expect(outline).toBeVisible()
    const folder = process.env.HAKU_REVIEW_SHOTS
    const shot = (step: string) => folder ? page.screenshot({ path: `${folder}/first-${info.project.name}-${theme}-${sidebar}-${step}.png` }) : null
    await shot("1-html")
    const width = await outline.evaluate(element => getComputedStyle(element, "::before").width)

    held.code()
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toHaveText("People")
    await expect(outline).toHaveCount(0)
    await page.waitForTimeout(400)
    await shot("2-frame")
    const header = await box(page, "header")
    const wide = info.project.name === "desktop-1440"
    const side = wide ? await box(page, "[data-slot=sidebar-container]") : null
    if (side) expect(`${side[2]}px`).toBe(width)

    held.auth()
    await expect(page.locator("main").getByText("Chloe").filter({ visible: true }).first()).toBeVisible()
    await shot("3-loaded")
    expect(await box(page, "header")).toEqual(header)
    if (side) expect(await box(page, "[data-slot=sidebar-container]")).toEqual(side)
  })
}

test("an Editor's frame leaves out what only the Owner has", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-1440", "The sidebar is a sheet below 1024 px.")
  await mockStudio(page, { role: "editor" })
  await signedIn(page, { role: "editor" })
  const held = await holdOpening(page)
  held.code()
  await page.goto("displays")
  const nav = page.getByRole("navigation", { name: "Main" })
  await expect(nav.getByRole("link", { name: "Displays" })).toBeVisible()
  await expect(nav.getByRole("link", { name: "People" })).toHaveCount(0)
})

test("a browser nobody signed in on doesn't show the frame before sign-in", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ json: { bootstrapRequired: false, setupOpen: false, encrypted: true, account: null, oidcAvailable: false, oidcOnly: false } }))
  const held = await holdOpening(page)
  await page.goto("people", { waitUntil: "commit" })
  await expect(page.locator("#root")).toBeAttached()
  await expect(page.locator(".studio-opening")).toHaveCount(0)
  held.code()
  await expect(page.getByRole("status")).toHaveText("Loading Studio…")
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0)
  held.auth()
  await expect(page).toHaveURL(/\/sign-in$/)
})

test("signing out, or a session that ended, forgets who was signed in", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ json: { bootstrapRequired: false, setupOpen: false, encrypted: true, account: null, oidcAvailable: false, oidcOnly: false } }))
  await page.goto("sign-in")
  await page.evaluate(() => localStorage.setItem("haku.studio.account", JSON.stringify({ id: "1", username: "kai", role: "owner" })))
  await page.goto("people")
  await expect(page).toHaveURL(/\/sign-in$/)
  expect(await page.evaluate(() => localStorage.getItem("haku.studio.account"))).toBeNull()
})
