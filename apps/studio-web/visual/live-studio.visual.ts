import { expect, test, type Page } from "@playwright/test"
import { defaultDisplaySettings, type V1Configuration } from "@haku/contracts"
import builtins from "../../server/src/v1/modules/widgets/builtins.json" with { type: "json" }

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
const space = { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Kitchen", archived: false }
const display = {
  id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10",
  spaceId: space.id,
  name: "Kitchen panel",
  activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a19",
  lastSeenAt: "2026-11-24T14:22:00Z",
  publishedAt: "2026-11-21T09:40:00Z",
  profile: { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 },
  archived: false,
}

const configuration: V1Configuration = {
  formatVersion: 1,
  defaultOrientation: "landscape",
  profiles: { landscape: { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 } },
  pages: [{ id: "page-1", name: "Today", background: null, widgets: [], layouts: { landscape: { type: "grid", placements: [] } } }],
  pageOrder: ["page-1"],
  homePageId: "page-1",
}

// Keep visual baselines deterministic. The separate rehearsal uses the real Server v1 and IdP.
async function mockStudio(page: Page, signedIn = false) {
  const state = {
    signedIn,
    displayError: false,
    oidcAvailable: true, oidcOnly: false,
    revision: configuration,
    draft: configuration,
    unpublished: false,
    draftError: false,
  }
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    const fail = (status: number, code: string) => route.fulfill({
      status,
      contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title: "Request failed", status, code }),
    })

    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: false, encrypted: true, account: state.signedIn ? owner : null, oidcAvailable: state.oidcAvailable, oidcOnly: false })
    if (path === "/auth/session" && route.request().method() === "POST") {
      state.signedIn = true
      return ok(owner)
    }
    if (!state.signedIn) return fail(401, "SESSION_REQUIRED")
    if (path === "/spaces") return ok(list([space]))
    if (path === "/integrations") return ok(list([]))
    if (path === "/accounts") return ok(list([owner, {
      id: "00000000-0000-4000-8000-00000000000b", username: "mika", role: "editor", active: false, oidcLinked: false,
    }]))
    if (path === `/spaces/${space.id}/displays`) return state.displayError ? fail(500, "UNAVAILABLE") : ok(list([display]))
    if (path === `/displays/${display.id}`) return ok(state.unpublished ? { ...display, activeRevisionId: null } : display)
    if (path === `/displays/${display.id}/draft`) {
      return state.draftError ? fail(503, "UNAVAILABLE") : ok({ version: 2, configuration: state.draft, activeRevisionId: state.unpublished ? null : display.activeRevisionId })
    }
    if (path === `/displays/${display.id}/publications/${display.activeRevisionId}`) {
      return ok({ id: display.activeRevisionId, displayId: display.id, publishedAt: "2026-11-21T09:40:00Z", configuration: state.revision })
    }
    if (path === `/owner/displays/${display.id}/live`) {
      return ok({ displayId: display.id, snapshot: { revisionId: display.activeRevisionId, projectionVersion: 1, configuration: state.revision, definitions: [], widgets: [], navigation: null } })
    }
    if (path === `/displays/${display.id}/settings`) {
      return ok({ version: 1, settings: { ...defaultDisplaySettings, appearance: { ...defaultDisplaySettings.appearance, mode: "light" } }, viewport: null, schedule: { source: "custom", timeZone: "Asia/Singapore", days: [] } })
    }
    if (path === "/notifications") return ok({ items: [], unreadCount: 0, readThrough: null })
    if (path === `/displays/${display.id}/screen`) {
      return ok({
        pairingId: "c0ffee00-0000-4000-8000-000000000001", pairedAt: "2026-11-12T09:00:00Z", lastSeenAt: display.lastSeenAt, online: false,
        client: { browser: "Chromium 131", os: "Linux", address: "192.168.1.42" }, screen: null, appVersion: null, showing: null,
      })
    }
    if (path === `/displays/${display.id}/pairings`) {
      return ok(list([{
        id: "c0ffee00-0000-4000-8000-000000000001", displayId: display.id,
        createdAt: "2026-11-12T09:00:00Z", revokedAt: null, lastSeenAt: display.lastSeenAt,
      }]))
    }
    return fail(404, "NOT_FOUND")
  })
  return state
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

for (const theme of ["dark", "light"] as const) {
  test(`live Studio sign-in, fleet and Overview in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await mockStudio(page)
    // "Offline · 38 min ago" stays the same whenever this runs.
    await page.clock.setFixedTime("2026-11-24T15:00:00Z")
    await page.goto("")
    await expect(page.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Continue with OpenID Connect" })).toBeVisible()
    await expect(page).toHaveScreenshot(`O2-${theme}.png`, { scale: "css" })
    await page.getByLabel("Username").fill("kai")
    const password = page.getByLabel("Password", { exact: true })
    await password.fill("studio-test-password")
    await expect(password).toHaveAttribute("type", "password")
    await page.getByRole("button", { name: "Show password" }).press("Space")
    await expect(password).toHaveAttribute("type", "text")
    await expect(password).toHaveValue("studio-test-password")
    await page.getByRole("button", { name: "Hide password" }).press("Space")
    await expect(password).toHaveAttribute("type", "password")
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    // Studio lands on Overview; the fleet is one click away.
    await expect(page).toHaveURL(/\/studio\/overview$/)
    await page.goto("displays")
    const kitchen = page.getByRole("link", { name: "Kitchen panel", exact: true })
    await expect(kitchen).toBeVisible()
    await expect(page).toHaveScreenshot(`F1-${theme}.png`, { scale: "css" })
    await kitchen.click()
    await expect(page.getByRole("heading", { name: "Kitchen panel" })).toBeFocused()
    await expect(page.getByRole("region", { name: "Screen" }).getByText("Chromium 131 on Linux")).toBeVisible()
    await expect(page.getByRole("region", { name: "Publication" })).toBeVisible()
    await expect(page).toHaveScreenshot(`F4-${theme}.png`, { scale: "css" })
  })
}

test("each page names its browser tab", async ({ page }) => {
  const server = await mockStudio(page)
  await page.route("**/api/v1/widgets*", route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.route(`**/api/v1/spaces/${space.id}/resources*`, route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.goto("")
  await expect(page).toHaveTitle("Sign in · Haku Studio")
  server.signedIn = true
  await page.goto("displays")
  await expect(page).toHaveTitle("Displays · Haku Studio")
  await page.getByRole("link", { name: "Kitchen panel", exact: true }).click()
  await expect(page).toHaveTitle("Kitchen panel · Displays · Haku Studio")
  await page.goto(`displays/${display.id}/editor`)
  await expect(page).toHaveTitle("Edit Kitchen panel · Haku Studio")
  // Narrow screens show the editor inside the shell, which names the tab the same way.
  await page.setViewportSize({ width: 600, height: 900 })
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible()
  await expect(page).toHaveTitle("Edit Kitchen panel · Haku Studio")
  await page.goBack()
  await expect(page).toHaveTitle("Kitchen panel · Displays · Haku Studio")
  await page.goto("extensions/installed")
  await expect(page).toHaveTitle("Installed · Extensions · Haku Studio")
  await page.goto("no-such-page")
  await expect(page).toHaveTitle("Page not found · Haku Studio")
})

test("a display's cell previews its own theme, and opens the display wherever it is clicked", async ({ page }, info) => {
  await mockStudio(page, true)
  await page.goto("displays")
  const cell = page.getByRole("list", { name: "Displays", exact: true }).getByRole("listitem")
  await expect(cell).toHaveCount(1)
  await expect(cell.getByText(/^Offline · /)).toBeVisible()
  await expect(cell.locator("[data-haku-display-theme]")).toHaveAttribute("data-theme", "light")
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)

  await cell.getByRole("button", { name: "Actions for Kitchen panel" }).click()
  await expect(page.getByRole("menuitem", { name: "Display settings" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(/\/displays$/)

  // Anywhere on the preview, not only on the name.
  await cell.click({ position: { x: 100, y: 180 } })
  await expect(page).toHaveURL(new RegExp(`/displays/${display.id}$`))
  if (info.project.name === "phone-390") return
  await page.goBack()
  await cell.getByRole("link", { name: "Edit Kitchen panel" }).click()
  await expect(page).toHaveURL(new RegExp(`/displays/${display.id}/editor$`))
})

for (const [shape, width, height] of [["landscape", 1920, 1200], ["portrait", 1200, 1920]] as const) {
  test(`a ${shape} display's page previews fill their frames at any width, and stay a sensible height`, async ({ page }, info) => {
    const state = await mockStudio(page, true)
    state.revision = {
      ...configuration,
      defaultOrientation: shape,
      profiles: { [shape]: { cols: 10, rows: 10, widthCssPx: width, heightCssPx: height, paddingCssPx: 12, gapCssPx: 8 } },
      pages: ["Today", "Lights", "Media", "Weather", "Energy"].map((name, index) => ({
        id: `page-${index + 1}`, name, background: null, widgets: [], layouts: { [shape]: { type: "grid", placements: [] } },
      })),
      pageOrder: ["page-1", "page-2", "page-3", "page-4", "page-5"],
    }
    await page.goto(`displays/${display.id}`)
    await expect(page.locator("[data-haku-display-theme]")).toHaveCount(6)
    const tall = page.viewportSize()!.height
    for (const viewport of info.project.name === "phone-390" ? [390, 700] : [1000, 1440, 2400]) {
      await page.setViewportSize({ width: viewport, height: tall })
      const previews = await page.locator("[data-haku-display-theme]").evaluateAll(drawn => drawn.map(element => {
        const [scaled, box] = [element.parentElement!, element.parentElement!.parentElement!].map(item => item.getBoundingClientRect())
        return { drawn: [scaled!.width, scaled!.height], box: [box!.width, box!.height] }
      }))
      for (const { drawn, box } of previews) {
        expect(Math.abs(drawn[0]! - box[0]!)).toBeLessThan(1)
        expect(Math.abs(drawn[1]! - box[1]!)).toBeLessThan(1)
        expect(Math.abs(box[0]! / box[1]! - width / height)).toBeLessThan(0.03)
      }
      expect(previews[0]!.box[1]!).toBeLessThanOrEqual(449)
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    }

    // Another page fills the frame, and the card says it isn't what the screen shows.
    await page.getByRole("list", { name: "Pages" }).getByRole("button", { name: "Media" }).click()
    await expect(page.getByRole("region", { name: "Preview" })).toContainText("not on the screen")
  })
}

test("a display's small page previews have no blur, and only the pages near the screen are drawn", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  // Reduced motion turns the blur off everywhere.
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const state = await mockStudio(page, true)
  await page.route(`**/displays/${display.id}/settings`, route => route.fulfill({ json: { version: 1, viewport: null,
    settings: { ...defaultDisplaySettings, surface: "glass" }, schedule: { source: "custom", timeZone: "Asia/Singapore", days: [] } } }))
  const pages = Array.from({ length: 32 }, (_, index) => {
    const instanceId = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`
    return { id: `page-${index + 1}`, name: `Page ${index + 1}`, background: null,
      widgets: [{ id: instanceId, definitionId: "00000000-0000-4000-8000-0000000000ff", settings: {}, bindings: {} }],
      layouts: { landscape: { type: "grid" as const, placements: [{ instanceId, col: 0, row: 0, cols: 2, rows: 2 }] } } }
  })
  state.revision = { ...configuration, pages, pageOrder: pages.map(item => item.id) }
  await page.goto(`displays/${display.id}`)
  const strip = page.getByRole("list", { name: "Pages" })
  const drawn = (name: string) => strip.getByRole("button", { name, exact: true }).locator(".hw")
  await expect(drawn("Page 2")).toHaveCSS("backdrop-filter", "none")
  await expect(page.locator(".hw").first()).toHaveCSS("backdrop-filter", /blur/)
  await expect(drawn("Page 32")).toHaveCount(0)
  await strip.getByRole("button", { name: "Page 32", exact: true }).scrollIntoViewIfNeeded()
  await expect(drawn("Page 32")).toBeVisible()
  await expect(drawn("Page 2")).toHaveCount(0)
})

test("a failed fleet read can retry, and an expired session clears the live view", async ({ page }) => {
  const server = await mockStudio(page, true)
  server.displayError = true
  server.oidcAvailable = false
  await page.goto("displays")
  await expect(page.getByRole("heading", { name: "Couldn’t load displays" })).toBeVisible()
  server.displayError = false
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("link", { name: "Kitchen panel", exact: true })).toBeVisible()

  // The preview has its data, so Refresh is what finds the session gone.
  await expect(page.locator("[data-haku-display-theme]")).toBeVisible()
  server.signedIn = false
  await page.getByRole("button", { name: "Refresh displays" }).click()
  await expect(page.getByText("Your session ended.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Kitchen panel", exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Continue with OpenID Connect" })).toHaveCount(0)
})

test("live sidebar counts and collapsed tooltips follow collection totals", async ({ page }, info) => {
  await mockStudio(page, true)
  await page.goto("displays")
  const desktop = info.project.name === "desktop-1440"
  if (!desktop) await page.getByRole("button", { name: "Open navigation" }).click()
  const nav = page.getByRole("navigation", { name: "Main" })
  const spaces = nav.getByRole("link", { name: "Spaces", exact: true })
  await expect(spaces).toHaveAccessibleDescription("1")
  await expect(nav.getByRole("link", { name: "Displays", exact: true })).toHaveAccessibleDescription("1")
  // Integrations opens to its own pages; an empty Connected shows no count.
  await nav.getByRole("button", { name: "Integrations", exact: true }).click()
  await expect(nav.getByRole("link", { name: "Connected", exact: true })).toBeVisible()
  await expect(nav.getByRole("link", { name: "People", exact: true })).toHaveAccessibleDescription("2")
  await expect(nav.getByRole("link", { name: "Activity", exact: true })).not.toHaveAttribute("aria-describedby")
  if (!desktop) return
  const banner = page.getByRole("banner")
  await expect(banner.getByText("Haku", { exact: true }).first()).toBeVisible()
  await page.getByRole("button", { name: "Collapse sidebar" }).click()
  // The coss Sidebar narrows over 200 ms to its icon rail, where each item is a 32 px square.
  await expect.poll(async () => await spaces.boundingBox()).toMatchObject({ width: 32, height: 32 })
  await expect(banner.getByText("Haku", { exact: true }).first()).toBeVisible()
  const crumb = await banner.getByRole("navigation", { name: "Breadcrumb" }).boundingBox()
  expect(crumb?.x).toBeLessThan(160)
  await page.screenshot({ path: info.outputPath("collapsed-top-bar.png"), animations: "disabled", scale: "css", clip: { x: 0, y: 0, width: 720, height: 56 } })
  await spaces.hover()
  await expect(page.getByRole("tooltip").filter({ hasText: "Spaces · 1" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("collapsed-sidebar-tooltip.png"), animations: "disabled", scale: "css" })
  await page.keyboard.press("Escape")
  await expect(page.getByRole("tooltip").filter({ hasText: "Spaces · 1" })).toBeHidden()
  await page.mouse.move(300, 0)
  await page.keyboard.press("Tab")
  await spaces.focus()
  await expect(page.getByRole("tooltip").filter({ hasText: "Spaces · 1" })).toBeVisible()
  await page.getByRole("button", { name: "Expand sidebar" }).hover()
  await expect(page.getByRole("tooltip").filter({ hasText: "Expand sidebar" })).toBeVisible()
})


test("the editor counts a widget moved and put back as saved", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The save status sits in the desktop top bar.")
  const server = await mockStudio(page, true)
  const readout = (builtins as { key: string; title: string }[]).find(item => item.key === "haku.readout")!
  const definitionId = "00000000-0000-4000-8000-000000000101"
  const versionId = "00000000-0000-4000-8000-000000000102"
  await page.route(`**/api/v1/widgets*`, route => route.fulfill({ json: { items: [{ id: definitionId, key: readout.key, title: readout.title, activeVersionId: versionId, retired: false }], nextCursor: null } }))
  await page.route(`**/api/v1/widgets/${definitionId}/versions/${versionId}`, route => route.fulfill({ json: { id: versionId, definitionId, digest: "0".repeat(64), package: readout, createdAt: "2026-11-20T09:00:00Z" } }))
  await page.route(`**/api/v1/spaces/${space.id}/resources*`, route => route.fulfill({ json: { items: [], nextCursor: null } }))
  const first = "00000000-0000-4000-8000-000000000201"
  const second = "00000000-0000-4000-8000-000000000202"
  // Two widgets: moving the first one also moves it to the end of the page's lists.
  const today = configuration.pages[0]!
  server.draft = server.revision = {
    ...configuration,
    pages: [{
      ...today,
      widgets: [first, second].map(id => ({ id, definitionId, settings: { label: "Sensor" }, bindings: { value: null } })),
      layouts: { landscape: { type: "grid", placements: [
        { instanceId: first, col: 0, row: 0, cols: 2, rows: 1 }, { instanceId: second, col: 4, row: 0, cols: 2, rows: 1 },
      ] } },
    }],
  }
  await page.goto(`displays/${display.id}/editor`)
  const unsaved = page.getByRole("status").filter({ hasText: "Unsaved changes" })
  const leave = page.getByRole("dialog", { name: "Leave the editor?" })
  const publish = page.getByRole("button", { name: /^Review & publish/ })
  const back = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link")
  await page.locator(`[data-id="${first}"]`).click()
  await expect(publish).toBeDisabled()
  await page.keyboard.press("ArrowDown")
  await expect(unsaved).toBeVisible()
  await expect(publish).toBeEnabled()
  await page.screenshot({ path: info.outputPath("moved.png") })
  await back.click()
  await expect(leave).toBeVisible()
  await leave.getByRole("button", { name: "Keep editing" }).click()

  await page.locator(`[data-id="${first}"]`).click()
  await page.keyboard.press("ArrowUp")
  await expect(unsaved).toHaveCount(0)
  await expect(publish).toBeDisabled()
  await page.screenshot({ path: info.outputPath("put-back.png") })
  await back.click()
  await expect(page).not.toHaveURL(/\/editor$/)
  await expect(leave).toHaveCount(0)
})

for (const theme of ["dark", "light"] as const) {
  test(`the editor's loading state holds its layout in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    const server = await mockStudio(page, true)
    const readout = (builtins as { key: string; title: string }[]).find(item => item.key === "haku.readout")!
    const definitionId = "00000000-0000-4000-8000-000000000101"
    const versionId = "00000000-0000-4000-8000-000000000102"
    const spots = [[0, 0, 4, 2], [4, 0, 2, 2], [6, 0, 4, 4], [0, 2, 2, 2], [2, 2, 4, 2], [0, 4, 6, 2], [6, 4, 2, 2], [8, 4, 2, 2]]
    const ids = spots.map((_, index) => `00000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`)
    const today = {
      ...configuration.pages[0]!,
      widgets: ids.map(id => ({ id, definitionId, settings: { label: "Sensor" }, bindings: { value: null } })),
      layouts: { landscape: { type: "grid" as const, placements: spots.map(([col, row, cols, rows], index) => ({ instanceId: ids[index]!, col: col!, row: row!, cols: cols!, rows: rows! })) } },
    }
    server.draft = server.revision = {
      ...configuration, pages: [today, { ...configuration.pages[0]!, id: "page-2", name: "Evening" }], pageOrder: ["page-1", "page-2"],
    }

    let sendDraft = () => {}
    let sendWidgets = () => {}
    const draftHeld = new Promise<void>(resolve => { sendDraft = resolve })
    const widgetsHeld = new Promise<void>(resolve => { sendWidgets = resolve })
    await page.route(`**/api/v1/displays/${display.id}/draft`, async route => { await draftHeld; await route.fallback() })
    await page.route("**/api/v1/widgets*", async route => {
      await widgetsHeld
      await route.fulfill({ json: { items: [{ id: definitionId, key: readout.key, title: readout.title, activeVersionId: versionId, retired: false }], nextCursor: null } })
    })
    await page.route(`**/api/v1/widgets/${definitionId}/versions/${versionId}`, route => route.fulfill({ json: { id: versionId, definitionId, digest: "0".repeat(64), package: readout, createdAt: "2026-11-20T09:00:00Z" } }))
    await page.route(`**/api/v1/spaces/${space.id}/resources*`, route => route.fulfill({ json: { items: [], nextCursor: null } }))

    const loading = page.getByRole("status").filter({ hasText: "Loading editor…" })
    const screen = page.locator(".display-bezel-screen").first()
    const wide = info.project.name === "desktop-1440"
    await page.goto(`displays/${display.id}/editor`)
    await expect(loading).toBeAttached()
    await expect(page.getByText("Kitchen panel").first()).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath("1-before-draft.png") })
    sendDraft()
    if (wide) await expect(page.getByText("Evening")).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath("2-draft.png") })
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    const placeholder = wide ? await screen.boundingBox() : null
    sendWidgets()
    await expect(loading).toHaveCount(0)
    if (wide) {
      await expect(page.locator(`[data-id="${ids[0]}"]`)).toBeVisible()
      // Pages open exactly where their placeholders were.
      const opened = (await screen.boundingBox())!
      for (const side of ["x", "y", "width", "height"] as const) expect(Math.abs(opened[side] - placeholder![side])).toBeLessThan(1)
    }
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath("3-open.png") })
  })
}

test("an editor that can't load says why and can retry", async ({ page }, info) => {
  const server = await mockStudio(page, true)
  await page.route("**/api/v1/widgets*", route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.route(`**/api/v1/spaces/${space.id}/resources*`, route => route.fulfill({ json: { items: [], nextCursor: null } }))
  server.draftError = true
  await page.goto(`displays/${display.id}/editor`)
  await expect(page.getByRole("link", { name: "Back to Displays" })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("status").filter({ hasText: "Loading editor…" })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("error.png") })
  server.draftError = false
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("link", { name: "Back to Displays" })).toHaveCount(0)
})
