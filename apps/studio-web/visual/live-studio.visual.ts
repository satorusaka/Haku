import { expect, test, type Page } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner", active: true, oidcLinked: true }
const space = { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Kitchen", archived: false }
const display = {
  id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10",
  spaceId: space.id,
  name: "Kitchen panel",
  activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a19",
  lastSeenAt: "2026-11-24T14:22:00Z",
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
    oidcAvailable: true,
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

    if (path === "/auth/state") return ok({ bootstrapRequired: false, account: state.signedIn ? owner : null, oidcAvailable: state.oidcAvailable })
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

test("a failed fleet read can retry, and an expired session clears the live view", async ({ page }) => {
  const server = await mockStudio(page, true)
  server.displayError = true
  server.oidcAvailable = false
  await page.goto("displays")
  await expect(page.getByRole("heading", { name: "Couldn’t load displays" })).toBeVisible()
  server.displayError = false
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("link", { name: "Kitchen panel" })).toBeVisible()

  server.signedIn = false
  await page.getByRole("button", { name: "Refresh displays" }).click()
  await expect(page.getByText("Your session ended.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Kitchen panel" })).toHaveCount(0)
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
  await expect(nav.getByRole("link", { name: "Integrations", exact: true })).toHaveAccessibleDescription("0")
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

test("Display Pages keeps the published order and inspects an incomplete draft", async ({ page }, info) => {
  const mobile = info.project.name === "phone-390"
  await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), mobile ? "light" : "dark")
  const server = await mockStudio(page, true)
  const base = {
    id: "page-1", name: "Today", background: null, widgets: [],
    layouts: {
      landscape: { type: "grid", placements: [] },
      portrait: { type: "grid", placements: [] },
    },
  } satisfies V1Configuration["pages"][number]
  const lights = { ...base, id: "page-2", name: "Lights" }
  const climate = { ...base, id: "page-3", name: "Climate" }
  server.revision = {
    ...server.revision,
    profiles: {
      ...server.revision.profiles,
      portrait: { cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800, paddingCssPx: 12, gapCssPx: 8 },
    },
    pages: [base, lights, climate],
    pageOrder: [lights.id, base.id, climate.id],
  }
  const placedWidget = { id: "00000000-0000-4000-8000-000000000011", definitionId: "00000000-0000-4000-8000-000000000001", settings: {}, bindings: {} }
  const editedClimate: V1Configuration["pages"][number] = {
    ...climate,
    widgets: [placedWidget, { ...placedWidget, id: "00000000-0000-4000-8000-000000000012" }],
    layouts: {
      ...climate.layouts,
      portrait: { type: "grid", placements: [{ instanceId: placedWidget.id, col: 0, row: 0, cols: 1, rows: 1 }] },
    },
  }
  const morning = { ...base, id: "page-4", name: "Morning" }
  server.draft = {
    ...server.revision,
    pages: [base, lights, editedClimate, morning],
    pageOrder: [lights.id, "missing", base.id, climate.id],
  }
  await page.goto(`displays/${display.id}?tab=pages`)
  const pages = page.getByRole(mobile ? "list" : "table", { name: "Display pages" })
  await expect(page.getByRole("tab", { name: "Pages · 3" })).toHaveAttribute("aria-selected", "true")
  await expect(pages.getByText("Morning")).toHaveCount(0)
  await page.getByRole("radio", { name: "Draft", exact: true }).click()
  await expect(page.getByRole("tab", { name: "Pages · 4" })).toHaveAttribute("aria-selected", "true")
  await expect(pages.getByText("01", { exact: true })).toBeVisible()
  await expect(pages.getByText("04", { exact: true })).toBeVisible()
  await expect(pages.getByText("Home", { exact: true })).toBeVisible()
  await expect(pages.getByText("Edited", { exact: true })).toBeVisible()
  await expect(pages.getByText("1 placed · 1 unplaced", { exact: !mobile })).toBeVisible()
  await expect(pages.getByText("New", { exact: true })).toBeVisible()
  await expect(page).toHaveScreenshot("X1-display-draft-pages.png", { scale: "css" })
  await page.getByRole("radio", { name: "Published", exact: true }).click()
  await expect(pages.getByText("Morning")).toHaveCount(0)
  await expect(page.getByRole("tab", { name: "Pages · 3" })).toBeVisible()
})

test("Display Pages retries a failed draft read and shows the empty state", async ({ page }) => {
  const server = await mockStudio(page, true)
  server.unpublished = true
  server.draftError = true
  server.draft = { ...server.draft, pages: [], pageOrder: [], homePageId: null }
  await page.goto(`displays/${display.id}?tab=pages`)
  await expect(page.getByRole("heading", { name: "Draft pages" })).toBeVisible()
  await expect(page.getByRole("group", { name: "Page version" })).toHaveCount(0)
  const retry = page.getByRole("button", { name: "Retry pages" })
  await expect(retry).toBeVisible()
  server.draftError = false
  await retry.click()
  await expect(page.getByRole("heading", { name: "No pages", exact: true })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Pages · 0" })).toBeVisible()
})
