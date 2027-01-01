import { expect, test, type Page } from "@playwright/test"

// Moving around Studio changes the page area only (P-HAK-25): the top bar and sidebar are the same elements throughout.
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const owner = { id: uid(1), username: "kai", role: "owner", active: true, oidcLinked: false }
const space = { id: uid(2), name: "Kitchen", archived: false, isDefault: true }
const profile = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 }
const displays = Array.from({ length: 24 }, (_, index) => ({
  id: uid(100 + index), spaceId: space.id, name: `Panel ${index + 1}`, activeRevisionId: null, lastSeenAt: null, publishedAt: null, profile, archived: false,
}))
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function mockSlowStudio(page: Page, { role = "owner", api = 150, code = 80 } = {}) {
  await page.route("**/studio/assets/*.js", async route => { await wait(code); await route.continue() })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    await wait(api)
    const ok = (json: unknown) => route.fulfill({ json })
    const list = (items: unknown[]) => ok({ items, nextCursor: null })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: { ...owner, role }, oidcAvailable: false, oidcOnly: false })
    if (path === "/spaces") return list([space])
    if (path === `/spaces/${space.id}/displays`) return list(displays)
    if (path === "/accounts") return list([owner])
    if (path === "/notifications") return ok({ items: [], unreadCount: 0, readThrough: null })
    if (path === "/extensions/catalog") return ok({ officialStatus: "ready", community: { enabled: false, offered: false, status: null }, items: [] })
    if (["/integrations", "/invitations", "/integration-providers", "/extensions/installed", "/extensions/sources"].includes(path)) return list([])
    const display = displays.find(item => path === `/displays/${item.id}`)
    if (display) return ok(display)
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }) })
  })
}

/** Marks the shell, then watches every frame for it being replaced or the window going blank. */
async function watchShell(page: Page) {
  await page.evaluate(() => {
    const nav = document.querySelector("nav[aria-label=Main]"), header = document.querySelector("header")
    const problems: string[] = []
    Object.assign(window, { shellProblems: problems })
    const check = () => {
      if (document.querySelector("nav[aria-label=Main]") !== nav) problems.push(`sidebar replaced at ${location.pathname}`)
      if (document.querySelector("header") !== header) problems.push(`top bar replaced at ${location.pathname}`)
      if (!problems.length) requestAnimationFrame(check)
    }
    check()
  })
}
const shellProblems = (page: Page) => page.evaluate(() => (window as unknown as { shellProblems: string[] }).shellProblems)

const desktopOnly = () => test.skip(test.info().project.name !== "desktop-1440", "The sidebar is a sheet below 1024 px.")

test("the sidebar and top bar stay in place on every page", async ({ page }) => {
  desktopOnly()
  await mockSlowStudio(page)
  await page.goto("overview")
  const nav = page.getByRole("navigation", { name: "Main" })
  await expect(nav.getByRole("link", { name: "Displays" })).toBeVisible()
  await nav.getByRole("button", { name: "Integrations" }).click()
  await nav.getByRole("button", { name: "Extensions" }).click()
  await watchShell(page)
  for (const name of ["Displays", "Spaces", "Connected", "Add integration", "Discover", "Installed", "Updates", "Sources", "People", "Activity", "Settings", "About", "Overview"]) {
    const link = name === "About" ? page.getByRole("link", { name: "About" }) : nav.getByRole("link", { name, exact: true })
    await link.click()
    await expect(link).toHaveAttribute("aria-current", "page")
    await expect(link).toBeFocused()
    await expect(page.locator("main h1")).toHaveText(name === "About" ? "Haku" : name)
    // Sections opened by hand stay open.
    await expect(nav.getByRole("link", { name: "Connected" })).toBeVisible()
    await expect(nav.getByRole("link", { name: "Sources" })).toBeVisible()
  }
  expect(await shellProblems(page)).toEqual([])
})

test("a click marks its sidebar item before the page's code arrives", async ({ page }) => {
  desktopOnly()
  await mockSlowStudio(page, { code: 0 })
  await page.goto("overview")
  const people = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "People", exact: true })
  await expect(people).toBeVisible()
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route("**/studio/assets/people-*.js", async route => { await held; await route.continue() })
  await people.click()
  await expect(people).toHaveAttribute("aria-current", "page", { timeout: 1_000 })
  release()
  await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible()
})

test("a new page starts at its top, and Back returns to where you were", async ({ page }) => {
  await mockSlowStudio(page, { api: 0, code: 0 })
  await page.goto("displays")
  const last = page.getByRole("link", { name: "Panel 24", exact: false }).first()
  await expect(last).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
  await last.evaluate(link => (link as HTMLElement).click())
  await expect(page.getByRole("heading", { name: "Panel 24", level: 1 })).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(last).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
})

test("a page whose code can't load says so inside the shell", async ({ page }) => {
  desktopOnly()
  await mockSlowStudio(page, { api: 0, code: 0 })
  await page.route("**/studio/assets/people-*.js", route => route.abort())
  await page.goto("overview")
  const nav = page.getByRole("navigation", { name: "Main" })
  await nav.getByRole("link", { name: "People", exact: true }).click()
  await expect(page.getByRole("alert").getByRole("button", { name: "Reload" })).toBeVisible()
  await nav.getByRole("link", { name: "Spaces", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible()
})

test("Editors are sent from Owner pages to Overview", async ({ page }) => {
  await mockSlowStudio(page, { role: "editor", api: 0, code: 0 })
  await page.goto("people")
  await expect(page).toHaveURL(/\/overview$/)
})

test("sidebar sections slide open, and stay as they were left", async ({ page }) => {
  desktopOnly()
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await mockSlowStudio(page, { api: 0, code: 0 })
  await page.goto("overview")
  const nav = page.getByRole("navigation", { name: "Main" })
  const section = nav.getByRole("button", { name: "Extensions" })
  await expect(section).toHaveAttribute("aria-expanded", "false")
  // The heading below the section moves down through in-between places, not in one jump.
  const places = page.evaluate(() => new Promise<number[]>(resolve => {
    const below = [...document.querySelectorAll("nav[aria-label=Main] h2")].at(-1)!
    const seen: number[] = []
    const start = performance.now()
    const step = () => {
      const top = Math.round(below.getBoundingClientRect().top)
      if (seen.at(-1) !== top) seen.push(top)
      if (performance.now() - start < 1_000) requestAnimationFrame(step)
      else resolve(seen)
    }
    step()
  }))
  await section.click()
  const seen = await places
  expect(seen.length).toBeGreaterThan(3)
  expect([...seen].sort((a, b) => a - b)).toEqual(seen)

  await page.reload()
  await expect(section).toHaveAttribute("aria-expanded", "true")
  await section.click()
  await expect(nav.getByRole("link", { name: "Sources" })).toBeHidden()
  await page.reload()
  await expect(section).toHaveAttribute("aria-expanded", "false")
  // Going to one of its pages from elsewhere opens it.
  await page.goto("extensions/sources")
  await expect(nav.getByRole("link", { name: "Sources" })).toHaveAttribute("aria-current", "page")
})

test("in the collapsed sidebar, a section's pages open in a menu", async ({ page }, info) => {
  desktopOnly()
  await mockSlowStudio(page, { api: 0, code: 0 })
  await page.addInitScript(() => localStorage.setItem("haku.studio.sidebar", "collapsed"))
  await page.goto("overview")
  const nav = page.getByRole("navigation", { name: "Main" })
  const section = nav.getByRole("button", { name: "Extensions" })
  const menu = page.getByRole("menu", { name: "Extensions" })

  // Hovering opens it, and the pointer can cross the gap to it.
  await section.hover()
  await expect(menu.getByRole("menuitem")).toHaveText(["Discover", "Installed", "Updates", "Sources"])
  const from = (await section.boundingBox())!, to = (await menu.getByRole("menuitem", { name: "Sources" }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 15 })
  await page.screenshot({ path: info.outputPath("collapsed-sidebar-menu.png"), animations: "disabled" })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByRole("heading", { name: "Sources", level: 1 })).toBeVisible()
  await expect(menu).toBeHidden()
  await page.mouse.move(700, 600)

  // The keyboard opens it, moves through it and closes it.
  await section.focus()
  await page.keyboard.press("Enter")
  await expect(menu.getByRole("menuitem", { name: "Sources" })).toHaveAttribute("aria-current", "page")
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await expect(section).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(menu.getByRole("menuitem", { name: "Discover" })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { name: "Installed", level: 1 })).toBeVisible()
  await expect(menu).toBeHidden()
})

test("the phone menu slides all the way shut after a tap", async ({ page }) => {
  test.skip(test.info().project.name !== "phone-390", "Only the phone layout has the sheet.")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await mockSlowStudio(page, { api: 0, code: 0 })
  await page.goto("overview")
  await page.getByRole("button", { name: "Open navigation" }).click()
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Displays" })
  await expect(link).toBeVisible()
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const sheet = document.querySelector("[data-mobile=true]")!
    Object.assign(window, { sheetOpacity: 1 })
    const step = () => {
      if (!sheet.isConnected) return
      Object.assign(window, { sheetOpacity: Number(getComputedStyle(sheet).opacity) })
      requestAnimationFrame(step)
    }
    step()
  })
  await link.click()
  await expect(page.locator("[data-mobile=true]")).toHaveCount(0)
  // It faded out before it went.
  expect(await page.evaluate(() => (window as unknown as { sheetOpacity: number }).sheetOpacity)).toBeLessThan(0.3)
})
