import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { PNG } from "pngjs"
import jsQR from "jsqr"

import { KITCHEN_PANEL, mockHaku, NOW, SPACES, type MockOptions } from "./mock-api"

const isPhone = (name: string) => name.startsWith("phone")

async function start(page: Page, path: string, options: MockOptions = {}, theme: "dark" | "light" = "dark") {
  const server = await mockHaku(page, options)
  await page.clock.setFixedTime(NOW)
  await page.addInitScript(t => {
    try {
      localStorage.setItem("haku.studio.theme", t)
    } catch {}
  }, theme)
  await page.goto(path)
  return server
}

async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0)
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .exclude("[aria-disabled='true'], [data-disabled]")
    .analyze()
  return results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(" | ")}`)
}

async function decodeQr(page: Page) {
  const qr = page.getByRole("img", { name: /QR code for the pairing link/ })
  await expect(qr).toBeVisible()
  const png = PNG.sync.read(await qr.screenshot())
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
}

test.describe("O2 · sign in", () => {
  for (const theme of ["dark", "light"] as const) {
    test(`matches O2 in ${theme}`, async ({ page }) => {
      await start(page, "sign-in", { signedIn: null }, theme)
      await expect(page.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await expect(page).toHaveScreenshot(`o2-sign-in-${theme}.png`)
      expect(await axe(page)).toEqual([])
    })
  }

  test("validates on submit, reports a wrong password, then signs in", async ({ page }) => {
    await start(page, "displays", { signedIn: null })
    await expect(page).toHaveURL(/sign-in/)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page.getByText("Enter your Haku username.")).toBeVisible()
    await expect(page.getByLabel("Username")).toBeFocused()
    await page.getByLabel("Username").fill("kai")
    await page.getByLabel("Password", { exact: true }).fill("wrong password")
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page.locator("main [data-slot=alert]")).toHaveText("That username and password don’t match. Check them and try again.")
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("")
    await page.getByLabel("Password", { exact: true }).fill("correct horse battery")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/displays$/)
    await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
  })

  test("never shows the 12-character rule on sign-in (D6)", async ({ page }) => {
    await start(page, "sign-in", { signedIn: null })
    await expect(page.getByText(/12 characters/)).toHaveCount(0)
  })

  test("hands off to the identity provider", async ({ page }) => {
    await start(page, "sign-in", { signedIn: null })
    await page.getByRole("button", { name: "Continue with OpenID Connect" }).click()
    await expect(page).toHaveURL(/idp\.example\/authorize/)
  })

  test("hides OpenID Connect when the server doesn't offer it", async ({ page }) => {
    await start(page, "sign-in", { signedIn: null, oidcAvailable: false })
    await expect(page.getByText("Use your Haku account.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Continue with OpenID Connect" })).toHaveCount(0)
  })

  test("an ended session returns to sign-in with a notice", async ({ page }) => {
    await start(page, "displays", { endSession: true })
    await expect(page).toHaveURL(/sign-in\?ended=1/)
    await expect(page.getByText("Your session ended.")).toBeVisible()
  })
})

test.describe("F1 · Displays", () => {
  for (const theme of ["dark", "light"] as const) {
    test(`matches F1 / N1 in ${theme} @tablet`, async ({ page }) => {
      await start(page, "displays", {}, theme)
      await expect(page.getByText("Kitchen panel").first()).toBeVisible()
      await settled(page)
      await expect(page).toHaveScreenshot(`f1-displays-${theme}.png`)
      expect(await axe(page)).toEqual([])
    })
  }

  test("filters by Space and search, kept in the URL @tablet", async ({ page }, info) => {
    await start(page, "displays")
    await settled(page)
    if (isPhone(info.project.name)) await page.getByRole("button", { name: "Filters" }).click()
    await page.getByRole("combobox", { name: "Filter by Space" }).click()
    await page.getByRole("option", { name: "Home" }).click()
    await expect(page).toHaveURL(new RegExp(`space=${SPACES.home.id}`))
    if (isPhone(info.project.name)) await page.keyboard.press("Escape")
    await expect(page.getByText("Kitchen panel")).toHaveCount(0)
    await expect(page.getByText("Hallway clock").first()).toBeVisible()
    if (isPhone(info.project.name)) await page.getByRole("button", { name: "Search" }).click()
    await page.getByRole("searchbox", { name: "Search displays" }).fill("kitchn")
    await expect(page.getByRole("heading", { name: "No displays match “kitchn”" })).toBeVisible()
    await page.getByRole("button", { name: "Clear filters" }).click()
    await expect(page.getByText("Kitchen panel").first()).toBeVisible()
  })

  test("Editors see only their Spaces; Owner actions are disabled with a tooltip @tablet", async ({ page }) => {
    await start(page, "displays", { signedIn: "editor" })
    await settled(page)
    await expect(page.getByText("Office portrait")).toHaveCount(0)
    const create = page.getByRole("button", { name: "New display" })
    await expect(create).toHaveAttribute("aria-disabled", "true")
    await create.hover()
    await expect(page.locator("[data-slot=tooltip-content]")).toHaveText("Only the Owner can create displays.")
    await page.getByRole("button", { name: "Actions for Kitchen panel" }).click()
    await expect(page.getByRole("menuitem", { name: /Pair display/ })).toHaveAttribute("aria-disabled", "true")
  })

  test("shows an error with a retry when displays can't load @tablet", async ({ page }) => {
    const server = await start(page, "displays", { failDisplays: true })
    // 5xx responses are retried twice before the error shows.
    await expect(page.getByRole("alert")).toContainText("Couldn’t load displays", { timeout: 15_000 })
    server.set({ failDisplays: false })
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(page.getByText("Kitchen panel").first()).toBeVisible()
  })

  test("Owner empty state offers New display @tablet", async ({ page }) => {
    await start(page, "displays", { empty: true })
    await expect(page.getByRole("heading", { name: "No displays yet" })).toBeVisible()
    await expect(page).toHaveScreenshot("z2-displays-none-yet.png")
  })
})

test.describe("F2 · New display and F3 · Pair display", () => {
  test("asks for a Space only with All Spaces and several eligible Spaces (D1)", async ({ page }) => {
    const server = await start(page, "displays")
    await settled(page)
    await page.getByRole("button", { name: "New display" }).click()
    const dialog = page.getByRole("dialog", { name: "New display" })
    await expect(dialog.getByRole("combobox", { name: "Space" })).toHaveText(/Choose a Space/)
    await page.getByLabel("Display name").fill("Desk clock")
    await dialog.getByRole("button", { name: "Create display" }).click()
    await expect(dialog.getByText("Choose the Space this display belongs to.")).toBeVisible()
    expect(server.state.displays).toHaveLength(4)
    await page.keyboard.press("Escape")
    await page.goto(`displays?space=${SPACES.studioFlat.id}`)
    await settled(page)
    await page.getByRole("button", { name: "New display" }).click()
    await expect(page.getByRole("dialog", { name: "New display" }).getByRole("combobox", { name: "Space" })).toHaveCount(0)
  })

  for (const theme of ["dark", "light"] as const) {
    test(`matches F2 and F3 (N5 on phones), then pairs and opens Overview in ${theme}`, async ({ page }) => {
      await start(page, `displays?space=${SPACES.studioFlat.id}`, { redeemAfterPolls: 2 }, theme)
      await settled(page)
      await page.getByRole("button", { name: "New display" }).click()
      const create = page.getByRole("dialog", { name: "New display" })
      await expect(create).toBeVisible()
      await page.getByLabel("Display name").fill("Desk clock")
      await page.waitForTimeout(300)
      await expect(page).toHaveScreenshot(`f2-new-display-${theme}.png`)
      await create.getByRole("button", { name: "Create display" }).click()

      const pair = page.getByRole("dialog", { name: "Pair Desk clock" })
      await expect(pair).toBeVisible()
      const link = await page.getByRole("textbox", { name: "Pairing link" }).inputValue()
      expect(link).toMatch(/^https:\/\/haku\.example\/display\/.+#pair=/)
      expect(await decodeQr(page)).toBe(link)
      await expect(pair).toContainText("Works once. Expires at 14:32.")
      await page.waitForTimeout(300)
      await expect(pair.getByText("Desk clock is paired.")).toHaveCount(0)
      await expect(page).toHaveScreenshot(`f3-pair-display-${theme}.png`)

      await expect(pair.getByText("Desk clock is paired.")).toBeVisible({ timeout: 15_000 })
      await pair.getByRole("button", { name: "View display details" }).click()
      await expect(page).toHaveURL(/\/displays\/7e57/)
      await expect(page.getByRole("heading", { name: "Desk clock", level: 1 })).toBeVisible()
      await expect(page.getByText("Paired").first()).toBeVisible()
    })
  }

  test("a failed link request after a successful creation keeps the display and retries", async ({ page }) => {
    const server = await start(page, `displays?space=${SPACES.kitchen.id}`, { failLink: true })
    await settled(page)
    await page.getByRole("button", { name: "New display" }).click()
    await page.getByLabel("Display name").fill("Pantry")
    await page.getByRole("button", { name: "Create display" }).click()
    const pair = page.getByRole("dialog", { name: "Pair Pantry" })
    await expect(pair.getByRole("alert")).toContainText("Haku couldn’t create a pairing link. Try again.")
    await expect(pair.getByRole("alert")).toContainText("Pantry was created.")
    expect(server.state.displays.some(d => d.name === "Pantry")).toBe(true)
    server.set({ failLink: false })
    await pair.getByRole("button", { name: "Try again" }).click()
    await expect(page.getByRole("textbox", { name: "Pairing link" })).toHaveValue(/#pair=/)
  })

  test("an expired link offers a new one", async ({ page }) => {
    const server = await start(page, `displays/${KITCHEN_PANEL}`)
    await page.getByRole("button", { name: "Pair replacement" }).click()
    const pair = page.getByRole("dialog", { name: "Pair a replacement for Kitchen panel" })
    const first = await page.getByRole("textbox", { name: "Pairing link" }).inputValue()
    await page.clock.setFixedTime(new Date(NOW.getTime() + 11 * 60_000))
    server.set({ clockOffset: 11 })
    await expect(pair.getByText("This pairing link expired.")).toBeVisible()
    await pair.getByRole("button", { name: "Create a new link" }).click()
    await expect(page.getByRole("textbox", { name: "Pairing link" })).not.toHaveValue(first)
    expect(server.state.linksCreated).toBe(2)
  })
})

test.describe("F4 · Display detail, Overview", () => {
  for (const theme of ["dark", "light"] as const) {
    test(`matches F4 / N3 in ${theme} @tablet`, async ({ page }) => {
      await start(page, `displays/${KITCHEN_PANEL}`, {}, theme)
      await expect(page.getByText("800 × 480 · landscape · 10 × 6")).toBeVisible()
      await expect(page.getByText("Paired since")).toBeVisible()
      await settled(page)
      await expect(page).toHaveScreenshot(`f4-display-detail-${theme}.png`)
      expect(await axe(page)).toEqual([])
    })
  }

  test("shows the header meta and Status facts from the published configuration @tablet", async ({ page }) => {
    await start(page, `displays/${KITCHEN_PANEL}`)
    await expect(page.getByText("Landscape · 800 × 480 · 10 × 6 · Kitchen")).toBeVisible()
    await expect(page.getByText("4 pages · Home is Today")).toBeVisible()
    await expect(page.getByText("21 Nov 2026")).toBeVisible()
  })

  test("Editors get no Pairing card @tablet", async ({ page }) => {
    await start(page, `displays/${KITCHEN_PANEL}`, { signedIn: "editor" })
    await expect(page.getByRole("heading", { name: "Status" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Pairing" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /Pair/ })).toHaveCount(0)
  })

  test("a missing display says so and links back", async ({ page }) => {
    await start(page, "displays/00000000-0000-4000-8000-000000000999")
    await expect(page.getByRole("heading", { name: "This display isn’t available" })).toBeVisible()
    await page.getByRole("button", { name: "Back to Displays" }).click()
    await expect(page).toHaveURL(/\/displays$/)
  })

  test("replacement keeps the current pairing until the new link is redeemed", async ({ page }) => {
    const server = await start(page, `displays/${KITCHEN_PANEL}`, { redeemAfterPolls: 3 })
    const original = server.state.pairings[KITCHEN_PANEL]![0]!
    await page.getByRole("button", { name: "Pair replacement" }).click()
    const pair = page.getByRole("dialog", { name: "Pair a replacement for Kitchen panel" })
    await expect(pair).toContainText("The current browser keeps working until the link is used.")
    await expect(page.getByRole("textbox", { name: "Pairing link" })).toHaveValue(/#pair=/)
    // While the link is pending, the existing pairing stays active.
    expect(original.revokedAt).toBeNull()
    await expect(pair.getByText("Kitchen panel is paired.")).toBeVisible({ timeout: 20_000 })
    expect(original.revokedAt).not.toBeNull()
    const active = server.state.pairings[KITCHEN_PANEL]!.filter(p => p.revokedAt === null)
    expect(active).toHaveLength(1)
    expect(active[0]!.id).not.toBe(original.id)
    await pair.getByRole("button", { name: "Done" }).click()
    await expect(page.getByText("24 Nov 2026")).toBeVisible()
  })

  for (const theme of ["dark", "light"] as const) {
    test(`pair dialog QR decodes to the full link and passes axe in ${theme} @tablet`, async ({ page }) => {
      await start(page, `displays/${KITCHEN_PANEL}`, {}, theme)
      await page.getByRole("button", { name: "Pair replacement" }).click()
      const link = await page.getByRole("textbox", { name: "Pairing link" }).inputValue()
      expect(await decodeQr(page)).toBe(link)
      expect(await axe(page)).toEqual([])
    })
  }
})
